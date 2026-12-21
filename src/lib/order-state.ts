/**
 * Plain-language presentation of the v2 order model.
 * No API snake_case reaches the screen.
 */

import type {
  Order,
  OrderPayments,
  PaymentInstallment,
  PayoutMilestone,
  PickupCheckCode,
  ShopHandover,
} from "@/lib/api/types";
import { paymentIsSettled } from "@/lib/api/constraints";
import { isCollectedCounterPickup, isExpressCounterPickup } from "@/lib/express-shop";
import {
  LEGACY_PAYOUT_PLAN_VERSION,
  payoutPlanVersionOf,
  releaseRequirementOf,
  stageNeedsProof,
  type PlanOrder,
  type PlanStage,
} from "@/lib/payout-plan";
import {
  balanceNotRequired,
  installmentLabel,
  paymentOf,
  type PaymentSource,
  type PaymentSplitSource,
} from "@/lib/payments";
import {
  PROHIBITED_CANCELLED_STATE,
  PROHIBITED_HOLD_STATE,
  prohibitedItemCancelled,
  prohibitedItemHold,
} from "@/lib/prohibited-item";

export type StatusTone = "success" | "warning" | "error" | "info" | "neutral";
export type StatusIconName =
  | "circle-check"
  | "triangle-alert"
  | "circle-x"
  | "clock"
  | "square-pen"
  // Tracker work states (Super Admin Tracker).
  | "circle-dashed"
  | "git-pull-request"
  | "git-merge"
  | "circle-help"
  | "ban"
  // A GitHub issue (issue reports linked to the tracker).
  | "circle-dot"
  // Single-Shop and Multi-Shop orders (one shop, or one payment split across shops).
  | "store"
  | "split"
  // An Express order or listing (docs/EXPRESS_API.md in gridgo-api).
  | "zap"
  // A test account's order (docs/REVIEW_DATA_API.md in gridgo-api).
  | "flask-conical"
  // The Founding User label (docs/VOUCHERS_API.md in gridgo-api).
  | "award"
  // Issue report triage: a duplicate, and an AI suggestion (docs/ISSUE_REPORTS_API.md).
  | "copy"
  | "sparkles"
  // Sample First: a paid sample, and the batch ordered from it (docs/SAMPLE_FIRST_API.md).
  | "test-tube-diagonal"
  | "layers"
  // A home printer, against a shop's store (HOME_PRINTERS_API.md).
  | "house"
  // A shop lowered an Express price in chat (gridgo-api#570).
  | "trending-down";

export type StatePresentation = {
  label: string;
  tone: StatusTone;
  icon: StatusIconName;
};

/**
 * The state as a label. Pass the order where it is at hand: an order paid in
 * full up front has one payment, so its payment states never say "downpayment".
 */
