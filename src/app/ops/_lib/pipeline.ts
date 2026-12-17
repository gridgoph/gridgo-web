/**
 * One queue, four steps.
 *
 * Operations used to work an order across three destinations: a payments queue
 * to confirm the transfer, a QA queue to check the artwork, and a matching
 * screen to pick a shop. Matching is gone -- GRIDGO chooses the press -- and the
 * other two are the same order at two moments of the same job, so they are one
 * queue filtered by where the order has got to.
 *
 * The order of the steps is the order the work actually happens in, and it is
 * not arbitrary: the money is confirmed before anyone looks at the artwork, and
 * the shop does not see the job until both are done.
 *
 * Pure functions -- no React, no fetch.
 */

import type { OperatingHours, Order, PaymentInstallment } from "@/lib/api/types";
import { paymentIsSettled } from "@/lib/api/constraints";
import { isCollectedCounterPickup, isExpressCounterPickup } from "@/lib/express-shop";
import { addOpeningMs, isOpenAt, manilaWhenFrom } from "@/lib/operating-hours";
import { balanceNotRequired, listedInstallments, paymentOf } from "@/lib/payments";
import { shopProofFileIds } from "@/lib/payout-proofs";
import {
  canAddProgressPhoto,
  productionPhotoMissing,
  productionProgressOf,
  progressPhotoCount,
} from "@/lib/production-progress";
import {
  awaitingFinishedReview,
  finishedReviewQueue,
  finishedReviewStatus,
} from "@/lib/shop-handover";
import {
  pinChangeOf,
  pinDispatchBlocker,
  pinPaymentAwaitingOperations,
} from "@/lib/delivery-pin";
import { changePaymentAwaitingStaff, changeRequestsOf } from "@/lib/order-changes";

export type Stage = "payment" | "qa" | "production" | "delivery" | "done";

export type StageDefinition = {
  id: Stage;
  label: string;
  /** What Operations is waiting on, or doing, at this stage. */
  hint: string;
};

/** Left to right, in the order an order passes through them. */
export const STAGES: readonly StageDefinition[] = [
  { id: "payment", label: "Payment", hint: "A transfer is waiting on your decision." },
  {
    id: "qa",
    label: "Quality check",
    hint: "Artwork and specification need checking before a shop sees them.",
  },
  {
    id: "production",
    label: "With the shop",
    hint: "Accepted and being printed. Nothing for you to do.",
  },
  {
    id: "delivery",
    label: "Delivery",
    hint: "On its way, or waiting out the issue window.",
  },
  { id: "done", label: "Finished", hint: "Completed, paid out, or cancelled." },
] as const;

const STAGE_BY_STATE: Record<string, Stage> = {
  // Money. Everything before Operations has confirmed the client's transfer.
  draft: "payment",
  submitted: "payment",
  awaiting_initial_payment: "payment",
  initial_payment_review: "payment",
  awaiting_downpayment: "payment",
  downpayment_review: "payment",
  awaiting_checkout: "payment",

  // Artwork. Confirmed money, not yet handed to a shop.
  needs_qa: "qa",
  client_correction: "qa",
  proof_approval: "qa",

  // The shop's own work, from being offered the job to setting it down for a rider.
  approved_for_matching: "production",
  supplier_assigned: "production",
  payment_authorized: "production",
  production: "production",
  supplier_self_qc: "production",
  ready_for_dispatch: "production",

  rider_assigned: "delivery",
  picked_up: "delivery",
  out_for_delivery: "delivery",
  // On our own counter, still travelling as far as the pipeline is concerned:
  // it is not done until the client has it.
  awaiting_collection: "delivery",
  delivered: "delivery",
  issue_window_open: "delivery",

  completed: "done",
  payout_released: "done",
  cancelled: "done",
};

export function stageOf(order: Pick<Order, "state">): Stage {
  return STAGE_BY_STATE[order.state] ?? "production";
}

