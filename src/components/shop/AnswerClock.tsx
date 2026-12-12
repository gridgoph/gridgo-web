"use client";

import { Pause } from "lucide-react";

import type { Order } from "@/lib/api/types";
import {
  expressView,
  formatAnswerWindowSeconds,
  formatOfferClock,
  isExpressDocumentOrder,
  isExpressOfferUrgent,
  offerSecondsLeft,
  offerWindowFraction,
  offerWindowSeconds,
} from "@/lib/express-shop";
import { acceptWindow, answerByTime } from "@/lib/supplier-accept-window";
import { useAcceptClock } from "@/lib/use-accept-clock";
import { cn } from "@/lib/utils";

const RING_SIZE = 72;
const RING_CENTER = RING_SIZE / 2;
const RING_RADIUS = 30;
const RING_STROKE = 7;
export const ANSWER_CLOCK_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const MINUTE_MS = 60_000;

export type AnswerClockOrder = Pick<Order, "state"> &
  Partial<Pick<Order, "orderType" | "expressOrder" | "shopAcceptance" | "shopRecovery">>;

export type AnswerClockView =
  | {
      kind: "express";
      secondsLeft: number;
      /** 0–1 share of the acceptance window left (`windowSeconds ?? 300`). */
      fraction: number;
      /** Known window length in seconds from `shopAcceptance.windowSeconds`, or null. */
      windowSeconds: number | null;
      /** Strictly under 15 seconds left while running. */
      urgent: boolean;
      expired: boolean;
      display: string;
      primaryLabel: string;
      secondaryLabel: string;
      ariaLabel: string;
    }
  | {
      kind: "regular";
      minutesLeft: number;
      /** 0–1 share of the opening-hour window left. */
      fraction: number;
      /** Known window length in seconds from the order, or null. */
      windowSeconds: number | null;
      expired: boolean;
      display: string;
      unit: "min";
      primaryLabel: string;
      secondaryLabel?: string;
      ariaLabel: string;
    }
  | {
      kind: "paused";
      deadlineAt: Date;
      answerBy: string;
      primaryLabel: string;
      secondaryLabel: string;
      ariaLabel: string;
    };

/** Round remaining Regular milliseconds up to whole minutes; never 0 while running. */
export function regularMinutesLeft(remainingMs: number): number {
  if (remainingMs <= 0) return 0;
  return Math.max(1, Math.ceil(remainingMs / MINUTE_MS));
}

function regularWindowSeconds(order: AnswerClockOrder): number | null {
  const acceptance = order.shopAcceptance;
  if (!acceptance) return null;
  if (
    typeof acceptance.workingMinutes === "number" &&
    Number.isFinite(acceptance.workingMinutes) &&
    acceptance.workingMinutes > 0
  ) {
    return acceptance.workingMinutes * 60;
  }
  return offerWindowSeconds(order);
}

/**
 * Pure view model for the shop's answer ring.
 *
 * Reads only the server's `acceptBy` (Express) and `deadlineAt` (Regular).
 * Express counts seconds and flags urgency under 15 s; Regular counts minutes
 * and pauses across closed shop hours without ticking. Window copy is read
 * from the order and omitted when absent so older servers never get guessed.
 */
export function answerClockView(
  order: AnswerClockOrder | null | undefined,
  now: Date = new Date(),
): AnswerClockView | null {
  if (!order) return null;

  if (isExpressDocumentOrder(order)) {
    if (order.state !== "supplier_assigned" || order.shopRecovery) return null;
    const status = order.shopAcceptance?.status;
    if (status && status !== "pending") return null;
    if (!expressView(order)?.acceptBy) return null;

    const secondsLeft = offerSecondsLeft(order, now);
    const fraction = offerWindowFraction(order, now);
    if (secondsLeft == null || fraction == null) return null;

    const windowSeconds = offerWindowSeconds(order);
    const expired = secondsLeft === 0;
    const urgent = isExpressOfferUrgent(secondsLeft);
    const display = formatOfferClock(secondsLeft);
    const primaryLabel = expired ? "Time's up" : urgent ? "Hurry · to accept" : "to accept";
    const secondaryLabel =
      windowSeconds != null ? `Express: ${formatAnswerWindowSeconds(windowSeconds)}` : "Express";
    const ariaLabel = expired
      ? `Time to accept ran out, ${secondaryLabel}`
      : urgent
        ? `${display} left to accept, hurry, ${secondaryLabel}`
        : `${display} left to accept, ${secondaryLabel}`;

    return {
      kind: "express",
      secondsLeft,
      fraction,
      windowSeconds,
      urgent,
      expired,
      display,
      primaryLabel,
      secondaryLabel,
      ariaLabel,
    };
  }

  const win = acceptWindow(order, now);
  if (win.kind === "none") return null;

  if (win.kind === "spans_closed") {
    const answerBy = answerByTime(win.deadlineAt, now);
    return {
      kind: "paused",
      deadlineAt: win.deadlineAt,
      answerBy,
      primaryLabel: "Paused while closed",
      secondaryLabel: `Answer by ${answerBy}`,
      ariaLabel: `Answer clock paused while closed. Answer by ${answerBy}.`,
    };
  }

  const windowSeconds = regularWindowSeconds(order);
  const secondaryLabel =
    windowSeconds != null ? `Regular: ${formatAnswerWindowSeconds(windowSeconds)}` : "Regular";

  if (win.kind === "expired") {
    return {
      kind: "regular",
      minutesLeft: 0,
      fraction: 0,
      windowSeconds,
      expired: true,
      display: "0",
      unit: "min",
      primaryLabel: "Time's up",
      secondaryLabel,
      ariaLabel: `Time to answer ran out, ${secondaryLabel}`,
    };
  }

  const minutesLeft = regularMinutesLeft(win.remainingMs);
  const fraction = Math.min(1, Math.max(0, 1 - win.elapsed));
  const unitWord = minutesLeft === 1 ? "minute" : "minutes";

  return {
    kind: "regular",
    minutesLeft,
    fraction,
    windowSeconds,
    expired: false,
    display: String(minutesLeft),
    unit: "min",
    primaryLabel: "to answer",
    secondaryLabel,
    ariaLabel: `${minutesLeft} ${unitWord} left to answer, ${secondaryLabel}`,
  };
}

