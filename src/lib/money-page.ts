/**
 * The shop Owner's Money page in the redesign's shape (shop redesign, plan PR
 * 10): when the next QR cash-out runs, the words for the fee deadline, and
 * which jobs sit in the QR cash-out, the cash-on-counter list and the staged
 * list.
 *
 * Every time, rate and rhythm is GRIDGO's (`GET /settings` `shopMoney`, D3-A):
 * nothing here knows 4:00 PM, 6:00 PM, Monday or a percentage. The cash-out
 * time mirrors gridgo-api `nextShopPayout` (`src/shop-money-settings.js`), and
 * the API's own `balances.nextPayoutAt` wins whenever it is still ahead.
 *
 * Which list a job sits in follows the job's own settlement (D4-A): Express is
 * paid at the daily cash-out, a staged job in parts that GRIDGO releases by
 * hand. A job whose settlement is not known stays in the staged list, as the
 * page drew it before.
 *
 * Pure: no React, no fetch.
 */

import { milestoneIsClosed, milestoneReleaseBlocker } from "@/lib/api/constraints";
import type { Order, PayoutMilestone } from "@/lib/api/types";
import { shopEarnings, unreleasedMinor } from "@/app/supplier/_lib/payouts";
import { counterCashMinor, isCashCounterPickup } from "@/lib/express-shop";
import { NO_PAYOUT_DUE } from "@/lib/payouts";
import { formatPhp } from "@/lib/format";
import {
  milestoneName,
  presentMilestoneStatus,
  type StatePresentation,
} from "@/lib/order-state";
import { isCounterPickupStage, shopProofNotStarted, stageNeedsProof } from "@/lib/payout-plan";
import { boardHome } from "@/lib/shop-board";
import { ticketEarningsMinor } from "@/lib/shop-board-ticket";
import {
  orderTypeOf,
  paymentOf,
  type ShopOrderType,
  type ShopPaymentLabel,
} from "@/lib/shop-labels";
import {
  clockLabel,
  whenLabel,
  type ShopMoneyBalances,
  type ShopMoneyEntry,
  type ShopMoneyJob,
  type ShopMoneySchedule,
} from "@/lib/supplier-money";

const DAY_MS = 86_400_000;

/* -------------------------------------------------------------------------- */
/* When the next cash-out runs                                                 */

/** Manila's date, clock and weekday (Sunday 0) for an instant, as the API reads them. */
function manilaClock(at: Date): { date: string; time: string; weekday: number } {
  const local = new Date(at.getTime() + 8 * 3_600_000).toISOString();
  const date = local.slice(0, 10);
  return {
    date,
    time: local.slice(11, 16),
    weekday: new Date(`${date}T00:00:00Z`).getUTCDay(),
  };
}

function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

function manilaInstant(date: string, hhmm: string): string {
  return new Date(`${date}T${hhmm}:00+08:00`).toISOString();
}

/** A business day: an extra date always; otherwise a business weekday that is not a holiday. */
export function isBusinessDate(date: string, schedule: ShopMoneySchedule): boolean {
  if (schedule.extraBusinessDates?.includes(date)) return true;
  if (schedule.holidays?.includes(date)) return false;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return Boolean(schedule.businessWeekdays?.includes(weekday));
}

/**
 * When GRIDGO's next cash-out runs, from the schedule alone: the Monday run
 * under weekly netting, else the next business day's cut-off (today's only
 * while it is still ahead). Null when the schedule does not carry the
 * calendar it needs.
 */
export function nextCashOutAt(
  schedule: ShopMoneySchedule | null,
  now: Date = new Date(),
): string | null {
  if (!schedule) return null;
  const clock = manilaClock(now);
  if (schedule.weekly) {
    const monday = addDays(clock.date, -((clock.weekday + 6) % 7));
    const runAt = manilaInstant(monday, schedule.payoutTime);
    return now.getTime() < Date.parse(runAt)
      ? runAt
      : manilaInstant(addDays(monday, 7), schedule.payoutTime);
  }
  if (!schedule.businessWeekdays?.length) return null;
  // The API looks ten years ahead; a calendar with no business day in a year is broken.
  for (let n = 0; n < 400; n++) {
    const date = addDays(clock.date, n);
    if ((n > 0 || clock.time < schedule.payoutTime) && isBusinessDate(date, schedule)) {
      return manilaInstant(date, schedule.payoutTime);
    }
  }
  return null;
}

