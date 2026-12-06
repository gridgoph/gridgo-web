/**
 * Staff cancellation before payment and cancelled-order receipt decisions
 * (gridgo-api/docs/OPERATIONAL_MODEL_V2_API.md#staff-cancel-before-payment,
 * gridgo-api/docs/MULTI_SHOP_CHECKOUT_API.md).
 *
 * Pure functions — no React, no fetch. Every predicate mirrors gridgo-api's
 * own guards so the dashboard never offers an action the server refuses, and
 * explains any race refusal in plain words with the resolving step.
 */

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { stageOf } from "@/app/ops/_lib/pipeline";
import { isApiError } from "@/lib/api/client";
import type {
  Basket,
  BasketGroup,
  Order,
  PaymentInstallment,
  PaymentRecord,
  RefundRequest,
  Role,
} from "@/lib/api/types";
import {
  basketPaymentUnavailable,
  cancelledBasketGroups,
  groupDeliveryPosition,
  groupIsCancelled,
  groupName,
} from "@/lib/baskets";
import { isCashOrder } from "@/lib/cash";
import { pinPaymentCollectedMinor } from "@/lib/delivery-pin";
import { hasExpressPaymentRelease, isExpressDocumentOrder } from "@/lib/express-shop";
import { fileCheckWaitsOnPayment } from "@/lib/file-check";
import { changeRequestsOf } from "@/lib/order-changes";
import { normalizePayments, paymentOf } from "@/lib/payments";
import { refundIsActive } from "@/lib/refunds";
import { isTestOrder } from "@/lib/review-data";

/**
 * Unpaid states from which Operations and Super Admin may cancel an order once
 * no receipt is waiting and nothing has been collected (`UNPAID_CANCEL_STATES`
 * in `gridgo-api/src/server.js`).
 */
export const UNPAID_CANCEL_STATES = [
  "draft",
  "submitted",
  "awaiting_checkout",
  "awaiting_initial_payment",
  "awaiting_downpayment",
  "downpayment_review",
] as const;

const UNPAID_CANCEL_SET = new Set<string>(UNPAID_CANCEL_STATES);

/** Maximum length enforced by `POST /orders/:id/transition` (`CANCELLATION_REASON_MAX`). */
export const CANCELLATION_REASON_MAX = 2000;

/** Read-only line for a cancelled order's receipt that the server refuses with `409 payment_order_cancelled`. */
export const CANCELLED_RECEIPT_RECONCILE_BY_HAND =
  "This order is cancelled. This receipt cannot be decided here and must be reconciled by hand.";

/** Guidance above Confirm and Reject for a receipt the server still decides on a cancelled order. */
export const CANCELLED_RECEIPT_DECIDABLE_COPY =
  "This order stays cancelled. Confirming only records that the money arrived so a refund can be filed; reject it if no matching transfer arrived.";

/** Read-only line when an open refund, recovery, or deadline hold stops deciding a receipt on a cancelled order. */
export const CANCELLED_RECEIPT_BLOCKED_BY_CASE =
  "This order is cancelled and held by an open refund, recovery, or deadline case, so this receipt cannot be decided here.";

/** Read-only line on a cancelled group inside a live basket whose shared receipt is still waiting. */
export const CANCELLED_BASKET_GROUP_RECEIPT_COPY =
  "This order is cancelled. Decide the shared basket payment from an active group in this basket.";

export type StaffActionContext = {
  /** Active portal role; defaults to `ops_admin` on staff workspaces. */
  role?: Role;
  /** True for a test-operations login (may act on review-data orders only). */
  testOperations?: boolean;
};

export type UnpaidCancelContext = StaffActionContext & {
  basket?: Basket | null;
  refunds?: readonly RefundRequest[] | null;
};

export function isUnpaidCancelState(state: string): boolean {
  return UNPAID_CANCEL_SET.has(state);
}

/**
 * Operations and Super Admin may act; other roles never see the controls.
 * A test-operations login is limited to review-data orders (`test-operations.js`).
 */
export function staffCanActOnOrder(
  order: Pick<Order, "reviewData">,
  context: StaffActionContext = {},
): boolean {
  const role = context.role ?? "ops_admin";
  if (role !== "ops_admin" && role !== "super_admin") return false;
  if (context.testOperations && !isTestOrder(order)) return false;
  return true;
}