/**
 * Whether this stage is waiting on Operations, as opposed to on a shop, a rider
 * or a clock. A queue that counts work nobody can act on teaches people to stop
 * reading the counts.
 */
export function stageNeedsOperations(order: Order): boolean {
  // A client's QR transfer for a dearer delivery pin waits on a person here,
  // and no rider can be assigned until it is decided.
  if (pinPaymentAwaitingOperations(order)) return true;
  // So does a client's QR transfer for an approved change to the job.
  if (changePaymentAwaitingStaff(order)) return true;
  const stage = stageOf(order);
  if (stage === "payment") {
    return paymentOf(order, "downpayment")?.status === "pending_confirmation";
  }
  if (stage === "qa") {
    // A correction is with the client; only a fresh check is ours.
    return order.state === "needs_qa";
  }
  // An order that has stalled where it should not have is worth surfacing, but
  // that is the recovery desk's job rather than this queue's.
  return false;
}

/**
 * The next thing Operations can do with this order, or null when the next
 * move belongs to someone else.
 *
 * An order is in at most one group. The groups are the kinds of work this
 * queue already knows how to name. They are not a ranking: a late job is not
 * in any of them, and lateness stays on the late-production desk.
 */
export type OperationsAction =
  | "confirm_payment"
  | "check_artwork"
  | "review_finished"
  | "assign_rider";

export const OPERATIONS_ACTIONS: readonly OperationsAction[] = [
  "confirm_payment",
  "check_artwork",
  "review_finished",
  "assign_rider",
];

export const OPERATIONS_ACTION_LABEL: Record<OperationsAction, string> = {
  confirm_payment: "Confirm payment",
  check_artwork: "Check the artwork",
  review_finished: "Review finished work",
  assign_rider: "Assign rider",
};

/**
 * The order's own installment waiting on a decision, downpayment first, at any
 * stage: a 75/25 balance arrives while the order is printing or on the road.
 * Finished and cancelled orders owe no decision here.
 */
export function pendingInstallment(order: Order): PaymentInstallment | null {
  if (stageOf(order) === "done") return null;
  for (const installment of listedInstallments(order)) {
    if (paymentOf(order, installment)?.status === "pending_confirmation") return installment;
  }
  return null;
}

/** An installment, pin payment, or change payment is waiting to be confirmed. */
export function paymentAwaitingConfirmation(order: Order): boolean {
  if (stageOf(order) === "done") return false;
  if (pinPaymentAwaitingOperations(order)) return true;
  if (changePaymentAwaitingStaff(order)) return true;
  return pendingInstallment(order) !== null;
}

/** What the queue knows beyond the order. */
export type QueueContext = {
  hours?: OperatingHours | null;
  nowMs?: number;
  /**
   * The ready orders the API would hand a rider now: the ids from
   * `GET /dispatch/offers`, which applies GRIDGO's hours (to orders that
   * snapshot them) and the shop's dispatch hours. Null or absent when it could
   * not be read, and then nothing is assumed: the API decides on the click.
   */
  dispatchable?: ReadonlySet<string> | null;
};

/**
 * A stop the API puts on dispatch, read from fields it projects
 * (`dispatchWorkHeld`), or the API leaving the order out of its dispatch
 * offers (hours). The pin payment is not here: it is a confirmation, and that
 * is Operations' work.
 */
export type WorkHold = "deadline_request" | "shop_change" | "refund" | "not_offered";

