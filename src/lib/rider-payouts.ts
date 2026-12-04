/**
 * Rider payouts for Operations and Super Admin (gridgo-api#509, contract
 * `gridgo-api/docs/RIDER_PAYOUTS_API.md`). Every day at the shared payout time
 * GRIDGO groups each rider's finished deliveries into one payout. A person
 * sends the money from the wallet outside GRIDGO, then marks the payout paid
 * with the reference and the receipt, or failed with a reason. Nothing here
 * sends money.
 *
 * Pure helpers only, so the rules the Riders tab shows are testable without a
 * screen. Amounts stay in PHP centavos; format only at the edge.
 */

import { isApiError } from "@/lib/api/client";
import type { RiderPayout, RiderPayoutStatus } from "@/lib/api/types";
import { pesosToMinor } from "@/lib/format";
import type { StatusIconName, StatusTone } from "@/lib/order-state";

type Presented = { label: string; tone: StatusTone; icon: StatusIconName };

/** The three filters, in the order a person works them. `pending` is "To pay". */
export const RIDER_PAYOUT_FILTERS: readonly { status: RiderPayoutStatus; label: string; empty: { title: string; body: string } }[] = [
  {
    status: "pending",
    label: "To pay",
    empty: {
      title: "No rider is waiting to be paid",
      body: "Each day's payouts show here after the payout time, one per rider with finished deliveries.",
    },
  },
  {
    status: "paid",
    label: "Paid",
    empty: { title: "No rider payout recorded yet", body: "A payout shows here once someone marks it paid with its reference." },
  },
  {
    status: "failed",
    label: "Failed",
    empty: {
      title: "No failed payout",
      body: "A payout lands here when the rider had no usable payout QR or a transfer did not go through.",
    },
  },
];

export function riderPayoutFilterOf(value: string | null | undefined): RiderPayoutStatus {
  return RIDER_PAYOUT_FILTERS.find((f) => f.status === value)?.status ?? "pending";
}

/** How a payout reads on its row and panel: status words for the person, never the API code. */
export function riderPayoutState(payout: Pick<RiderPayout, "status" | "blockedReason" | "failureCode">): Presented {
  if (payout.status === "paid") return { label: "Paid", tone: "success", icon: "circle-check" };
  if (payout.status === "failed")
    return payout.failureCode === "missing_payout_qr"
      ? { label: "No payout QR", tone: "error", icon: "circle-x" }
      : { label: "Transfer failed", tone: "error", icon: "circle-x" };
  if (payout.blockedReason === "rider_dispute_open") return { label: "On hold", tone: "warning", icon: "ban" };
  if (payout.blockedReason) return { label: "Cannot pay yet", tone: "warning", icon: "triangle-alert" };
  return { label: "To pay", tone: "info", icon: "clock" };
}

/** Why a pending payout cannot be marked paid, and what to do instead. `null` when it can be paid. */
export function riderPayoutBlocker(payout: Pick<RiderPayout, "status" | "blockedReason">): string | null {
  if (payout.status !== "pending" || !payout.blockedReason) return null;
  switch (payout.blockedReason) {
    case "rider_dispute_open":
      return "A delivery in this payout has an open dispute where the rider may be at fault. Pay it once Operations decides, or mark it failed so the other deliveries join the next run.";
    case "rider_payout_order_removed":
      return "An order in this payout was removed. Mark it failed; the rider's other deliveries join the next run.";
    case "missing_payout_qr":
      return "The rider's payout QR can no longer be used. Mark it failed; the rider is asked to check their payout QR.";
    default:
      return "GRIDGO cannot take a payment for this payout right now. Reload, then mark it failed if it stays blocked.";
  }
}

/** Whose wallet the QR belongs to, as the rider said. */
export function riderHolderWords(holder: string | null | undefined): string | null {
  if (holder === "mine") return "The rider's own account";
  if (holder === "family") return "A family member's account";
  if (holder === "other") return "Someone else's account";
  return null;
}

/** Why a failed payout failed, for Operations. */
export function riderFailureWords(payout: Pick<RiderPayout, "failureCode" | "failureReason">): string {
  if (payout.failureCode === "missing_payout_qr")
    return "The rider had no usable payout QR at the payout time, so nothing could be sent.";
  return payout.failureReason?.trim() || "The transfer did not go through.";
}

