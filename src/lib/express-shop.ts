/**
 * Express document jobs, as the shop sees them on the web (gridgoph/gridgo-web#327,
 * contract `gridgo-api/docs/EXPRESS_API.md`). The phone app says the same words
 * in `gridgo-supplier/lib/todo.ts` and `lib/expressOrder.ts`: change both together.
 *
 * A client sends files to a nearby open shop, which has five minutes to answer.
 * Accept, print, It's ready, then the client's six-digit code at the counter
 * (pickup) or today's rider handoff (delivery). This is the only place
 * `orderType` and `expressOrder` are read. The older `express: true` tag
 * (`src/lib/express.ts`) is a scheduling promise on an ordinary order.
 */
import { ApiError } from "@/lib/api/client";
import { isShopStep, readRequirements } from "@/lib/packaging-readiness";
import type { Order, ShopFileAccess } from "@/lib/api/types";

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
const str = (value: unknown): string | null =>
  typeof value === "string" && value ? value : null;
const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : null;
const minorAmount = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

type ExpressFields = Partial<
  Pick<Order, "orderType" | "expressOrder" | "fulfillmentMode" | "state" | "shopAcceptance">
>;

/** An order placed through Express's document flow. */
export function isExpressDocumentOrder(
  order: Partial<Pick<Order, "orderType">> | null | undefined,
): boolean {
  return order?.orderType === "express";
}

/**
 * True when an Express receipt already released the shop to start printing
 * (`expressOrder.payment.release` is a non-null object). On a cancelled order,
 * this is the Express receipt whose confirm/reject still leaves the order
 * cancelled so Operations can record the money and file a refund.
 */
export function hasExpressPaymentRelease(
  order: Partial<Pick<Order, "orderType" | "expressOrder">>,
): boolean {
  const raw = obj(order.expressOrder);
  return Boolean(obj(obj(raw?.payment)?.release));
}

export type ExpressPaymentReviewReason =
  | "lowered_price_unconfirmed"
  | "amount_mismatch";

export type ExpressPaymentReviewView = {
  reason: ExpressPaymentReviewReason;
  message: string;
  payableLabel: string;
  /** Expected or new order total in minor units (centavos), when present. */
  payableAmountMinor: number | null;
  /** Amount the client's app reported in minor units (centavos), when present. */
  expectedAmountMinor: number | null;
};

const EXPRESS_PAYMENT_REVIEW_COPY: Record<
  ExpressPaymentReviewReason,
  { message: string; payableLabel: string }
> = {
  lowered_price_unconfirmed: {
    message:
      "Shop lowered the price; the client's app did not confirm the amount. Check the transfer matches the new total.",
    payableLabel: "New total",
  },
  amount_mismatch: {
    message:
      "The amount the client's app showed differs from the total. Check the transfer.",
    payableLabel: "Expected total",
  },
};

/**
 * Plain-language reason an Express initial-payment receipt is held for
 * Operations' review (`expressOrder.payment.review`, contract
 * `gridgo-api/docs/EXPRESS_API.md`). Returns null when the reason is missing
 * or unknown, or once the review has been confirmed.
 */
export function expressPaymentReview(
  order: Partial<Pick<Order, "orderType" | "expressOrder">> | null | undefined,
): ExpressPaymentReviewView | null {
  if (!order) return null;
  if (order.orderType && order.orderType !== "express") return null;
  const review = obj(obj(obj(order.expressOrder)?.payment)?.review);
  if (!review || str(review.confirmedAt)) return null;
  const reason = str(review.reason);
  if (reason !== "lowered_price_unconfirmed" && reason !== "amount_mismatch") {
    return null;
  }
  const copy = EXPRESS_PAYMENT_REVIEW_COPY[reason];
  return {
    reason,
    message: copy.message,
    payableLabel: copy.payableLabel,
    payableAmountMinor: minorAmount(review.payableAmountMinor),
    expectedAmountMinor: minorAmount(review.expectedAmountMinor),
  };
}

/**
 * What rejecting an Express receipt does, as gridgo-api's reject route decides it:
 * - `instant_receipt`: the receipt already let the shop start (`payment.release`).
 *   Printing goes on, handover and dispatch wait for a new confirmed payment,
 *   and the shop hears only when the client sends a new receipt.
 * - `new_pay_window`: an accept-first order paid after acceptance, with no
 *   release. The client gets a fresh pay window and the shop is told to hold the slot.
 * - `other`: anything else. No new window, no shop notice.
 * Null for an order that is not Express.
 */
