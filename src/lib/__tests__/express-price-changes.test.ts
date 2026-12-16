import { describe, expect, it } from "vitest";

import {
  chatHref,
  increaseMinor,
  isAskPrice,
  mergePriceChanges,
  productLine,
  readAllPriceChanges,
  readPriceChangesPage,
  reasonLabel,
  resultChip,
} from "@/lib/express-price-changes";

const base = {
  at: "2026-12-03T02:00:00.000Z",
  orderId: "order-1",
  orderNumber: "GG-1001",
  supplierId: "shop-1",
  shopName: "Shop A",
  source: "discussion",
  product: { type: "documents", code: "a3", unit: "page", unitCount: 4, requiresManualSelection: true },
  listedPrintingMinor: 3600,
  newPrintingMinor: 5001,
  reason: "file_needs_fixing",
  note: null,
  result: "agreed",
  chat: { path: "/orders/order-1/client-shop-chat", messageId: "m-1" },
};

describe("express price changes", () => {
  it("reads the API page and drops rows without a known result", () => {
    const page = readPriceChangesPage({
      priceChanges: [base, { ...base, orderId: "x", result: "cancelled" }, null],
      nextOffset: 50,
    });
    expect(page.priceChanges).toHaveLength(1);
    expect(page.nextOffset).toBe(50);
    expect(readPriceChangesPage({}).priceChanges).toEqual([]);
  });

  it("names each result with an icon and a label, never colour alone", () => {
    expect(resultChip("agreed")).toMatchObject({ label: "Agreed", icon: "circle-check" });
    expect(resultChip("disagreed")).toMatchObject({ label: "Disagreed", icon: "circle-x" });
    expect(resultChip("timed_out")).toMatchObject({ label: "Timed out", icon: "clock" });
    expect(resultChip("lowered")).toMatchObject({ label: "Shop lowered", icon: "trending-down" });
    expect(resultChip("pending_review")).toEqual({ label: "Awaiting review", tone: "neutral", icon: "clock" });
  });

  it("keeps a shop's lower price (gridgo-api#570), with the price it replaced as listed", () => {
    const lowered = {
      ...base,
      source: "shop_lowered",
      listedPrintingMinor: 3600,
      newPrintingMinor: 2400,
      reason: null,
      note: "Sorry, I priced it too high",
      result: "lowered",
    };
    const [row] = readPriceChangesPage({ priceChanges: [lowered] }).priceChanges;
    expect(row).toMatchObject({ result: "lowered", source: "shop_lowered", listedPrintingMinor: 3600, newPrintingMinor: 2400 });
    expect(increaseMinor(row)).toBe(-1200);
  });

  it("keeps an Ask price row with no listed price (gridgo-api#530), and only that one", () => {
    const ask = { ...base, source: "ask_price", listedPrintingMinor: null, newPrintingMinor: 2400, reason: null };
    const page = readPriceChangesPage({
      priceChanges: [
        ask,
        { ...ask, orderId: "not-now", result: "declined", newPrintingMinor: null },
        { ...ask, orderId: "submitted", result: "pending_review", newPrintingMinor: null },
        // A row that is not Ask price must still carry its listed price.
        { ...base, orderId: "broken", listedPrintingMinor: null },
        { ...ask, orderId: "missing", listedPrintingMinor: undefined },
      ],
    });
    expect(page.priceChanges.map((row) => row.orderId)).toEqual(["order-1", "not-now", "submitted"]);
    const [agreed, declined, submitted] = page.priceChanges;
    expect(isAskPrice(agreed)).toBe(true);
    expect(increaseMinor(agreed)).toBeNull();
    expect(declined.result).toBe("declined");
    expect(submitted).toMatchObject({ result: "pending_review", newPrintingMinor: null });
    expect(increaseMinor(submitted)).toBeNull();
    expect(resultChip("declined")).toMatchObject({ label: "Shop declined", icon: "ban" });
  });

  it("says the shop's reason in its sheet's words", () => {
    expect(reasonLabel("heavy_ink_or_photos")).toBe("Heavy ink or photos");
    expect(reasonLabel("special_paper")).toBe("Special paper");
    expect(reasonLabel("file_needs_fixing")).toBe("File needs fixing");
    expect(reasonLabel("other")).toBe("Other");
    expect(reasonLabel(null)).toBeNull();
  });

  it("shows the product in its own unit, with no product name written in", () => {
    const row = readPriceChangesPage({ priceChanges: [base] }).priceChanges[0];
    expect(productLine(row.product)).toBe("A3, 4 pages");
    expect(productLine({ ...row.product!, code: "plans", unit: "sheet", unitCount: 1 })).toBe("Plans, 1 sheet");
    expect(productLine(null)).toBeNull();
  });

  it("works out the increase, and none when the time ran out before a price", () => {
    const [row] = readPriceChangesPage({ priceChanges: [base] }).priceChanges;
    expect(increaseMinor(row)).toBe(1401);
    expect(increaseMinor({ ...row, newPrintingMinor: null })).toBeNull();
  });

  it("opens the chat in the reader's tree", () => {
    const [row] = readPriceChangesPage({ priceChanges: [base] }).priceChanges;
    expect(chatHref("ops", row)).toBe("/ops/order-chats?order=order-1");
    expect(chatHref("admin", row)).toBe("/admin/order-chats?order=order-1");
  });

  it("does not repeat a row that slid onto the next page", () => {
    const [row] = readPriceChangesPage({ priceChanges: [base] }).priceChanges;
    const other = { ...row, orderId: "order-2" };
    expect(mergePriceChanges([row], [row, other]).map((r) => r.orderId)).toEqual(["order-1", "order-2"]);
  });

  it("reads every page in hundreds, and stops at the cap or a stuck offset", async () => {
    const asked: [number, number][] = [];
    const all = await readAllPriceChanges(async (offset, limit) => {
      asked.push([offset, limit]);
      return {
        priceChanges: [{ ...base, orderId: `o-${offset}` }],
        nextOffset: offset === 0 ? 100 : null,
      };
    });
    expect(asked).toEqual([[0, 100], [100, 100]]);
    expect(all).toMatchObject({ complete: true });
    expect(all.rows.map((r) => r.orderId)).toEqual(["o-0", "o-100"]);

    const capped = await readAllPriceChanges(
      async (offset) => ({ priceChanges: [{ ...base, orderId: `o-${offset}` }], nextOffset: offset + 100 }),
      250,
    );
    expect(capped.complete).toBe(false);
    expect(capped.rows).toHaveLength(3);

    const stuck = await readAllPriceChanges(async () => ({ priceChanges: [base], nextOffset: 0 }));
    expect(stuck).toMatchObject({ complete: true });
  });
});