export function deliveriesWords(count: number): string {
  return `${count} ${count === 1 ? "delivery" : "deliveries"}`;
}

/** "Rider 3f9a2c" when the API has no name for the account. */
export function riderNameOf(payout: Pick<RiderPayout, "rider">): string {
  return payout.rider.name?.trim() || `Rider ${payout.rider.id.slice(-6)}`;
}

/**
 * What still stops "Mark as paid": the typed amount must equal the prepared
 * one (`409 rider_payout_amount_changed`), and the reference, the receipt and
 * the sent-once tick are all required.
 */
export function riderPaidBlockers(
  amountMinor: number,
  draft: { typedAmount: string; reference: string; hasReceipt: boolean; confirmed: boolean },
): string[] {
  const typed = pesosToMinor(draft.typedAmount);
  return [
    ...(typed === null
      ? ["Type the amount you sent, from the receipt."]
      : typed !== amountMinor
        ? ["The amount sent must be exactly the payout amount. If a different amount went out, do not mark it paid."]
        : []),
    ...(!draft.reference.trim() ? ["Enter the transfer reference from the receipt."] : []),
    ...(!draft.hasReceipt ? ["Add the receipt screenshot."] : []),
    ...(!draft.confirmed ? ["Tick that you sent it once."] : []),
  ];
}

/** Sums one page of payouts for the list header. */
export function riderPayoutTotals(payouts: Pick<RiderPayout, "amountMinor" | "deliveryCount" | "blockedReason">[]) {
  return payouts.reduce(
    (t, p) => ({
      amountMinor: t.amountMinor + p.amountMinor,
      deliveries: t.deliveries + p.deliveryCount,
      blocked: t.blocked + (p.blockedReason ? 1 : 0),
    }),
    { amountMinor: 0, deliveries: 0, blocked: 0 },
  );
}

const ERROR_COPY: Record<string, string> = {
  rider_payout_closed: "Someone already recorded a different outcome for this payout. Reload to see what was recorded.",
  rider_payout_amount_changed:
    "The amount must be exactly the payout amount. If a different amount went out, do not mark it paid; reload and check.",
  rider_payout_not_found: "That payout is no longer listed. Reload the list.",
  rider_payout_scope_mismatch: "This payout belongs to the other data set (test or live). Reload the list.",
  rider_dispute_open: "A delivery in this payout now has an open dispute. Wait for the decision, or mark the payout failed.",
  rider_payout_order_removed: "An order in this payout was removed. Mark the payout failed instead.",
  missing_payout_qr: "The rider's payout QR can no longer be used. Mark the payout failed instead.",
  payout_reference_required: "Enter the transfer reference from the receipt.",
  payout_reference_conflict: "That reference is already recorded on another rider payout. Check the receipt and type its own reference.",
  invalid_payout_reference: "That reference is too long. Copy only the reference number the wallet shows.",
  payout_receipt_required: "Add the receipt screenshot.",
  invalid_payout_receipt: "The receipt did not upload properly. Choose the screenshot again.",
  file_already_attached: "That receipt is already used on another payout. Upload the screenshot again.",
  reason_required: "Write what happened, up to 2,000 characters.",
  invalid_payout_status: "That filter is not available. Reload the page.",
  invalid_payout_page: "That page of payouts is not available. Reload the page.",
};

export function riderPayoutErrorMessage(err: unknown, fallback: string): string {
  if (isApiError(err)) {
    if (err.code && ERROR_COPY[err.code]) return ERROR_COPY[err.code];
    if (err.kind === "forbidden") return "Your account cannot do this here.";
    if (err.kind === "server") return "GRIDGO's server had a problem. Nothing new was recorded; try again in a moment.";
  }
  if (err instanceof TypeError || (err instanceof Error && err.name === "AbortError"))
    return "The connection dropped before GRIDGO answered. Reload to see whether it was recorded before trying again.";
  return fallback;
}

/** An API without rider payouts yet. */
export function riderPayoutsUnavailable(err: unknown): boolean {
  return isApiError(err) && err.status === 404 && (!err.code || err.code === "not_found");
}