/** Collect every payment record on the order (normalized or raw API keys). */
function allPaymentRecords(order: Pick<Order, "payments">): PaymentRecord[] {
  const found: PaymentRecord[] = [];
  const seen = new Set<PaymentRecord>();
  const add = (record: unknown) => {
    if (!record || typeof record !== "object") return;
    const candidate = record as Partial<PaymentRecord>;
    if (typeof candidate.status !== "string") return;
    const typed = candidate as PaymentRecord;
    if (!seen.has(typed)) {
      seen.add(typed);
      found.push(typed);
    }
  };
  const normalized = normalizePayments(order.payments);
  if (normalized) {
    add(normalized.downpayment);
    add(normalized.balance);
  }
  if (order.payments && typeof order.payments === "object") {
    for (const value of Object.values(order.payments)) add(value);
  }
  return found;
}

/** True when any installment (or the shared basket transfer) awaits confirmation. */
export function hasPendingPaymentReceipt(
  order: Pick<Order, "payments" | "basketId">,
  basket?: Pick<Basket, "payment"> | null,
): boolean {
  if (allPaymentRecords(order).some((payment) => payment.status === "pending_confirmation")) {
    return true;
  }
  return Boolean(order.basketId && basket?.payment?.status === "pending_confirmation");
}

function hasTerminalRefundSettlement(
  order: Pick<Order, "refundDisposition">,
): boolean {
  const disposition: string | null | undefined = order.refundDisposition;
  return (
    Boolean(disposition) &&
    disposition !== "delivery_adjustment" &&
    disposition !== "price_adjustment"
  );
}

/**
 * True when any money has already been verified as collected on the order, or a
 * refund already governs it (`collectionOnOrder` in `gridgo-api/src/refund-policy.js`).
 */
