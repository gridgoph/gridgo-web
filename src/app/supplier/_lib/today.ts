/**
 * The shop's Today page (gridgoph/gridgo-web#327): Express first, then
 * everything else in the order To do already ranks it, then what is due today
 * and, for the Owner, what today's finished work earned. Pure, so it is tested
 * without React.
 */
import type { Order } from "@/lib/api/types";
import { expressStage, isExpressDocumentOrder, type ExpressStage } from "@/lib/express-shop";
import type { BoardColumn, BoardTicket } from "@/lib/shop-board";
import { ticketName, ticketNextStep } from "@/lib/shop-board-ticket";

import { finishedAt, isOpenJob, jobEarningsMinor } from "./dashboard";
import { nextObligations, type NextObligation } from "./home-next";

const STAGE_RANK: Record<ExpressStage, number> = { offer: 0, counter: 1, working: 2, rider: 3 };

/** Express jobs that want the shop now, offers first and the soonest clock first. */
export function expressQueue(jobs: readonly Order[]): Order[] {
  return jobs
    .filter((job) => expressStage(job) !== null)
    .sort((a, b) => {
      const rank = STAGE_RANK[expressStage(a)!] - STAGE_RANK[expressStage(b)!];
      if (rank) return rank;
      const at = (job: Order) => Date.parse(job.shopAcceptance?.deadlineAt ?? job.readyBy ?? "") || 0;
      return at(a) - at(b);
    });
}

/** "After that": every other job's next step, ranked as before. */
export function afterThat(jobs: readonly Order[], now: Date): NextObligation[] {
  return nextObligations(
    jobs.filter((job) => !isExpressDocumentOrder(job)),
    now,
  );
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** Open jobs whose own ready-by falls today, earliest first. */
export function dueToday(jobs: readonly Order[], now: Date): Order[] {
  return jobs
    .filter((job) => {
      if (!isOpenJob(job)) return false;
      const at = Date.parse(job.readyBy ?? job.deadline ?? "");
      return Number.isFinite(at) && sameDay(new Date(at), now) && !job.readyAt;
    })
    .sort((a, b) => Date.parse(a.readyBy ?? a.deadline ?? "") - Date.parse(b.readyBy ?? b.deadline ?? ""));
}

/** Work marked ready today, at what each job pays the shop. Owner only. */
export function earnedToday(
  jobs: readonly Order[],
  now: Date,
): { minor: number; jobs: number; express: number } {
  let minor = 0;
  let count = 0;
  let express = 0;
  for (const job of jobs) {
    const at = finishedAt(job);
    if (at === null || !sameDay(new Date(at), now) || job.state === "cancelled") continue;
    minor += jobEarningsMinor(job);
    count += 1;
    if (isExpressDocumentOrder(job)) express += 1;
  }
  return { minor, jobs: count, express };
}

/** A greeting by the clock, as the phone app says it. */
export function greeting(now: Date, name: string | null | undefined): string {
  const hour = now.getHours();
  const part = hour < 12 ? "Magandang umaga" : hour < 18 ? "Magandang hapon" : "Magandang gabi";
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first ? `${part}, ${first}!` : `${part}!`;
}

/* -------------------------------------------------------------------------- */
/* Do this first (shop redesign, plan PR 9)                                    */

const FIRST_STAGE_RANK: Record<ExpressStage, number> = { offer: 0, counter: 1, working: 2, rider: 3 };

function timeOf(value: string | null | undefined): number {
  const at = value ? Date.parse(value) : Number.NaN;
  return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
}

/** How long the shop has left on a ticket: its answer clock in New, else its ready-by. */
function timeLeftKey(ticket: BoardTicket): number {
  if (ticket.keyInfo.kind === "answer_clock") return timeOf(ticket.keyInfo.deadlineAt);
  return timeOf(ticket.order.readyBy);
}

/**
 * An Express pickup, ready at the counter, whose client has said they are on
 * the way (`expressOrder.onMyWay`, sent to the Owner, Managers and Staff).
 * Handing it over is the shop's next move even though the job list has no
 * step for it, so Today counts it. A ready pickup whose client has not set
 * off waits quietly on the Board, as before.
 */
export function clientComing(ticket: BoardTicket): boolean {
  if (expressStage(ticket.order) !== "counter") return false;
  const express = ticket.order.expressOrder as { onMyWay?: unknown } | null | undefined;
  const onMyWay = express?.onMyWay;
  return onMyWay != null && typeof onMyWay === "object";
}

/** Whether Today counts a ticket as one of the shop's things to do. */
function onTodayList(ticket: BoardTicket): boolean {
  return ticket.yourMove || clientComing(ticket);
}

/**
 * Today's "N things to do": the Board's own count of the shop's moves, plus
 * each client on the way to the counter the Board does not count.
 */
export function todoCount(columns: readonly BoardColumn[], needYou: number): number {
  const coming = columns
    .filter((column) => column.id !== "done")
    .flatMap((column) => column.tickets)
    .filter((ticket) => !ticket.yourMove && clientComing(ticket)).length;
  return needYou + coming;
}

/**
 * Every ticket that is the shop's move, in the order Today asks for it:
 * Express first (an offer, then the client at the counter, then the press),
 * then the least time left (the answer clock in New, else the ready-by). A
 * ticket with no clock and no ready-by goes last; Done never counts. A step
 * shown but blocked (a claim hold) is not the shop's move, so it is not here.
 * A client on the way to the counter is (see `clientComing`).
 */
export function todoOrder(columns: readonly BoardColumn[]): BoardTicket[] {
  const tickets = columns
    .filter((column) => column.id !== "done")
    .flatMap((column) => column.tickets)
    .filter(onTodayList);
  const rank = (ticket: BoardTicket) => {
    if (!ticket.express) return 10;
    const stage = expressStage(ticket.order);
    return stage ? FIRST_STAGE_RANK[stage] : 5;
  };
  return tickets
    .map((ticket, index) => ({ ticket, index }))
    .sort((a, b) => {
      const byRank = rank(a.ticket) - rank(b.ticket);
      if (byRank) return byRank;
      const left = timeLeftKey(a.ticket);
      const right = timeLeftKey(b.ticket);
      if (left !== right) return left < right ? -1 : 1;
      return a.index - b.index;
    })
    .map(({ ticket }) => ticket);
}

/** The one ticket Today's yellow card shows, or null when nothing is the shop's move. */
export function doThisFirst(columns: readonly BoardColumn[]): BoardTicket | null {
  return todoOrder(columns)[0] ?? null;
}

/**
 * The yellow card's headline: what the step is, then the job. Read from the
 * ticket's lane and the job's own next step, never guessed.
 */
export function firstHeadline(ticket: BoardTicket, now: Date = new Date()): string {
  const name = ticketName(ticket.order);
  if (ticket.lane === "new") return `New job: ${name}`;
  if (ticket.express) {
    const stage = expressStage(ticket.order);
    if (stage === "counter") return `The client is coming: ${name}`;
    if (stage === "working") return `Print it: ${name}`;
  }
  const step = ticketNextStep(ticket, now);
  return step ? `${step}: ${name}` : name;
}
