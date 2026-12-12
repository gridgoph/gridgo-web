/**
 * Shop performance figures, composed from the jobs the API already returns.
 *
 * There is no analytics endpoint, and inventing one here would mean a second
 * client. Everything on the dashboard is therefore derived from `listJobs()`
 * and from fields the server actually sends a supplier: its own price, its own
 * ready-by date, the timestamp it marked the work ready, and the job timeline.
 *
 * Nothing here reads commission or the client total. Those are Operations
 * figures and the supplier route tree is tested against them.
 */

import type { Order } from "@/lib/api/types";

import { weekContaining } from "./schedule";

/** States where the job is finished as far as the shop's board is concerned. */
const CLOSED_STATES = new Set(["completed", "payout_released", "cancelled"]);

/** What a job pays this shop. `supplierSubtotalMinor` is the stored field. */
export function jobEarningsMinor(job: Order): number {
  return job.supplierSubtotalMinor ?? job.supplierPriceMinor ?? 0;
}

/** Still on the board: not closed, not cancelled. */
export function isOpenJob(job: Order): boolean {
  return !CLOSED_STATES.has(job.state) && !job.cancelledAt;
}

function parse(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : at;
}

/**
 * When the shop started making this job.
 *
 * Read off the timeline rather than `createdAt`, which is when the *client*
 * placed the order — a job that sat in matching for three days would otherwise
 * report three days of shop turnaround it never spent.
 */
export function productionStartedAt(job: Order): number | null {
  const timeline = Array.isArray(job.timeline) ? job.timeline : [];
  let earliest: number | null = null;
  for (const entry of timeline) {
    if (entry?.state !== "production") continue;
    const at = parse(entry.at);
    if (at === null) continue;
    if (earliest === null || at < earliest) earliest = at;
  }
  return earliest;
}

/** When the shop marked the work ready. The only "finished" stamp it owns. */
export function finishedAt(job: Order): number | null {
  return parse(job.readyAt);
}

export type OnTimeSummary = {
  /** Jobs that had both a ready-by date and a finished stamp. */
  measured: number;
  onTime: number;
  /** 0–1, or null when nothing is measurable yet. */
  rate: number | null;
};

/**
 * On-time is measured against `readyBy` — the shop's own date — never the
 * padded date the client was told. A job with no ready-by date is not counted
 * as late; it is not counted at all, and the figure says how many it saw.
 */
export function onTimeSummary(jobs: Order[]): OnTimeSummary {
  let measured = 0;
  let onTime = 0;
  for (const job of jobs) {
    const done = finishedAt(job);
    const due = parse(job.readyBy);
    if (done === null || due === null) continue;
    measured += 1;
    if (done <= due) onTime += 1;
  }
  return { measured, onTime, rate: measured === 0 ? null : onTime / measured };
}

/** Median hours from starting production to marking ready. */
export function medianProductionHours(jobs: Order[]): number | null {
  const spans: number[] = [];
  for (const job of jobs) {
    const started = productionStartedAt(job);
    const done = finishedAt(job);
    if (started === null || done === null || done < started) continue;
    spans.push((done - started) / 3_600_000);
  }
  if (spans.length === 0) return null;
  spans.sort((a, b) => a - b);
  const mid = Math.floor(spans.length / 2);
  return spans.length % 2 === 1 ? spans[mid] : (spans[mid - 1] + spans[mid]) / 2;
}

export type WeekBucket = {
  /** Monday of the week, as epoch ms — the x-axis key. */
  weekStart: number;
  /** Short axis label, e.g. "18 Aug". */
  label: string;
  /** Jobs finished that week. */
  jobs: number;
  /** What those jobs pay the shop, in PHP minor units. */
  earningsMinor: number;
};

function weekLabel(start: Date): string {
  return new Intl.DateTimeFormat("en-PH", { day: "numeric", month: "short" }).format(
    start,
  );
}

/**
 * Work finished per week, for the last `weeks` weeks including this one.
 *
 * Empty weeks are present with a zero rather than skipped: a quiet fortnight is
 * information, and a line that closes the gap would draw a slope the shop never
 * worked.
 */
export function finishedByWeek(
  jobs: Order[],
  weeks = 8,
  now: Date = new Date(),
): WeekBucket[] {
  const buckets = new Map<number, WeekBucket>();

  const thisWeek = weekContaining(now);
  for (let i = weeks - 1; i >= 0; i -= 1) {
    const start = new Date(thisWeek.start);
    start.setDate(start.getDate() - i * 7);
    buckets.set(start.getTime(), {
      weekStart: start.getTime(),
      label: weekLabel(start),
      jobs: 0,
      earningsMinor: 0,
    });
  }

  const earliest = Math.min(...buckets.keys());
  for (const job of jobs) {
    const done = finishedAt(job);
    if (done === null) continue;
    const start = weekContaining(new Date(done)).start.getTime();
    if (start < earliest) continue;
    const bucket = buckets.get(start);
    if (!bucket) continue;
    bucket.jobs += 1;
    bucket.earningsMinor += jobEarningsMinor(job);
  }

  return [...buckets.values()].sort((a, b) => a.weekStart - b.weekStart);
}
