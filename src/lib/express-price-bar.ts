/**
 * The Express price bar in the client chat (shop redesign plan PR 14, D6-A).
 * It offers a new price only where GRIDGO takes one (gridgo-api
 * `docs/EXPRESS_API.md`, "Price discussion" and "Lowering the price"), and
 * mirrors gridgo-supplier `lib/priceLowering.ts` and `lib/priceDiscussion.ts`:
 *
 * - **A lower price applies at once**, with no Agree, while GRIDGO's
 *   `expressPriceLoweringEnabled` switch is on: inside an open price talk,
 *   where it is also the shop's acceptance, or in the client's unpaid Pay
 *   window. Off, missing or unread: nothing lower is ever offered.
 * - **A higher price is one card** the client agrees to, only inside a price
 *   talk with no card sent yet, and needs a reason.
 * - **Locked once the client starts paying.** A shop cannot see the tap on
 *   Pay, so `409 express_price_payment_started` is how the screen learns it.
 * - **The Owner only.** Staff and Managers never see the shop's money, and
 *   GRIDGO refuses them a lower price (`403 shop_owner_required`).
 *
 * The web never starts a price talk: that changes the offer's answer clock,
 * which the shop phone owns. GRIDGO's clocks are drawn, never computed.
 */

import { isApiError } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";

export type PriceReason =
  "heavy_ink_or_photos" | "special_paper" | "file_needs_fixing" | "other";

export const PRICE_REASONS: readonly { value: PriceReason; label: string }[] = [
  { value: "heavy_ink_or_photos", label: "Heavy ink or photos" },
  { value: "special_paper", label: "Special paper" },
  { value: "file_needs_fixing", label: "File needs fixing" },
  { value: "other", label: "Other" },
];

export const PRICE_NOTE_MAX = 100;

export type PriceTalk = {
  status: string;
  deadlineAt: string | null;
  /** The shop's printing price before the talk; null when GRIDGO kept it back. */
  listedPrintingMinor: number | null;
  /** True once the one higher-price card is sent. */
  offerSent: boolean;
};

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : null;
const minor = (value: unknown): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;

/** A price talk as GRIDGO sends it, on the order or on the chat read. */
export function parsePriceTalk(raw: unknown): PriceTalk | null {
  const row = obj(raw);
  if (!row || typeof row.status !== "string" || !row.status) return null;
  return {
    status: row.status,
    deadlineAt: typeof row.deadlineAt === "string" ? row.deadlineAt : null,
    listedPrintingMinor: minor(row.listedPrintingMinor),
    offerSent: obj(row.offer) !== null,
  };
}

/** GRIDGO's rollout switch for lower prices. Only an explicit `true` turns it on. */
export function priceLoweringSwitchedOn(settings: unknown): boolean {
  return obj(settings)?.expressPriceLoweringEnabled === true;
}

/**
 * The printing price GRIDGO compares a new price with: the printing on the
 * shop's extras, else the shop's price on the order.
 */
export function priceInForce(
  order: Pick<Order, "supplierPriceMinor" | "expressOrder">,
): number | null {
  const extras = obj(obj(order.expressOrder)?.shopExtras);
  return minor(extras?.printingMinor) ?? minor(order.supplierPriceMinor);
}

/** The client has started paying, as far as the shop's read can tell. */
export function paymentStartedOnRead(order: Pick<Order, "state" | "payments">): boolean {
  if (order.state === "payment_authorized" || order.state === "initial_payment_review")
    return true;
  const initial = (
    order.payments as
      Record<string, { status?: string; submittedAt?: string | null }> | undefined
  )?.initial;
  return Boolean(initial && (initial.status !== "not_submitted" || initial.submittedAt));
}

export type PriceBarMode = "lower" | "raise" | "either";
export type PriceBarWindow = "discussion" | "payment";

