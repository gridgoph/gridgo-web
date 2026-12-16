// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ listExpressPriceChanges: vi.fn() }));
// The page's live refresh, captured so a test can fire it like an inbox ping.
const live = vi.hoisted(() => ({ reload: null as null | (() => void | Promise<void>) }));

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
vi.mock("@/lib/live/useLiveReload", () => ({
  useLiveReload: (_resource: unknown, load: () => void | Promise<void>) => {
    live.reload = load;
  },
}));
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

  it("shows a shop's lower price as its own row, with how much it came down (gridgo-api#570)", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue({
      priceChanges: [
        // Lowered twice on one order: two rows, newest first.
        row({
          at: "2026-12-03T03:00:00.000Z",
          orderId: "order-4",
          orderNumber: "GG-1004",
          source: "shop_lowered",
          listedPrintingMinor: 3000,
          newPrintingMinor: 2400,
          reason: null,
          note: null,
          result: "lowered",
          chat: { path: "/orders/order-4/client-shop-chat", messageId: "m-5" },
        }),
        row({
          at: "2026-12-03T02:30:00.000Z",
          orderId: "order-4",
          orderNumber: "GG-1004",
          source: "shop_lowered",
          listedPrintingMinor: 3600,
          newPrintingMinor: 3000,
          reason: "other",
          note: "Priced it too high",
          result: "lowered",
          chat: { path: "/orders/order-4/client-shop-chat", messageId: "m-4" },
        }),
      ],
      nextOffset: null,
    });
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1004" });
    const rows = screen
      .getAllByRole("link", { name: "GG-1004" })
      .map((link) => link.closest("tr") as HTMLElement | null)
      .filter((tr): tr is HTMLElement => tr !== null);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Shop lowered");
    expect(rows[0]).toHaveTextContent("₱30.00");
    expect(rows[0]).toHaveTextContent("₱24.00");
    expect(rows[0]).toHaveTextContent("−₱6.00");
    expect(rows[1]).toHaveTextContent("−₱6.00");
    expect(rows[1]).toHaveTextContent("Priced it too high");
    expect(rows[1]).not.toHaveTextContent("+₱");
  });

  it("shows an Ask price request with no listed price, and a shop's Not now (gridgo-api#530)", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue({
      priceChanges: [
        row({
          orderId: "order-6",
          orderNumber: "GG-1006",
          source: "ask_price",
          listedPrintingMinor: null,
          newPrintingMinor: 2400,
          reason: null,
          note: null,
          result: "agreed",
        }),
        row({
          at: "2026-12-03T01:00:00.000Z",
          orderId: "order-7",
          orderNumber: "GG-1007",
          source: "ask_price",
          listedPrintingMinor: null,
          newPrintingMinor: null,
          reason: null,
          note: null,
          result: "declined",
        }),
      ],
      nextOffset: null,
    });
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1006" });
    const asked = rowFor("GG-1006");
    expect(asked).toHaveTextContent("None listed");
    expect(asked).toHaveTextContent("Ask price");
    expect(asked).toHaveTextContent("₱24.00");
    expect(asked).not.toHaveTextContent("+₱");
    expect(asked).toHaveTextContent("Agreed");

    const notNow = rowFor("GG-1007");
    expect(notNow).toHaveTextContent("Shop declined");
    expect(notNow).toHaveTextContent("No price sent");
  });

  it("adds the review filter and count when a submitted Ask price arrives", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue(threeResults);
    render(<ExpressPriceChanges tree="admin" />);
    await screen.findAllByRole("link", { name: "GG-1001" });
    fireEvent.click(screen.getByRole("button", { name: "Result" }));
    await screen.findByRole("button", { name: /Shop declined/ });
    expect(screen.queryByText("Awaiting review")).toBeNull();

    const pending = row({
      orderId: "order-8",
      orderNumber: "GG-1008",
      source: "ask_price",
      listedPrintingMinor: null,
      newPrintingMinor: null,
      reason: null,
      note: null,
      result: "pending_review",
      chat: { path: "/orders/order-8/client-shop-chat", messageId: null },
    });
    mocks.listExpressPriceChanges.mockResolvedValue({
      priceChanges: [pending, ...threeResults.priceChanges],
      nextOffset: null,
    });
    await act(async () => {
      await live.reload?.();
    });
    const option = await screen.findByRole("button", { name: /Awaiting review\s*1/ });
    fireEvent.click(option);
    expect(screen.queryByText("GG-1001")).toBeNull();
    const submitted = rowFor("GG-1008");
    expect(submitted).toHaveTextContent("Awaiting review");
    expect(submitted).toHaveTextContent("Submitted for review");
    expect(submitted).not.toHaveTextContent("No price sent");
    expect(submitted).not.toHaveTextContent("₱");

    // The selected filter can still be cleared after the last such row leaves.
    mocks.listExpressPriceChanges.mockResolvedValue(threeResults);
    await act(async () => {
      await live.reload?.();
    });
    fireEvent.click(screen.getByRole("button", { name: /Awaiting review\s*0/, pressed: true }));
    expect(rowFor("GG-1001")).toHaveTextContent("Agreed");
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

  it("keeps the reader's page through a live refresh, and a search goes back to page one", async () => {
    const many = (count: number) => ({
      priceChanges: Array.from({ length: count }, (_, i) =>
        row({ orderId: `o-${i}`, orderNumber: `GG-${2000 + i}`, at: `2026-12-03T00:${String(59 - (i % 60)).padStart(2, "0")}:00.000Z` }),
      ),
      nextOffset: null,
    });
    mocks.listExpressPriceChanges.mockResolvedValue(many(60));
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-2000" });
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();

    mocks.listExpressPriceChanges.mockResolvedValue(many(61));
    await act(async () => {
      await live.reload?.();
    });
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
    expect(mocks.listExpressPriceChanges).toHaveBeenCalledTimes(2);

    // Fewer rows than the page needs: the reader lands on the last page left.
    mocks.listExpressPriceChanges.mockResolvedValue(many(30));
    await act(async () => {
      await live.reload?.();
    });
    await waitFor(() => expect(screen.getByText("Page 2 of 2")).toBeInTheDocument());

    fireEvent.change(screen.getAllByPlaceholderText("Search order, shop or note")[0], {
      target: { value: "GG-20" },
    });
    await waitFor(() => expect(screen.getByText("Page 1 of 2")).toBeInTheDocument());
  });

  it("from page 7, a new search or sort starts at page 1 rather than the last page", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue({
      priceChanges: Array.from({ length: 180 }, (_, i) =>
        row({
          orderId: `o-${i}`,
          orderNumber: `GG-${3000 + i}`,
          shopName: i < 40 ? "Shop Z" : "Shop Y",
          at: new Date(Date.UTC(2026, 11, 3, 0, 0, 180 - i)).toISOString(),
        }),
      ),
      nextOffset: null,
    });
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-3000" });
    for (let i = 0; i < 6; i += 1) fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 7 of 8")).toBeInTheDocument();

    // 40 matches: two pages. The search wins over the out-of-range clamp.
    fireEvent.change(screen.getAllByPlaceholderText("Search order, shop or note")[0], {
      target: { value: "Shop Z" },
    });
    await waitFor(() => expect(screen.getByText("Page 1 of 2")).toBeInTheDocument());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();

    fireEvent.change(screen.getAllByPlaceholderText("Search order, shop or note")[0], {
      target: { value: "" },
    });
    await waitFor(() => expect(screen.getByText("Page 1 of 8")).toBeInTheDocument());
    for (let i = 0; i < 6; i += 1) fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(screen.getByText("Page 7 of 8")).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: /^Shop/ })[0]);
    await waitFor(() => expect(screen.getByText("Page 1 of 8")).toBeInTheDocument());
  }, 30000);

  it("shows a long shop name and note in full, with no hover needed", async () => {
    const note = "8 pages are full-page photos and the client wants the darkest ink on thick paper ok";
    mocks.listExpressPriceChanges.mockResolvedValue({
      priceChanges: [row({ shopName: "Shop A Neighbourhood Printing and Copy Centre", note })],
      nextOffset: null,
    });
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    const noteCell = screen.getAllByText(`\u201c${note}\u201d`)[0];
    expect(noteCell.className).not.toMatch(/line-clamp|truncate/);
    const shopCell = screen.getAllByText("Shop A Neighbourhood Printing and Copy Centre")[0];
    expect(shopCell.className).not.toMatch(/line-clamp|truncate/);
  });

  it("shows no write control: no limits, warnings or pauses", async () => {
    mocks.listExpressPriceChanges.mockResolvedValue(threeResults);
    render(<ExpressPriceChanges tree="ops" />);

    await screen.findAllByRole("link", { name: "GG-1001" });
    const buttons = screen.queryAllByRole("button").map((b) => b.textContent ?? "");
    expect(buttons.some((text) => /pause|limit|warn|approve|reject/i.test(text))).toBe(false);
  });
});