export type ExpressRejectCase = "instant_receipt" | "new_pay_window" | "other";
export function expressRejectCase(
  order: Partial<Pick<Order, "orderType" | "expressOrder">>,
): ExpressRejectCase | null {
  if (!isExpressDocumentOrder(order)) return null;
  if (hasExpressPaymentRelease(order)) return "instant_receipt";
  const raw = obj(order.expressOrder) ?? {};
  if (raw.acceptFlow === 2 && raw.paymentTiming === "after_acceptance" && str(raw.payBy)) {
    return "new_pay_window";
  }
  return "other";
}

/** One file as the shop prints it. Every field is read defensively. */
export type ExpressPrint = {
  fileId: string | null;
  /** Pages printed from this file per copy; null when GRIDGO sent no count. */
  pages: number | null;
  /** "1-3, 5", or null for every page. */
  range: string | null;
  totalPages: number | null;
  copies: number;
  paper: string;
  colour: "bw" | "colour" | null;
  sides: "one" | "two" | null;
  layout: string | null;
  note: string;
};

export type ExpressView = {
  status: string;
  /** When the five minutes run out; null once answered. */
  acceptBy: string | null;
  fulfillment: "pickup" | "delivery";
  prints: ExpressPrint[];
  /** Printed pages across every file and copy, or null when a count is missing. */
  totalPages: number | null;
  pickedUp: boolean;
};

function readPrint(raw: unknown): ExpressPrint | null {
  const row = obj(raw);
  if (!row) return null;
  const pages = obj(row.pages);
  return {
    fileId: str(row.fileId),
    pages: count(pages?.printed),
    range: str(pages?.range),
    totalPages: count(pages?.total),
    copies: count(row.copies) ?? 1,
    paper: str(row.paper) ?? "",
    colour: row.colour === "bw" || row.colour === "colour" ? row.colour : null,
    sides: row.sides === "one" || row.sides === "two" ? row.sides : null,
    layout: str(row.layout),
    note: typeof row.note === "string" ? row.note.trim() : "",
  };
}

/** The Express side of an order, or null for every other order. */
export function expressView(order: ExpressFields | null | undefined): ExpressView | null {
  if (!order || !isExpressDocumentOrder(order)) return null;
  const raw = obj(order.expressOrder) ?? {};
  const prints = (Array.isArray(raw.printSettings) ? raw.printSettings : [])
    .map(readPrint)
    .filter((row): row is ExpressPrint => row != null);
  const known = prints.length > 0 && prints.every((print) => print.pages != null);
  // An offer's clock: the Express record's own, else the shop's acceptance window.
  const pending = order.shopAcceptance?.status === "pending";
  return {
    status: str(raw.status) ?? "sending",
    acceptBy: str(raw.acceptBy) ?? (pending ? (order.shopAcceptance?.deadlineAt ?? null) : null),
    fulfillment: order.fulfillmentMode === "delivery" ? "delivery" : "pickup",
    prints,
    totalPages: known
      ? prints.reduce((sum, print) => sum + (print.pages ?? 0) * print.copies, 0)
      : null,
    pickedUp: raw.status === "picked_up",
  };
}

/* -------------------------------------------------------------------------- */
/* Where the job stands                                                        */

/**
 * The card's stage: an offer, accepted and on the press, ready and waiting
 * for the client's code at the counter, or ready for the rider.
 */
export type ExpressStage = "offer" | "working" | "counter" | "rider";

const WORKING = new Set(["supplier_accepted", "payment_authorized", "production", "supplier_self_qc"]);

export function expressStage(order: Order): ExpressStage | null {
  const view = expressView(order);
  if (!view) return null;
  if (order.state === "supplier_assigned") {
    const status = order.shopAcceptance?.status;
    // Declined, timed out or moved on: no longer this shop's offer.
    return status && status !== "pending" ? null : "offer";
  }
  if (WORKING.has(order.state)) return "working";
  if (order.state === "ready_for_dispatch" && !view.pickedUp) {
    return view.fulfillment === "pickup" ? "counter" : "rider";
  }
  return null;
}