export function presentOrderState(
  state: string,
  order?:
    | (NonNullable<PaymentSplitSource> &
        Partial<Pick<Order, "orderType" | "fulfillmentMode">>)
    | null,
): StatePresentation {
  // A prohibited-item decision at the file check reads as itself wherever the
  // order's own current state is shown (ORDER_MATCH_API.md).
  if (order && "fileCheck" in order) {
    const current = order as Pick<Order, "fileCheck" | "state">;
    if (current.state === state && state === "client_correction" && prohibitedItemHold(current)) {
      return PROHIBITED_HOLD_STATE;
    }
    if (current.state === state && state === "cancelled" && prohibitedItemCancelled(current)) {
      return PROHIBITED_CANCELLED_STATE;
    }
  }
  // Express counter pickups carry `handoverFlow: "rider_packs"` from the server,
  // but no rider collects them: handle their counter states before rider_packs.
  if (order && isExpressCounterPickup(order)) {
    if (state === "supplier_self_qc") {
      return { label: "Preparing for counter pickup", tone: "info", icon: "clock" };
    }
    if (state === "ready_for_dispatch") {
      return { label: "Ready for counter pickup", tone: "success", icon: "circle-check" };
    }
    if (state === "delivered") {
      return { label: "Collected at counter", tone: "success", icon: "circle-check" };
    }
  }
  // The rider-packs handover renames the two packing states
  // (`gridgo-api/docs/SHOP_HANDOVER_API.md`): nothing is packed at the shop.
  if (
    order &&
    !isExpressCounterPickup(order) &&
    "handoverFlow" in order &&
    order.handoverFlow === "rider_packs"
  ) {
    if (state === "supplier_self_qc") {
      // The state alone does not say whose move it is: read the review.
      const handover = (order as { shopHandover?: ShopHandover | null }).shopHandover;
      if (handover?.finished && handover.review?.decision === "approved") {
        return { label: "Approved, shop to call a rider", tone: "info", icon: "circle-check" };
      }
      if (handover?.finished && !handover.review) {
        return { label: "Finished work in review", tone: "warning", icon: "triangle-alert" };
      }
      return { label: "No finished photos yet", tone: "neutral", icon: "clock" };
    }
    if (state === "ready_for_dispatch") {
      return { label: "Ready for rider pickup", tone: "success", icon: "circle-check" };
    }
  }
  // The order's own payment, read for its current state only (a timeline
  // entry keeps the words of its event).
  const unpaid = unpaidAuthorization(state, order);
  if (unpaid) return unpaid;
  if (order && balanceNotRequired(order)) {
    const upfront = UPFRONT_PAYMENT_STATES[state];
    if (upfront) return upfront;
  }
  switch (state) {
    case "draft":
      return { label: "Draft", tone: "neutral", icon: "square-pen" };
    case "submitted":
      return { label: "Submitted for QA", tone: "info", icon: "clock" };
    case "needs_qa":
      return { label: "Needs QA review", tone: "warning", icon: "triangle-alert" };
    case "client_correction":
      return { label: "Awaiting client correction", tone: "warning", icon: "square-pen" };
    case "proof_approval":
      return { label: "Artwork with client", tone: "info", icon: "clock" };
    case "approved_for_matching":
      return { label: "Ready to match supplier", tone: "info", icon: "clock" };
    case "supplier_assigned":
      return {
        label: "Awaiting supplier decision",
        tone: "warning",
        icon: "triangle-alert",
      };
    case "awaiting_initial_payment":
    case "awaiting_downpayment":
      return { label: "Awaiting downpayment", tone: "warning", icon: "clock" };
    case "initial_payment_review":
    case "downpayment_review":
      return {
        label: "Downpayment needs confirming",
        tone: "warning",
        icon: "triangle-alert",
      };
    case "payment_authorized":
      return { label: "Downpayment confirmed", tone: "info", icon: "circle-check" };
    case "production":
      return { label: "In production", tone: "info", icon: "square-pen" };
    case "supplier_self_qc":
      return { label: "Packing (older flow)", tone: "info", icon: "clock" };
    case "ready_for_dispatch":
      return { label: "Ready for dispatch", tone: "success", icon: "circle-check" };
    case "rider_assigned":
      return { label: "Rider assigned", tone: "info", icon: "clock" };
    case "picked_up":
      return { label: "Picked up", tone: "info", icon: "circle-check" };
    case "out_for_delivery":
      return { label: "Out for delivery", tone: "info", icon: "clock" };
    // Waiting on the counter, and on Operations to release it. It is a job that
    // needs somebody here, so it reads as one rather than as finished.
    case "awaiting_collection":
      return { label: "Waiting at the counter", tone: "warning", icon: "clock" };
    case "delivered":
      return { label: "Delivered", tone: "success", icon: "circle-check" };
    case "issue_window_open":
      return { label: "Issue window open", tone: "warning", icon: "clock" };
    case "completed":
      return { label: "Completed", tone: "success", icon: "circle-check" };
    case "payout_released":
      return { label: "Payout released", tone: "success", icon: "circle-check" };
    // A refund settlement before handover cancels the order too.
    case "cancelled":
      return { label: "Cancelled", tone: "neutral", icon: "ban" };
    default:
      return { label: "In progress", tone: "neutral", icon: "clock" };
  }
}

/**
 * Who moved an order, in words. Empty when the entry names no one: a
 * supplier's timeline carries no actor, and an unnamed update is not
 * GRIDGO's to claim.
 */
export function presentTimelineActor(by: string | null | undefined): string {
  if (!by) return "";
  if (by === "system") return "GRIDGO";
  if (by === "user_client") return "Client";
  if (by === "user_supplier") return "Supplier";
  if (by === "user_rider") return "Rider";
  if (by === "user_ops") return "Operations";
  if (by === "user_admin") return "Super Admin";
  if (by.startsWith("user_")) return "Team";
  return by;
}

const RECEIPT_TO_CONFIRM: StatePresentation = {
  label: "Payment needs confirming",
  tone: "warning",
  icon: "triangle-alert",
};
const CASH_DUE_AT_PICKUP: StatePresentation = {
  label: "Cash due at pickup",
  tone: "warning",
  icon: "clock",
};