export function workHoldOf(order: Order, context: QueueContext = {}): WorkHold | null {
  // `409 reschedule_fulfillment_stopped`
  if (order.rescheduleRequest?.workHeld) return "deadline_request";
  // `409 shop_recovery_pending`: any recovery not yet accepted.
  if (order.shopRecovery && order.shopRecovery.status !== "accepted") return "shop_change";
  // An active refund request, or a settlement already approved. An adjustment
  // (a delivery-pin credit) stops nothing.
  if (
    order.refundHold ||
    (order.refundDisposition && order.refundDisposition !== "delivery_adjustment")
  ) {
    return "refund";
  }
  // Hours: the API's own offer list, never inferred from GRIDGO's schedule,
  // which binds only orders that snapshot it (`409 outside_operating_hours`,
  // `outside_shop_hours`). A pin blocker keeps its own wording.
  if (
    order.state === "ready_for_dispatch" &&
    context.dispatchable &&
    !context.dispatchable.has(order.id) &&
    // Offers leave out test orders for a real account, so they say nothing
    // about a test order's hours.
    !order.reviewData &&
    pinDispatchBlocker(order) === null
  ) {
    return "not_offered";
  }
  return null;
}

/** Short, calm, and in the queue's own words. */
export function workHoldLabel(
  hold: WorkHold,
  context: QueueContext = {},
): string {
  if (hold === "deadline_request") return "Paused: deadline request";
  if (hold === "shop_change") return "Paused: shop change";
  if (hold === "refund") return "Paused: refund";
  const now = context.nowMs ?? Date.now();
  // GRIDGO closed is the likeliest reason, and its opening is a fact. With
  // GRIDGO open, it is the shop's hours.
  if (context.hours && !isOpenAt(context.hours.schedule, now)) {
    const opens = addOpeningMs(context.hours.schedule, now, 0);
    if (opens !== null) return `Dispatch ${manilaWhenFrom(opens, now)}`;
  }
  return "Dispatch when the shop opens";
}

export function operationsAction(
  order: Order,
  context: QueueContext = {},
): OperationsAction | null {
  // Artwork is this order's group even when a payment is also open, so the
  // file check is not listed twice.
  if (order.state === "needs_qa") return "check_artwork";
  if (paymentAwaitingConfirmation(order)) return "confirm_payment";
  if (awaitingFinishedReview(order)) return "review_finished";
  // The client collects a counter pickup at the shop, so it never needs a rider.
  // A pending pin payment is a confirmation, above. The API refuses assignment
  // while that payment waits (`409 delivery_pin_payment_pending`), and while
  // a deadline request, a shop change, a refund or dispatch hours stop work.
  if (
    order.state === "ready_for_dispatch" &&
    !isExpressCounterPickup(order) &&
    pinDispatchBlocker(order) === null &&
    workHoldOf(order, context) === null
  ) {
    return "assign_rider";
  }
  return null;
}

/** Earliest submitted proof, or when the order last moved if no proof time exists. */
export function confirmPaymentWaitAt(order: Order): string {
  const times: string[] = [];
  const installment = pendingInstallment(order);
  const submittedAt = installment ? paymentOf(order, installment)?.submittedAt : null;
  if (submittedAt) times.push(submittedAt);
  const pinPayment = pinChangeOf(order)?.payment;
  if (pinPaymentAwaitingOperations(order) && pinPayment?.submittedAt) {
    times.push(pinPayment.submittedAt);
  }
  for (const request of changeRequestsOf(order)) {
    if (request.status === "pending_confirmation" && request.payment?.submittedAt) {
      times.push(request.payment.submittedAt);
    }
  }
  times.sort();
  return times[0] || order.updatedAt || "";
}

/** One action's orders, oldest wait first. Artwork keeps the file check's own order. */
export function ordersForAction(
  orders: readonly Order[],
  action: OperationsAction,
  context: QueueContext = {},
): Order[] {
  const matched = orders.filter((order) => operationsAction(order, context) === action);
  if (action === "confirm_payment") {
    return [...matched].sort(
      (a, b) =>
        confirmPaymentWaitAt(a).localeCompare(confirmPaymentWaitAt(b)) ||
        a.id.localeCompare(b.id),
    );
  }
  if (action === "review_finished") return finishedReviewQueue(matched);
  if (action === "assign_rider") {
    return [...matched].sort(
      (a, b) => (a.updatedAt || "").localeCompare(b.updatedAt || "") || a.id.localeCompare(b.id),
    );
  }
  return matched;
}

