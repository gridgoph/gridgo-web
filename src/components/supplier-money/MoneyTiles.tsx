"use client";

import { CirclePause, Clock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { payoutProviderLabel } from "@/components/orders/PayoutDestination";
import { Button } from "@/components/ui/button";
import { getMyPayoutAccount } from "@/lib/api/client";
import type { SupplierPayoutAccount } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import { cashOutLine, feeTileLine } from "@/lib/money-page";
import {
  netLine,
  nextPayoutLine,
  payGridgoNotice,
  type PayGridgo,
  type ShopMoneyBalances,
  type ShopMoneySchedule,
} from "@/lib/supplier-money";

/**
 * The top of Money (shop redesign, plan PR 10; the prototype's four tiles):
 * the next QR cash-out in ink, what GRIDGO owes the shop, the GRIDGO fee the
 * shop owes from cash orders with its deadline, and where GRIDGO pays the
 * shop. Under them the net and the payout rule, the same words as before.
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
  nextCashOutMinor,
  onPay,
  now = new Date(),
}: {
  balances: ShopMoneyBalances;
  schedule: ShopMoneySchedule | null;
  payGridgo: PayGridgo | null;
  /** When the next cash-out runs (GRIDGO's, else the schedule's). */
  cashOutIso: string | null;
  /** Finished QR work not yet sent. */
  nextCashOutMinor: number;
  onPay: () => void;
  now?: Date;
}) {
  const net = netLine(balances);
  const notice = payGridgo ? payGridgoNotice(payGridgo, balances, now) : null;
  // An open request already says when it is due; the rule would repeat it.
  const next =
    notice && balances.netMinor < 0 ? null : nextPayoutLine(balances, schedule, now);
  const when = cashOutLine(cashOutIso, now);
  const bothSides = balances.owedMinor > 0 && balances.owingMinor > 0;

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

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        <div
          className="flex min-w-0 flex-col gap-1 rounded-card bg-black p-4 text-white"
          data-testid="next-cash-out"
        >
          <p className="text-caption m-0 text-white/75">Next QR cash-out</p>
          <p className="gg-shop-num m-0 text-[1.75rem] leading-tight">
            {formatPhp(nextCashOutMinor)}
          </p>
          <p className="text-caption m-0 text-white/75" data-testid="next-cash-out-when">
            {when ?? "Time not set yet"}
          </p>
          <p className="text-caption m-0 mt-1 text-white/60">
            Finished QR jobs not yet sent
          </p>
        </div>

        <Tile
          testId="balance-owed"
          amountMinor={balances.owedMinor}
          label="GRIDGO owes you"
          hint="Your shop pay, earned and not yet sent: QR jobs and every part still to come"
        />

        <Tile
          testId="balance-owing"
          amountMinor={balances.owingMinor}
          label="You owe GRIDGO"
          hint={feeTileLine(schedule)}
          tone={balances.owingMinor > 0 ? "owing" : "plain"}
        />

        <PayoutAccountTile />
      </div>

      <div className="flex flex-col gap-1 rounded-card border border-outline bg-surface px-4 py-3">
        <div
          className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1"
          data-testid="balance-net"
        >
          <p
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-medium)" }}
          >
            {bothSides ? `After the cash fees: ${net.label}` : net.label}
          </p>
          <p
            className={`gg-shop-num text-h3 m-0 ${
              net.tone === "owed"
                ? "text-success"
                : net.tone === "owing"
                  ? "text-error"
                  : "text-text-primary"
            }`}
          >
            <span className="sr-only">{net.label}: </span>
            {formatPhp(Math.abs(balances.netMinor))}
          </p>
        </div>
        {next ? (
          <p
            className="text-caption text-text-muted m-0 max-w-prose"
            data-testid="next-payout"
          >
            {next}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function Tile({
  testId,
  amountMinor,
  label,
  hint,
  tone = "plain",
}: {
  testId: string;
  amountMinor: number;
  label: string;
  hint: string;
  tone?: "plain" | "owing";
}) {
  return (
    <div className="gg-card flex min-w-0 flex-col gap-1" data-testid={testId}>
      <p
        className={`gg-shop-num m-0 text-[1.75rem] leading-tight ${tone === "owing" ? "text-error" : "text-text-primary"}`}
      >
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
    <div className="gg-card flex min-w-0 flex-col gap-1" data-testid="payout-destination">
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
