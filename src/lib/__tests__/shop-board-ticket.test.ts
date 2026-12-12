import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import { boardSearchHref, shellNavPath } from "@/lib/board-search";
import { boardColumns } from "@/lib/shop-board";
import {
  boardSummary,
  filterColumns,
  keyInfoLine,
  ticketEarningsMinor,
  ticketMatches,
  ticketName,
  ticketNextStep,
  ticketQuantity,
  ticketWhen,
} from "@/lib/shop-board-ticket";
import type { BoardTicket } from "@/lib/shop-board";
import { BOARD_FIXTURE_LANES, boardFixtures } from "@/test/board-fixtures";

// Local noon, so "today" and "tomorrow" do not depend on the test machine's zone.
const NOW = new Date(2026, 11, 11, 12, 0, 0);

function job(extra: Partial<Order> = {}): Order {
  return {
    id: "ord_3ff0128e105a",
    supplierId: "shop_1",
    riderId: null,
    title: "Flyers, A5",
    state: "production",
    timeline: [],
    ...extra,
  } as unknown as Order;
}

function byId(id: string): Order {
  const found = boardFixtures(NOW).find((order) => order.id === id);
  if (!found) throw new Error(id);
  return found;
}

describe("ticketQuantity", () => {
  it("counts Express in printed pages", () => {
    expect(ticketQuantity(byId("ord_e1a2b3c4d5e6"))).toEqual({
      count: "25",
      unit: "pages",
    });
  });

  it("reads a Regular job's quantity in the catalog unit's words", () => {
    expect(ticketQuantity(job({ quantity: 1000, unit: "pack100" }))).toEqual({
      count: "1,000",
      unit: "packs of 100",
    });
    expect(ticketQuantity(job({ quantity: 1, unit: "piece" }))).toEqual({
      count: "1",
      unit: "piece",
    });
  });

  it("reads the same words for Staff and Managers, whose order has no unit, from its print line (QA W4)", () => {
    const line = { id: "li_1", itemName: "Flyers, A5", quantity: 2, measurement: null };
    const owner = job({
      quantity: 2,
      unit: "pack100",
      productionItems: [{ ...line, pricingUnit: "per_package", packageQty: 100 }],
    } as Partial<Order>);
    const staff = job({
      quantity: 2,
      productionItems: [{ ...line, pricingUnit: "per_package", packageQty: 100 }],
    } as Partial<Order>);
    expect(ticketQuantity(owner)).toEqual({ count: "2", unit: "packs of 100" });
    expect(ticketQuantity(staff)).toEqual(ticketQuantity(owner));
    expect(
      ticketQuantity(
        job({ quantity: 3, productionItems: [{ ...line, pricingUnit: "per_unit" }] } as Partial<Order>),
      ),
    ).toEqual({ count: "3", unit: "pieces" });
  });

  it("shows no quantity the API did not send", () => {
    expect(ticketQuantity(job({ quantity: null }))).toBeNull();
    expect(ticketQuantity(job({ quantity: 0 }))).toBeNull();
    expect(
      ticketQuantity(
        job({
          orderType: "express",
          expressOrder: { status: "sending", printSettings: [] },
        } as Partial<Order>),
      ),
    ).toBeNull();
  });
});

describe("ticketName", () => {
  it("uses the job's title", () => {
    expect(ticketName(job())).toBe("Flyers, A5");
  });
});

describe("ticketWhen", () => {
  it("says today and tomorrow in words", () => {
    expect(ticketWhen(new Date(2026, 11, 11, 14, 0).toISOString(), NOW)).toMatch(
      /^Today, 2:00\sPM$/i,
    );
    expect(ticketWhen(new Date(2026, 11, 12, 10, 0).toISOString(), NOW)).toMatch(
      /^Tomorrow, 10:00\sAM$/i,
    );
    expect(ticketWhen(new Date(2026, 11, 16, 15, 0).toISOString(), NOW)).toMatch(
      /^Wed.*(16.*Dec|Dec.*16).*3:00\sPM$/i,
    );
  });

  it("is null for a date it cannot read", () => {
    expect(ticketWhen("not a date", NOW)).toBeNull();
  });
});

describe("keyInfoLine", () => {
  it("words every key info but the ticking clock", () => {
    expect(
      keyInfoLine(
        { kind: "ready_by", readyBy: new Date(2026, 11, 11, 17, 0).toISOString() },
        NOW,
      ),
    ).toMatch(/^Ready by Today, 5:00\sPM$/i);
    expect(keyInfoLine({ kind: "ready_by", readyBy: null }, NOW)).toBeNull();
    expect(keyInfoLine({ kind: "waiting", text: "Waiting for a rider" }, NOW)).toBe(
      "Waiting for a rider",
    );
    expect(keyInfoLine({ kind: "done", text: "Completed" }, NOW)).toBe("Completed");
    expect(keyInfoLine({ kind: "counter_code" }, NOW)).toBe(
      "The client comes with a code",
    );
    expect(keyInfoLine({ kind: "none" }, NOW)).toBeNull();
    expect(
      keyInfoLine(
        {
          kind: "answer_clock",
          deadlineAt: NOW.toISOString(),
          unit: "seconds",
          pausedWhileClosed: false,
        },
        NOW,
      ),
    ).toBeNull();
  });
});

describe("ticketEarningsMinor", () => {
  it("reads the shop's price, and nothing when it was stripped", () => {
    expect(ticketEarningsMinor(job({ supplierPriceMinor: 7500 }))).toBe(7500);
    expect(
      ticketEarningsMinor(job({ supplierSubtotalMinor: 9000, supplierPriceMinor: 7500 })),
    ).toBe(9000);
    expect(ticketEarningsMinor(job())).toBeNull();
  });
});

