import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import { clientComing, doThisFirst, firstHeadline, todoCount, todoOrder } from "@/app/supplier/_lib/today";
import { boardSummary } from "@/lib/shop-board-ticket";
import { boardColumns } from "@/lib/shop-board";
import { boardFixtures } from "@/test/board-fixtures";

const NOW = new Date("2026-12-11T05:00:00.000Z");
const MINUTE = 60_000;

function at(offsetMs: number): string {
  return new Date(NOW.getTime() + offsetMs).toISOString();
}

function base(over: Partial<Order> & Pick<Order, "id" | "state">): Order {
  return {
    clientId: "client_1",
    supplierId: "shop_1",
    riderId: null,
    deadline: null,
    address: "Sample address",
    timeline: [],
    payoutHold: false,
    payoutMilestones: [],
    createdAt: at(-60 * MINUTE),
    updatedAt: at(-30 * MINUTE),
    title: "Job",
    ...over,
  } as Order;
}

function regularOffer(id: string, answerInMs: number): Order {
  return base({
    id,
    state: "supplier_assigned",
    shopAcceptance: {
      supplierId: "shop_1",
      assignedAt: at(answerInMs - 60 * MINUTE),
      deadlineAt: at(answerInMs),
      workingMinutes: 60,
      status: "pending",
    },
  });
}

function expressOffer(id: string, answerInMs: number): Order {
  return base({
    id,
    state: "supplier_assigned",
    orderType: "express",
    fulfillmentMode: "pickup",
    expressOrder: { status: "sending", acceptBy: at(answerInMs), printSettings: [] },
    shopAcceptance: {
      supplierId: "shop_1",
      assignedAt: at(answerInMs - MINUTE),
      deadlineAt: at(answerInMs),
      workingMinutes: 1,
      windowSeconds: 60,
      status: "pending",
    },
  } as Partial<Order> & Pick<Order, "id" | "state">);
}

const ids = (orders: Order[]) => todoOrder(boardColumns(orders, NOW)).map((t) => t.order.id);

describe("Do this first: the ordering rule", () => {
  it("puts an Express job first even when a Regular job has less time left", () => {
    const order = ids([regularOffer("regular_soon", 2 * MINUTE), expressOffer("express_later", 50_000)]);
    expect(order[0]).toBe("express_later");
  });

  it("orders Express offers by the least time left", () => {
    expect(ids([expressOffer("late", 55_000), expressOffer("soon", 20_000)])).toEqual(["soon", "late"]);
  });

  it("then orders the rest by the least time left, ready-by for work already accepted", () => {
    const order = ids([
      regularOffer("answer_in_40", 40 * MINUTE),
      base({ id: "ready_in_10", state: "production", readyBy: at(10 * MINUTE) }),
      regularOffer("answer_in_5", 5 * MINUTE),
    ]);
    expect(order.slice(0, 3)).toEqual(["answer_in_5", "ready_in_10", "answer_in_40"]);
  });

  it("leaves out jobs that are not the shop's move and every Done job", () => {
    const first = ids([
      base({ id: "with_rider", state: "rider_assigned" }),
      base({ id: "done", state: "completed" }),
    ]);
    expect(first).toEqual([]);
    expect(doThisFirst(boardColumns([base({ id: "done", state: "completed" })], NOW))).toBeNull();
  });

  it("picks the Express offer on the mixed board fixture", () => {
    const now = new Date();
    const first = doThisFirst(boardColumns(boardFixtures(now), now));
    expect(first?.order.id).toBe("ord_e1a2b3c4d5e6");
    expect(first && firstHeadline(first, now)).toBe("New job: Document printing, A4");
  });
});

/** A ready Express pickup at the counter; `onMyWay` once the client has set off. */
function readyPickup(id: string, onMyWay: boolean): Order {
  return base({
    id,
    state: "ready_for_dispatch",
    orderType: "express",
    fulfillmentMode: "pickup",
    readyBy: at(-5 * MINUTE),
    readyAt: at(-10 * MINUTE),
    expressOrder: {
      status: "ready",
      acceptBy: null,
      printSettings: [],
      pickupHandover: "on_my_way_pin",
      onMyWay: onMyWay ? { at: at(-2 * MINUTE), updatedAt: at(-2 * MINUTE), clientLabel: "Ana R." } : null,
    },
  } as Partial<Order> & Pick<Order, "id" | "state">);
}

describe("Do this first: the client on the way to the counter (QA W1)", () => {
  it("leads with the hand-over once the client says they are on the way, ahead of a Regular offer", () => {
    const columns = boardColumns([regularOffer("regular", 5 * MINUTE), readyPickup("coming", true)], NOW);
    const first = doThisFirst(columns);
    expect(first?.order.id).toBe("coming");
    expect(first && firstHeadline(first, NOW)).toBe("The client is coming: Job");
  });

  it("puts an Express offer before the client at the counter", () => {
    expect(ids([readyPickup("coming", true), expressOffer("offer", 30_000)])).toEqual(["offer", "coming"]);
  });

  it("leaves a ready pickup off Today until the client sets off", () => {
    expect(ids([readyPickup("waiting", false)])).toEqual([]);
    const ticket = boardColumns([readyPickup("waiting", false)], NOW)
      .flatMap((column) => column.tickets)
      .find((t) => t.order.id === "waiting")!;
    expect(clientComing(ticket)).toBe(false);
  });

  it("counts the client on the way in Today's things to do, once", () => {
    const columns = boardColumns([regularOffer("regular", 5 * MINUTE), readyPickup("coming", true)], NOW);
    const { needYou } = boardSummary(columns, NOW);
    expect(todoCount(columns, needYou)).toBe(needYou + 1);
    expect(todoOrder(columns)).toHaveLength(todoCount(columns, needYou));
  });

  it("never counts a picked-up order, even with the on-the-way record left on it", () => {
    const gone = readyPickup("gone", true);
    (gone.expressOrder as Record<string, unknown>).status = "picked_up";
    expect(ids([gone])).toEqual([]);
  });
});