/**
 * The shop's answer-clock ring over `useAcceptClock`.
 *
 * Pass `now` when a parent already runs `useAcceptClock` (so one card owns one
 * timer) or for deterministic renders; omit `now` to tick live via
 * `useAcceptClock`.
 */
export function AnswerClock({
  order,
  now,
  surface = "default",
  className,
}: {
  order: AnswerClockOrder | null;
  now?: Date;
  surface?: "default" | "yellow";
  className?: string;
}) {
  const liveNow = useAcceptClock(now ? null : order);
  const view = answerClockView(order, now ?? liveNow);
  if (!view) return null;
  return <AnswerRing view={view} surface={surface} className={className} />;
}

/** Also used for a knock, whose wall clock runs even while the shop is closed. */
export function AnswerRing({
  view,
  surface = "default",
  className,
}: {
  view: AnswerClockView;
  surface?: "default" | "yellow";
  className?: string;
}) {
  const isUrgent = view.kind === "express" && view.urgent;
  const isExpired = view.kind !== "paused" && view.expired;
  const isAlert = isUrgent || isExpired;

  const trackStroke =
    surface === "yellow" ? "rgb(26 26 26 / 0.16)" : "var(--color-outline)";
  const arcStroke = isAlert
    ? "var(--color-error)"
    : surface === "yellow"
      ? "var(--color-action-yellow-on)"
      : "var(--color-text-primary)";

  const figureColor = isAlert
    ? "text-error"
    : surface === "yellow"
      ? "text-action-yellow-on"
      : "text-text-primary";
  const primaryColor = isAlert
    ? "text-error"
    : surface === "yellow"
      ? "text-action-yellow-on"
      : "text-text-primary";
  const secondaryColor =
    surface === "yellow" ? "text-action-yellow-on/75" : "text-text-secondary";

  return (
    <div
      className={cn("inline-flex shrink-0 items-center gap-2.5", className)}
      role="timer"
      aria-label={view.ariaLabel}
      data-testid="answer-clock"
      data-clock-kind={view.kind}
      data-clock-urgent={isUrgent ? "true" : undefined}
      data-clock-expired={isExpired ? "true" : undefined}
    >
      <div className="relative flex size-[72px] shrink-0 items-center justify-center">
        <svg
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          className="absolute inset-0 size-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS}
            fill="none"
            strokeWidth={RING_STROKE}
            stroke={trackStroke}
            strokeDasharray={view.kind === "paused" ? "5 5" : undefined}
          />
          {view.kind !== "paused" && view.fraction > 0 ? (
            <circle
              cx={RING_CENTER}
              cy={RING_CENTER}
              r={RING_RADIUS}
              fill="none"
              strokeWidth={RING_STROKE}
              strokeLinecap="round"
              stroke={arcStroke}
              strokeDasharray={ANSWER_CLOCK_CIRCUMFERENCE}
              strokeDashoffset={ANSWER_CLOCK_CIRCUMFERENCE * (1 - view.fraction)}
              data-testid="answer-clock-arc"
            />
          ) : null}
        </svg>

        {view.kind === "express" ? (
          <span
            className={cn("leading-none tracking-[-0.02em] tabular-nums", figureColor)}
            style={{ fontFamily: "var(--font-bold)", fontSize: "20px" }}
          >
            {view.display}
          </span>
        ) : view.kind === "regular" ? (
          <span className={cn("flex flex-col items-center leading-none tabular-nums", figureColor)}>
            <span
              className="tracking-[-0.02em]"
              style={{ fontFamily: "var(--font-bold)", fontSize: "20px" }}
            >
              {view.display}
            </span>
            <span
              className="mt-0.5"
              style={{ fontFamily: "var(--font-bold)", fontSize: "10px", lineHeight: "10px" }}
            >
              {view.unit}
            </span>
          </span>
        ) : (
          <Pause
            className={cn(
              "size-6",
              surface === "yellow" ? "text-action-yellow-on" : "text-text-secondary",
            )}
            strokeWidth={2.25}
            aria-hidden="true"
          />
        )}
      </div>

      <div className="flex flex-col leading-tight">
        <span
          className={cn("text-caption", primaryColor)}
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {view.primaryLabel}
        </span>
        {view.secondaryLabel ? (
          <span
            className={cn(secondaryColor)}
            style={{ fontFamily: "var(--font-medium)", fontSize: "11px", lineHeight: "15px" }}
          >
            {view.secondaryLabel}
          </span>
        ) : null}
      </div>
    </div>
  );
}
