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

function Harness() {
  const state = useOrderAudit("ord_1", true);
  return <p data-testid="summary">{orderAuditSummary(state, "ops")}</p>;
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

it("still reloads after an ordinary failure", async () => {
  api.listOrderAudit.mockRejectedValue(new ApiError(503, { error: "server_error" }));
  render(<Harness />);
  expect(await screen.findByText("The audit entries could not be loaded")).toBeInTheDocument();

  await liveEvent();
  expect(api.listOrderAudit).toHaveBeenCalledTimes(2);
});