/** A pickup order ready at the counter, waiting for the client's code. */
export function awaitsCounterCode(order: Order): boolean {
  return expressStage(order) === "counter";
}

/**
 * A ready pickup whose client has said they are on the way
 * (`expressOrder.onMyWay`, sent to the Owner, Managers and Staff): handing it
 * over is the shop's next move, though the job's steps hold none for it.
 */
export function clientOnTheWay(order: Order): boolean {
  if (!awaitsCounterCode(order)) return false;
  const onMyWay = (order.expressOrder as { onMyWay?: unknown } | null | undefined)?.onMyWay;
  return onMyWay != null && typeof onMyWay === "object";
}

/** Seconds left on an offer, never below zero; null when no clock runs. */
export function offerSecondsLeft(order: ExpressFields, now: Date): number | null {
  const at = Date.parse(expressView(order)?.acceptBy ?? "");
  if (!Number.isFinite(at)) return null;
  return Math.max(0, Math.ceil((at - now.getTime()) / 1000));
}

/** "4:12" */
export function formatOfferClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Legacy five-minute fallback when `shopAcceptance.windowSeconds` is absent. */
export const EXPRESS_ACCEPT_SECONDS = 5 * 60;

/** Express answer clock turns red strictly under 15 seconds. */
export const EXPRESS_URGENT_SECONDS = 15;

/**
 * Known Express acceptance window length in seconds from `shopAcceptance.windowSeconds`,
 * or null when absent (older API / legacy v1 offer). Never guesses a duration.
 */
