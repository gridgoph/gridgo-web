"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";

import { todayMoney } from "@/app/supplier/_lib/today-money";
import type { Order } from "@/lib/api/types";
import type { BoardColumn } from "@/lib/shop-board";
import type { ShopMoneyRead, ShopMoneySchedule } from "@/lib/supplier-money";
import { formatPhp } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The times and amounts the shop scans for, in the action yellow on ink, as
 * the prototype marks them (the same pair as the Express label). Only words
 * GRIDGO sent are marked; the text reads the same without the colour.
 */
const KEY_FACT = /(₱[\d,]+\.\d{2}|(?:today|tomorrow), \d{1,2}:\d{2}\s?[AP]M)/;

export function markKeyFacts(text: string): ReactNode[] {
  return text.split(KEY_FACT).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="text-action-yellow" style={{ fontFamily: "var(--font-bold)" }}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function Row({ children, testId }: { children: string; testId: string }) {
  return (
    <p
      className="m-0 rounded-field bg-white/10 px-3 py-2 text-[13.5px] leading-5"
      data-testid={testId}
    >
      {markKeyFacts(children)}
    </p>
  );
}

/**
 * Today's money card, the Owner's only (Staff and Managers never get it, and
 * the API refuses them `/me/shop-money` too). Ink in both themes, as the
 * prototype draws it: #1a1a1a stands off the light canvas and is raised
 * over the black dark canvas. Every line is GRIDGO's; a line GRIDGO did not send is
 * left off. Without `/me/shop-money` (an older API) it falls back to what
 * the jobs list says the shop earned today.
 */
export function TodayMoneyCard({
  read,
  schedule,
  jobs,
  columns,
  earnedToday,
  className,
}: {
  /** `GET /me/shop-money`, or null when GRIDGO does not offer it. */
  read: ShopMoneyRead | null;
  schedule: ShopMoneySchedule | null;
  jobs: readonly Order[];
  columns: readonly BoardColumn[];
  /** The fallback: work marked ready today, at what each job pays the shop. */
  earnedToday: { minor: number; jobs: number };
  className?: string;
}) {
  // The cash-out countdown counts minutes.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const money = read ? todayMoney(read, schedule, jobs, columns, now) : null;
  return (
    <Link
      href="/supplier/payouts"
      className={cn(
        "flex shrink-0 flex-col gap-2 rounded-card border border-white/10 bg-action-yellow-on p-4 text-[var(--color-white)] no-underline hover:opacity-95",
        className,
      )}
      data-testid="today-money"
    >
      {money ? (
        <>
          <span id="today-money-label" className="text-[13.5px] leading-5 opacity-85">
            {money.label}
          </span>
          <span className="gg-shop-num text-[28px] leading-8" data-testid="today-money-amount">
            {formatPhp(money.amountMinor)}
          </span>
          {money.paused ? (
            <Row testId="today-money-paused">New orders are paused until GRIDGO confirms your payment.</Row>
          ) : null}
          {money.cashOut ? <Row testId="today-money-cashout">{money.cashOut}</Row> : null}
          {money.counter ? <Row testId="today-money-counter">{money.counter}</Row> : null}
          {money.parts ? <Row testId="today-money-parts">{money.parts}</Row> : null}
          <span className="text-[12px] leading-4 underline underline-offset-2 opacity-85">See Money</span>
        </>
      ) : (
        <>
          <span id="today-money-label" className="text-[13.5px] leading-5 opacity-85">
            You earned today
          </span>
          <span className="gg-shop-num text-[28px] leading-8" data-testid="today-money-amount">
            {formatPhp(earnedToday.minor)}
          </span>
          <span className="text-[12px] leading-4 opacity-85">
            {earnedToday.jobs === 0
              ? "Nothing marked ready yet today · see Money"
              : `${earnedToday.jobs} ${earnedToday.jobs === 1 ? "job" : "jobs"} marked ready · see Money`}
          </span>
        </>
      )}
    </Link>
  );
}