/**
 * `payment_authorized` lets an Express shop start printing before the money
 * is in: a QR receipt under the instant limit still waits for Operations, and
 * cash at pickup is still owed (gridgo-api `express-accept-first.js`). Its
 * usual words ("Paid in full", "Downpayment confirmed") would then claim a
 * payment nobody has confirmed, so the first installment decides.
 */
function unpaidAuthorization(
  state: string,
  order?: PaymentSplitSource,
): StatePresentation | null {
  if (state !== "payment_authorized" || !order || typeof order !== "object") return null;
  const current = order as Partial<Pick<Order, "state" | "paymentStatus">>;
  if (current.state !== undefined && current.state !== state) return null;
  const first = paymentOf(order, "downpayment");
  if (first?.status === "pending_confirmation") return RECEIPT_TO_CONFIRM;
  if (paymentIsSettled(first)) return null;
  if (current.paymentStatus === "cash_due" || first?.method === "cash") return CASH_DUE_AT_PICKUP;
  return null;
}

/** The payment states in the words of an order paid in full up front. */
const UPFRONT_PAYMENT_STATES: Record<string, StatePresentation> = {
  awaiting_initial_payment: { label: "Awaiting payment", tone: "warning", icon: "clock" },
  awaiting_downpayment: { label: "Awaiting payment", tone: "warning", icon: "clock" },
  initial_payment_review: {
    label: "Payment needs confirming",
    tone: "warning",
    icon: "triangle-alert",
  },
  downpayment_review: {
    label: "Payment needs confirming",
    tone: "warning",
    icon: "triangle-alert",
  },
  payment_authorized: { label: "Paid in full", tone: "info", icon: "circle-check" },
};

// ---------------------------------------------------------------------------
// Split payment
// ---------------------------------------------------------------------------

export const INSTALLMENT_LABEL: Record<PaymentInstallment, string> = {
  downpayment: "Downpayment",
  balance: "Balance",
};

/**
 * "Downpayment (75%)" — the share is part of how the team talks about it — or
 * "Full payment" on an order paid in full up front. The share is the order's
 * own, never a constant.
 */
export function presentInstallment(
  installment: PaymentInstallment,
  order: PaymentSplitSource,
): string {
  return installmentLabel(order, installment);
}

export function presentPaymentStatus(
  status: string | undefined | null,
): StatePresentation {
  switch (status) {
    case "not_submitted":
      return { label: "Not submitted", tone: "neutral", icon: "clock" };
    case "pending_confirmation":
      return {
        label: "Waiting on Operations",
        tone: "warning",
        icon: "triangle-alert",
      };
    case "confirmed":
      return { label: "Confirmed", tone: "success", icon: "circle-check" };
    case "legacy_confirmed":
      return {
        label: "Confirmed before v2",
        tone: "success",
        icon: "circle-check",
      };
    case "not_required":
      return { label: "Nothing to pay", tone: "neutral", icon: "circle-check" };
    default:
      return { label: "Payment", tone: "neutral", icon: "clock" };
  }
}

/** How the money was sent. Only digital methods exist. */
export function presentPaymentMethod(method: string | null): string {
  switch (method) {
    case "qr_manual":
      return "QR transfer";
    case "digital_manual_legacy":
      return "Digital transfer (recorded before v2)";
    case null:
    case undefined:
    case "":
      return "Not set";
    default:
      return "Digital transfer";
  }
}

/** Who confirmed it, and how. */
export function presentConfirmationSource(source: string | null): string {
  switch (source) {
    case "manual_ops":
      return "Confirmed by hand in this portal";
    case null:
    case undefined:
    case "":
      return "Not confirmed yet";
    default:
      return "Confirmed automatically";
  }
}

/**
 * Roll-up of the installments for a list row. Pass the order where it is at
 * hand, so an upfront order reads as one full payment.
 */
