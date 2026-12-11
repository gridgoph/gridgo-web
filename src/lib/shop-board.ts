/**
 * The shop's board: every job in one of five lanes, or off the board.
 *
 * New → Printing → GRIDGO checks → Ready → Done, as the "GRIDGO for shops"
 * prototype draws it (gridgo-web shop redesign, plan PR 5). This module only
 * sorts jobs into lanes and says what the small ticket shows; it draws
 * nothing and calls nothing.
 *
 * The lanes follow what each order actually is (default D2-A):
 *
 * - `order.state` decides first, through `STATE_HOME`. A state this portal
 *   does not know stays off the board rather than in a guessed lane; the
 *   All jobs table still lists it.
 * - GRIDGO checks holds only a job whose finished photos GRIDGO is reviewing,
 *   or that GRIDGO moved on itself (`shopFinishedStep`, rider-packs handover).
 *   An approved review stays there, the shop's move to mark it ready: a job
 *   never moves back to Printing once its finished photos were sent.
 *   Express jobs go from accepted straight to ready, so they never stop here
 *   unless the API itself says their photos are under review.
 * - A job the shop let go, whose answer time ran out, or that GRIDGO moved to
 *   another shop leaves the board. So does a cancelled one.
 * - An Express pickup the client has collected is Done even while the
 *   order's state has not moved yet (`expressOrder.status: picked_up`).
 *
 * "Your move" is `needsSupplierAction`, never a lane: a step that is shown
 * but blocked (a claim hold's `blockedReason`) is someone else's move.
 *
 * Pure functions: no React, no fetch.
 */

import type { Order } from "@/lib/api/types";
import { acceptWindow } from "@/lib/supplier-accept-window";
import { needsSupplierAction, shopLetJobGo } from "@/lib/supplier-actions";
import { shopRelease } from "@/lib/supplier-recovery";
import { shopFinishedStep } from "@/lib/shop-handover";
import { expressView, isExpressDocumentOrder } from "@/lib/express-shop";

export type BoardLaneId = "new" | "printing" | "checks" | "ready" | "done";

export type BoardLane = {
  id: BoardLaneId;
  name: string;
  /** The short line under the lane's name. */
  sub: string;
};

/** The five lanes, left to right. */
export const BOARD_LANES: readonly BoardLane[] = [
  { id: "new", name: "New", sub: "Accept or answer" },
  { id: "printing", name: "Printing", sub: "Make it" },
  { id: "checks", name: "GRIDGO checks", sub: "GRIDGO checks your photos" },
  { id: "ready", name: "Ready", sub: "Hand it over" },
  { id: "done", name: "Done", sub: "Handed over" },
];

/** Where a job sits: a lane, or off the board. */
export type BoardHome = BoardLaneId | "off";

/**
 * Every order state, by where its job sits before anything else about the
 * order is read. A state missing here is off the board.
 */
export const STATE_HOME: Readonly<Record<string, BoardHome>> = {
  // Before any shop has the job: not the shop's yet.
  draft: "off",
  submitted: "off",
  needs_qa: "off",
  client_correction: "off",
  proof_approval: "off",
  approved_for_matching: "off",
  // Offered to this shop: accept or answer.
  supplier_assigned: "new",
  // Accepted. The shop waits on the client's payment, then prints. A shop
  // that quoted its final price rests at `awaiting_checkout`, where it can
  // still re-quote or cancel.
  supplier_accepted: "printing",
  awaiting_checkout: "printing",
  awaiting_initial_payment: "printing",
  awaiting_downpayment: "printing",
  initial_payment_review: "printing",
  downpayment_review: "printing",
  payment_authorized: "printing",
  production: "printing",
  // Packing on a legacy handover; GRIDGO's review on a rider-packs one (below).
  supplier_self_qc: "printing",
  // Finished, waiting for the rider or the client.
  ready_for_dispatch: "ready",
  rider_assigned: "ready",
  // Out of the shop's hands.
  picked_up: "done",
  out_for_delivery: "done",
  awaiting_collection: "done",
  delivered: "done",
  issue_window_open: "done",
  completed: "done",
  payout_released: "done",
  cancelled: "off",
};

/** What the small ticket shows under the job's name. */
export type BoardKeyInfo =
  /** New: the time to answer. Express counts seconds; a Regular job minutes. */
  | {
      kind: "answer_clock";
      deadlineAt: string;
      unit: "seconds" | "minutes";
      /** The hour pauses while the shop is closed: show the time, not a countdown. */
      pausedWhileClosed: boolean;
    }
  /** Printing: when the shop said it would be ready. Null when GRIDGO did not say. */
  | { kind: "ready_by"; readyBy: string | null }
  /** Express pickup, ready: the client comes with their code. */
  | { kind: "counter_code" }
  /** Someone else is moving the job: the client, GRIDGO, or the rider. */
  | { kind: "waiting"; text: string }
  /** Done: how it left the shop. */
  | { kind: "done"; text: string }
  /** Nothing known to show. */
  | { kind: "none" };

export type BoardTicket = {
  order: Order;
  lane: BoardLaneId;
  express: boolean;
  keyInfo: BoardKeyInfo;
  /** The shop has a step it can take now. Never true for a blocked step. */
  yourMove: boolean;
};

/** What the shop waits on while the client pays; the drawer's Express chip says the same. */
export const PAYMENT_WAIT: Readonly<Record<string, string>> = {
  supplier_accepted: "Waiting for the client's payment",
  awaiting_checkout: "Waiting for the client's payment",
  awaiting_initial_payment: "Waiting for the client's payment",
  awaiting_downpayment: "Waiting for the client's payment",
  initial_payment_review: "GRIDGO is confirming the payment",
  downpayment_review: "GRIDGO is confirming the payment",
};

