// @vitest-environment jsdom
/**
 * A refused order history (`403 test_operations_forbidden`) is permanent for
 * that login and order: live events, reconnects and the disconnected-stream
 * poll must not read it again. Ordinary failures still reload.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ listOrderAudit: vi.fn() }));
const live = vi.hoisted(() => ({ handlers: [] as Array<() => unknown> }));

vi.stubGlobal("React", React);
vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, ...api };
});
vi.mock("@/lib/live/useLiveReload", () => ({
  useLiveReload: (_resources: unknown, handler: () => unknown) => {
    live.handlers.push(handler);
  },
}));

import { orderAuditSummary, useOrderAudit } from "@/components/audit/OrderAuditPanel";
import { ApiError } from "@/lib/api/client";
import { TestOperationsProvider } from "@/lib/auth/test-operations";

function Row() {
  const state = useOrderAudit("ord_1", true);
  return <p data-testid="summary">{orderAuditSummary(state, "ops")}</p>;
}

/** The open Audit row, under a test operations login or an ordinary one. */
function Harness({ testOperations = true }: { testOperations?: boolean }) {
  return (
    <TestOperationsProvider value={testOperations}>
      <Row />
    </TestOperationsProvider>
  );
}

const REFUSED = () => new ApiError(403, { error: "test_operations_forbidden" });
const page = (count: number) => ({
  audit: Array.from({ length: count }, (_, i) => ({
    id: `aud_${i}`,
    at: "2026-12-05T18:00:00.000Z",
    actorId: "user_ops",
    actorName: "Operations",
    actorRole: "ops_admin",
    action: "order.production_override",
    entityType: "order",
    entityId: "ord_1",
    orderId: "ord_1",
    before: null,
    after: null,
    detail: null,
    reason: "Moved on",
  })),
  limit: 50,
  offset: 0,
  nextOffset: null,
  legacy: false,
});

/** A read the test settles by hand. */
function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** What the live hook would do on an order event or a disconnected poll. */
async function liveEvent() {
  await act(async () => {
    await live.handlers[live.handlers.length - 1]?.();
  });
}

beforeEach(() => {
  api.listOrderAudit.mockReset();
  live.handlers = [];
});
afterEach(() => cleanup());

it("does not read a refused history again on live events", async () => {
  api.listOrderAudit.mockRejectedValue(new ApiError(403, { error: "test_operations_forbidden" }));
  render(<Harness />);
  expect(await screen.findByText("History not available")).toBeInTheDocument();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(1);

  await liveEvent();
  await liveEvent();
  await liveEvent();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(1);
});

it("drops a refresh queued while the first read was in flight once that read is refused", async () => {
  const first = deferred();
  api.listOrderAudit.mockReturnValueOnce(first.promise).mockRejectedValue(REFUSED());
  render(<Harness />);
  await vi.waitFor(() => expect(api.listOrderAudit).toHaveBeenCalledTimes(1));

  // An order event arrives before the first answer: it is queued behind it.
  let queued: unknown;
  act(() => {
    queued = live.handlers[live.handlers.length - 1]?.();
  });
  await act(async () => {
    first.reject(REFUSED());
    await queued;
  });

  expect(await screen.findByText("History not available")).toBeInTheDocument();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(1);
});

it("reads an open row again when the login changes, and ignores the old login's answer", async () => {
  const first = deferred();
  api.listOrderAudit.mockReturnValueOnce(first.promise).mockResolvedValue(page(1));
  const view = render(<Harness testOperations />);
  await vi.waitFor(() => expect(api.listOrderAudit).toHaveBeenCalledTimes(1));

  // The shell refreshes the projection to an ordinary Operations login while
  // the row is open and the test login's read is still out.
  view.rerender(<Harness testOperations={false} />);
  await act(async () => {
    first.reject(REFUSED());
  });

  expect(await screen.findByText(/^1 entry\./)).toBeInTheDocument();
  expect(screen.queryByText("History not available")).not.toBeInTheDocument();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(2);
});

it("reads an already refused open row again when the login changes", async () => {
  api.listOrderAudit.mockRejectedValueOnce(REFUSED()).mockResolvedValue(page(1));
  const view = render(<Harness testOperations />);
  expect(await screen.findByText("History not available")).toBeInTheDocument();

  view.rerender(<Harness testOperations={false} />);

  expect(await screen.findByText(/^1 entry\./)).toBeInTheDocument();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(2);
});

it("still reloads after an ordinary failure", async () => {
  api.listOrderAudit.mockRejectedValue(new ApiError(503, { error: "server_error" }));
  render(<Harness />);
  expect(await screen.findByText("The audit entries could not be loaded")).toBeInTheDocument();

  await liveEvent();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(2);
});
