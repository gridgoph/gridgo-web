import { describe, expect, it } from "vitest";

import {
  ANSWER_ORDER,
  answerChip,
  answerKey,
  mergeFileReplacements,
  orderHref,
  productName,
  readAllFileReplacements,
  readFileReplacementsPage,
  unitCountLine,
} from "@/lib/express-file-replacements";

const base = {
  id: "exreplace_1",
  orderId: "order-1",
  orderNumber: "GG-1001",
  lineItemId: "line-1",
  at: "2026-12-10T02:00:00.000Z",
  product: { type: "documents", code: "documents", unit: "page", unitCount: 24 },
  oldUnitCount: 12,
  newUnitCount: 24,
  differencePaidMinor: 4300,
  shopAnswer: "accepted",
  answeredAt: "2026-12-10T02:00:40.000Z",
  answerBy: "2026-12-10T02:01:00.000Z",
};

describe("express file replacements", () => {
  it("reads the API page and drops rows without an id, order or time", () => {
    const page = readFileReplacementsPage({
      fileReplacements: [base, { ...base, id: undefined }, { ...base, at: null }, null],
      nextOffset: 50,
    });
    expect(page.fileReplacements).toHaveLength(1);
    expect(page.fileReplacements[0]).toMatchObject({
      id: "exreplace_1",
      oldUnitCount: 12,
      newUnitCount: 24,
      differencePaidMinor: 4300,
      successorOrderId: null,
      refundRequired: false,
    });
    expect(page.nextOffset).toBe(50);
    expect(readFileReplacementsPage({}).fileReplacements).toEqual([]);
  });

  it("keeps an unpaid re-send's new order and a paid refusal's refund", () => {
    const [resent, refused] = readFileReplacementsPage({
      fileReplacements: [
        { ...base, id: "r2", differencePaidMinor: 0, shopAnswer: "accepted", successorOrderId: "order-2" },
        { ...base, id: "r3", shopAnswer: "declined", refundRequired: true },
      ],
    }).fileReplacements;
    expect(resent).toMatchObject({ successorOrderId: "order-2", differencePaidMinor: 0 });
    expect(refused).toMatchObject({ refundRequired: true, shopAnswer: "declined" });
  });

  it("names each shop answer with an icon and a label, never colour alone", () => {
    expect(answerChip("accepted")).toMatchObject({ label: "Accepted", icon: "circle-check" });
    expect(answerChip("declined")).toMatchObject({ label: "Declined", icon: "circle-x" });
    expect(answerChip("timed_out")).toMatchObject({ label: "No answer", icon: "clock" });
    expect(answerChip("expired")).toMatchObject({ label: "No answer" });
    expect(answerChip("pending")).toMatchObject({ label: "Waiting for shop" });
    expect(answerChip("resent")).toMatchObject({ label: "Waiting for shop" });
    expect(answerChip("no_shop_price")).toMatchObject({ label: "No shop price", icon: "ban" });
    // An answer this page does not know yet still reads as words.
    expect(answerChip("something_new")).toMatchObject({ label: "Something new", icon: "circle-help" });
  });

  it("files answers that read the same under one filter option", () => {
    expect(answerKey("expired")).toBe("timed_out");
    expect(answerKey("resent")).toBe("pending");
    expect(answerKey("accepted")).toBe("accepted");
    expect(new Set(ANSWER_ORDER.map((a) => answerChip(a).label)).size).toBe(ANSWER_ORDER.length);
  });

  it("counts in the product's own unit, with no product name written in", () => {
    const [row] = readFileReplacementsPage({ fileReplacements: [base] }).fileReplacements;
    expect(unitCountLine(row.product, 24)).toBe("24 pages");
    expect(unitCountLine(row.product, 1)).toBe("1 page");
    expect(unitCountLine({ ...row.product!, code: "plans", unit: "sheet" }, 3)).toBe("3 sheets");
    expect(unitCountLine(row.product, null)).toBeNull();
    expect(productName(row.product)).toBe("Documents");
    expect(productName({ ...row.product!, code: "a3" })).toBe("A3");
    expect(productName(null)).toBeNull();
  });

  it("opens the order in the reader's tree", () => {
    expect(orderHref("ops", "order-1")).toBe("/ops/orders/order-1");
    expect(orderHref("admin", "order/2")).toBe("/admin/orders/order%2F2");
  });

  it("does not repeat a row that slid onto the next page", () => {
    const [row] = readFileReplacementsPage({ fileReplacements: [base] }).fileReplacements;
    const other = { ...row, id: "r2" };
    expect(mergeFileReplacements([row], [row, other]).map((r) => r.id)).toEqual(["exreplace_1", "r2"]);
  });

  it("reads every page in hundreds, and stops at the cap or a stuck offset", async () => {
    const asked: [number, number][] = [];
    const all = await readAllFileReplacements(async (offset, limit) => {
      asked.push([offset, limit]);
      return { fileReplacements: [{ ...base, id: `r-${offset}` }], nextOffset: offset === 0 ? 100 : null };
    });
    expect(asked).toEqual([[0, 100], [100, 100]]);
    expect(all).toMatchObject({ complete: true });

    const capped = await readAllFileReplacements(
      async (offset) => ({ fileReplacements: [{ ...base, id: `r-${offset}` }], nextOffset: offset + 100 }),
      250,
    );
    expect(capped.complete).toBe(false);
    expect(capped.rows).toHaveLength(3);

    const stuck = await readAllFileReplacements(async () => ({ fileReplacements: [base], nextOffset: 0 }));
    expect(stuck).toMatchObject({ complete: true });
  });
});