/**
 * The cash-out to show: GRIDGO's own `nextPayoutAt` while it is still ahead,
 * else the one the schedule names (a page left open past the run).
 */
export function cashOutAt(
  apiNextPayoutAt: string | null | undefined,
  schedule: ShopMoneySchedule | null,
  now: Date = new Date(),
): string | null {
  const api = apiNextPayoutAt ? Date.parse(apiNextPayoutAt) : NaN;
  if (Number.isFinite(api) && api > now.getTime()) return apiNextPayoutAt!;
  return nextCashOutAt(schedule, now);
}

/** "in 2 h 5 min", "in 40 min", "in under a minute". */
export function countdownLabel(iso: string, now: Date = new Date()): string | null {
  const ms = Date.parse(iso) - now.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return null;
  const minutes = Math.ceil(ms / 60_000);
  if (minutes <= 1) return "in under a minute";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `in ${rest} min`;
  return rest ? `in ${hours} h ${rest} min` : `in ${hours} h`;
}

/**
 * "today, 4:00 PM (in 2 h 5 min)", "tomorrow, 4:00 PM" or "Mon, 30 Nov,
 * 4:00 PM": the countdown only on the day itself, as the prototype does.
 */
export function cashOutLine(iso: string | null, now: Date = new Date()): string | null {
  const when = whenLabel(iso, now);
  if (!when || !iso) return null;
  if (!when.startsWith("today")) return when;
  const left = countdownLabel(iso, now);
  return left ? `${when} (${left})` : when;
}

