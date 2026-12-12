"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { CashOutLists } from "@/components/supplier-money/CashOutLists";
import { HowYouEarn } from "@/components/supplier-money/HowYouEarn";
import { LaunchBonusCard } from "@/components/supplier-money/LaunchBonusCard";
import { MoneyActivity } from "@/components/supplier-money/MoneyActivity";
import { MoneyTiles } from "@/components/supplier-money/MoneyTiles";
import { PayGridgoDialog } from "@/components/supplier-money/PayGridgoDialog";
import type { Order } from "@/lib/api/types";
import { cashOutAt, moneyLists, unacceptedOffersOwed } from "@/lib/money-page";
import {
  launchBonusSummary,
  type MoneyPeriod,
  type ShopMoneyRead,
  type ShopMoneySchedule,
} from "@/lib/supplier-money";

/** The countdown moves on the minute; nothing on Money needs seconds. */
function useMinuteNow(fixed: Date | undefined): Date {
  const [now, setNow] = useState(() => fixed ?? new Date());
  useEffect(() => {
    if (fixed) return;
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [fixed]);
  return fixed ?? now;
}

/**
 * Money for a shop Owner (shop redesign, plan PR 10), in the prototype's
 * order: the four tiles (next QR cash-out, what GRIDGO owes, the fee owed with
 * its deadline, where GRIDGO pays) with Pay GRIDGO above them when a request
 * is open; the QR cash-out and cash-on-counter lists; the staged jobs (the
 * page's `staged` slot); then the launch bonus, How you earn and the
 * Week/Month activity.
 *
 * Only the Owner ever gets here: `useShopMoney` reads nothing for Staff,
 * Managers or a PIN worker, and the page then draws the staged list alone.
 */
export function ShopMoneyOverview({
  read,
  schedule,
  period,
  onPeriod,
  jobs,
  onOpenJob,
  staged,
  now: fixedNow,
}: {
  read: ShopMoneyRead;
  schedule: ShopMoneySchedule | null;
  period: MoneyPeriod;
  onPeriod: (period: MoneyPeriod) => void;
  /** The shop's jobs (`listJobs`); null while they load. */
  jobs: Order[] | null;
  onOpenJob: (orderId: string) => void;
  staged?: ReactNode;
  now?: Date;
}) {
  const [paying, setPaying] = useState(false);
  const now = useMinuteNow(fixedNow);
  const bonus = launchBonusSummary(read.jobs, now);
  const lists = useMemo(
    () => moneyLists(jobs ?? [], read.jobs, now),
    [jobs, read.jobs, now],
  );
  const cashOutIso = cashOutAt(read.balances.nextPayoutAt, schedule, now);
  // Unknown until the jobs load: then the tile reads as it always did.
  const unaccepted = useMemo(
    () => (jobs ? unacceptedOffersOwed(jobs, read.history) : null),
    [jobs, read.history],
  );

  return (
    <div className="flex flex-col gap-3" data-testid="shop-money-overview">
      <MoneyTiles
        balances={read.balances}
        schedule={schedule}
        payGridgo={read.payGridgo}
        cashOutIso={cashOutIso}
        unaccepted={unaccepted}
        onPay={() => setPaying(true)}
        now={now}
      />
      {jobs ? (
        <CashOutLists
          qr={lists.qr}
          cash={lists.cash}
          schedule={schedule}
          counterCashEnabled={read.policy?.counterCashEnabled ?? null}
          history={read.history}
          onOpenJob={onOpenJob}
        />
      ) : null}
      {staged}
      {bonus || schedule ? (
        <div
          className={`grid grid-cols-1 items-start gap-3 ${bonus && schedule ? "lg:grid-cols-2" : ""}`}
        >
          {bonus ? <LaunchBonusCard summary={bonus} now={now} /> : null}
          {schedule ? <HowYouEarn schedule={schedule} /> : null}
        </div>
      ) : null}
      <div className="pt-2">
        <MoneyActivity read={read} period={period} onPeriod={onPeriod} now={now} />
      </div>
      <PayGridgoDialog
        open={paying}
        onOpenChange={setPaying}
        pay={read.payGridgo}
        paused={read.balances.paused}
        now={now}
      />
    </div>
  );
}
