import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { Order, PayoutMilestone } from "@/lib/api/types";
import {
  BOARD_LANES,
  STATE_HOME,
  boardColumns,
  boardHome,
  boardKeyInfo,
  boardTicket,
  type BoardLaneId,
} from "@/lib/shop-board";
import { actionsForJob } from "@/lib/supplier-actions";
import { escrowStages, legacyStages, released } from "@/test/payout-plans";

const NOW = new Date("2026-12-11T05:00:00.000Z");

function job(extra: Partial<Order> = {}): Order {
  return {
    id: "ord_1",
    supplierId: "shop_1",
    riderId: null,
    title: "Flyers, A5",
    state: "production",
    timeline: [],
    payoutHold: false,
    payoutMilestones: [],
    ...extra,
  } as unknown as Order;
}

function express(extra: Partial<Order> = {}, status = "sending"): Order {
  return job({
    orderType: "express",
    fulfillmentMode: "pickup",
    paymentClassification: "in_app",
    expressOrder: { status, acceptBy: null, printSettings: [] },
    ...extra,
  } as Partial<Order>);
}

const pending = (deadlineAt: string, assignedAt = "2026-12-11T04:30:00.000Z", workingMinutes = 60) => ({
  supplierId: "shop_1",
  assignedAt,
  deadlineAt,
  workingMinutes,
  status: "pending" as const,
});

const submitted = { at: "2026-12-11T04:00:00.000Z", by: "shop_1", supplierId: "shop_1", photoFileIds: ["file_a"] };