export type PriceBarState =
  | {
      kind: "open";
      mode: PriceBarMode;
      window: PriceBarWindow;
      /** What a lower price is compared with. */
      currentMinor: number;
      /** What a higher card must beat; null outside a price talk. */
      listedMinor: number | null;
    }
  /** The client started paying, or GRIDGO refused for good: the price stays. */
  | { kind: "locked"; line: string };

const PAYING_STATES = new Set(["awaiting_initial_payment", "initial_payment_review"]);

function isAcceptFirstExpress(order: Order): boolean {
  return order.orderType === "express" && obj(order.expressOrder)?.acceptFlow === 2;
}

function before(at: string | null | undefined, now: Date): boolean {
  const deadline = Date.parse(at ?? "");
  return Number.isFinite(deadline) && deadline > now.getTime();
}

/**
 * Whether the bar shows, and what it takes. Null whenever GRIDGO would
 * refuse any new price: not the Owner, not an accept-first Express order,
 * Ask price, group or basket orders, rider cash, or no window open.
 */
export function priceBarState(
  order: Order | null | undefined,
  {
    owner,
    switchOn,
    locked = null,
    talk = parsePriceTalk(obj(order?.expressOrder)?.priceDiscussion),
    now = new Date(),
  }: {
    owner: boolean;
    switchOn: boolean;
    /** GRIDGO's refusal on this screen that closes the bar for good (`locksPrice`). */
    locked?: string | null;
    /** A fresher talk than the order's own, such as the chat read's. */
    talk?: PriceTalk | null;
    now?: Date;
  },
): PriceBarState | null {
  if (!order || !owner || !isAcceptFirstExpress(order)) return null;
  const express = obj(order.expressOrder);
  if (express?.askPrice || order.groupOrder || order.basketId || order.cash) return null;
  if (locked) return { kind: "locked", line: locked };
  if (paymentStartedOnRead(order)) {
    return PAYING_STATES.has(order.state)
      ? { kind: "locked", line: PRICE_LOCKED_LINE }
      : null;
  }
  const current = priceInForce(order);
  if (current == null) return null;

  const talking =
    (talk?.status === "discussing" || talk?.status === "price_sent") &&
    before(talk.deadlineAt, now);
  if (talking) {
    const canRaise =
      talk.status === "discussing" && !talk.offerSent && talk.listedPrintingMinor != null;
    const mode: PriceBarMode | null = switchOn
      ? canRaise
        ? "either"
        : "lower"
      : canRaise
        ? "raise"
        : null;
    if (!mode) return null;
    return {
      kind: "open",
      mode,
      window: "discussion",
      currentMinor: current,
      listedMinor: talk.listedPrintingMinor,
    };
  }
  if (
    switchOn &&
    order.state === "awaiting_initial_payment" &&
    order.shopAcceptance?.status === "accepted" &&
    before(typeof express?.payBy === "string" ? express.payBy : null, now)
  ) {
    return {
      kind: "open",
      mode: "lower",
      window: "payment",
      currentMinor: current,
      listedMinor: null,
    };
  }
  return null;
}

export type PriceDraft =
  { ok: true; minor: number; lower: boolean } | { ok: false; error: string };

/**
 * The price as typed, against what the bar takes. Pesos with at most two
 * decimals; a lower price must be below the price now, a card above the
 * listed price.
 */
export function readPriceDraft(
  value: string,
  state: Extract<PriceBarState, { kind: "open" }>,
): PriceDraft {
  const cleaned = value.replace(/[₱,\s]/g, "");
  if (!cleaned) return { ok: false, error: "Type the new total printing price." };
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: "Type the price in pesos, like 550 or 550.50." };
  }
  const [whole, cents = ""] = cleaned.split(".");
  const amount = Number(whole) * 100 + Number(cents.padEnd(2, "0"));
  if (!Number.isSafeInteger(amount) || amount < 1) {
    return { ok: false, error: "Type a price above ₱0." };
  }
  const { mode, currentMinor, listedMinor } = state;
  if (amount < currentMinor && mode !== "raise")
    return { ok: true, minor: amount, lower: true };
  if (mode !== "lower" && listedMinor != null && amount > listedMinor) {
    return { ok: true, minor: amount, lower: false };
  }
  if (mode === "lower") {
    return {
      ok: false,
      error: `Type a price below ${formatPhp(currentMinor)}, the price now.`,
    };
  }
  if (mode === "raise") {
    return {
      ok: false,
      error: `Type a price above ${formatPhp(listedMinor ?? currentMinor)}, your listed price.`,
    };
  }
  return { ok: false, error: `That is the price now. Type a lower or a higher price.` };
}