/* -------------------------------------------------------------------------- */
/* The words for the rhythm and the fee deadline                               */

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/** "Monday to Friday", "Monday, Wednesday and Friday", or "business days". */
export function businessDaysLabel(weekdays: number[] | null | undefined): string {
  if (!weekdays?.length) return "business days";
  const sorted = [...new Set(weekdays)].sort((a, b) => a - b);
  const run = sorted.every((day, i) => i === 0 || day === sorted[i - 1] + 1);
  if (sorted.length === 7) return "every day";
  if (run && sorted.length > 2)
    return `${WEEKDAYS[sorted[0]]} to ${WEEKDAYS[sorted.at(-1)!]}`;
  const names = sorted.map((day) => WEEKDAYS[day]);
  return names.length === 1
    ? `${names[0]}s`
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "Monday 11:59 PM", the weekly fee deadline. */
function weeklyDue(weekly: NonNullable<ShopMoneySchedule["weekly"]>): string {
  return `${WEEKDAYS[weekly.dueWeekday]} ${clockLabel(weekly.dueTime)}`;
}

/**
 * The QR list's title, from the same schedule as the line under it and How
 * you earn: weekly under weekly netting, daily otherwise, and no rhythm at all
 * when GRIDGO did not say.
 */
export function qrCashOutTitle(schedule: ShopMoneySchedule | null): string {
  if (!schedule) return "QR orders: cash-out";
  return schedule.weekly ? "QR orders: weekly cash-out" : "QR orders: daily cash-out";
}

/** The QR list's empty line, in the title's rhythm. */
export function qrCashOutEmpty(schedule: ShopMoneySchedule | null): string {
  if (!schedule) return "No QR jobs paid at the cash-out yet.";
  return schedule.weekly
    ? "No QR jobs paid at the weekly cash-out yet."
    : "No QR jobs paid at the daily cash-out yet.";
}

/** Under the QR list: when GRIDGO sends what the shop finished. */
export function qrCashOutLine(schedule: ShopMoneySchedule | null): string {
  if (!schedule) return "GRIDGO sends what you finished to your payout QR.";
  const minimum = formatPhp(schedule.minimumMinor);
  if (schedule.weekly) {
    return `GRIDGO sends what you finished once a week, Mondays at ${clockLabel(schedule.payoutTime)}, after taking out the week's cash fees. The weekly run has no minimum.`;
  }
  return `GRIDGO sends what you finished at ${clockLabel(schedule.payoutTime)}, ${businessDaysLabel(schedule.businessWeekdays)}, to your payout QR. Under ${minimum}, it waits for the next one.`;
}

/** The fee tile's line: how and by when the GRIDGO fee on cash orders is settled. */
export function feeTileLine(schedule: ShopMoneySchedule | null): string {
  if (!schedule) return "GRIDGO fee from cash orders";
  if (schedule.weekly) {
    return `GRIDGO fee from cash orders, settle weekly by ${weeklyDue(schedule.weekly)}`;
  }
  return `GRIDGO fee from cash orders, settle by ${clockLabel(schedule.payDeadline)} on cash-out days`;
}

/** Under the Cash on counter list: who pays what, and when the fee is due. */
export function counterCashLine(schedule: ShopMoneySchedule | null): string {
  const lead =
    "The client pays you at the counter: your price plus the GRIDGO fee. You keep your price.";
  if (!schedule) return `${lead} GRIDGO takes its fee from what it owes you.`;
  if (schedule.weekly) {
    const pause = schedule.overduePauseEnabled ? " An unpaid fee pauses new orders." : "";
    return `${lead} The fee settles weekly: GRIDGO takes it out of the Monday cash-out, and anything left is due by ${weeklyDue(schedule.weekly)}.${pause}`;
  }
  return `${lead} GRIDGO takes the fee out of the ${clockLabel(schedule.payoutTime)} cash-out; anything left is due by ${clockLabel(schedule.payDeadline)} that day, or new orders pause.`;
}

/**
 * The rule under the ink tile's figure, in the API's own terms: the figure is
 * the net balance (`balances.netMinor`), and the cash-out sends only what is
 * ready to release from it, once that reaches the minimum (daily only: the
 * weekly run has no minimum). No date: the tile
 * already says when. Null when there is nothing to say (an even balance).
 */
export function cashOutRuleLine(
  balances: Pick<ShopMoneyBalances, "netMinor">,
  schedule: ShopMoneySchedule | null,
): string | null {
  // The weekly run sends whatever is ready, however small (gridgo-api
  // `shop-money.js`: a weekly run records `minimumMinor: 0`).
  const minimum = schedule && !schedule.weekly ? formatPhp(schedule.minimumMinor) : null;
  if (balances.netMinor > 0) {
    if (minimum && schedule && balances.netMinor < schedule.minimumMinor) {
      return `Under the ${minimum} minimum, so it waits and is added to the next one.`;
    }
    return minimum
      ? `The cash-out sends what of this is ready to release, if it is ${minimum} or more, to your payout QR. GRIDGO pays the transfer fee.`
      : "The cash-out sends what of this is ready to release to your payout QR. GRIDGO pays the transfer fee.";
  }
  if (balances.netMinor < 0 && schedule) {
    return schedule.weekly
      ? `Still owed after the Monday cash-out, it is due by ${weeklyDue(schedule.weekly)} with Pay GRIDGO.`
      : `Still owed at ${clockLabel(schedule.payoutTime)}, it is due by ${clockLabel(schedule.payDeadline)} with Pay GRIDGO.`;
  }
  return null;
}

/**
 * Under a collected cash-on-counter job: where GRIDGO's fee on it went. No fee
 * when GRIDGO waived it for launch week (the job's `bonus_award` says so);
 * under weekly netting it waits for the Monday cash-out, and only then shows
 * in You owe GRIDGO; daily, it is there at once. Without the schedule the
 * line says nothing about timing.
 */
export function counterFeeLine(
  orderId: string,
  history: readonly Pick<ShopMoneyEntry, "kind" | "orderId" | "waivesCounterFee">[],
  schedule: ShopMoneySchedule | null,
): string {
  const waived = history.some(
    (entry) =>
      entry.kind === "bonus_award" &&
      entry.orderId === orderId &&
      entry.waivesCounterFee === true,
  );
  if (waived) return "No GRIDGO fee: waived for launch week";
  if (schedule?.weekly) return "The fee settles at the Monday cash-out";
  if (schedule) return "The fee is in You owe GRIDGO";
  return "GRIDGO settles its fee with you";
}

/**
 * Shop pay GRIDGO has booked on offers the shop has not accepted yet. GRIDGO
 * books a job's pay when the client pays, before the shop answers, so it is
 * already inside "GRIDGO owes you" (gridgo-api `syncShopMoney`). Read from the
 * Owner's money history, per order, so the page can say how much of that
 * figure waits on an answer. An offer with nothing booked in the period read
 * is not counted: unknown, never guessed.
 */
export function unacceptedOffersOwed(
  orders: readonly Order[],
  history: readonly Pick<ShopMoneyEntry, "orderId" | "owedDeltaMinor">[],
): { minor: number; offers: number } {
  const booked = new Map<string, number>();
  for (const entry of history) {
    if (!entry.orderId) continue;
    booked.set(entry.orderId, (booked.get(entry.orderId) ?? 0) + entry.owedDeltaMinor);
  }
  let minor = 0;
  let offers = 0;
  for (const order of orders) {
    if (order.state !== "supplier_assigned") continue;
    const status = order.shopAcceptance?.status;
    if (status && status !== "pending") continue;
    const amount = booked.get(order.id) ?? 0;
    if (amount <= 0) continue;
    minor += amount;
    offers += 1;
  }
  return { minor, offers };
}

/**
 * The "GRIDGO owes you" tile's line: what the figure is, and how much waits on
 * offers. GRIDGO books a job's shop pay once the client has paid, which can be
 * before the job is offered or accepted, so the line says "paid orders". The
 * offers' share never reads above the owed figure it is part of.
 */
export function owedTileLine(
  unaccepted: { minor: number; offers: number } | null,
  owedMinor?: number,
): string {
  const base = "Your shop pay on paid orders, not sent yet.";
  if (!unaccepted) return base;
  const minor =
    owedMinor == null
      ? unaccepted.minor
      : Math.min(unaccepted.minor, Math.max(0, owedMinor));
  if (minor <= 0) return base;
  const offers = unaccepted.offers === 1 ? "1 offer" : `${unaccepted.offers} offers`;
  return `${base} ${formatPhp(minor)} of it is on ${offers} you have not accepted yet.`;
}

/* -------------------------------------------------------------------------- */
/* Which list a job sits in                                                    */

export type CashOutStatus = "finished" | "held" | "when_done" | "sent";

/**
 * A job's own state, never a promise about a transfer: what the cash-out
 * sends is GRIDGO's (after cash fees, the minimum and holds), so a finished
 * job reads "Finished, not sent yet", not "In next cash-out".
 */
export const CASH_OUT_STATUS_WORDS: Record<CashOutStatus, string> = {
  finished: "Finished, not sent yet",
  held: "On hold",
  when_done: "When done",
  sent: "Sent",
};

export type QrCashOutRow = {
  order: Order;
  type: ShopOrderType;
  payment: Extract<ShopPaymentLabel, "qr" | "voucher">;
  /** What the job pays the shop; null when GRIDGO did not say. */
  amountMinor: number | null;
  status: CashOutStatus;
};

export type CounterCashStatus = "collect" | "collect_at_handover" | "collected";

export type CounterCashRow = {
  order: Order;
  type: ShopOrderType;
  /** GRIDGO's figure (`expressOrder.counterCollection`), sent once the client is on the way. */
  collectMinor: number | null;
  status: CounterCashStatus;
};

export type MoneyLists = {
  qr: QrCashOutRow[];
  cash: CounterCashRow[];
  /** Jobs paid at the daily cash-out; the staged list leaves them out. */
  dailyIds: Set<string>;
};

/** Sent QR jobs and collected cash jobs stay listed this long, then live in Activity. */
export const SETTLED_SHOWN_DAYS = 7;

/** When GRIDGO last sent this job money, else when the job last changed. */
function settledAt(order: Order): number {
  const released = (order.payoutMilestones ?? [])
    .map((m) => (m.releasedAt ? Date.parse(m.releasedAt) : NaN))
    .filter(Number.isFinite);
  return released.length ? Math.max(...released) : Date.parse(order.updatedAt ?? "");
}

function settlementOf(
  order: Order,
  job: ShopMoneyJob | undefined,
): "daily" | "staged" | null {
  const settlement =
    job?.clientPayment.settlement ?? order.clientPayment?.settlement ?? null;
  if (settlement === "daily" || settlement === "staged") return settlement;
  // Express is paid at the daily cash-out on every API that has it.
  return orderTypeOf(order) === "express" ? "daily" : null;
}

const STATUS_ORDER: Record<CashOutStatus, number> = {
  finished: 0,
  held: 1,
  when_done: 2,
  sent: 3,
};

const CASH_ORDER: Record<CounterCashStatus, number> = {
  collect: 0,
  collect_at_handover: 1,
  collected: 2,
};

const newestFirst = (a: Order, b: Order) =>
  (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "");

/**
 * Split the shop's jobs into the QR cash-out list and the cash-on-counter
 * list (jobs paid at the daily cash-out), from the job list and the Owner's
 * money read. A job gone from the shop (let go, cancelled) is left out unless
 * GRIDGO already sent it something, and a job sent or collected more than
 * `SETTLED_SHOWN_DAYS` ago leaves the list (Activity keeps its history). No
 * figure is added up here: what a cash-out sends is GRIDGO's.
 */
export function moneyLists(
  orders: readonly Order[],
  jobs: readonly ShopMoneyJob[] = [],
  now: Date = new Date(),
): MoneyLists {
  const byId = new Map(jobs.map((job) => [job.orderId, job]));
  const qr: QrCashOutRow[] = [];
  const cash: CounterCashRow[] = [];
  const dailyIds = new Set<string>();
  const settledSince = now.getTime() - SETTLED_SHOWN_DAYS * DAY_MS;

  for (const order of orders) {
    const job = byId.get(order.id);
    if (settlementOf(order, job) !== "daily") continue;
    dailyIds.add(order.id);
    const withPayment =
      order.clientPayment || !job?.clientPayment.methods.length
        ? order
        : { ...order, clientPayment: { methods: job.clientPayment.methods } };
    const payment = paymentOf(withPayment);
    const home = boardHome(order, now);
    const earnings = shopEarnings(order);
    const type = orderTypeOf(order);

    if (payment === "cash") {
      if (home === "off") continue;
      const collectMinor = counterCashMinor(order);
      const status: CounterCashStatus =
        home === "done" ? "collected" : collectMinor ? "collect" : "collect_at_handover";
      if (status === "collected" && !(settledAt(order) >= settledSince)) continue;
      cash.push({ order, type, collectMinor: collectMinor || null, status });
      continue;
    }
    // Cash to a rider, or no payment fact at all: neither list claims it.
    if (payment !== "qr" && payment !== "voucher") continue;

    const sentAny = earnings.releasedMinor > 0;
    if (home === "off" && !sentAny) continue;
    const due = earnings.totalMinor > 0 ? unreleasedMinor(earnings) : 0;
    const status: CashOutStatus =
      earnings.heldMinor + earnings.pausedMinor > 0
        ? "held"
        : earnings.totalMinor > 0 && due === 0
          ? "sent"
          : home === "done"
            ? "finished"
            : "when_done";
    if (status === "sent" && !(settledAt(order) >= settledSince)) continue;
    const amountMinor =
      earnings.totalMinor > 0
        ? earnings.totalMinor
        : (ticketEarningsMinor(order) ?? job?.shopPayMinor ?? null);
    qr.push({
      order,
      type,
      payment,
      amountMinor,
      status,
    });
  }

  qr.sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || newestFirst(a.order, b.order),
  );
  cash.sort(
    (a, b) =>
      CASH_ORDER[a.status] - CASH_ORDER[b.status] || newestFirst(a.order, b.order),
  );
  return { qr, cash, dailyIds };
}