export function hasConfirmedCollection(
  order: Pick<
    Order,
    | "payments"
    | "supplementalTotalMinor"
    | "changeRequests"
    | "deliveryPin"
    | "refundHold"
    | "refundDisposition"
  >,
  refunds?: readonly RefundRequest[] | null,
): boolean {
  if (
    allPaymentRecords(order).some(
      (payment) => payment.status === "confirmed" || payment.status === "legacy_confirmed",
    )
  ) {
    return true;
  }
  if ((order.supplementalTotalMinor ?? 0) > 0) return true;
  if (
    changeRequestsOf(order).some(
      (request) =>
        request.status === "applied" &&
        ((request.totalMinor ?? 0) > 0 || Boolean(request.payment?.confirmedAt)),
    )
  ) {
    return true;
  }
  if ((pinPaymentCollectedMinor(order) ?? 0) > 0) return true;
  if (order.refundHold || hasTerminalRefundSettlement(order)) return true;
  if (
    refunds?.some(
      (refund) =>
        refund.kind !== "delivery_pin" &&
        refund.kind !== "shop_move" &&
        refundIsActive(refund),
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Work holds checked by `assertRefundWorkAllowed` before any order mutation
 * (`gridgo-api/src/refund-policy.js`).
 */
export function hasWorkHoldStoppingMutation(
  order: Pick<
    Order,
    "refundHold" | "refundDisposition" | "rescheduleRequest" | "shopRecovery" | "groupOrder"
  >,
  { allowRefundHold = false }: { allowRefundHold?: boolean } = {},
): boolean {
  if (order.groupOrder?.shopDecision?.status === "pending") return true;
  if (order.rescheduleRequest?.workHeld) return true;
  if (order.shopRecovery && order.shopRecovery.status !== "accepted") return true;
  if (hasTerminalRefundSettlement(order)) return true;
  if (!allowRefundHold && order.refundHold) return true;
  return false;
}

/**
 * Whether Operations / Super Admin may cancel this unpaid order through
 * `POST /orders/:id/transition` `{ state: "cancelled", reason }`.
 */
export function canCancelUnpaidOrder(
  order: Pick<
    Order,
    | "state"
    | "cash"
    | "paymentMethod"
    | "payments"
    | "basketId"
    | "supplementalTotalMinor"
    | "changeRequests"
    | "deliveryPin"
    | "refundHold"
    | "refundDisposition"
    | "rescheduleRequest"
    | "shopRecovery"
    | "groupOrder"
    | "reviewData"
  >,
  context: UnpaidCancelContext = {},
): boolean {
  if (!staffCanActOnOrder(order, context)) return false;
  if (!isUnpaidCancelState(order.state)) return false;
  if (isCashOrder(order as Order) || order.paymentMethod === "cash") return false;
  if (hasPendingPaymentReceipt(order, context.basket)) return false;
  if (hasConfirmedCollection(order, context.refunds)) return false;
  if (hasWorkHoldStoppingMutation(order)) return false;
  return true;
}

/** Validate the client-visible cancellation reason against the API's own rules. */
export function cancellationReasonProblem(reason: string): string | null {
  if (
    /\u0000/.test(reason) ||
    reason.length > CANCELLATION_REASON_MAX ||
    (typeof reason.isWellFormed === "function" && !reason.isWellFormed())
  ) {
    return `Write the reason as plain text of at most ${CANCELLATION_REASON_MAX.toLocaleString("en-PH")} characters.`;
  }
  const cleaned = reason
    .replace(/[\u0001-\u001f\u007f-\u009f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) {
    return "Write why this order is being cancelled. The client will see this reason.";
  }
  return null;
}

/**
 * How a pending receipt on an order may be acted on (`server.js:2640` and
 * `server.js:3980` in gridgo-api):
 * - `live`: order is not cancelled and staff may decide the receipt.
 * - `decidable`: order is cancelled, and this receipt only records money
 *   (`balance` / `final_online`, or an Express instant receipt with non-null
 *   `expressOrder.payment.release`), leaving the order `cancelled` so a refund
 *   can be filed.
 * - `reconcile_by_hand`: order is cancelled and deciding this receipt would
 *   move the order (regular `initial`/`downpayment` or checked Express receipt);
 *   the server refuses with `409 payment_order_cancelled`.
 * - `blocked_by_case`: a work hold (`assertRefundWorkAllowed`) blocks deciding
 *   this receipt even though its installment type would otherwise be allowed.
 * - `cash_route`: cash order; QR payment routes refuse with `409 cash_route_required`.
 * - `forbidden`: caller's role or test-operations scope cannot decide this order.
 */
export type CancelledReceiptPolicy =
  | "live"
  | "decidable"
  | "reconcile_by_hand"
  | "blocked_by_case"
  | "cash_route"
  | "forbidden";

export function cancelledReceiptPolicy(
  order: Pick<
    Order,
    | "state"
    | "orderType"
    | "expressOrder"
    | "cash"
    | "paymentMethod"
    | "refundHold"
    | "refundDisposition"
    | "rescheduleRequest"
    | "shopRecovery"
    | "groupOrder"
    | "reviewData"
  >,
  installment: PaymentInstallment,
  context: StaffActionContext = {},
): CancelledReceiptPolicy {
  if (!staffCanActOnOrder(order, context)) return "forbidden";
  if (isCashOrder(order as Order) || order.paymentMethod === "cash") return "cash_route";
  if (order.state !== "cancelled") return "live";

  if (installment === "downpayment" && !hasExpressPaymentRelease(order)) {
    return "reconcile_by_hand";
  }

  // `reconcileBalance` in gridgo-api/src/server.js exempts `final_online`/`balance`
  // from an open refund hold while no terminal settlement exists; Express instant
  // receipts still go through `assertRefundWorkAllowed`.
  const allowRefundHold = installment === "balance";
  if (hasWorkHoldStoppingMutation(order, { allowRefundHold })) {
    return "blocked_by_case";
  }

  return "decidable";
}

/** True when Confirm and Reject are allowed for this installment right now. */
export function canDecidePaymentReceipt(
  order: Pick<
    Order,
    | "state"
    | "payments"
    | "orderType"
    | "expressOrder"
    | "cash"
    | "paymentMethod"
    | "refundHold"
    | "refundDisposition"
    | "rescheduleRequest"
    | "shopRecovery"
    | "groupOrder"
    | "reviewData"
  >,
  installment: PaymentInstallment,
  context: StaffActionContext = {},
): boolean {
  if (paymentOf(order, installment)?.status !== "pending_confirmation") return false;
  const policy = cancelledReceiptPolicy(order, installment, context);
  return policy === "live" || policy === "decidable";
}

/** Remaining non-cancelled unpaid groups in a basket (optionally excluding the open order). */
export function remainingUnpaidBasketGroups(
  basket: Pick<Basket, "groups">,
  excludeOrderId?: string,
): BasketGroup[] {
  return basket.groups.filter(
    (group) =>
      group.orderId !== excludeOrderId &&
      !groupIsCancelled(group) &&
      isUnpaidCancelState(group.order.state ?? group.state),
  );
}

function formatGroupList(groups: readonly BasketGroup[]): string {
  const names = groups.map((group) => groupName(group.label, groupDeliveryPosition(group)));
  if (names.length === 0) return "";
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Plain explanation for why an unpaid basket with a cancelled group can no longer be paid. */
export function basketUnavailableExplanation(
  basket: Pick<Basket, "groups" | "payment">,
  currentOrderId: string,
): string | null {
  if (!basketPaymentUnavailable(basket)) return null;
  const cancelled = cancelledBasketGroups(basket);
  if (cancelled.length === basket.groups.length) {
    return "Every group in this basket is cancelled, so it can no longer accept payment.";
  }
  const cancelledHere = cancelled.some((group) => group.orderId === currentOrderId);
  const cancelledNames = formatGroupList(cancelled);
  const subject = cancelledHere
    ? cancelled.length === 1
      ? "this group was cancelled"
      : `${cancelledNames} were cancelled`
    : cancelled.length === 1
      ? `${cancelledNames} was cancelled`
      : `${cancelledNames} were cancelled`;
  return `One transfer covers every group, and ${subject}, so the client can no longer pay this basket — they have to check out again.`;
}

/** Copy for the Payment step's unpaid Cancel block and its confirmation dialog. */
export function unpaidCancelCopy(
  order: Pick<Order, "basketId" | "orderType" | "shopAcceptance" | "groupOrder" | "id">,
  basket?: Basket | null,
): { panelNote: string; dialogDescription: string } {
  if (order.basketId) {
    if (basket && basketPaymentUnavailable(basket)) {
      const cancelledNames = formatGroupList(cancelledBasketGroups(basket));
      const cancelledClause = cancelledNames
        ? `${cancelledNames} was already cancelled`
        : "another group in this basket was already cancelled";
      return {
        panelNote: `${cancelledClause}, so the client can no longer pay this basket. Cancel this unpaid group without moving money; the client will see the reason you write.`,
        dialogDescription:
          "This closes this group while no payment is confirmed. No money moves, and the client will see the reason you write. One transfer covers every group, so the client can no longer pay this basket.",
      };
    }
    return {
      panelNote:
        "No payment has been confirmed on this order and no receipt is waiting. Cancelling this group closes it without moving money; one transfer covers every group, so the client can no longer pay this basket and any other unpaid groups will also need to be cancelled.",
      dialogDescription:
        "This closes this group while no payment is confirmed. No money moves, and the client will see the reason you write. Because one transfer covers every group, the client will no longer be able to pay this basket and any other unpaid groups will also need to be cancelled.",
    };
  }

  if (isExpressDocumentOrder(order)) {
    const shopClause =
      order.shopAcceptance?.status === "accepted"
        ? "the shop is told not to print"
        : "any shop offer is withdrawn";
    const clientClause = order.groupOrder
      ? "the reason you write is recorded on the cancellation"
      : "the client will see the reason you write";
    return {
      panelNote: `No payment has been confirmed on this order and no receipt is waiting. Cancelling closes it without moving money, ${shopClause}, and ${clientClause}.`,
      dialogDescription: `This closes the order while no payment is confirmed. No money moves, any reserved voucher is released without penalty, ${shopClause}, and ${clientClause}.`,
    };
  }

  return {
    panelNote:
      "No payment has been confirmed on this order and no receipt is waiting. Cancelling closes it without moving money, and the client will see the reason you write.",
    dialogDescription:
      "This closes the order while no payment is confirmed. No money moves, and any reserved voucher is released without penalty. The client will see the reason you write.",
  };
}

/**
 * Payment-step guidance while a client's receipt is waiting on Operations.
 * Matches `gridgo-api/docs/OPERATIONAL_MODEL_V2_API.md` Rule 4: never names
 * Quality check unless confirming actually routes there (`fileCheckWaitsOnPayment`),
 * and never promises a refund.
 */
export function receiptDecisionGuidance(
  order: Pick<Order, "state" | "fileCheck" | "review" | "payments" | "basketId">,
  basket?: Pick<Basket, "payment"> | null,
): string | null {
  if (order.state === "cancelled") return null;
  if (stageOf(order) !== "payment") return null;
  if (!hasPendingPaymentReceipt(order, basket)) return null;

  if (order.basketId) {
    const base =
      "This order cannot be cancelled while the basket receipt waits. Decide the basket payment first — reject it if no money arrived, then cancel the unpaid groups.";
    return fileCheckWaitsOnPayment(order)
      ? `${base} If you confirm it, active groups go to Quality check, where each can be cancelled.`
      : base;
  }

  const base =
    "This order cannot be cancelled while its receipt waits. Decide the receipt first — reject it if no money arrived, then cancel the unpaid order here.";
  return fileCheckWaitsOnPayment(order)
    ? `${base} If you confirm it, the order goes to Quality check, where it can be cancelled.`
    : base;
}

/** Extract the server's own plain message from an ApiError when present. */
export function serverErrorMessage(err: unknown): string | null {
  if (!isApiError(err)) return null;
  const raw = err.detail("message");
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
}

export type CancelRefusalSection = "payment" | "refund" | "deadline" | "shop";

export type CancelRefusalAction = {
  label: string;
  href: string;
  section?: CancelRefusalSection;
};

export type CancelRefusal = {
  code: string | null;
  message: string;
  action?: CancelRefusalAction;
  /** Reload the order so the screen reflects the state the server saw. */
  reload: boolean;
};

/**
 * Plain-language refusal and resolving action for a failed cancel request
 * (`POST /orders/:id/transition` `{ state: "cancelled", reason }`).
 */
export function cancelOrderRefusal(
  err: unknown,
  context: {
    order: Pick<Order, "id" | "basketId"> &
      Partial<Pick<Order, "shopAcceptance" | "shopRecovery" | "shopMoves" | "rescheduleRequest">>;
    basket?: Pick<Basket, "receiptOrderId" | "groups"> | null;
    tree: "ops" | "admin";
    /** Whether the `#shop` row is rendered on the current workspace. */
    hasShopRow?: boolean;
    /** Whether the `#deadline` row is rendered on the current workspace. */
    hasDeadlineRow?: boolean;
  },
): CancelRefusal {
  const fallback = "This order could not be cancelled. The order has been reloaded; review where it stands.";
  if (!isApiError(err)) {
    return { code: null, message: fallback, reload: true };
  }

  const orderHref = `/${context.tree}/orders/${encodeURIComponent(context.order.id)}`;
  const hasShopRow =
    context.hasShopRow ??
    Boolean(
      context.order.shopAcceptance ||
        context.order.shopRecovery ||
        context.order.shopMoves?.length,
    );
  const hasDeadlineRow =
    context.hasDeadlineRow ?? Boolean(context.order.rescheduleRequest);

  switch (err.code) {
    case "payment_decision_pending": {
      const basketId = err.detail<string | null>("basketId") ?? context.order.basketId ?? null;
      const installment = err.detail<string | null>("installment");
      if (basketId) {
        return {
          code: err.code,
          message:
            "A basket payment receipt is waiting for review. Decide the basket payment first — reject it if no transfer arrived, then cancel the unpaid groups.",
          action: {
            label: "Review basket payment",
            href: `${orderHref}#payment`,
            section: "payment",
          },
          reload: true,
        };
      }
      const isBalance = installment === "final_online" || installment === "balance";
      return {
        code: err.code,
        message: isBalance
          ? "A balance payment receipt is waiting for review. Decide that receipt first before cancelling."
          : "A payment receipt is waiting for review. Decide the receipt first — reject it if no transfer arrived, then cancel this order.",
        action: {
          label: isBalance ? "Review the balance receipt" : "Review the waiting receipt",
          href: `${orderHref}#payment`,
          section: "payment",
        },
        reload: true,
      };
    }

    case "payment_confirmed_refund_required":
      return {
        code: err.code,
        message:
          "A payment is already confirmed on this order, so it cannot be cancelled unpaid. Use the refund request to cancel it and return the money.",
        action: {
          label: "Open Client refund",
          href: `${orderHref}#refund`,
          section: "refund",
        },
        reload: true,
      };

    case "cancellation_reason_required":
      return {
        code: err.code,
        message: "Say why this order is being cancelled. The client will see this reason.",
        reload: false,
      };

    case "cancellation_reason_invalid":
      return {
        code: err.code,
        message: `Write the reason as plain text of at most ${CANCELLATION_REASON_MAX.toLocaleString("en-PH")} characters.`,
        reload: false,
      };

    case "transition_not_allowed": {
      const from = err.detail<string>("from");
      if (from === "cancelled") {
        return {
          code: err.code,
          message:
            "This order is already cancelled. The order has been reloaded so you can see its cancellation record.",
          reload: true,
        };
      }
      return {
        code: err.code,
        message:
          "This order has already moved past the steps that can be cancelled unpaid. Use Client refund or shop recovery instead.",
        reload: true,
      };
    }

    case "refund_fulfillment_stopped":
      return {
        code: err.code,
        message:
          "This order is stopped by an open refund case. Resolve the refund case first.",
        action: {
          label: "Open Client refund",
          href: `${orderHref}#refund`,
          section: "refund",
        },
        reload: true,
      };

    case "reschedule_fulfillment_stopped":
      return {
        code: err.code,
        message:
          "Work on this order is paused by a deadline request. Resolve the deadline request first.",
        ...(hasDeadlineRow
          ? {
              action: {
                label: "Open Deadline request",
                href: `${orderHref}#deadline`,
                section: "deadline" as const,
              },
            }
          : {}),
        reload: true,
      };

    case "shop_recovery_pending":
      return {
        code: err.code,
        message:
          "This order is waiting on a shop replacement or refund. Resolve the shop recovery first.",
        ...(hasShopRow
          ? {
              action: {
                label: "Open Shop acceptance",
                href: `${orderHref}#shop`,
                section: "shop" as const,
              },
            }
          : {}),
        reload: true,
      };

    case "group_shop_decision_pending":
      return {
        code: err.code,
        message:
          "The host is reviewing a replacement shop for this group order. Wait for that decision first.",
        reload: true,
      };

    case "cash_governed_handover_required":
    case "cash_incident_hold":
    case "cash_no_show_hold":
      return {
        code: err.code,
        message:
          "Cash on delivery orders follow the cash handover route and cannot be cancelled here.",
        reload: true,
      };

    case "test_operations_forbidden":
      return {
        code: err.code,
        message:
          "Not available for test operations. Test operations can only cancel test orders.",
        reload: false,
      };

    default:
      return {
        code: err.code,
        message: serverErrorMessage(err) ?? opsErrorMessage(err, fallback),
        reload: true,
      };
  }
}

const KNOWN_PAYMENT_DECISION_CODES = new Set([
  "payment_order_cancelled",
  "payment_not_pending",
  "payment_already_confirmed",
  "balance_not_required",
  "payment_rejection_reason_required",
  "refund_fulfillment_stopped",
  "reschedule_fulfillment_stopped",
  "shop_recovery_pending",
  "group_shop_decision_pending",
  "cash_route_required",
  "test_operations_forbidden",
]);

/**
 * Plain message for a failed Confirm or Reject payment call. Known codes keep
 * consistent dashboard wording; any unexpected API response surfaces the
 * server's own message when provided.
 */
export function paymentDecisionErrorMessage(err: unknown, fallback: string): string {
  if (!isApiError(err)) return fallback;
  if (KNOWN_PAYMENT_DECISION_CODES.has(err.code)) {
    return opsErrorMessage(err, fallback);
  }
  return serverErrorMessage(err) ?? opsErrorMessage(err, fallback);
}
