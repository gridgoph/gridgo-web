import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import { doThisFirst, firstHeadline, todoOrder } from "@/app/supplier/_lib/today";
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
