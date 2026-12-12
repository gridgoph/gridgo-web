"use client";

import { CirclePause, Clock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { payoutProviderLabel } from "@/components/orders/PayoutDestination";
import { Button } from "@/components/ui/button";
import { getMyPayoutAccount } from "@/lib/api/client";
import type { SupplierPayoutAccount } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import {
  cashOutLine,
  cashOutRuleLine,
  feeTileLine,
  owedTileLine,
} from "@/lib/money-page";
import {
  netLine,
  payGridgoNotice,
  type PayGridgo,
  type ShopMoneyBalances,
  type ShopMoneySchedule,
} from "@/lib/supplier-money";

/**
 * The top of Money (shop redesign, plan PR 10; the prototype's four tiles):
 * the next QR cash-out in ink, what GRIDGO owes the shop, the GRIDGO fee the
 * shop owes from cash orders with its deadline, and where GRIDGO pays the
 * shop.
 *
 * The ink tile says when the cash-out runs and shows only GRIDGO's own net
 * (`balances.netMinor`), labelled as the net it is, with the rule that the
 * cash-out sends what of it is ready to release. The page never adds up a
 * transfer figure of its own: cash fees, the minimum and holds are GRIDGO's.
 *
 * Pay GRIDGO is the one yellow on Money, and only while a request is open; a
 * paused shop hears it first, above the tiles, in the error tone with an icon
 * and a label, so it reads in greyscale.
 */
export function MoneyTiles({
  balances,
  schedule,
  payGridgo,
  cashOutIso,
  unaccepted = null,
  onPay,
  now = new Date(),
}: {
  balances: ShopMoneyBalances;
  schedule: ShopMoneySchedule | null;
  payGridgo: PayGridgo | null;
  /** When the next cash-out runs (GRIDGO's, else the schedule's). */
  cashOutIso: string | null;
  /** Shop pay booked on offers not accepted yet, inside `owedMinor` (`unacceptedOffersOwed`). */
  unaccepted?: { minor: number; offers: number } | null;
  onPay: () => void;
  now?: Date;
}) {
  const net = netLine(balances);
  const notice = payGridgo ? payGridgoNotice(payGridgo, balances, now) : null;
  // An open request already says when it is due; the rule would repeat it.
  const baseRule =
    notice && balances.netMinor < 0 ? null : cashOutRuleLine(balances, schedule);
  // An offer's pay is booked before the shop accepts, so it sits in the
  // balance; it is never ready to release until the work is done.
  const rule =
    baseRule && balances.netMinor > 0 && unaccepted && unaccepted.minor > 0
      ? `${baseRule} Pay on offers you have not accepted yet is counted here, but the cash-out does not send it.`
      : baseRule;
  const when = cashOutLine(cashOutIso, now);
  const bothSides = balances.owedMinor > 0 && balances.owingMinor > 0;
  // Captioned as the balance it is: much of it can be staged parts not yet
  // ready, so it never reads as the size of the next transfer.
  const netWords = `${bothSides ? "Your balance after cash fees" : "Your balance"}: ${net.label}`;

  return (
    <section
      className="flex flex-col gap-3"
      aria-label="Your balances with GRIDGO"
      data-testid="shop-balances"
    >
      {notice ? (
        <div
          role="alert"
          data-testid={notice.tone === "error" ? "pay-gridgo-paused" : "pay-gridgo-due"}
          className={`flex flex-wrap items-center gap-3 rounded-card border bg-surface p-4 ${
            notice.tone === "error" ? "border-error" : "border-warning"
          }`}
        >
          {notice.tone === "error" ? (
            <CirclePause className="size-5 shrink-0 text-error" aria-hidden />
          ) : (
            <Clock className="size-5 shrink-0 text-warning" aria-hidden />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <p
              className="text-body text-text-primary m-0"
              style={{ fontFamily: "var(--font-bold)" }}
            >
              {notice.title}
            </p>
            <p className="text-body text-text-secondary m-0">{notice.body}</p>
          </div>
          <Button variant="primary" onClick={onPay} data-testid="pay-gridgo-open">
            {notice.action}
          </Button>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div
          className="col-span-2 flex min-w-0 flex-col gap-1 rounded-card border border-outline bg-[var(--shop-label-express-bg)] p-4 text-[var(--color-white)] md:col-span-1"
          data-testid="next-cash-out"
        >
          <p className="text-caption m-0 opacity-75">Next cash-out</p>
          <p
            className="text-body m-0"
            style={{ fontFamily: "var(--font-medium)" }}
            data-testid="next-cash-out-when"
          >
            {when ?? "Time not set yet"}
          </p>
          <div data-testid="balance-net" className="flex flex-col">
            <p className="gg-shop-num m-0 mt-1 text-[1.75rem] leading-tight">
              <span className="sr-only">{net.label}: </span>
              {formatPhp(Math.abs(balances.netMinor))}
            </p>
            <p
              className="text-body m-0"
              style={{ fontFamily: "var(--font-medium)" }}
              aria-hidden
            >
              {netWords}
            </p>
          </div>
          {rule ? (
            <p className="text-caption m-0 mt-1 opacity-75" data-testid="next-payout">
              {rule}
            </p>
          ) : null}
        </div>

        <Tile
          testId="balance-owed"
          amountMinor={balances.owedMinor}
          label="GRIDGO owes you"
          hint={owedTileLine(unaccepted, balances.owedMinor)}
        />

        <Tile
          testId="balance-owing"
          amountMinor={balances.owingMinor}
          label="You owe GRIDGO"
          hint={feeTileLine(schedule)}
        />

        <PayoutAccountTile />
      </div>
    </section>
  );
}

function Tile({
  testId,
  amountMinor,
  label,
  hint,
}: {
  testId: string;
  amountMinor: number;
  label: string;
  hint: string;
}) {
  return (
    <div className="gg-card flex min-w-0 flex-col gap-1" data-testid={testId}>
      <p className="gg-shop-num text-text-primary m-0 text-[1.375rem] leading-tight md:text-[1.75rem]">
        <span className="sr-only">{label}: </span>
        {formatPhp(amountMinor)}
      </p>
      <p
        className="text-body text-text-primary m-0"
        style={{ fontFamily: "var(--font-medium)" }}
        aria-hidden
      >
        {label}
      </p>
      <p className="text-caption text-text-muted m-0">{hint}</p>
    </div>
  );
}

type AccountState =
  | { kind: "loading" }
  | { kind: "ready"; account: SupplierPayoutAccount | null }
  | { kind: "error" };

/** "Ending in 4821": the last four digits only, never the whole number. */
export function endingIn(accountNumber: string | null | undefined): string | null {
  const digits = (accountNumber ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `Ending in ${digits.slice(-4)}` : null;
}

/** Where GRIDGO sends the cash-out, read from the shop's own payout account. */
function PayoutAccountTile() {
  const [state, setState] = useState<AccountState>({ kind: "loading" });
  useEffect(() => {
    let live = true;
    getMyPayoutAccount().then(
      (account) => live && setState({ kind: "ready", account }),
      () => live && setState({ kind: "error" }),
    );
    return () => {
      live = false;
    };
  }, []);

  const account = state.kind === "ready" ? state.account : null;
  return (
    <div
      className="gg-card col-span-2 flex min-w-0 flex-col gap-1 md:col-span-1"
      data-testid="payout-destination"
    >
      <p className="text-caption text-text-muted m-0">Where GRIDGO pays you</p>
      {state.kind === "loading" ? (
        <p className="text-body text-text-muted m-0">Loading…</p>
      ) : account ? (
        <>
          <p
            className="text-body text-text-primary m-0 truncate"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {payoutProviderLabel(account)}, {account.accountName}
          </p>
          {endingIn(account.accountNumber) ? (
            <p className="text-caption text-text-muted m-0">
              {endingIn(account.accountNumber)}
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-body text-text-primary m-0">
          {state.kind === "error"
            ? "Could not load it just now."
            : "Not set yet. GRIDGO cannot pay you until it is."}
        </p>
      )}
      <Link
        href="/supplier/payout-account"
        className="text-body text-text-primary mt-auto inline-flex min-h-11 items-center underline"
        style={{ fontFamily: "var(--font-medium)" }}
      >
        {account ? "Change" : state.kind === "error" ? "Open" : "Set it up"}
      </Link>
    </div>
  );
}
