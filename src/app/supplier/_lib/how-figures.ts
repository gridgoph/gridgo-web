/**
 * How the shop is doing (shop redesign, plan PR 12): the four figures across
 * the top and the weekly bars, as pure functions over what the page already
 * reads. A figure GRIDGO did not send reads as not known, never as zero.
 */

import type { MyReviews } from "@/lib/shop-record";
import { formatStars } from "@/lib/shop-record";
import type { BoardColumn } from "@/lib/shop-board";

import type { OnTimeSummary, WeekBucket } from "./dashboard";

export type HowFigure = {
  /** The big number, or "—" when GRIDGO sent nothing to count. */
  value: string;
  label: string;
  /** The small line under it: what was counted, or why there is no number. */
  hint: string;
};

const NOT_KNOWN = "—";

/** Every ticket on the Board that is not yet done. */
export function onTheBoardCount(columns: readonly BoardColumn[]): number {
  return columns
    .filter((column) => column.id !== "done")
    .reduce((total, column) => total + column.tickets.length, 0);
}

export type ExpressAcceptance = {
  /** Null when GRIDGO did not say; the hint then names no window. */
  windowDays: number | null;
  offered: number;
  accepted: number;
  rate: number | null;
};

const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;

/**
 * `performance.expressAcceptance` from `GET /me/performance`, or null when the
 * answer has none (an older API) or is not the shape GRIDGO documents.
 */
export function readExpressAcceptance(body: unknown): ExpressAcceptance | null {
  if (!body || typeof body !== "object") return null;
  const performance = (body as { performance?: unknown }).performance;
  if (!performance || typeof performance !== "object") return null;
  const raw = (performance as { expressAcceptance?: unknown }).expressAcceptance;
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const offered = count(record.offered);
  const accepted = count(record.accepted);
  if (offered == null || accepted == null) return null;
  const rate = record.rate == null ? null : count(record.rate);
  return {
    windowDays: count(record.windowDays),
    offered,
    accepted,
    rate: rate != null && rate <= 1 ? rate : null,
  };
}

const percent = (rate: number) => `${Math.round(rate * 100)}%`;

/** "Express accepted in time": GRIDGO's own 30-day accept rate. */
export function expressFigure(acceptance: ExpressAcceptance | null): HowFigure {
  const label = "Express accepted in time";
  if (!acceptance) {
    return { value: NOT_KNOWN, label, hint: "GRIDGO has not sent this figure yet" };
  }
  if (acceptance.rate == null || acceptance.offered === 0) {
    return {
      value: NOT_KNOWN,
      label,
      hint:
        acceptance.windowDays != null
          ? `No Express offers in the last ${acceptance.windowDays} days`
          : "No Express offers yet",
    };
  }
  return {
    value: percent(acceptance.rate),
    label,
    hint: `${acceptance.accepted} of ${acceptance.offered} offers${
      acceptance.windowDays != null ? `, last ${acceptance.windowDays} days` : ""
    }`,
  };
}

/** "Ready on time": finished jobs that met their ready-by, from the shop's own jobs. */
export function readyOnTimeFigure(onTime: OnTimeSummary): HowFigure {
  const label = "Ready on time";
  if (onTime.rate == null) {
    return { value: NOT_KNOWN, label, hint: "No finished job has a ready-by yet" };
  }
  return {
    value: percent(onTime.rate),
    label,
    hint: `${onTime.onTime} of ${onTime.measured} met your ready-by`,
  };
}

/**
 * Clients' stars, and where the shop ranks. The rank is the Owner's alone
 * (`showRank`): Staff and Managers never see where the shop stands.
 */
export function ratingFigure(reviews: MyReviews | null, showRank: boolean): HowFigure {
  const label = "Client rating";
  if (!reviews) return { value: NOT_KNOWN, label, hint: "Reviews did not load" };
  const { summary, ranking } = reviews;
  if (summary.count === 0 || summary.overall == null) {
    return { value: NOT_KNOWN, label, hint: "No reviews yet" };
  }
  const from = `From ${summary.count === 1 ? "1 review" : `${summary.count} reviews`}`;
  const rank =
    showRank && ranking.position != null
      ? `, rank #${ranking.position} of ${ranking.of}`
      : "";
  return { value: formatStars(summary.overall), label, hint: `${from}${rank}` };
}

export type WeekBar = WeekBucket & {
  /** 0–100 of the tallest week; a week with work is never drawn flat. */
  height: number;
  best: boolean;
  current: boolean;
};

/**
 * The weekly bars: each week's height against the best one, the best week
 * marked (the latest when two tie), and this week (the last bucket).
 */
export function weekBars(weeks: readonly WeekBucket[]): {
  bars: WeekBar[];
  best: WeekBucket | null;
} {
  const top = Math.max(0, ...weeks.map((week) => week.earningsMinor));
  let bestIndex = -1;
  weeks.forEach((week, index) => {
    if (top > 0 && week.earningsMinor === top) bestIndex = index;
  });
  const bars = weeks.map((week, index) => ({
    ...week,
    height:
      top > 0
        ? Math.max(week.earningsMinor > 0 ? 4 : 0, (week.earningsMinor / top) * 100)
        : 0,
    best: index === bestIndex,
    current: index === weeks.length - 1,
  }));
  return { bars, best: bestIndex >= 0 ? weeks[bestIndex] : null };
}

/** "₱12.9k" above a bar; whole pesos below a thousand. */
export function compactPhp(minor: number): string {
  const pesos = minor / 100;
  if (pesos >= 1000) {
    const thousands = Math.round(pesos / 100) / 10;
    return `₱${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return `₱${Math.round(pesos)}`;
}

/** "12 October": the best week's Monday, as the line under the chart says it. */
export function bestWeekLabel(week: WeekBucket): string {
  return new Intl.DateTimeFormat("en-PH", { day: "numeric", month: "long" }).format(
    new Date(week.weekStart),
  );
}