/** The job's lane, or `off` when the board does not show it. */
export function boardHome(order: Order, now: Date = new Date()): BoardHome {
  const home = STATE_HOME[order.state] ?? "off";
  if (home === "off") return "off";
  if (order.cancelledAt) return "off";

  // Gone from this shop: let go, out of time, or moved by GRIDGO. A shop
  // waiting on a moved job's payment still has it coming.
  if (shopLetJobGo(order)) return "off";
  if (acceptWindow(order, now).kind === "expired") return "off";
  const release = shopRelease(order);
  if (release && order.shopRecovery?.status !== "awaiting_payment") return "off";

  const express = expressView(order);
  if (express?.status === "moved" || express?.status === "cancelled") return "off";
  if (express?.pickedUp) return "done";

  if (order.state === "supplier_self_qc") {
    const stage = shopFinishedStep(order)?.stage;
    if (stage === "in_review" || stage === "with_gridgo" || stage === "approved") return "checks";
  }
  return home;
}

/** What the ticket shows, for a job already known to be in `lane`. */
export function boardKeyInfo(order: Order, lane: BoardLaneId, now: Date = new Date()): BoardKeyInfo {
  switch (lane) {
    case "new":
      return newKeyInfo(order, now);
    case "printing": {
      const wait = PAYMENT_WAIT[order.state];
      if (wait) return { kind: "waiting", text: wait };
      return { kind: "ready_by", readyBy: order.readyBy ?? null };
    }
    case "checks": {
      const stage = shopFinishedStep(order)?.stage;
      if (stage === "in_review") return { kind: "waiting", text: "GRIDGO is checking your photos" };
      if (stage === "approved") return { kind: "waiting", text: "GRIDGO approved your photos" };
      return { kind: "waiting", text: "GRIDGO takes the next step" };
    }
    case "ready":
      return readyKeyInfo(order);
    case "done":
      return { kind: "done", text: doneText(order) };
  }
}

function newKeyInfo(order: Order, now: Date): BoardKeyInfo {
  if (order.shopRecovery?.status === "awaiting_payment") {
    return { kind: "waiting", text: "Starts after the client pays" };
  }
  const express = expressView(order);
  if (express) {
    return express.acceptBy
      ? { kind: "answer_clock", deadlineAt: express.acceptBy, unit: "seconds", pausedWhileClosed: false }
      : { kind: "none" };
  }
  const window = acceptWindow(order, now);
  if (window.kind === "running" || window.kind === "spans_closed") {
    return {
      kind: "answer_clock",
      deadlineAt: window.deadlineAt.toISOString(),
      unit: "minutes",
      pausedWhileClosed: window.kind === "spans_closed",
    };
  }
  return { kind: "none" };
}

function readyKeyInfo(order: Order): BoardKeyInfo {
  const express = expressView(order);
  if (express && express.fulfillment === "pickup" && order.state === "ready_for_dispatch") {
    return { kind: "counter_code" };
  }
  if (order.state === "rider_assigned") {
    const check = order.pickupChecklist?.status;
    if (check === "failed_escalated") return { kind: "waiting", text: "Pickup blocked" };
    if (check === "escalation_resolved") return { kind: "waiting", text: "Rider will check again" };
    return { kind: "waiting", text: "Rider on the way" };
  }
  return { kind: "waiting", text: "Waiting for a rider" };
}

function doneText(order: Order): string {
  if (expressView(order)?.pickedUp) return "Picked up by the client";
  switch (order.state) {
    case "delivered":
    case "issue_window_open":
      return "Delivered";
    case "completed":
      return "Completed";
    case "payout_released":
      return "Paid";
    // The client did not collect it: it waits at the GRIDGO Office.
    case "awaiting_collection":
      return "At the GRIDGO Office";
    default:
      return "With the rider";
  }
}

/** One job on the board, or null when it is off the board. */
export function boardTicket(order: Order, now: Date = new Date()): BoardTicket | null {
  const home = boardHome(order, now);
  if (home === "off") return null;
  return {
    order,
    lane: home,
    express: isExpressDocumentOrder(order),
    keyInfo: boardKeyInfo(order, home, now),
    yourMove: needsSupplierAction(order, now),
  };
}

export type BoardColumn = BoardLane & { tickets: BoardTicket[] };

function timeOf(value: string | null | undefined): number {
  const at = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
}

function sortKey(ticket: BoardTicket): number {
  const info = ticket.keyInfo;
  if (info.kind === "answer_clock") return timeOf(info.deadlineAt);
  // In New only a running clock counts: a ticket without one goes last.
  if (ticket.lane === "new") return Number.POSITIVE_INFINITY;
  return timeOf(ticket.order.readyBy);
}

/**
 * The five lanes, each with its jobs. New jobs with the least time left come
 * first and a New job without a running clock last; elsewhere the earliest ready-by leads and a job without one goes
 * last. Done keeps the order the jobs came in.
 */
export function boardColumns(orders: readonly Order[], now: Date = new Date()): BoardColumn[] {
  const tickets = orders
    .map((order) => boardTicket(order, now))
    .filter((ticket): ticket is BoardTicket => ticket !== null);
  return BOARD_LANES.map((lane) => {
    const inLane = tickets.filter((ticket) => ticket.lane === lane.id);
    if (lane.id !== "done") {
      inLane.sort((a, b) => {
        const left = sortKey(a);
        const right = sortKey(b);
        return left === right ? 0 : left < right ? -1 : 1;
      });
    }
    return { ...lane, tickets: inLane };
  });
}