export function presentPaymentProgress(
  source: OrderPayments | PaymentSplitSource | undefined,
): StatePresentation {
  const downpayment = paymentOf(source as PaymentSource, "downpayment");
  const balance = paymentOf(source as PaymentSource, "balance");
  if (!downpayment && !balance) {
    return { label: "No payment set up", tone: "neutral", icon: "clock" };
  }
  const upfront = balanceNotRequired(source as PaymentSplitSource);
  if (downpayment?.status === "pending_confirmation") {
    return {
      label: upfront ? "Full payment to confirm" : "Downpayment to confirm",
      tone: "warning",
      icon: "triangle-alert",
    };
  }
  if (balance?.status === "pending_confirmation") {
    return {
      label: "Balance to confirm",
      tone: "warning",
      icon: "triangle-alert",
    };
  }
  const settled = paymentIsSettled;
  if (settled(downpayment) && (!balance || settled(balance))) {
    return { label: "Paid in full", tone: "success", icon: "circle-check" };
  }
  if (settled(downpayment)) {
    return { label: "Downpayment in", tone: "info", icon: "circle-check" };
  }
  return { label: "Nothing paid yet", tone: "neutral", icon: "clock" };
}

// ---------------------------------------------------------------------------
// Payout milestones
// ---------------------------------------------------------------------------

/**
 * The name of a payout stage.
 *
 * The API names every stage (`label`), and a stage this portal has never seen
 * is shown by that name. The codes below keep the words each screen has always
 * used for them, so a legacy four-stage order reads exactly as it did — and a
 * response from an API that predates `label` still names the escrow stages.
 *
 * `sharePercent` is the last resort. An unrecognised code with a known share is
 * still worth describing — "75% release" says more than "Milestone" — and only
 * a stage with neither falls back to its position.
 */
export function presentMilestone(
  code: string,
  sharePercent?: number,
  label?: string | null,
): string {
  switch (code) {
    case "production_started":
      return "Start of production";
    case "printing":
      return "Printing in progress";
    case "packaging_qc":
      return "Packaging";
    case "delivered":
      return "Delivered";
    case "issue_window":
      return label?.trim() || "Issue window closed";
    case "retention":
      return "Client retention";
    case "initial":
      return "First release";
    case "completion":
      return "Final release";
    default:
      if (label?.trim()) return label.trim();
      return sharePercent !== undefined && Number.isFinite(sharePercent)
        ? `${sharePercent}% release`
        : "Milestone";
  }
}

/**
 * Payout stage codes an older API left in a timeline note ("Proof filed for
 * production_started"). The API now writes the stage's own name; this keeps
 * an older note from showing the internal code (report 6C695C15).
 */
const PAYOUT_STAGE_CODES = /\b(production_started|packaging_qc|issue_window)\b/g;

/** A timeline note in plain words, with any payout stage code named. */
export function presentTimelineNote(note: string): string {
  return note.replace(PAYOUT_STAGE_CODES, (code) => presentMilestone(code));
}

/** `presentMilestone` for a stage as the API sends it. */
export function milestoneName(
  milestone: Pick<PayoutMilestone, "code"> &
    Partial<Pick<PayoutMilestone, "sharePercent" | "label">>,
): string {
  return presentMilestone(milestone.code, milestone.sharePercent, milestone.label);
}

/**
 * Who is expected to supply what this stage waits on.
 *
 * Legacy codes keep their old words. Escrow stages say it by what they wait
 * on: the shop's photo, the rider's delivery evidence (recorded as the proof
 * on its own), or no file at all for the share the complaint window pays.
 */
export function milestoneProofSource(
  milestone: PlanStage,
  order: PlanOrder & Partial<Pick<Order, "orderType" | "fulfillmentMode" | "state">> = {},
): string {
  // No plan known (a bare stage) reads as it always did.
  const version = payoutPlanVersionOf(order);
  if (version === null || version === LEGACY_PAYOUT_PLAN_VERSION) {
    switch (milestone.code) {
      case "printing":
        return "Supplier uploads the proof";
      case "packaging_qc":
        return "Supplier uploads the packed-job photo";
      case "delivered":
        return isExpressCounterPickup(order)
          ? "Confirmed by the client's pickup code at the shop counter"
          : "Rider uploads the proof at delivery";
      case "retention":
        return "Covered by the delivered proof";
      case "initial":
        return "Supplier uploads the proof";
      case "completion":
        return "Released once the work is delivered";
    }
  }
  switch (releaseRequirementOf(milestone)) {
    case "shop_proof":
      return milestone.code === "production_started"
        ? "Supplier uploads a start-of-production photo"
        : "Supplier uploads the proof";
    case "delivery_proof":
      return isExpressCounterPickup(order)
        ? order.state === "cancelled"
          ? "Order cancelled before collection"
          : isCollectedCounterPickup(order)
            ? "Confirmed by the client's pickup code at the shop counter"
            : "Confirmed when the client gives their pickup code at the shop counter"
        : "The rider's delivery photo is the proof";
    case "issue_window_closed":
      return stageNeedsProof(order, milestone)
        ? "Covered by the delivered proof"
        : "No proof needed. Released after the complaint window closes";
    default:
      return "Proof required";
  }
}