/**
 * Whether the queue's stage tab lists this order.
 *
 * The Payment tab lists and counts only orders with a payment waiting to be
 * confirmed (`operationsAction(order) === "confirm_payment"`): regular or
 * Express receipts waiting on Operations, 75/25 balances, and pin/change
 * transfers — never orders in QA review or orders with no payment submitted.
 * Every other tab follows the stage the order's state names.
 */
export function inQueueStage(order: Order, stage: Stage): boolean {
  if (stage === "payment") {
    return operationsAction(order) === "confirm_payment";
  }
  return stageOf(order) === stage;
}

export function ordersInStage(orders: readonly Order[], stage: Stage): Order[] {
  return orders.filter((order) => inQueueStage(order, stage));
}

/** Each tab's total: the orders its table lists (`inQueueStage`). */
export function stageCounts(orders: readonly Order[]): Record<Stage, number> {
  const counts: Record<Stage, number> = {
    payment: 0,
    qa: 0,
    production: 0,
    delivery: 0,
    done: 0,
  };
  for (const order of orders) {
    for (const entry of STAGES) if (inQueueStage(order, entry.id)) counts[entry.id] += 1;
  }
  return counts;
}

/**
 * How many orders in this stage are waiting on Operations.
 *
 * A stage total counts every order at that step. This counts only the ones in
 * an action group, including a rider to assign and finished work to review.
 */
export function actionableCount(
  orders: readonly Order[],
  stage: Stage,
  context: QueueContext = {},
): number {
  return orders.filter(
    (order) => inQueueStage(order, stage) && operationsAction(order, context) !== null,
  ).length;
}

/**
 * How many orders, across every stage, are waiting on Operations right now.
 *
 * This is the number on the rail's Orders pill. It counts the same orders as
 * the action groups, so the pill and the page agree. A job that is only with
 * the shop, only with a rider, or only late is not one of them.
 */
export function waitingOnOperationsCount(
  orders: readonly Order[],
  context: QueueContext = {},
): number {
  return orders.filter((order) => operationsAction(order, context) !== null).length;
}

export type StepStatus = "done" | "current" | "locked";

export type WorkspaceStep = {
  id: Stage;
  label: string;
  status: StepStatus;
};

/**
 * The four steps as one order sees them.
 *
 * Everything behind the order's own stage is done, the stage it is in is
 * current, and everything ahead is locked -- so only one step is ever
 * actionable, and a screen cannot invite somebody to approve artwork on an
 * order whose payment has not cleared.
 */
export function stepsFor(order: Pick<Order, "state">): WorkspaceStep[] {
  const stage = stageOf(order);
  const currentIndex = STAGES.findIndex((entry) => entry.id === stage);
  return STAGES.filter((entry) => entry.id !== "done").map((entry, index) => ({
    id: entry.id,
    label: entry.label,
    status: index < currentIndex ? "done" : index === currentIndex ? "current" : "locked",
  }));
}

/** A cancelled order is finished, but it did not finish well. */
export function isCancelled(order: Pick<Order, "state">): boolean {
  return order.state === "cancelled";
}

// ---------------------------------------------------------------------------
// One line per step, readable with the step closed
// ---------------------------------------------------------------------------

/**
 * What a closed step should still tell Operations: the outcome if it is
 * behind, the wait if it is ahead, the ask if it is now. Short, plain, and
 * specific to this order — the step's generic hint is the fallback, not the
 * summary.
 */