/** The states `presentOrderState` names, read from its source. */
function namedOrderStates(): string[] {
  const source = readFileSync(join(process.cwd(), "src/lib/order-state.ts"), "utf8");
  const start = source.indexOf("export function presentOrderState");
  const end = source.indexOf("export function presentTimelineActor");
  const body = source.slice(start, end);
  const cases = [...body.matchAll(/case "([a-z_]+)":/g)].map((match) => match[1]);
  const upfrontStart = source.indexOf("const UPFRONT_PAYMENT_STATES");
  const upfront = source.slice(upfrontStart, source.indexOf("};", upfrontStart));
  const keys = [...upfront.matchAll(/^\s+([a-z_]+): \{/gm)].map((match) => match[1]);
  return [...new Set([...cases, ...keys])];
}

const LANE_IDS = new Set<string>(BOARD_LANES.map((lane) => lane.id));

describe("every order state has exactly one home", () => {
  const states = namedOrderStates();

  it("reads the states from order-state.ts", () => {
    expect(states.length).toBeGreaterThan(20);
    expect(states).toContain("supplier_assigned");
    expect(states).toContain("payout_released");
  });

  it.each(states)("%s is in the state table", (state) => {
    const home = STATE_HOME[state];
    expect(home === "off" || LANE_IDS.has(home)).toBe(true);
  });

  it.each(states)("%s lands in one lane or off the board, on both payout plans", (state) => {
    for (const payoutMilestones of [escrowStages(), legacyStages()]) {
      const order = job({ state, payoutMilestones, payoutPlanVersion: payoutMilestones.length === 3 ? 2 : 1 });
      const home = boardHome(order, NOW);
      expect(home).toBe(STATE_HOME[state]);
      const columns = boardColumns([order], NOW);
      const placed = columns.filter((column) => column.tickets.length > 0);
      expect(placed.length).toBe(home === "off" ? 0 : 1);
      if (home !== "off") expect(placed[0].id).toBe(home);
    }
  });

  it("keeps a state it does not know off the board", () => {
    expect(boardHome(job({ state: "something_new" }), NOW)).toBe("off");
    expect(boardTicket(job({ state: "something_new" }), NOW)).toBeNull();
  });

  it("keeps a cancelled job off the board", () => {
    expect(boardHome(job({ state: "production", cancelledAt: "2026-12-11T04:00:00.000Z" }), NOW)).toBe("off");
  });

  it("names five lanes in order", () => {
    expect(BOARD_LANES.map((lane) => lane.name)).toEqual(["New", "Printing", "GRIDGO checks", "Ready", "Done"]);
  });
});

describe("New", () => {
  it("counts a Regular job's answer hour in minutes, and it is the shop's move", () => {
    const order = job({ state: "supplier_assigned", shopAcceptance: pending("2026-12-11T05:30:00.000Z") });
    const ticket = boardTicket(order, NOW);
    expect(ticket?.lane).toBe("new");
    expect(ticket?.yourMove).toBe(true);
    expect(ticket?.keyInfo).toEqual({
      kind: "answer_clock",
      deadlineAt: "2026-12-11T05:30:00.000Z",
      unit: "minutes",
      pausedWhileClosed: false,
    });
  });

  it("says the hour pauses when it reaches past closing", () => {
    const order = job({
      state: "supplier_assigned",
      shopAcceptance: pending("2026-12-12T01:30:00.000Z", "2026-12-11T04:30:00.000Z"),
    });
    expect(boardTicket(order, NOW)?.keyInfo).toMatchObject({ kind: "answer_clock", pausedWhileClosed: true });
  });

  it("shows no clock when GRIDGO sent no deadline", () => {
    const order = job({ state: "supplier_assigned" });
    expect(boardTicket(order, NOW)?.keyInfo).toEqual({ kind: "none" });
  });

  it("drops a job the shop let go, or whose time ran out", () => {
    for (const status of ["declined", "timed_out", "cancelled"] as const) {
      const order = job({
        state: "supplier_assigned",
        shopAcceptance: { ...pending("2026-12-11T05:30:00.000Z"), status },
      });
      expect(boardHome(order, NOW)).toBe("off");
    }
    const expired = job({ state: "supplier_assigned", shopAcceptance: pending("2026-12-11T04:59:00.000Z") });
    expect(boardHome(expired, NOW)).toBe("off");
  });

  it("drops a job GRIDGO moved to another shop", () => {
    for (const status of ["awaiting_client", "ops_review", "refund_requested", "refunded"]) {
      const order = job({
        state: "supplier_assigned",
        shopRecovery: { id: "rec_1", status } as Order["shopRecovery"],
      });
      expect(boardHome(order, NOW)).toBe("off");
    }
  });

  it("keeps a moved-in job waiting on the client's payment, with nothing for the shop to do", () => {
    const order = job({
      state: "supplier_assigned",
      shopRecovery: { id: "rec_1", status: "awaiting_payment" } as Order["shopRecovery"],
    });
    const ticket = boardTicket(order, NOW);
    expect(ticket?.lane).toBe("new");
    expect(ticket?.yourMove).toBe(false);
    expect(ticket?.keyInfo).toEqual({ kind: "waiting", text: "Starts after the client pays" });
  });
});

describe("Printing", () => {
  it("shows the ready-by time", () => {
    const order = job({ state: "payment_authorized", readyBy: "2026-12-12T02:00:00.000Z" });
    const ticket = boardTicket(order, NOW);
    expect(ticket?.lane).toBe("printing");
    expect(ticket?.keyInfo).toEqual({ kind: "ready_by", readyBy: "2026-12-12T02:00:00.000Z" });
    expect(ticket?.yourMove).toBe(true);
  });

  it("reads a missing ready-by as not known", () => {
    expect(boardKeyInfo(job({ state: "production" }), "printing", NOW)).toEqual({ kind: "ready_by", readyBy: null });
  });

  it("says who the shop waits on while payment is still coming", () => {
    const awaiting = boardTicket(job({ state: "awaiting_downpayment" }), NOW);
    expect(awaiting?.lane).toBe("printing");
    expect(awaiting?.yourMove).toBe(false);
    expect(awaiting?.keyInfo).toEqual({ kind: "waiting", text: "Waiting for the client's payment" });
    expect(boardTicket(job({ state: "downpayment_review" }), NOW)?.keyInfo).toEqual({
      kind: "waiting",
      text: "GRIDGO is confirming the payment",
    });
  });

  it("keeps a job the shop quoted, waiting at checkout, on the board", () => {
    const order = job({
      state: "awaiting_checkout",
      shopAcceptance: { ...pending("2026-12-11T05:30:00.000Z"), status: "accepted" },
    });
    const ticket = boardTicket(order, NOW);
    expect(ticket?.lane).toBe("printing");
    expect(ticket?.yourMove).toBe(false);
    expect(ticket?.keyInfo).toEqual({ kind: "waiting", text: "Waiting for the client's payment" });
  });

  it("asks for the start-of-production proof on the escrow plan", () => {
    const order = job({ state: "production", payoutPlanVersion: 2, payoutMilestones: escrowStages() });
    expect(boardTicket(order, NOW)).toMatchObject({ lane: "printing", yourMove: true });
  });

  it("asks for the printing proof on the legacy plan", () => {
    const order = job({ state: "production", payoutPlanVersion: 1, payoutMilestones: legacyStages() });
    expect(boardTicket(order, NOW)).toMatchObject({ lane: "printing", yourMove: true });
  });

  it("never counts a claim hold's blocked step as the shop's move", () => {
    const stages: PayoutMilestone[] = escrowStages({ production_started: released("file_start") });
    const order = job({ state: "production", payoutPlanVersion: 2, payoutMilestones: stages, payoutHold: true });
    const actions = actionsForJob(order, NOW);
    expect(actions.some((action) => action.blockedReason)).toBe(true);
    expect(boardTicket(order, NOW)).toMatchObject({ lane: "printing", yourMove: false });
  });

  it("keeps the legacy packing step in Printing", () => {
    const order = job({ state: "supplier_self_qc", handoverFlow: "legacy" });
    expect(boardHome(order, NOW)).toBe("printing");
  });
});

describe("GRIDGO checks (rider-packs handover)", () => {
  it("is still Printing while the shop owes the finished photos", () => {
    const order = job({ state: "production", handoverFlow: "rider_packs", shopHandover: {} });
    expect(boardTicket(order, NOW)).toMatchObject({ lane: "printing", yourMove: true });
  });

  it("holds the job while GRIDGO reviews the photos", () => {
    const order = job({
      state: "supplier_self_qc",
      handoverFlow: "rider_packs",
      shopHandover: { finished: submitted, review: null },
    } as Partial<Order>);
    const ticket = boardTicket(order, NOW);
    expect(ticket?.lane).toBe("checks");
    expect(ticket?.yourMove).toBe(false);
    expect(ticket?.keyInfo).toEqual({ kind: "waiting", text: "GRIDGO is checking your photos" });
  });

  it("holds a job GRIDGO moved on itself", () => {
    const order = job({ state: "supplier_self_qc", handoverFlow: "rider_packs", shopHandover: {} });
    expect(boardTicket(order, NOW)).toMatchObject({
      lane: "checks",
      yourMove: false,
      keyInfo: { kind: "waiting", text: "GRIDGO takes the next step" },
    });
  });

  it("keeps an approved job in GRIDGO checks, the shop's move to mark it ready (QA X3)", () => {
    const order = job({
      state: "supplier_self_qc",
      handoverFlow: "rider_packs",
      shopHandover: {
        finished: submitted,
        review: { at: "2026-12-11T04:30:00.000Z", by: "ops_1", decision: "approved", note: "" },
      },
    } as Partial<Order>);
    expect(boardTicket(order, NOW)).toMatchObject({
      lane: "checks",
      yourMove: true,
      keyInfo: { kind: "waiting", text: "GRIDGO approved your photos" },
    });
  });
});

describe("Ready and Done", () => {
  it("waits for a rider, then the rider", () => {
    expect(boardTicket(job({ state: "ready_for_dispatch" }), NOW)).toMatchObject({
      lane: "ready",
      yourMove: false,
      keyInfo: { kind: "waiting", text: "Waiting for a rider" },
    });
    expect(boardTicket(job({ state: "rider_assigned" }), NOW)?.keyInfo).toEqual({
      kind: "waiting",
      text: "Rider on the way",
    });
    expect(
      boardTicket(job({ state: "rider_assigned", pickupChecklist: { status: "failed_escalated" } } as Partial<Order>), NOW)
        ?.keyInfo,
    ).toEqual({ kind: "waiting", text: "Pickup blocked" });
  });

  it("says how a finished job left", () => {
    const text = (state: string) => boardKeyInfo(job({ state }), "done", NOW);
    expect(text("picked_up")).toEqual({ kind: "done", text: "With the rider" });
    expect(text("delivered")).toEqual({ kind: "done", text: "Delivered" });
    expect(text("completed")).toEqual({ kind: "done", text: "Completed" });
    expect(text("payout_released")).toEqual({ kind: "done", text: "Paid" });
    expect(text("awaiting_collection")).toEqual({ kind: "done", text: "At the GRIDGO Office" });
  });
});

describe("Express", () => {
  const cases: [string, string, Partial<Order>, BoardLaneId | "off"][] = [
    ["sending", "supplier_assigned", { shopAcceptance: pending("2026-12-11T05:01:00.000Z", "2026-12-11T04:56:00.000Z", 5) }, "new"],
    ["accepted", "payment_authorized", {}, "printing"],
    ["accepted", "awaiting_initial_payment", { shopAcceptance: { ...pending("2026-12-11T05:01:00.000Z"), status: "accepted" } }, "printing"],
    ["printing", "production", {}, "printing"],
    ["ready", "ready_for_dispatch", {}, "ready"],
    ["picked_up", "ready_for_dispatch", {}, "done"],
    ["delivered", "delivered", {}, "done"],
    ["cancelled", "cancelled", {}, "off"],
    ["moved", "cancelled", {}, "off"],
  ];

  it.each(cases)("Express %s (%s) is %s", (status, state, extra, lane) => {
    expect(boardHome(express({ state, ...extra }, status), NOW)).toBe(lane);
  });

  it("counts an offer in seconds", () => {
    const order = express({
      state: "supplier_assigned",
      shopAcceptance: pending("2026-12-11T05:01:00.000Z", "2026-12-11T04:56:00.000Z", 5),
    });
    const ticket = boardTicket(order, NOW);
    expect(ticket).toMatchObject({ lane: "new", express: true, yourMove: true });
    expect(ticket?.keyInfo).toEqual({
      kind: "answer_clock",
      deadlineAt: "2026-12-11T05:01:00.000Z",
      unit: "seconds",
      pausedWhileClosed: false,
    });
  });

  it("drops an offer that timed out or was declined", () => {
    for (const status of ["declined", "timed_out"] as const) {
      const order = express({
        state: "supplier_assigned",
        shopAcceptance: { ...pending("2026-12-11T05:01:00.000Z"), status },
      });
      expect(boardHome(order, NOW)).toBe("off");
    }
  });

  it("waits for the client's code at the counter on a pickup", () => {
    expect(boardTicket(express({ state: "ready_for_dispatch" }, "ready"), NOW)?.keyInfo).toEqual({
      kind: "counter_code",
    });
  });

  it("waits for a rider on a delivery", () => {
    const order = express({ state: "ready_for_dispatch", fulfillmentMode: "delivery" }, "ready");
    expect(boardTicket(order, NOW)?.keyInfo).toEqual({ kind: "waiting", text: "Waiting for a rider" });
  });

  it("says the client picked it up", () => {
    const order = express({ state: "ready_for_dispatch" }, "picked_up");
    expect(boardTicket(order, NOW)?.keyInfo).toEqual({ kind: "done", text: "Picked up by the client" });
  });

  it("never stops at GRIDGO checks without a photo review", () => {
    for (const state of Object.keys(STATE_HOME)) {
      expect(boardHome(express({ state }, "printing"), NOW)).not.toBe("checks");
    }
  });
});

describe("board columns", () => {
  it("puts the least time left first in New, and the earliest ready-by first elsewhere", () => {
    const late = job({ id: "late", state: "supplier_assigned", shopAcceptance: pending("2026-12-11T05:50:00.000Z") });
    const soon = job({ id: "soon", state: "supplier_assigned", shopAcceptance: pending("2026-12-11T05:10:00.000Z") });
    const unknown = job({ id: "unknown", state: "production" });
    const tomorrow = job({ id: "tomorrow", state: "production", readyBy: "2026-12-12T02:00:00.000Z" });
    const today = job({ id: "today", state: "production", readyBy: "2026-12-11T08:00:00.000Z" });
    const columns = boardColumns([late, unknown, soon, tomorrow, today], NOW);
    const ids = (lane: BoardLaneId) =>
      columns.find((column) => column.id === lane)?.tickets.map((ticket) => ticket.order.id);
    expect(ids("new")).toEqual(["soon", "late"]);
    expect(ids("printing")).toEqual(["today", "tomorrow", "unknown"]);
    expect(ids("checks")).toEqual([]);
  });

  it("puts a New job without a running clock after every clock, whatever its ready-by", () => {
    const waiting = job({
      id: "waiting",
      state: "supplier_assigned",
      readyBy: "2026-12-11T05:05:00.000Z",
      shopRecovery: { id: "rec_1", status: "awaiting_payment" } as Order["shopRecovery"],
    });
    const noClock = job({ id: "no-clock", state: "supplier_assigned", readyBy: "2026-12-11T05:06:00.000Z" });
    const offer = job({ id: "offer", state: "supplier_assigned", shopAcceptance: pending("2026-12-11T05:50:00.000Z") });
    const column = boardColumns([waiting, noClock, offer], NOW).find((c) => c.id === "new");
    expect(column?.tickets.map((ticket) => ticket.order.id)).toEqual(["offer", "waiting", "no-clock"]);
  });

  it("returns all five lanes, empty ones included", () => {
    expect(boardColumns([], NOW).map((column) => [column.id, column.tickets.length])).toEqual([
      ["new", 0],
      ["printing", 0],
      ["checks", 0],
      ["ready", 0],
      ["done", 0],
    ]);
  });
});