export function presentMilestoneStatus(
  status: PayoutMilestone["status"],
  {
    needsProof = true,
    reached = true,
    counterPickup = false,
  }: {
    needsProof?: boolean;
    reached?: boolean;
    /** The share waits on the client's pickup code, not a file or the window. */
    counterPickup?: boolean;
  } = {},
): StatePresentation {
  switch (status) {
    case "released":
      return { label: "Released", tone: "success", icon: "circle-check" };
    case "superseded":
      // Closed unpaid by a client refund settlement. Never "paid".
      return { label: "Replaced by settlement", tone: "neutral", icon: "ban" };
    case "pof_attached":
      return { label: "Proof attached", tone: "info", icon: "circle-check" };
    case "pending_pof":
    case "pending":
      if (counterPickup) return { label: "Not released yet", tone: "neutral", icon: "clock" };
      // A shop proof the job has not reached is not work the shop is behind on.
      if (needsProof && !reached) return { label: "Not started", tone: "neutral", icon: "clock" };
      // The share the complaint window pays waits on the clock, not a file.
      return needsProof
        ? { label: "Proof needed", tone: "warning", icon: "clock" }
        : { label: "After the complaint window", tone: "neutral", icon: "clock" };
    default:
      return { label: "Not released yet", tone: "neutral", icon: "clock" };
  }
}

// ---------------------------------------------------------------------------
// Rider pickup checklist
// ---------------------------------------------------------------------------

/** The six checks, in the order the rider works through them. */
export const PICKUP_CHECKS: readonly {
  code: PickupCheckCode;
  label: string;
  verify: string;
}[] = [
  {
    code: "quantity_match",
    label: "Quantity match",
    verify: "Physical count matches the order ticket quantity",
  },
  {
    code: "specification_match",
    label: "Specification match",
    verify: "Item matches the described size, colour, material and design",
  },
  {
    code: "visible_defects",
    label: "Visible defects",
    verify: "No tears, misprints, colour shifts, cracks or stains",
  },
  {
    code: "packaging_integrity",
    label: "Packaging integrity",
    verify: "Wrapped or boxed well enough to travel on a motorcycle",
  },
  {
    code: "documentation",
    label: "Documentation",
    verify: "Delivery receipt or order slip included, and matching this order",
  },
  {
    code: "supplier_sign_off",
    label: "Supplier sign-off",
    verify: "Supplier confirmed the handoff",
  },
];

export function presentPickupCheck(code: string): string {
  return PICKUP_CHECKS.find((c) => c.code === code)?.label ?? "Pickup check";
}

export function presentChecklistStatus(status: string | undefined): StatePresentation {
  switch (status) {
    case "passed":
      return { label: "Passed at the counter", tone: "success", icon: "circle-check" };
    case "failed_escalated":
      return { label: "Blocked at the counter", tone: "error", icon: "circle-x" };
    case "escalation_resolved":
      return { label: "Waiting for a fresh check", tone: "warning", icon: "clock" };
    case "inspected":
      return { label: "Checked unpacked, not signed yet", tone: "info", icon: "clock" };
    case "not_started":
    case undefined:
      return { label: "Not checked yet", tone: "neutral", icon: "clock" };
    default:
      return { label: "Pickup check", tone: "neutral", icon: "clock" };
  }
}

export function presentEscalationStatus(status: string): StatePresentation {
  switch (status) {
    case "open":
      return { label: "Waiting on Operations", tone: "error", icon: "triangle-alert" };
    case "resolved":
      return { label: "Instruction given", tone: "success", icon: "circle-check" };
    default:
      return { label: "Escalation", tone: "neutral", icon: "clock" };
  }
}

/**
 * Delivery zone id → the name a person uses. Zone ids are API-shaped; the id
 * itself must never reach the screen.
 */
export function presentZone(zone: string | null | undefined): string {
  if (zone == null || !String(zone).trim()) return "—";
  const map: Record<string, string> = {
    davao_central: "Davao Central",
    davao_north: "Davao North",
    davao_south: "Davao South",
    davao_east: "Davao East",
    davao_west: "Davao West",
  };
  if (map[zone]) return map[zone];
  return zone
    .split(/[_-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