export function stageSummary(
  order: Pick<
    Order,
    | "state"
    | "payments"
    | "balanceMinor"
    | "downpaymentPercent"
    | "totalMinor"
    | "timeline"
    | "payoutMilestones"
    | "deliveryEvidence"
    | "pickupChecklist"
    | "issueWindowExpiresAt"
    | "readyAt"
    | "cancelledAt"
  > &
    Partial<
      Pick<
        Order,
        | "productionProgress"
        | "handoverFlow"
        | "shopHandover"
        | "supplierId"
        | "orderType"
        | "fulfillmentMode"
      >
    >,
  stage: Exclude<Stage, "done">,
  formatMoney: (minor: number) => string,
  formatWhen: (iso: string) => string,
): string {
  const current = stageOf(order);
  const currentIndex = STAGES.findIndex((entry) => entry.id === current);
  const index = STAGES.findIndex((entry) => entry.id === stage);
  const status: StepStatus =
    index < currentIndex ? "done" : index === currentIndex ? "current" : "locked";

  if (stage === "payment") {
    const downpayment = paymentOf(order, "downpayment");
    const balance = paymentOf(order, "balance");
    const settled = paymentIsSettled;
    // Paid up front there is one payment, and it is the whole order.
    const first = balanceNotRequired(order) ? "Full payment" : "Downpayment";
    if (!downpayment && !balance) return "No payment set up yet.";
    if (downpayment?.status === "pending_confirmation") {
      return `${first} of ${formatMoney(downpayment.amountMinor)} is waiting on you.`;
    }
    if (balance?.status === "pending_confirmation") {
      return `Balance of ${formatMoney(balance.amountMinor)} is waiting on you.`;
    }
    if (settled(downpayment) && (!balance || settled(balance))) {
      return `Paid in full, ${formatMoney(order.totalMinor)} in.`;
    }
    if (settled(downpayment) && balance) {
      return `Downpayment in. Balance of ${formatMoney(balance.amountMinor)} not sent yet.`;
    }
    if (downpayment) {
      return `${first} of ${formatMoney(downpayment.amountMinor)} not sent yet.`;
    }
    return "Waiting on the client.";
  }

  if (stage === "qa") {
    if (order.state === "client_correction")
      return "Sent back to the client for changes.";
    if (order.state === "proof_approval")
      return "Artwork is with the client for approval.";
    if (status === "current") return "Four checks, then approve or send it back.";
    if (status === "locked") return "Opens once the payment is confirmed.";
    const approved = [...(order.timeline ?? [])]
      .reverse()
      .find(
        (entry) =>
          entry.state === "supplier_assigned" || entry.state === "approved_for_matching",
      );
    return approved
      ? `Approved ${formatWhen(approved.at)}.`
      : "Approved and sent to the shop.";
  }

  if (stage === "production") {
    // Pictures, not stages: a stage can carry many.
    const proofCount = shopProofFileIds(order).size;
    const progress = productionProgressOf(order);
    // The gallery is what a shop must send before packing, so once the API
    // reports it, it is what the closed row counts. An older API keeps the
    // proof count.
    const filed = progress
      ? productionPhotoMissing(order)
        ? canAddProgressPhoto(order)
          ? "No progress photo from the shop yet."
          : "Moved on with no progress photo from the shop."
        : `${progressPhotoCount(progress.photos.length)} from the shop.`
      : proofCount === 0
        ? null
        : `${proofCount === 1 ? "One proof" : `${proofCount} proofs`} on file from the shop.`;
    if (status === "locked") return "Opens once the artwork is approved.";
    if (order.state === "supplier_assigned")
      return "Waiting for the shop to accept the job.";
    if (order.state === "payment_authorized")
      return "Shop has accepted. Printing starts next.";
    // Express counter pickups carry `handoverFlow: "rider_packs"` and
    // `productionProgress` from the server, but have no photo step and no rider.
    if (isExpressCounterPickup(order)) {
      if (order.state === "cancelled") {
        return order.cancelledAt
          ? `Cancelled ${formatWhen(order.cancelledAt)}.`
          : "Order cancelled.";
      }
      const review = finishedReviewStatus(order);
      if (review === "pending") return "Finished work is waiting for your review.";
      if (review === "sent_back") return "Sent back to the shop. Waiting for new photos.";
      if (order.state === "production") return "Being printed now.";
      if (order.state === "supplier_self_qc") return "Being prepared for counter pickup.";
      if (order.state === "ready_for_dispatch") {
        return "Ready at the shop counter for the client's pickup code.";
      }
      if (isCollectedCounterPickup(order)) {
        return order.readyAt
          ? `Ready ${formatWhen(order.readyAt)}. Client collected at the shop counter.`
          : "Client collected at the shop counter with their pickup code.";
      }
      return "With the shop.";
    }
    // Rider-packs handover (SHOP_HANDOVER_API.md): GRIDGO reviews the
    // finished, unpacked work, and nothing is packed at the shop.
    if (order.handoverFlow === "rider_packs") {
      const review = finishedReviewStatus(order);
      if (review === "pending") return "Finished work is waiting for your review.";
      if (review === "sent_back") return "Sent back to the shop. Waiting for new photos.";
      // A progress photo is not what this flow waits on: the finished work is.
      if (order.state === "production")
        return "Being printed. No photos of the finished work from the shop yet.";
      if (order.state === "supplier_self_qc" && review === "approved")
        return "Finished work approved. The shop marks it ready for rider pickup.";
      if (order.state === "ready_for_dispatch")
        return "Ready for rider pickup. The rider checks it unpacked and packs it at the shop.";
    }
    if (order.state === "production") return filed ?? "Being printed now.";
    if (order.state === "supplier_self_qc")
      return filed ?? "Packing at the shop (older flow).";
    if (order.state === "ready_for_dispatch")
      return (
        filed ??
        "Packed and waiting for a rider. Supplier and rider check it together at pickup."
      );
    if (status === "done") {
      const handed = order.readyAt
        ? `Handed over ${formatWhen(order.readyAt)}.`
        : "Handed over to a rider.";
      if (progress && productionPhotoMissing(order)) {
        return `${handed} No progress photo was sent.`;
      }
      return filed ? `${handed} ${filed}` : handed;
    }
    return filed ?? "With the shop.";
  }

  // delivery
  if (isExpressCounterPickup(order) && order.state === "cancelled") {
    return "Order cancelled before collection.";
  }
  if (status === "locked") {
    return isExpressCounterPickup(order)
      ? "Opens once the client collects at the counter."
      : "Opens once the shop hands the job to a rider.";
  }
  if (isCollectedCounterPickup(order)) {
    if (order.state === "issue_window_open" && order.issueWindowExpiresAt) {
      return `Client collected at the shop counter. They can report an issue until ${formatWhen(order.issueWindowExpiresAt)}.`;
    }
    return "Client collected at the shop counter with their pickup code.";
  }
  if (order.deliveryEvidence) {
    const when = formatWhen(order.deliveryEvidence.recordedAt);
    if (order.state === "issue_window_open" && order.issueWindowExpiresAt) {
      return `Delivered ${when}. The client can report an issue until ${formatWhen(order.issueWindowExpiresAt)}.`;
    }
    return `Delivered ${when}. Photo on file.`;
  }
  if (order.state === "rider_assigned") {
    return order.pickupChecklist?.status === "failed_escalated"
      ? "Held at the shop until you answer the counter check."
      : "Rider assigned, not yet picked up.";
  }
  if (order.state === "picked_up" || order.state === "out_for_delivery") {
    return order.pickupChecklist?.status === "passed"
      ? "Picked up with all six checks passed. On its way."
      : "On its way.";
  }
  if (order.state === "awaiting_collection") {
    return isExpressCounterPickup(order)
      ? "Waiting at the shop counter for the client's pickup code."
      : "Waiting at the counter for the client.";
  }
  if (status === "done") {
    return isExpressCounterPickup(order)
      ? "Client collected at the shop counter with their pickup code."
      : "Delivered.";
  }
  return isExpressCounterPickup(order)
    ? "Waiting at the shop counter for the client's pickup code."
    : "Waiting on a rider.";
}