/* -------------------------------------------------------------------------- */
/* A staged job's parts                                                        */

export type StageCell = {
  code: string;
  name: string;
  /** The API's share; never a percentage written here. */
  sharePercent: number | null;
  amountMinor: number | null;
  status: StatePresentation;
  superseded: boolean;
};

const WITH_GRIDGO: StatePresentation = {
  label: "With GRIDGO",
  tone: "info",
  icon: "circle-check",
};

/**
 * Each part of a staged job, in the API's order, with the same status the
 * job's milestone list gives it: a part with no file to wait on and nothing
 * blocking it is with GRIDGO to release.
 */
export function stageCells(order: Order): StageCell[] {
  return (order.payoutMilestones ?? []).map((milestone: PayoutMilestone) => {
    const needsProof = stageNeedsProof(order, milestone);
    const blocker = milestoneReleaseBlocker(order, milestone);
    const status =
      !milestoneIsClosed(milestone) && isCashCounterPickup(order)
        ? NO_PAYOUT_DUE
        : !needsProof && !milestoneIsClosed(milestone) && blocker === null
        ? WITH_GRIDGO
        : presentMilestoneStatus(milestone.status, {
            needsProof,
            reached: !shopProofNotStarted(order, milestone),
            counterPickup: isCounterPickupStage(order, milestone),
          });
    return {
      code: milestone.code,
      name: milestoneName(milestone),
      sharePercent: Number.isFinite(milestone.sharePercent)
        ? milestone.sharePercent
        : null,
      amountMinor:
        typeof milestone.amountMinor === "number" ? milestone.amountMinor : null,
      status,
      superseded: milestone.status === "superseded",
    };
  });
}
