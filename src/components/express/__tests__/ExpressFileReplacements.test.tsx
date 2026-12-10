// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listExpressFileReplacements: vi.fn() }));

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, ...mocks };
});

import { ExpressFileReplacements } from "@/components/express/ExpressFileReplacements";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

function row(overrides: Record<string, unknown>) {
  return {
    id: "exreplace_1",
    orderId: "order-1",
    orderNumber: "GG-1001",
    lineItemId: "line-1",
    at: "2026-12-10T02:00:00.000Z",
    product: { type: "plans", code: "plans", unit: "sheet", unitCount: 24 },
    oldUnitCount: 12,
    newUnitCount: 24,
    differencePaidMinor: 4300,
    shopAnswer: "accepted",
    answeredAt: "2026-12-10T02:00:40.000Z",
    answerBy: "2026-12-10T02:01:00.000Z",
    ...overrides,
  };
}

const log = {
  fileReplacements: [
    row({}),
    row({
      id: "exreplace_2",
      orderId: "order-2",
      orderNumber: "GG-1002",
      at: "2026-12-10T01:00:00.000Z",
      product: { type: "documents", code: "documents", unit: "page", unitCount: 2 },
      oldUnitCount: 12,
      newUnitCount: 2,
      differencePaidMinor: 0,
      shopAnswer: "declined",
    }),
    row({
      id: "exreplace_3",
      orderId: "order-3",
      orderNumber: "GG-1003",
      at: "2026-12-10T00:00:00.000Z",
      differencePaidMinor: 0,
      shopAnswer: "pending",
      answeredAt: null,
      successorOrderId: "order-4",
    }),
  ],
  nextOffset: null,
};

function rowFor(orderNumber: string): HTMLElement {
  const link = screen.getAllByRole("link", { name: orderNumber })[0];
  const tr = link.closest("tr, li, [data-slot='card'], article") as HTMLElement | null;
  if (!tr) throw new Error(`no row for ${orderNumber}`);
  return tr;
}

describe("Express File replaced log", () => {
  it("lists each replacement with time, product, old and new counts, top-up and the shop's answer", async () => {
    mocks.listExpressFileReplacements.mockResolvedValue(log);
    render(<ExpressFileReplacements tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    expect(mocks.listExpressFileReplacements).toHaveBeenCalledWith({
      limit: 100,
      offset: 0,
      includeReviewData: false,
    });

    const paid = rowFor("GG-1001");
    expect(paid).toHaveTextContent("Plans");
    expect(paid).toHaveTextContent("24 sheets");
    expect(paid).toHaveTextContent("was 12 sheets");
    expect(paid).toHaveTextContent("₱43.00");
    expect(paid).toHaveTextContent("Accepted");
    expect(paid).toHaveTextContent("2026");

    const lower = rowFor("GG-1002");
    expect(lower).toHaveTextContent("Documents");
    expect(lower).toHaveTextContent("2 pages");
    expect(lower).toHaveTextContent("was 12 pages");
    expect(lower).toHaveTextContent("Nothing to pay");
    expect(lower).toHaveTextContent("Declined");

    const resent = rowFor("GG-1003");
    expect(resent).toHaveTextContent("Waiting for shop");
    expect(resent.querySelector('a[href="/ops/orders/order-4"]')).toHaveTextContent("Sent as a new order");
  });

  it("is observe only: no buttons on a row, and orders open in the reader's own tree", async () => {
    mocks.listExpressFileReplacements.mockResolvedValue(log);
    render(<ExpressFileReplacements tree="admin" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    expect(screen.getAllByRole("link", { name: "GG-1002" })[0]).toHaveAttribute("href", "/admin/orders/order-2");
    for (const order of ["GG-1001", "GG-1002", "GG-1003"]) {
      expect(rowFor(order).querySelectorAll("button")).toHaveLength(0);
    }
  });

  it("says when a paid refusal leaves the client owed a refund", async () => {
    mocks.listExpressFileReplacements.mockResolvedValue({
      fileReplacements: [row({ shopAnswer: "declined", refundRequired: true })],
      nextOffset: null,
    });
    render(<ExpressFileReplacements tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    expect(rowFor("GG-1001")).toHaveTextContent("Client is owed a refund");
  });

  it("invites no action when nothing has been replaced yet", async () => {
    mocks.listExpressFileReplacements.mockResolvedValue({ fileReplacements: [], nextOffset: null });
    render(<ExpressFileReplacements tree="ops" />);

    expect(await screen.findByText("No files replaced yet")).toBeVisible();
  });

  it("shows a calm error with a retry when the log cannot be read", async () => {
    mocks.listExpressFileReplacements.mockRejectedValue(new Error("offline"));
    render(<ExpressFileReplacements tree="ops" />);

    expect(await screen.findByRole("button", { name: "Try again" })).toBeVisible();
  });
});