describe("ticketMatches", () => {
  const order = job({ size: "A5", material: "Gloss 130 gsm" });

  it("keeps everything for an empty search", () => {
    expect(ticketMatches(order, "   ")).toBe(true);
  });

  it("finds title, specs and every word typed", () => {
    expect(ticketMatches(order, "flyers")).toBe(true);
    expect(ticketMatches(order, "FLYERS gloss")).toBe(true);
    expect(ticketMatches(order, "flyers tarpaulin")).toBe(false);
  });

  it("finds the reference as it is read out, with or without dashes", () => {
    expect(ticketMatches(order, "3FF0-128E-105A")).toBe(true);
    expect(ticketMatches(order, "3ff0128e")).toBe(true);
    expect(ticketMatches(order, "ord_3ff0128e105a")).toBe(true);
  });

  it("finds the label words", () => {
    expect(ticketMatches(byId("ord_e1a2b3c4d5e6"), "express")).toBe(true);
    expect(ticketMatches(byId("ord_d2b9f6e0a347"), "cash on counter")).toBe(true);
    expect(ticketMatches(byId("ord_91d0c3e7b544"), "big order")).toBe(true);
    expect(ticketMatches(byId("ord_7c41a90b22d8"), "regular")).toBe(true);
    expect(ticketMatches(byId("ord_7c41a90b22d8"), "express")).toBe(false);
  });

  it("finds an accept-first offer by its 'not chosen' label (review N-b)", () => {
    const offer = job({
      orderType: "express",
      state: "supplier_assigned",
      expressOrder: { acceptFlow: 2 } as Order["expressOrder"],
    });
    expect(ticketMatches(offer, "not paid")).toBe(true);
    expect(ticketMatches(offer, "payment not chosen")).toBe(true);
    expect(ticketMatches(job(), "not paid")).toBe(false);
  });
});

describe("the mixed board", () => {
  const columns = boardColumns(boardFixtures(NOW), NOW);

  it("sorts every fixture into its lane and leaves the cancelled job off", () => {
    const ids = Object.fromEntries(
      columns.map((column) => [
        column.id,
        column.tickets.map((ticket) => ticket.order.id).sort(),
      ]),
    );
    for (const [lane, expected] of Object.entries(BOARD_FIXTURE_LANES)) {
      expect(ids[lane]).toEqual([...expected].sort());
    }
  });

  it("counts need you, due today and on the board over every ticket", () => {
    expect(boardSummary(columns, NOW)).toEqual({
      needYou: 6,
      dueToday: 4,
      onTheBoard: 9,
    });
  });

  it("filters each lane for a search and keeps all five lanes", () => {
    const shown = filterColumns(columns, "document printing");
    expect(shown.map((column) => column.id)).toEqual([
      "new",
      "printing",
      "checks",
      "ready",
      "done",
    ]);
    expect(shown.map((column) => column.tickets.length)).toEqual([2, 0, 0, 1, 1]);
    expect(filterColumns(columns, "")).toEqual(columns);
  });
});

describe("boardSearchHref", () => {
  it("keeps the view and drops an empty search", () => {
    expect(boardSearchHref("view=table", "flyers")).toBe(
      "/supplier/board?view=table&q=flyers",
    );
    expect(boardSearchHref("view=table&q=flyers", "  ")).toBe(
      "/supplier/board?view=table",
    );
    expect(boardSearchHref("", "")).toBe("/supplier/board");
  });
});

describe("ticketNextStep", () => {
  const ticket = (order: Order, lane: BoardTicket["lane"]): BoardTicket => ({
    order,
    lane,
    express: order.orderType === "express",
    keyInfo: { kind: "none" },
    yourMove: true,
  });
  const express = (extra: Partial<Order>) =>
    job({
      orderType: "express",
      fulfillmentMode: "pickup",
      expressOrder: {
        printSettings: [
          { fileId: "f", pages: { printed: 3, total: 3 }, copies: 1, paper: "a4", colour: "bw", sides: "one" },
        ],
      },
      ...extra,
    });

  it("names the Express card's own step, the one the drawer offers", () => {
    // Accepted and paid: the drawer's only step is It's ready, never Start production.
    expect(ticketNextStep(ticket(express({ state: "payment_authorized" }), "printing"), NOW)).toBe(
      "It's ready",
    );
    expect(ticketNextStep(ticket(express({ state: "ready_for_dispatch" }), "ready"), NOW)).toBe(
      "Type code",
    );
  });

  it("keeps the regular step while the API still gates Express like a regular job", () => {
    expect(
      ticketNextStep(ticket(express({ state: "production" }), "printing"), NOW),
    ).not.toBe("It's ready");
  });

  it("names the regular step on a Regular job", () => {
    expect(ticketNextStep(ticket(job({ state: "payment_authorized" }), "printing"), NOW)).toBe(
      "Start production",
    );
  });
});

describe("shellNavPath (pre-release QA N4)", () => {
  it("keeps a job page opened from the Board under the Board", () => {
    expect(shellNavPath("/supplier/jobs/ord_1", "?from=board")).toBe("/supplier/board");
    expect(shellNavPath("/supplier/jobs/ord_1", "")).toBe("/supplier/jobs/ord_1");
    expect(shellNavPath("/supplier/jobs/ord_1", "?from=today")).toBe("/supplier/jobs/ord_1");
    // Only the job page itself: its files page and every other page read their own path.
    expect(shellNavPath("/supplier/jobs/ord_1/files", "?from=board")).toBe(
      "/supplier/jobs/ord_1/files",
    );
    expect(shellNavPath("/supplier/jobs", "?from=board")).toBe("/supplier/jobs");
    expect(shellNavPath("/ops/orders/ord_1", "?from=board")).toBe("/ops/orders/ord_1");
  });
});