/** The question before a lower price goes out: it cannot go back up. */
export function lowerPriceConfirm(
  oldMinor: number,
  newMinor: number,
  window: PriceBarWindow,
) {
  const next = formatPhp(newMinor);
  return {
    question: `Lower your price from ${formatPhp(oldMinor)} to ${next}?`,
    consequence:
      window === "discussion"
        ? `This also accepts the job at ${next}. It applies at once, and you can't raise the price again.`
        : "The client pays the new total. It applies at once, and you can't raise the price again.",
    confirmLabel: `Lower to ${next}`,
    cancelLabel: "Keep my price",
  };
}

/** What the bar says above its field. */
export function priceBarHint(state: Extract<PriceBarState, { kind: "open" }>): string {
  switch (state.mode) {
    case "lower":
      return "A lower price applies at once. The client sees the new total and does not need to agree.";
    case "raise":
      return "Send the price you agreed in chat. The client taps Agree; until then your listed price stays.";
    default:
      return "A lower price applies at once. A higher price waits for the client to Agree.";
  }
}

export const PRICE_LOCKED_LINE = "The client has started paying, so the price is locked.";

/** Why GRIDGO refused a new price, in the shop's words. */
export function priceBarError(error: unknown, lower: boolean): string {
  const code = isApiError(error) ? error.code : null;
  switch (code) {
    case "express_price_payment_started":
      return PRICE_LOCKED_LINE;
    case "shop_owner_required":
      return "Only the shop Owner can change the price.";
    case "express_price_lower_voucher":
      return "This order uses a voucher, so its price cannot be lowered.";
    case "express_price_lower_unavailable":
      return "This order's price can't be lowered.";
    case "express_price_below_minimum":
      return "That price is too low for this order. Try a higher price.";
    case "express_delivery_minimum_not_met":
      return "That is below the delivery minimum for this order. Try a higher price.";
    case "express_payment_expired":
      return "The client's time to pay is over. The price can't change now.";
    case "express_price_discussion_closed":
    case "express_price_discussion_expired":
      return "The price talk is over, so this job is no longer open for a new price.";
    case "express_price_must_increase":
      return lower
        ? "The price changed just now. Check it and try again."
        : "Make the new price higher than your listed price.";
    case "express_price_offer_used":
      return "You already sent a price on this job.";
    case "express_price_unpayable":
      return "The client can't pay this total right now. Try a lower price.";
    case "special_instructions_acknowledgement_required":
      return "Read the client's notes on the ticket first.";
    case "artwork_file_check_required":
      return "GRIDGO is still checking the client's file. Try again in a moment.";
    case "shop_new_jobs_paused":
      return "New jobs are paused for your shop. Check Money for what is due.";
    case "invalid_express_price_offer":
    case "invalid_request":
      return "Check the price, the reason and the note.";
    default:
      return isApiError(error)
        ? "GRIDGO could not take this price. Check the chat and try again."
        : "Could not send the price. Check your connection and try again.";
  }
}

/** A refusal after which no new price can go through on this job. */
export function locksPrice(error: unknown): boolean {
  const code = isApiError(error) ? error.code : null;
  return (
    code === "express_price_payment_started" ||
    code === "shop_owner_required" ||
    code === "express_price_lower_unavailable" ||
    code === "express_payment_expired"
  );
}
