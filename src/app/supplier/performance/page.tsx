"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { PhoneAppInvite } from "@/components/pwa/PhoneApp";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, listJobs } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { getMyPerformance, getMyReviews } from "@/lib/api/supplier-record";
import { useShopAccess } from "@/lib/auth/shop-access";
import { formatPhp } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { boardColumns } from "@/lib/shop-board";
import { normalizeReviews, type MyReviews } from "@/lib/shop-record";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { cn } from "@/lib/utils";

import { finishedByWeek, medianProductionHours, onTimeSummary } from "../_lib/dashboard";
import {
  bestWeekLabel,
  compactPhp,
  expressFigure,
  onTheBoardCount,
  ratingFigure,
  readExpressAcceptance,
  readyOnTimeFigure,
  weekBars,
  type ExpressAcceptance,
  type HowFigure,
} from "../_lib/how-figures";

const WEEKS = 8;

/** Whole hours below two days, then days: a shop does not plan in 37.4 hours. */
function formatDuration(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 48) return `${Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
}

/**
 * How the shop is doing (shop redesign, plan PR 12; the prototype's How
 * page): four figures (what is on the Board, Express accepted in time, ready
 * on time, the clients' rating) over the work finished each week.
 *
 * The Owner's page: the rail never offers it to Staff or a Manager, and the
 * shop's rank among others stays the Owner's even if it is reached another
 * way. The jobs come from the shop's own list; the Express rate and rating
 * from GRIDGO's records, each of which may be missing without taking the
 * page down.
 */
export default function SupplierPerformancePage() {
  const { staff } = useShopAccess();
  const [jobs, setJobs] = useState<Order[] | null>(null);
  const [acceptance, setAcceptance] = useState<ExpressAcceptance | null>(null);
  const [reviews, setReviews] = useState<MyReviews | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      const [nextJobs, nextPerformance, nextReviews] = await Promise.allSettled([
        listJobs(),
        getMyPerformance(),
        getMyReviews(),
      ]);
      // An older API (or a refusal) leaves the figure as not known.
      if (nextPerformance.status === "fulfilled")
        setAcceptance(readExpressAcceptance(nextPerformance.value));
      if (nextReviews.status === "fulfilled")
        setReviews(normalizeReviews(nextReviews.value));
      if (nextJobs.status === "fulfilled") {
        setJobs(nextJobs.value);
      } else {
        const err = nextJobs.reason;
        setError(
          err instanceof ApiError && err.status === 403
            ? "How the shop is doing is only for shop accounts."
            : "Could not load your jobs. Check this PC's connection and try again.",
        );
      }
      setLoading(false);
    }, []),
  );

  useLiveReload("jobs", load);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => jobs ?? [], [jobs]);
  const now = useAcceptDeadlines(rows);
  const columns = useMemo(() => boardColumns(rows, now), [rows, now]);
  const weeks = useMemo(() => finishedByWeek(rows, WEEKS), [rows]);
  const onTime = useMemo(() => onTimeSummary(rows), [rows]);
  const median = useMemo(() => medianProductionHours(rows), [rows]);

  if (error && !jobs) {
    return (
      <ErrorState
        body={error}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  }

  const pending = loading && !jobs;
  const onBoard = onTheBoardCount(columns);
  const figures: HowFigure[] = [
    {
      value: String(onBoard),
      label: "On the board",
      hint: onBoard === 1 ? "1 job not yet done" : `${onBoard} jobs not yet done`,
    },
    expressFigure(acceptance),
    readyOnTimeFigure(onTime),
    ratingFigure(reviews, !staff),
  ];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption text-text-secondary m-0">
        Your last {WEEKS} weeks on GRIDGO.
      </p>

      {error ? (
        <p role="alert" className="text-body text-text-secondary m-0">
          Could not refresh your jobs. The figures on screen are unchanged.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="how-figures">
        {figures.map((figure) => (
          <div
            key={figure.label}
            className="gg-card flex min-w-0 flex-col gap-0.5"
            data-testid={`how-${figure.label.toLowerCase().replace(/\s+/g, "-")}`}
          >
            {pending ? (
              <Skeleton className="h-8 w-16" />
            ) : (
              <p className="gg-shop-num text-text-primary m-0 text-[1.75rem] leading-tight">
                <span className="sr-only">{figure.label}: </span>
                {figure.value}
              </p>
            )}
            <p
              className="text-body text-text-primary m-0"
              style={{ fontFamily: "var(--font-medium)" }}
              aria-hidden
            >
              {figure.label}
            </p>
            <p className="text-caption text-text-muted m-0">
              {pending ? " " : figure.hint}
            </p>
          </div>
        ))}
      </div>

      <section className="gg-card flex flex-col gap-3" aria-labelledby="finished-heading">
        <h2
          id="finished-heading"
          className="text-body text-text-primary m-0"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          Work you finished, each week
        </h2>
        {pending ? <Skeleton className="h-44 w-full" /> : <WeekChart weeks={weeks} />}
        {!pending && median != null ? (
          <p
            className="text-caption text-text-muted m-0"
            data-testid="typical-production"
          >
            A job usually takes {formatDuration(median)} from starting to ready.
          </p>
        ) : null}
      </section>

      <PhoneAppInvite />
    </div>
  );
}

/**
 * Eight bars, valued at what each job pays the shop on the day it was marked
 * ready: finished work, not money sent. The best week is the one yellow on
 * the page, this week is ink, and both carry their figure in words.
 */
function WeekChart({ weeks }: { weeks: ReturnType<typeof finishedByWeek> }) {
  const { bars, best } = weekBars(weeks);
  if (!best) {
    return (
      <p className="text-body text-text-muted m-0">
        Nothing marked ready in the last {WEEKS} weeks. Your first finished job starts the
        chart.
      </p>
    );
  }
  return (
    <>
      <ol
        className="m-0 grid h-48 list-none grid-cols-8 items-end gap-1.5 p-0 md:gap-2.5"
        aria-label={`Work finished each week, the last ${WEEKS} weeks`}
      >
        {bars.map((bar) => (
          <li
            key={bar.weekStart}
            className="text-caption text-text-muted flex h-full min-w-0 flex-col items-center justify-end gap-1"
            data-testid="week-bar"
            data-best={bar.best || undefined}
            data-current={bar.current || undefined}
          >
            <span className="sr-only">
              {`Week of ${bar.label}${bar.current ? " (this week)" : ""}${bar.best ? " (best week)" : ""}: ${formatPhp(bar.earningsMinor)}, ${bar.jobs} job${bar.jobs === 1 ? "" : "s"}`}
            </span>
            {/* The top padding keeps room for the figure over the tallest bar, so all eight share one scale. */}
            <span className="flex w-full flex-1 items-end pt-5" aria-hidden>
              <span
                className={cn(
                  "relative block w-full rounded-t-md",
                  bar.best
                    ? "bg-action-yellow"
                    : bar.current
                      ? "bg-foreground"
                      : "bg-surface-variant",
                )}
                style={{ height: `${bar.height}%` }}
              >
                {bar.best || bar.current ? (
                  <span className="gg-shop-num text-text-secondary absolute bottom-full left-1/2 mb-1 -translate-x-1/2 whitespace-nowrap">
                    {compactPhp(bar.earningsMinor)}
                  </span>
                ) : null}
              </span>
            </span>
            <span className="truncate whitespace-nowrap" aria-hidden>
              {bar.label}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-caption text-text-muted m-0" data-testid="best-week">
        Best week: {bestWeekLabel(best)}, {formatPhp(best.earningsMinor)}. Each job counts
        at what it pays you, on the day you marked it ready: work finished, not money
        sent.
      </p>
    </>
  );
}