export function offerWindowSeconds(order: ExpressFields | null | undefined): number | null {
  const value = order?.shopAcceptance?.windowSeconds;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Remaining fraction (0–1) of an Express offer's answer window. Uses
 * `shopAcceptance.windowSeconds` when the order carries it and falls back to
 * `EXPRESS_ACCEPT_SECONDS` (300 s) when absent. Null when no clock runs.
 */
export function offerWindowFraction(order: ExpressFields, now: Date): number | null {
  const left = offerSecondsLeft(order, now);
  if (left == null) return null;
  const total = offerWindowSeconds(order) ?? EXPRESS_ACCEPT_SECONDS;
  return Math.min(1, Math.max(0, left / total));
}

/** True when an active Express offer has strictly under 15 seconds left. */
export function isExpressOfferUrgent(seconds: number): boolean {
  return seconds > 0 && seconds < EXPRESS_URGENT_SECONDS;
}

/** Plain-language window duration: 60 → "1 minute", 300 → "5 minutes", 3600 → "1 hour". */
export function formatAnswerWindowSeconds(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total === 0) return "0 seconds";
  if (total < 60) {
    return `${total} ${total === 1 ? "second" : "seconds"}`;
  }
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? "minute" : "minutes"}`);
  if (secs > 0) parts.push(`${secs} ${secs === 1 ? "second" : "seconds"}`);
  return parts.join(" ");
}

/* -------------------------------------------------------------------------- */
/* Words on the card                                                           */

export type PaymentKind = "in_app" | "cash" | "voucher";

/**
 * How the client paid. GRIDGO's bounded classification first, then the method
 * on the first payment. A method this portal does not know reads as nothing.
 */
export function paymentKind(
  order: Partial<Pick<Order, "paymentClassification" | "paymentMethod" | "payments">>,
): PaymentKind | null {
  const classified = order.paymentClassification;
  if (classified === "in_app" || classified === "cash" || classified === "voucher") {
    return classified;
  }
  const method = order.payments?.downpayment?.method ?? order.paymentMethod ?? null;
  if (method === "cash") return "cash";
  if (method === "gridgo_voucher") return "voucher";
  if (method === "qr_manual") return "in_app";
  return null;
}

type PaymentChoiceFields = Partial<
  Pick<
    Order,
    | "orderType"
    | "expressOrder"
    | "state"
    | "paymentMethod"
    | "payments"
    | "clientPayment"
    | "paymentClassification"
  >
>;

/** States an accept-first order holds before the client has paid. */
const BEFORE_CLIENT_PAYS = new Set(["supplier_assigned", "awaiting_initial_payment"]);

/**
 * An accept-first Express order (`expressOrder.acceptFlow` 2) whose client has
 * not chosen how to pay yet. The client pays only after the shop accepts, and
 * may then pay by QR or in cash at the counter, so until then the order's
 * default installment (`qr_manual`) says nothing about how this job is paid.
 * It counts as chosen once cash is picked (`counter_cash`, or `cash` in the
 * Staff projection) or a payment was sent (`pending_confirmation` and on).
 * An API without `acceptFlow` reads as chosen, as today.
 */
export function expressPaymentNotChosen(
  order: PaymentChoiceFields | null | undefined,
): boolean {
  if (!order || !isExpressDocumentOrder(order)) return false;
  if (obj(order.expressOrder)?.acceptFlow !== 2) return false;
  if (!order.state || !BEFORE_CLIENT_PAYS.has(order.state)) return false;
  if (order.paymentMethod === "counter_cash" || order.paymentMethod === "cash") return false;
  // A GRIDGO voucher covers it: Staff read that from these two fields alone.
  if (order.paymentMethod === "gridgo_voucher" || order.paymentClassification === "voucher") {
    return false;
  }
  const methods = order.clientPayment?.methods;
  if (Array.isArray(methods) && methods.includes("counter_cash")) return false;
  const first = order.payments?.downpayment;
  if (first?.method === "cash") return false;
  return first?.status == null || first.status === "not_submitted";
}

/** An Express job the client collects at the shop's counter with a code. */
export function isExpressCounterPickup(
  order: Partial<Pick<Order, "orderType" | "fulfillmentMode">> | null | undefined,
): boolean {
  return isExpressDocumentOrder(order) && order?.fulfillmentMode === "pickup";
}

const COUNTER_COLLECTED_STATES = new Set([
  "delivered",
  "issue_window_open",
  "completed",
  "payout_released",
]);

/** True once an Express counter pickup has been collected by the client at the shop counter. */
export function isCollectedCounterPickup(
  order: Partial<Pick<Order, "orderType" | "fulfillmentMode" | "state">> | null | undefined,
): boolean {
  return (
    isExpressCounterPickup(order) &&
    Boolean(order?.state && COUNTER_COLLECTED_STATES.has(order.state))
  );
}

/** The order facts that say how a counter pickup was paid, and whether it is disputed. */
export type CounterPickupPaymentFacts = Partial<
  Pick<
    Order,
    | "orderType"
    | "fulfillmentMode"
    | "paymentMethod"
    | "clientPayment"
    | "payments"
    | "expressOrder"
    | "heldPayment"
  >
>;

/**
 * An Express counter pickup the client pays in cash at the shop. The shop keeps
 * its own price out of that cash and owes GRIDGO the fee, so GRIDGO owes no
 * payout (gridgo-api `src/shop-money.js` gives it an entitlement of 0).
 *
 * The API says so in four places. Any one is enough: missing it would pay the
 * shop twice. Choosing cash is final on the API, so a QR order carries none.
 * Cash on delivery (`order.cash`, paid to a rider) is a different plan.
 */
export function isCashCounterPickup(
  order: CounterPickupPaymentFacts | null | undefined,
): boolean {
  if (!order || !isExpressCounterPickup(order)) return false;
  const methods: unknown = order.clientPayment?.methods;
  const payment = obj(obj(order.expressOrder)?.payment);
  return (
    order.paymentMethod === "counter_cash" ||
    (Array.isArray(methods) && methods.includes("counter_cash")) ||
    Object.values(order.payments ?? {}).some(
      (installment) => installment?.confirmationSource === "counter_cash",
    ) ||
    payment?.method === "cash_at_pickup" ||
    obj(payment?.release)?.method === "cash_at_pickup"
  );
}

/** A counter pickup whose payment the client disputes. It holds the payout on its own. */
export function isDisputedCounterPickup(
  order: CounterPickupPaymentFacts | null | undefined,
): boolean {
  return isExpressCounterPickup(order) && order?.heldPayment?.status === "disputed";
}

export const PAYMENT_NOT_CHOSEN = "Payment not chosen yet";

const PAYMENT_LINE: Record<PaymentKind, string> = {
  in_app: "Paid in app",
  cash: "Cash to the rider",
  voucher: "Paid by voucher",
};

/**
 * How the client pays, in the card's words. Cash on a pickup is taken at the
 * shop's own counter; only a delivery's cash goes to the rider.
 */
export function paymentLine(
  order: PaymentChoiceFields & Partial<Pick<Order, "fulfillmentMode">>,
): string | null {
  if (expressPaymentNotChosen(order)) return PAYMENT_NOT_CHOSEN;
  const methods = order.clientPayment?.methods;
  const counterCash =
    order.paymentMethod === "counter_cash" ||
    (Array.isArray(methods) && methods.includes("counter_cash"));
  const kind = counterCash ? "cash" : paymentKind(order);
  if (kind === "cash" && isExpressCounterPickup(order)) return "Cash at your counter";
  return kind ? PAYMENT_LINE[kind] : null;
}

/** The Express card's action words; the board ticket names the same step. */
export const EXPRESS_READY_VERB = "It's ready";
export const COUNTER_CODE_VERB = "Type code";

/**
 * Nothing to collect at the counter: only when GRIDGO says the client paid in
 * the app or by voucher. A missing method says nothing, because "Don't collect
 * cash" on a guess could cost the shop the job's money.
 */
export function alreadyPaidAtCounter(
  order: Partial<Pick<Order, "paymentClassification" | "paymentMethod" | "payments">>,
): boolean {
  const kind = paymentKind(order);
  return kind === "in_app" || kind === "voucher";
}

export const ALREADY_PAID = "Already paid. Don't collect cash.";

/**
 * Cash the counter takes at hand-over, in minor units, exactly as GRIDGO sends
 * it (`expressOrder.counterCollection.amountMinor`: the shop's price plus the
 * GRIDGO fee). 0 when the client already paid; null when GRIDGO sent nothing,
 * which it does only once the client is on the way (gridgo-api
 * `src/pickup-pin.js`). Never worked out here: the phone app reads the same
 * field (`gridgo-supplier/lib/expressOrder.ts` `pinHandover`).
 */
export function counterCashMinor(
  order: Partial<Pick<Order, "orderType" | "expressOrder">> | null | undefined,
): number | null {
  if (!isExpressDocumentOrder(order)) return null;
  return minorAmount(obj(obj(order?.expressOrder)?.counterCollection)?.amountMinor);
}

/**
 * GRIDGO locked the client's PIN after ten wrong tries
 * (`expressOrder.pickupPinLocked`); it opens again only when Operations resets
 * it and a fresh order says so. Missing reads as not locked.
 */
export function pickupPinLockedByGridgo(
  order: Partial<Pick<Order, "orderType" | "expressOrder">> | null | undefined,
): boolean {
  if (!isExpressDocumentOrder(order)) return false;
  return obj(order?.expressOrder)?.pickupPinLocked === true;
}

/**
 * Whether the hand-over must say the cash was taken. Only when GRIDGO names an
 * amount: saying so on a paid order would confirm cash nobody took, and leaving
 * it out of a cash order is refused (`409 express_cash_confirmation_required`).
 */
export function collectsCashAtCounter(
  order: Partial<Pick<Order, "orderType" | "expressOrder">> | null | undefined,
): boolean {
  return (counterCashMinor(order) ?? 0) > 0;
}

export function fulfilmentLine(order: ExpressFields): string {
  return order.fulfillmentMode === "delivery" ? "Rider delivers" : "Client picks up";
}

/** "24 pages · B&W"; the job's own title when the pages are unknown. */
export function workLine(order: ExpressFields & Pick<Order, "title">): string {
  const view = expressView(order);
  if (!view) return order.title;
  const pages =
    view.totalPages == null
      ? null
      : view.totalPages === 1
        ? "1 page"
        : `${view.totalPages} pages`;
  const colours = new Set(view.prints.map((print) => print.colour).filter(Boolean));
  const colour =
    colours.size === 1
      ? colours.has("bw")
        ? "B&W"
        : "Colour"
      : colours.size > 1
        ? "B&W and colour"
        : null;
  return [pages, colour].filter(Boolean).join(" · ") || order.title;
}

const PAPER: Record<string, string> = { a4: "A4", short: "Short", long: "Long" };
const LAYOUT: Record<string, string> = {
  fit_to_paper: "Fit to page",
  actual_size_centered: "Actual size",
  actual_size_original_position: "Actual size, top-left",
};

/** Paper, sides and copies under the headline, when every file shares them. */
export function settingsLine(order: ExpressFields): string | null {
  const view = expressView(order);
  if (!view || !view.prints.length) return null;
  const prints = view.prints;
  const same = <T,>(pick: (print: ExpressPrint) => T): T | null => {
    const first = pick(prints[0]);
    return prints.every((print) => pick(print) === first) ? first : null;
  };
  const paper = same((print) => print.paper);
  const sides = same((print) => print.sides);
  const copies = same((print) => print.copies);
  return (
    [
      paper ? (PAPER[paper] ?? paper) : null,
      sides === "two" ? "2 sides" : sides === "one" ? "1 side" : null,
      copies != null ? (copies === 1 ? "1 copy" : `${copies} copies`) : null,
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}

/** The print settings for one file, in the order a printer sets them up. */
export function printChips(print: ExpressPrint): string[] {
  return [
    PAPER[print.paper] ?? (print.paper || null),
    print.colour === "bw" ? "B&W" : print.colour === "colour" ? "Colour" : null,
    print.sides === "two" ? "2 sides" : print.sides === "one" ? "1 side" : null,
    print.copies === 1 ? "1 copy" : `${print.copies} copies`,
    print.layout ? (LAYOUT[print.layout] ?? null) : null,
    print.range
      ? print.totalPages
        ? `Pages ${print.range} of ${print.totalPages}`
        : `Pages ${print.range}`
      : null,
  ].filter((chip): chip is string => Boolean(chip));
}

/** Things on To do, said as a count in the title. */
export function todoTitle(count: number): string {
  if (count === 0) return "All done for now";
  return count === 1 ? "1 thing to do" : `${count} things to do`;
}

/** One-tap reasons for Can't do it. GRIDGO takes free text; these are only words. */
export const EXPRESS_DECLINE_REASONS = [
  "Printer is down",
  "Out of paper or ink",
  "Too many jobs right now",
  "Closing soon",
] as const;

export const NO_PENALTY =
  "GRIDGO sends it to the next nearest shop. Nothing goes on your shop's record.";

/* -------------------------------------------------------------------------- */
/* It's ready                                                                  */

/**
 * The transitions behind It's ready. GRIDGO takes `ready_for_dispatch`
 * straight from accepted (gridgo-api#419); an API without that answers
 * `transition_not_allowed`, and the shop's two-step chain (press, then ready)
 * is tried instead.
 */
export function expressReadySteps(order: Order, direct: boolean): string[] {
  if (expressStage(order) !== "working") return [];
  if (direct) return ["ready_for_dispatch"];
  if (order.state === "payment_authorized" || order.state === "supplier_accepted") {
    return ["production", "ready_for_dispatch"];
  }
  return ["ready_for_dispatch"];
}

/** The refusal that means "this API does not take the one-step ready yet". */
export function readyNeedsTwoSteps(error: unknown): boolean {
  return error instanceof ApiError && error.code === "transition_not_allowed";
}

/** The note each step leaves on the client's timeline. */
export const EXPRESS_STEP_NOTE: Record<string, string> = {
  production: "Printing",
  ready_for_dispatch: "Ready",
};

/* -------------------------------------------------------------------------- */
/* The client's code                                                           */

export const COUNTER_CODE_LENGTH = 6;

/** Six digits, leading zeroes kept. */
export function counterCodeDigits(value: string): string {
  return value.replace(/\D/g, "").slice(0, COUNTER_CODE_LENGTH);
}

export type CounterCodeOutcome =
  | { kind: "wrong" }
  | { kind: "locked"; until: Date | null }
  /** GRIDGO has not confirmed the client's payment: no handover yet. */
  | { kind: "unpaid" }
  /** Ten wrong PINs: even the right one waits until Operations resets it. */
  | { kind: "pin_locked" }
  /** GRIDGO wants the cash confirmed with this hand-over. */
  | { kind: "cash_required" }
  | { kind: "other" };

/** What a refused code means, so the screen never reads an error code. */
export function counterCodeOutcome(error: unknown, now: Date = new Date()): CounterCodeOutcome {
  if (!(error instanceof ApiError)) return { kind: "other" };
  if (error.code === "express_pickup_code_mismatch") return { kind: "wrong" };
  if (error.code === "express_pickup_attempts_exceeded") {
    const at = Date.parse(error.detail<string>("retryAfter") ?? "");
    return { kind: "locked", until: Number.isFinite(at) && at > now.getTime() ? new Date(at) : null };
  }
  if (error.code === "payment_required") return { kind: "unpaid" };
  if (error.code === "express_pickup_pin_locked") return { kind: "pin_locked" };
  if (error.code === "express_cash_confirmation_required") return { kind: "cash_required" };
  return { kind: "other" };
}

/* -------------------------------------------------------------------------- */
/* Files and the delete reminder                                               */

/**
 * Files this shop downloaded for the job, newest first, one per file. Only a
 * confirmed download counts: opening a file in the browser saves nothing on
 * the PC, and a signed link being issued is not proof the bytes arrived.
 */
export function downloadedFileIds(
  order: Pick<Order, "fileAccesses">,
  extra: readonly string[] = [],
): string[] {
  const rows = (order.fileAccesses ?? []).filter(
    (row): row is ShopFileAccess => row?.action === "downloaded" && typeof row.fileId === "string",
  );
  rows.sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt));
  return [...new Set([...rows.map((row) => row.fileId), ...extra])];
}

/** The job id GRIDGO recorded for this shop's file reads, when it sent one. */
export function fileAccessJobId(order: Pick<Order, "fileAccesses">, fileId: string): string {
  const rows = order.fileAccesses ?? [];
  return (
    rows.find((row) => row.fileId === fileId && row.jobId)?.jobId ??
    rows.find((row) => row.jobId)?.jobId ??
    // The API reads an empty job id as "every job of this shop on the order".
    ""
  );
}

/** Formats the browser viewer can show and print without saving anything. */
export type ViewerKind = "pdf" | "image" | "download_only";

export function viewerKind(contentType: string | null | undefined): ViewerKind {
  // Only the type GRIDGO detected from the bytes decides; a file name or a
  // client-declared type never makes a file showable (the viewer draws it on
  // this site's own origin). SVG stays a download: it can carry script.
  const type = (contentType ?? "").toLowerCase();
  if (type === "application/pdf") return "pdf";
  if (/^image\/(png|jpeg|webp|gif)$/.test(type)) return "image";
  return "download_only";
}

/** The type the viewer's blob is forced to, whatever the storage server said. */
export function viewerBlobType(kind: ViewerKind, contentType: string | null | undefined): string | null {
  if (kind === "pdf") return "application/pdf";
  if (kind === "image") return (contentType ?? "").toLowerCase();
  return null;
}

export const PRINT_HERE_NOTE = "The file opens in your browser. Nothing is saved on your PC.";
export const IF_YOU_DOWNLOAD_NOTE =
  "Delete it after the job. We'll remind you when you hand it over.";
export const GRIDGO_DELETES_NOTE =
  "GRIDGO deletes the client's files from its side after the job is done.";

/* -------------------------------------------------------------------------- */
/* Keyboard shortcuts                                                          */

/**
 * A shortcut key (A, R) acts only when the person is not typing: never in an
 * input, text area, select or editable region, and never with a modifier.
 */
export function shortcutAllowed(event: {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  repeat?: boolean;
  target: EventTarget | null;
}): boolean {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return false;
  const target = event.target as (HTMLElement & { isContentEditable?: boolean }) | null;
  if (!target || typeof target !== "object" || !("tagName" in target)) return true;
  const tag = String(target.tagName).toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  if (target.isContentEditable) return false;
  // Inside an open dialog or sheet, the page's shortcuts stay quiet.
  if (typeof target.closest === "function" && target.closest("[role=dialog],[role=alertdialog]")) {
    return false;
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/* An API that still gates Express like a regular job                          */

const OLDER_CHAIN_STATES = new Set(["production", "supplier_self_qc"]);

/**
 * True when this Express job still runs the regular chain: it reached
 * `production` (gridgo-api#419 goes straight from accepted to ready), or the
 * API's readiness check still names a shop step (a photo, the finished work,
 * GRIDGO's review). The job page then keeps the regular actions, so the shop
 * can always finish; `orderType` alone never proves the newer rule is live.
 */
export function expressNeedsRegularSteps(
  order: Pick<Order, "state"> & Partial<Pick<Order, "transitionReadiness">>,
): boolean {
  if (OLDER_CHAIN_STATES.has(order.state)) return true;
  return Object.values(order.transitionReadiness ?? {}).some(
    (check) =>
      check != null &&
      typeof check === "object" &&
      readRequirements((check as { missing?: unknown }).missing).some((item) => isShopStep(item.kind)),
  );
}
