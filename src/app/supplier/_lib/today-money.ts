/**
 * Today's money card (shop redesign, plan PR 9): the Owner's balance with
 * GRIDGO, when the next cash-out goes, the GRIDGO fee to settle, cash
 * pickups at the counter today and how many open jobs pay in parts.
 *
 * Every figure is GRIDGO's (`GET /me/shop-money`, `GET /settings`
 * `shopMoney`, the jobs list); nothing is worked out or hard-coded here: no
 * cash-out time, fee deadline or stage split. A fact the API did not send is
 * left off the card, never shown as zero. Pure: no React, no fetch.
 */
import type { Order } from "@/lib/api/types";
import { expressView } from "@/lib/express-shop";
import { formatPhp } from "@/lib/format";
import { paymentOf } from "@/lib/shop-labels";
import type { BoardColumn } from "@/lib/shop-board";
import {
  clockLabel,
  netLine,
  whenLabel,
  type BalanceTone,
  type ShopMoneyRead,
  type ShopMoneySchedule,
} from "@/lib/supplier-money";

const MINUTE_MS = 60_000;

const MANILA_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" });
const manilaDay = (at: Date) => MANILA_DAY.format(at);

/** "in 1 h 7 min", "in 25 min", "in under a minute". Null once the time has passed. */
export function countdownLabel(untilMs: number): string | null {
  if (!Number.isFinite(untilMs) || untilMs <= 0) return null;
  const minutes = Math.floor(untilMs / MINUTE_MS);
  if (minutes < 1) return "in under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `in ${minutes} min`;
  return rest ? `in ${hours} h ${rest} min` : `in ${hours} h`;
}

/**
 * "Cash-out today, 4:00 PM (in 1 h 7 min). Set by GRIDGO." from GRIDGO's own
 * next cut-off. Once that time has passed on an open page, the card falls
 * back to the setting's time until the next read brings the new cut-off.
 */
export function cashOutLine(
  nextPayoutAt: string | null,
  schedule: ShopMoneySchedule | null,
  now: Date = new Date(),
): string | null {
  const at = nextPayoutAt ? Date.parse(nextPayoutAt) : Number.NaN;
  if (Number.isFinite(at) && at > now.getTime()) {
    const when = whenLabel(nextPayoutAt, now);
    const countdown = countdownLabel(at - now.getTime());
    if (when) return `Cash-out ${when}${countdown ? ` (${countdown})` : ""}. Set by GRIDGO.`;
  }
  if (schedule) return `Cash-out at ${clockLabel(schedule.payoutTime)} on business days. Set by GRIDGO.`;
  return null;
}

/** The fee the shop owes GRIDGO, and by when when GRIDGO said. Null when nothing is owed. */
export function feeLine(money: ShopMoneyRead, now: Date = new Date()): string | null {
  const owing = money.balances.owingMinor;
  if (owing <= 0) return null;
  const due = whenLabel(money.payGridgo?.deadlineAt ?? null, now);
  return due
    ? `GRIDGO fee to settle: ${formatPhp(owing)}, due ${due}.`
    : `GRIDGO fee to settle: ${formatPhp(owing)}.`;
}

/**
 * Counter-cash jobs the client collected today (Manila day), by
 * `expressOrder.pickedUpAt`. GRIDGO stops sending the amount once the job is
 * picked up, so the card counts pickups and never sums a figure it cannot see.
 */
export function cashPickupsToday(jobs: readonly Order[], now: Date = new Date()): number {
  const today = manilaDay(now);
  let count = 0;
  for (const job of jobs) {
    if (paymentOf(job) !== "cash" || !expressView(job)) continue;
    const raw = (job.expressOrder as { pickedUpAt?: unknown } | null | undefined)?.pickedUpAt;
    const at = typeof raw === "string" ? new Date(raw) : null;
    if (!at || Number.isNaN(at.getTime())) continue;
    if (manilaDay(at) === today) count += 1;
  }
  return count;
}

/** Open jobs on the board GRIDGO pays in parts (`clientPayment.settlement: staged`). */
export function jobsPaidInParts(columns: readonly BoardColumn[]): number {
  return columns
    .filter((column) => column.id !== "done")
    .flatMap((column) => column.tickets)
    .filter((ticket) => ticket.order.clientPayment?.settlement === "staged").length;
}

export type TodayMoney = {
  label: string;
  amountMinor: number;
  tone: BalanceTone;
  cashOut: string | null;
  /** Counter cash and the fee, in one line; null when neither applies. */
  counter: string | null;
  parts: string | null;
  paused: boolean;
};

export function todayMoney(
  money: ShopMoneyRead,
  schedule: ShopMoneySchedule | null,
  jobs: readonly Order[],
  columns: readonly BoardColumn[],
  now: Date = new Date(),
): TodayMoney {
  const net = netLine(money.balances);
  const pickups = cashPickupsToday(jobs, now);
  const fee = feeLine(money, now);
  const counter = [
    pickups > 0 ? `Cash at your counter today: ${pickups} ${pickups === 1 ? "pickup" : "pickups"}.` : null,
    fee,
  ]
    .filter(Boolean)
    .join(" ");
  const parts = jobsPaidInParts(columns);
  return {
    label: net.label,
    amountMinor: Math.abs(money.balances.netMinor),
    tone: net.tone,
    cashOut: cashOutLine(money.balances.nextPayoutAt, schedule, now),
    counter: counter || null,
    parts:
      parts > 0
        ? `${parts} open ${parts === 1 ? "job pays" : "jobs pay"} in parts as ${parts === 1 ? "it moves" : "they move"}.`
        : null,
    paused: money.balances.paused,
  };
}
