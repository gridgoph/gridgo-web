// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listExpressPriceChanges: vi.fn() }));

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

import { ExpressPriceChanges } from "@/components/express/ExpressPriceChanges";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const documents = { type: "documents", code: "documents", unit: "page", unitCount: 12, requiresManualSelection: false };

function row(overrides: Record<string, unknown>) {
  return {
    at: "2026-12-03T02:00:00.000Z",
    orderId: "order-1",
    orderNumber: "GG-1001",
    supplierId: "shop-1",
    shopName: "Shop A",
    source: "discussion",
    product: documents,
    listedPrintingMinor: 3600,
    newPrintingMinor: 5400,
    reason: "heavy_ink_or_photos",
    note: "8 pages are full-page photos",
    result: "agreed",
    chat: { path: "/orders/order-1/client-shop-chat", messageId: "m-1" },
    ...overrides,
  };
}

const threeResults = {
  priceChanges: [
    row({}),
    row({
      at: "2026-12-03T01:00:00.000Z",
      orderId: "order-2",
      orderNumber: "GG-1002",
      shopName: "Shop B",
      product: { type: "plans", code: "plans", unit: "sheet", unitCount: 1, requiresManualSelection: true },
      listedPrintingMinor: 12000,
      newPrintingMinor: 15000,
      reason: "special_paper",
      note: null,
      result: "disagreed",
    }),
    row({
      at: "2026-12-03T00:00:00.000Z",
      orderId: "order-3",
      orderNumber: "GG-1003",
      newPrintingMinor: null,
      reason: null,
      note: null,
      result: "timed_out",
      chat: { path: "/orders/order-3/client-shop-chat", messageId: "m-3" },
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

describe("Express price changes", () => {
  it("lists each result with the date, order, shop, both prices, reason and note", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue(threeResults);
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    expect(mocks.listExpressPriceChanges).toHaveBeenCalledWith({
      limit: 100,
      offset: 0,
      includeReviewData: false,
    });

    const agreed = rowFor("GG-1001");
    expect(agreed).toHaveTextContent("Shop A");
    expect(agreed).toHaveTextContent("Documents, 12 pages");
    expect(agreed).toHaveTextContent("₱36.00");
    expect(agreed).toHaveTextContent("₱54.00");
    expect(agreed).toHaveTextContent("+₱18.00");
    expect(agreed).toHaveTextContent("Heavy ink or photos");
    expect(agreed).toHaveTextContent("8 pages are full-page photos");
    expect(agreed).toHaveTextContent("Agreed");
    expect(agreed).toHaveTextContent("2026");

    const disagreed = rowFor("GG-1002");
    expect(disagreed).toHaveTextContent("Plans, 1 sheet");
    expect(disagreed).toHaveTextContent("Special paper");
    expect(disagreed).toHaveTextContent("Disagreed");

    const timedOut = rowFor("GG-1003");
    expect(timedOut).toHaveTextContent("Timed out");
    expect(timedOut).toHaveTextContent("No price sent");
  });

  it("links each row to the order's chat and order in the reader's own tree", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue(threeResults);
    render(<ExpressPriceChanges tree="admin" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    // Real links, each named with its order.
    const chats = ["GG-1001", "GG-1002", "GG-1003"].map((order) =>
      screen.getAllByRole("link", { name: `Open chat for ${order}` })[0].getAttribute("href"),
    );
    expect(screen.queryAllByRole("button", { name: /open chat/i })).toHaveLength(0);
    expect(chats).toContain("/admin/order-chats?order=order-1");
    expect(chats).toContain("/admin/order-chats?order=order-3");
    expect(chats.every((href) => href?.startsWith("/admin/"))).toBe(true);
    expect(screen.getAllByRole("link", { name: "GG-1002" })[0]).toHaveAttribute(
      "href",
      "/admin/orders/order-2",
    );
  });

  it("invites no action when nothing has happened yet", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue({ priceChanges: [], nextOffset: null });
    render(<ExpressPriceChanges tree="ops" />);

    expect(await screen.findByText("No price changes yet")).toBeVisible();
    expect(screen.queryByRole("button", { name: /show more/i })).toBeNull();
  });

  it("reads every page, so search finds a row past the first page", async () => {
    mocks.listExpressPriceChanges
      .mockResolvedValueOnce({ priceChanges: [row({})], nextOffset: 100 })
      .mockResolvedValueOnce({
        priceChanges: [row({ orderId: "order-9", orderNumber: "GG-1009", at: "2026-12-01T00:00:00.000Z" })],
        nextOffset: null,
      });
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1009" });
    expect(mocks.listExpressPriceChanges).toHaveBeenLastCalledWith({
      limit: 100,
      offset: 100,
      includeReviewData: false,
    });
    expect(screen.queryByRole("button", { name: /show more/i })).toBeNull();

    fireEvent.change(screen.getAllByPlaceholderText("Search order, shop or note")[0], {
      target: { value: "GG-1009" },
    });
    await waitFor(() => expect(screen.queryAllByRole("link", { name: "GG-1001" })).toHaveLength(0));
    expect(screen.getAllByRole("link", { name: "GG-1009" }).length).toBeGreaterThan(0);
  });

  it("says when it shows only the newest rows", async () => {
    let call = 0;
    mocks.listExpressPriceChanges.mockImplementation(async ({ offset, limit }: { offset: number; limit: number }) => {
      call += 1;
      const page = Array.from({ length: limit }, (_, i) =>
        row({ orderId: `o-${offset + i}`, orderNumber: `GG-${offset + i}` }),
      );
      return { priceChanges: page, nextOffset: offset + limit };
    });
    render(<ExpressPriceChanges tree="ops" />);

    expect(await screen.findByText(/Showing the newest 2,000 price changes/)).toBeVisible();
    expect(call).toBe(20);
  });

  it("shows no write control: no limits, warnings or pauses", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue(threeResults);
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    const buttons = screen.queryAllByRole("button").map((b) => b.textContent ?? "");
    expect(buttons.some((text) => /pause|limit|warn|approve|reject/i.test(text))).toBe(false);
  });
});
