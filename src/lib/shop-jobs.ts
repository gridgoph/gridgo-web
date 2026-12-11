/**
 * The All jobs table's filters, lane words and next step (shop redesign, plan
 * PR 11). The lanes come from `src/lib/shop-board.ts` and the two labels from
 * `src/lib/shop-labels.ts`; this module only sorts the shop's whole job list
 * into the prototype's seven filters and words each row. Pure: no React, no
 * fetch.
 *
 * Older-server safe: no `bigOrder` is never a Big order, and no payment facts
 * are never Cash on counter, so a missing field only leaves a filter short.
 */

import type { Order } from "@/lib/api/types";
import {
  BOARD_LANES,
  boardHome,
  boardKeyInfo,
  type BoardHome,
} from "@/lib/shop-board";
import { keyInfoLine } from "@/lib/shop-board-ticket";
import { orderTypeOf, paymentOf } from "@/lib/shop-labels";
import { needsSupplierAction, primaryAction } from "@/lib/supplier-actions";

export type JobFilterId = "all" | "needs" | "express" | "regular" | "big" | "cash" | "done";

export type JobFilter = { id: JobFilterId; label: string };

/** The chips above the table, left to right. */
export const JOB_FILTERS: readonly JobFilter[] = [
  { id: "all", label: "All" },
  { id: "needs", label: "Needs you" },
  { id: "express", label: "Express" },
  { id: "regular", label: "Regular" },
  { id: "big", label: "Big orders" },
  { id: "cash", label: "Cash on counter" },
  { id: "done", label: "Done" },
];

const IDS: ReadonlySet<string> = new Set(JOB_FILTERS.map((filter) => filter.id));

/** The filter an address names (`?show=`); anything unknown is All. */
export function parseJobFilter(value: string | null | undefined): JobFilterId {
  return value && IDS.has(value) ? (value as JobFilterId) : "all";
}

/**
 * Whether a job belongs under a filter. Needs you is a step the shop can take
 * now (never a blocked one); Done is the Board's Done lane; the order type
 * and Cash on counter read the same facts as the ticket's labels.
 */
export function jobMatchesFilter(
  order: Order,
  filter: JobFilterId,
  now: Date = new Date(),
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "needs":
      return needsSupplierAction(order, now);
    case "express":
    case "regular":
    case "big":
      return orderTypeOf(order) === filter;
    case "cash":
      return paymentOf(order) === "cash";
    case "done":
      return boardHome(order, now) === "done";
  }
}

export type JobFilterCounts = Record<JobFilterId, number>;

/** How many of the shop's jobs each chip holds, over every job (not only a search's). */
export function jobFilterCounts(
  orders: readonly Order[],
  now: Date = new Date(),
): JobFilterCounts {
  const counts: JobFilterCounts = {
    all: 0,
    needs: 0,
    express: 0,
    regular: 0,
    big: 0,
    cash: 0,
    done: 0,
  };
  for (const order of orders) {
    for (const filter of JOB_FILTERS) {
      if (jobMatchesFilter(order, filter.id, now)) counts[filter.id] += 1;
    }
  }
  return counts;
}

/**
 * The chips to draw. Big orders shows only when the shop has one (or the
 * address asked for it), so a shop that never takes big orders, or an older
 * server that never says, sees no filter that can only be empty.
 */
export function visibleJobFilters(
  counts: JobFilterCounts,
  active: JobFilterId,
): JobFilter[] {
  return JOB_FILTERS.filter(
    (filter) => filter.id !== "big" || counts.big > 0 || active === "big",
  );
}

/** The jobs a filter keeps, in the order they came. */
export function filterJobs(
  orders: readonly Order[],
  filter: JobFilterId,
  now: Date = new Date(),
): Order[] {
  if (filter === "all") return [...orders];
  return orders.filter((order) => jobMatchesFilter(order, filter, now));
}

export type JobLane = {
  /** Where the job sits on the Board, or `off` when the Board does not show it. */
  home: BoardHome;
  /** The lane's name; null off the Board (the row says its status instead). */
  name: string | null;
  /** Left-to-right position for sorting; off the Board sorts last. */
  rank: number;
};

/** The Board lane a row names. */
export function jobLane(order: Order, now: Date = new Date()): JobLane {
  const home = boardHome(order, now);
  if (home === "off") return { home, name: null, rank: BOARD_LANES.length };
  const index = BOARD_LANES.findIndex((lane) => lane.id === home);
  return { home, name: BOARD_LANES[index]?.name ?? null, rank: index };
}

/** The words the queue shows for a job with nothing owed. */
export const NO_ACTION = "No action needed";
/** A claim hold blocks packing: the shop waits on Operations, not on itself. */
export const CLAIM_WAIT = "Waiting on Operations (claim)";

/**
 * The row's next step: the shop's own step when it has one, a blocked step's
 * wait, else what the Board says is happening (the client paying, the rider
 * coming, how it left the shop). A ready-by line is left to the Ready by
 * column.
 */
export function jobNextStep(order: Order, now: Date = new Date()): string {
  const action = primaryAction(order, now);
  if (action) return action.blockedReason ? CLAIM_WAIT : action.label;
  const home = boardHome(order, now);
  if (home === "off") return NO_ACTION;
  const info = boardKeyInfo(order, home, now);
  if (info.kind === "waiting" || info.kind === "done" || info.kind === "counter_code") {
    return keyInfoLine(info, now) ?? NO_ACTION;
  }
  return NO_ACTION;
}
