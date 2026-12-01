/**
 * Express QR receipts that need a person (issue report DCF1099B; contract
 * "Super Admin settings" and the pay-after-accept section of
 * `gridgo-api/docs/EXPRESS_API.md`).
 *
 * A receipt at or under the limit releases the shop on its own. A larger one
 * waits in `initial_payment_review` with `expressOrder.payment.review.dueAt`.
 * Operations confirms it with the existing payment route. The desk runs in
 * the review hours; the due time is the API's, never worked out here.
 *
 * Accept-first Express checks its files when the order is sent
 * (`fileCheck.automatic`). Those orders have no manual file check.
 *
 * Pure: no React, no fetch.
 */

import type { Order } from "@/lib/api/types";

/** API defaults. A settings row that cannot be read keeps these. */
export const EXPRESS_QR_REVIEW_DEFAULTS = {
  opens: "08:00",
  closes: "17:00",
} as const;

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const MANILA_OFFSET_MS = 8 * 3_600_000;

export type ReviewHours = { opens: string; closes: string };

export type ExpressQrReview = {
  requestedAt: string;
  dueAt: string;
  overdueAt: string | null;
};

type ReviewOrder = Pick<Order, "state" | "orderType" | "payments"> & {
  expressOrder?: unknown;
  fileCheck?: { automatic?: boolean } | null;
};

function minutesOf(clock: string): number {
  return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
}

/** Review hours from settings, or the published 8:00 AM–5:00 PM when absent. */
export function expressReviewHours(settings: unknown): ReviewHours {
  const checkout =
    settings && typeof settings === "object"
      ? (settings as { expressCheckout?: unknown }).expressCheckout
      : null;
  const raw =
    checkout && typeof checkout === "object"
      ? (checkout as { manualQrReviewOpens?: unknown; manualQrReviewCloses?: unknown })
      : null;
  const opens =
    typeof raw?.manualQrReviewOpens === "string" && CLOCK.test(raw.manualQrReviewOpens)
      ? raw.manualQrReviewOpens
      : EXPRESS_QR_REVIEW_DEFAULTS.opens;
  const closes =
    typeof raw?.manualQrReviewCloses === "string" && CLOCK.test(raw.manualQrReviewCloses)
      ? raw.manualQrReviewCloses
      : EXPRESS_QR_REVIEW_DEFAULTS.closes;
  if (minutesOf(opens) >= minutesOf(closes)) return { ...EXPRESS_QR_REVIEW_DEFAULTS };
  return { opens, closes };
}

/** "08:00" → "8:00 AM". Manila wall time, as the queue says it. */
export function reviewClockWords(clock: string): string {
  if (!CLOCK.test(clock)) return clock;
  const hour = Number(clock.slice(0, 2));
  const minute = clock.slice(3);
  const suffix = hour < 12 ? "AM" : "PM";
  const twelve = hour % 12 || 12;
  return `${twelve}:${minute} ${suffix}`;
}

export function reviewHoursWords(
  hours: ReviewHours = EXPRESS_QR_REVIEW_DEFAULTS,
): string {
  return `${reviewClockWords(hours.opens)} to ${reviewClockWords(hours.closes)}`;
}

/** True during the review window, Manila time. The close is exclusive. */
export function reviewDeskOpen(
  nowMs: number,
  hours: ReviewHours = EXPRESS_QR_REVIEW_DEFAULTS,
): boolean {
  const local = new Date(nowMs + MANILA_OFFSET_MS);
  const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
  return minute >= minutesOf(hours.opens) && minute < minutesOf(hours.closes);
}

/**
 * A receipt above the limit, still waiting. Under-limit receipts never carry
 * `payment.review`; they release the shop when the client sends them.
 */
export function expressQrReview(order: ReviewOrder): ExpressQrReview | null {
  if (order.orderType !== "express" || order.state !== "initial_payment_review")
    return null;
  const initial = order.payments?.initial;
  if (!initial || initial.status !== "pending_confirmation") return null;
  const express = order.expressOrder;
  if (!express || typeof express !== "object") return null;
  const payment = (express as { payment?: unknown }).payment;
  if (!payment || typeof payment !== "object") return null;
  const review = (payment as { review?: unknown }).review;
  if (!review || typeof review !== "object") return null;
  const dueAt = (review as { dueAt?: unknown }).dueAt;
  const requestedAt = (review as { requestedAt?: unknown }).requestedAt;
  if (typeof dueAt !== "string" || !Number.isFinite(Date.parse(dueAt))) return null;
  if (typeof requestedAt !== "string" || !Number.isFinite(Date.parse(requestedAt)))
    return null;
  const overdueAt = (review as { overdueAt?: unknown }).overdueAt;
  return {
    requestedAt,
    dueAt,
    overdueAt: typeof overdueAt === "string" ? overdueAt : null,
  };
}

/** "45 s left", "2 min left", or "Overdue". */
export function reviewTimeLeft(
  dueAt: string,
  nowMs: number,
): { overdue: boolean; label: string } {
  const leftMs = Date.parse(dueAt) - nowMs;
  if (!Number.isFinite(leftMs) || leftMs <= 0) return { overdue: true, label: "Overdue" };
  const seconds = Math.ceil(leftMs / 1000);
  if (seconds < 60) return { overdue: false, label: `${seconds} s left` };
  const minutes = Math.ceil(seconds / 60);
  return { overdue: false, label: minutes === 1 ? "1 min left" : `${minutes} min left` };
}

/**
 * Accept-first Express never waits on a person for its file. An older Express
 * order that is still at `needs_qa` without this mark keeps the manual check,
 * so it is not stranded.
 */
export function skipsManualFileCheck(order: ReviewOrder): boolean {
  if (order.orderType !== "express") return false;
  if (order.fileCheck?.automatic === true) return true;
  const express = order.expressOrder;
  return Boolean(
    express &&
    typeof express === "object" &&
    (express as { acceptFlow?: unknown }).acceptFlow === 2,
  );
}
