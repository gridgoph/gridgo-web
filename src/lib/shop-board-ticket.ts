/**
 * What one paper ticket on the shop's Board says, and which tickets the
 * header's "Find a job" keeps (shop redesign, plan PR 6). The lanes come from
 * `src/lib/shop-board.ts`; this module only words a ticket that is already in
 * a lane. Pure: no React, no fetch.
 *
 * Older-server safe: a quantity, reference or ready-by the API did not send
 * is left off the ticket, never shown as zero or guessed.
 */

import type { Order } from "@/lib/api/types";
import {
  COUNTER_CODE_VERB,
  EXPRESS_READY_VERB,
  expressNeedsRegularSteps,
  expressStage,
  expressView,
  isExpressDocumentOrder,
  workLine,
} from "@/lib/express-shop";
import { orderReference } from "@/lib/order-reference";
import { orderSelectionTicketQuantity } from "@/lib/product-selection";
import { orderQuantityUnit, quantityBounds } from "@/lib/quantity";
import {
  NOT_CHOSEN_WORDS,
  orderTypeLabel,
  orderTypeOf,
  paymentLabel,
  paymentNotChosen,
  paymentOf,
} from "@/lib/shop-labels";
import { primaryAction } from "@/lib/supplier-actions";
import type { BoardColumn, BoardKeyInfo, BoardTicket } from "@/lib/shop-board";

/** "1,000" and "pieces": the big figure and its word, as the ticket draws them. */
export type TicketQuantity = { count: string; unit: string };

const COUNT = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 2 });

/**
 * Express counts printed pages (every file times its copies); any other job
 * reads its checkout quantity in the catalog unit's words. Null when the API
 * sent no count.
 */
export function ticketQuantity(order: Order): TicketQuantity | null {
  const express = expressView(order);
  if (express) {
    const pages = express.totalPages;
    if (pages == null) return null;
    return { count: COUNT.format(pages), unit: pages === 1 ? "page" : "pages" };
  }
  const selection = orderSelectionTicketQuantity(order);
  if (selection) return selection;
  const value = order.quantity;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const bounds = quantityBounds(orderQuantityUnit(order));
  return { count: COUNT.format(value), unit: value === 1 ? bounds.one : bounds.many };
}

/** The name on the ticket: the job's title, or Express's page line without one. */
export function ticketName(order: Order): string {
  const title = order.title?.trim();
  if (title) return title;
  return isExpressDocumentOrder(order) ? workLine(order) : "Job";
}

function dayKey(at: Date): string {
  return `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
}

const TIME = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-PH", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

/** "Today, 2:00 PM", "Tomorrow, 10:00 AM", "Wed, 21 Oct, 3:00 PM". */
export function ticketWhen(iso: string, now: Date = new Date()): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  const time = TIME.format(at);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (dayKey(at) === dayKey(now)) return `Today, ${time}`;
  if (dayKey(at) === dayKey(tomorrow)) return `Tomorrow, ${time}`;
  return `${DAY.format(at)}, ${time}`;
}

/**
 * The ticket's key line for every key info except the answer clock, which
 * ticks and is drawn by the ticket itself. Null when there is nothing to say.
 */
export function keyInfoLine(info: BoardKeyInfo, now: Date = new Date()): string | null {
  switch (info.kind) {
    case "ready_by": {
      const when = info.readyBy ? ticketWhen(info.readyBy, now) : null;
      return when ? `Ready by ${when}` : null;
    }
    case "counter_code":
      return "The client comes with a code";
    case "waiting":
    case "done":
      return info.text;
    case "answer_clock":
    case "none":
      return null;
  }
}

/**
 * The step the shop takes next, for a ticket that is the shop's move. The
 * clock already says it on a New ticket, so New shows none.
 */
export function ticketNextStep(
  ticket: BoardTicket,
  now: Date = new Date(),
): string | null {
  if (!ticket.yourMove || ticket.lane === "new") return null;
  const order = ticket.order;
  // An Express job is worked from its own card, whose step names differ from
  // the regular chain (It's ready posts ready straight from accepted). The
  // regular steps lead only while the API still gates it like a regular job,
  // as on the job page (`useJobWork`).
  if (isExpressDocumentOrder(order) && !expressNeedsRegularSteps(order)) {
    const stage = expressStage(order);
    if (stage === "working") return EXPRESS_READY_VERB;
    if (stage === "counter") return COUNTER_CODE_VERB;
    return null;
  }
  const action = primaryAction(order, now);
  if (!action || action.blockedReason) return null;
  return action.label;
}

/** What the shop earns on the job, or null when the API did not say (Staff never get it). */
export function ticketEarningsMinor(order: Order): number | null {
  const value = order.supplierSubtotalMinor ?? order.supplierPriceMinor;
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function compact(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/**
 * Whether "Find a job" keeps this ticket: every word typed must appear in the
 * job's title, specs, reference, order id, page line or label words. The
 * reference matches with or without its dashes, as a shop reads it out.
 */
export function ticketMatches(order: Order, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const payment = paymentOf(order);
  const haystack = [
    order.title,
    order.size,
    order.material,
    order.finish,
    order.id,
    orderReference(order.id),
    isExpressDocumentOrder(order) ? workLine(order) : null,
    orderTypeLabel(orderTypeOf(order)),
    payment ? paymentLabel(payment, "long") : null,
    // The dashed label's words, long and short, so "not paid" finds it too.
    paymentNotChosen(order) ? `${NOT_CHOSEN_WORDS.long} ${NOT_CHOSEN_WORDS.short}` : null,
  ]
    .filter((part): part is string => typeof part === "string" && part.length > 0)
    .join(" ")
    .toLowerCase();
  const squashed = compact(haystack);
  return words.every((word) => {
    if (haystack.includes(word)) return true;
    const bare = compact(word);
    return bare.length > 0 && squashed.includes(bare);
  });
}

/** The lanes with only the tickets "Find a job" keeps. */
export function filterColumns(
  columns: readonly BoardColumn[],
  query: string,
): BoardColumn[] {
  if (!query.trim()) return [...columns];
  return columns.map((column) => ({
    ...column,
    tickets: column.tickets.filter((ticket) => ticketMatches(ticket.order, query)),
  }));
}

export type BoardSummary = {
  /** Tickets with a step the shop can take now. */
  needYou: number;
  /** Tickets not yet done whose own ready-by falls today. */
  dueToday: number;
  /** Every ticket not yet done. */
  onTheBoard: number;
};

/** The three counts above the lanes, over every ticket (not only those a search keeps). */
export function boardSummary(
  columns: readonly BoardColumn[],
  now: Date = new Date(),
): BoardSummary {
  const today = dayKey(now);
  let needYou = 0;
  let dueToday = 0;
  let onTheBoard = 0;
  for (const column of columns) {
    for (const ticket of column.tickets) {
      if (ticket.yourMove) needYou += 1;
      if (column.id === "done") continue;
      onTheBoard += 1;
      const readyBy = ticket.order.readyBy;
      const at = readyBy ? new Date(readyBy) : null;
      if (
        at &&
        !Number.isNaN(at.getTime()) &&
        dayKey(at) === today &&
        !ticket.order.readyAt
      ) {
        dueToday += 1;
      }
    }
  }
  return { needYou, dueToday, onTheBoard };
}

/**
 * How many Done tickets the lane draws. Done keeps every finished job, so a
 * busy shop's lane would grow without end; the rest stay in All jobs.
 */
export const DONE_LANE_LIMIT = 30;
