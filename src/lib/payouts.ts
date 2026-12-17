/**
 * What Operations needs to know about a supplier's payout before opening it.
 *
 * A shop is paid in shares of its own price, as many as the order's payout plan
 * has (`@/lib/payout-plan`). Each releases against what it waits on: the shop's
 * proof, the rider's delivery evidence, the client's pickup code at the counter
 * on an Express pickup, or — for the escrow plan's last share — the complaint
 * window closing with no claim open. These helpers answer, per
 * order and per share, the three questions the payout desk asks: how much has
 * gone out, which share is next, and what is stopping it. Pure functions — no
 * React, no fetch.
 */

import type {
  Claim,
  Order,
  PayoutMilestone,
  SupplierSettlementPayout,
  TimelineEntry,
} from "@/lib/api/types";
import {
  claimBlocksPayout,
  milestoneHasProof,
  milestoneIsClosed,
  milestoneIsReleased,
  milestoneIsSuperseded,
  cashCounterPickupCopy,
  milestoneReleaseBlocker,
  orderHasPayoutHold,
  orderHasRefundHold,
} from "@/lib/api/constraints";
import type { EvidenceItem } from "@/lib/evidence";
import {
  isCashCounterPickup,
  isCollectedCounterPickup,
  isDisputedCounterPickup,
  isExpressCounterPickup,
  type CounterPickupPaymentFacts,
} from "@/lib/express-shop";
import { formatPhp } from "@/lib/format";
import {
  milestoneName,
  presentTimelineActor,
  type StatePresentation,
} from "@/lib/order-state";
import {
  isCounterPickupStage,
  isWindowStage,
  releaseRequirementOf,
  stageNeedsProof,
  windowStageOf,
  type PlanOrder,
} from "@/lib/payout-plan";

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

export type PayoutProgress = {
  /** Shares still in play: superseded stages drop out, settlement payouts join. */
  count: number;
  releasedCount: number;
  /** Null when this caller is not shown amounts. */
  releasedMinor: number | null;
  totalMinor: number | null;
  outstandingMinor: number | null;
  /** Stages a refund settlement closed unpaid. */
  supersededCount: number;
  /** The client pays the shop in cash at the counter, so nothing is left for GRIDGO to pay. */
  noPayoutDue: boolean;
};

/**
 * Settlement payouts that still count: a later settlement can replace an
 * unpaid one, and that one is then neither paid nor owed.
 */
export function liveSettlementPayouts(
  order: Partial<Pick<Order, "supplierSettlementPayouts">>,
): SupplierSettlementPayout[] {
  return (order.supplierSettlementPayouts ?? []).filter(
    (payout) => payout.status !== "superseded",
  );
}

export function payoutProgress(
  order: Pick<Order, "payoutMilestones" | "supplierPriceMinor" | "supplierSettlement"> &
    Partial<Pick<Order, "supplierSettlementPayouts">> &
    CounterPickupPaymentFacts,
): PayoutProgress {
  const all = order.payoutMilestones ?? [];
  const milestones = all.filter((m) => !milestoneIsSuperseded(m));
  const settlements = liveSettlementPayouts(order);
  const released = milestones.filter(milestoneIsReleased);
  const releasedSettlements = settlements.filter((p) => p.status === "released");
  const amountsKnown =
    milestones.length + settlements.length > 0 &&
    milestones.every((m) => m.amountMinor !== undefined);
  const totalMinor = amountsKnown
    ? milestones.reduce((sum, m) => sum + (m.amountMinor ?? 0), 0) +
      settlements.reduce((sum, p) => sum + p.amountMinor, 0)
    : (order.supplierSettlement?.totalSupplierEarningsMinor ??
      order.supplierPriceMinor ??
      null);
  const releasedMinor = amountsKnown
    ? released.reduce((sum, m) => sum + (m.amountMinor ?? 0), 0) +
      releasedSettlements.reduce((sum, p) => sum + p.amountMinor, 0)
    : (order.supplierSettlement?.supplierReleasedMinor ?? null);
  const noPayoutDue =
    isCashCounterPickup(order) && all.some((milestone) => !milestoneIsClosed(milestone));
  return {
    count: milestones.length + settlements.length,
    releasedCount: released.length + releasedSettlements.length,
    releasedMinor,
    totalMinor,
    outstandingMinor: noPayoutDue
      ? 0
      : releasedMinor !== null && totalMinor !== null
        ? Math.max(0, totalMinor - releasedMinor)
        : null,
    supersededCount: all.length - milestones.length,
    noPayoutDue,
  };
}

const COUNT_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six"];

/**
 * "Three shares of what the shop earns" — counted from the order's own plan,
 * so a legacy order still reads "Four shares" and an escrow order "Three".
 */
export function sharesHeading(count: number): string {
  const word = COUNT_WORDS[count] ?? String(count);
  return `${word} ${count === 1 ? "share" : "shares"} of what the shop earns`;
}

// ---------------------------------------------------------------------------
// Per-share readiness
// ---------------------------------------------------------------------------

export type MilestoneReadiness =
  | "released"
  | "superseded"
  | "no_payout_due"
  | "ready"
  | "waiting_proof"
  | "held"
  | "not_reached";

/** Claim holds on this order that stop money moving. */
export function activeHolds(order: Pick<Order, "id">, claims: readonly Claim[]): Claim[] {
  return claims.filter(
    (claim) => claim.orderId === order.id && claimBlocksPayout(claim.status),
  );
}

/** A claim, an open refund request or a payment dispute stops every share. */
function payoutIsHeld(
  order: Pick<Order, "payoutHold"> &
    Partial<Pick<Order, "refundHold">> &
    CounterPickupPaymentFacts,
  holds: readonly Claim[],
): boolean {
  return (
    orderHasRefundHold(order) ||
    orderHasPayoutHold(order) ||
    isDisputedCounterPickup(order) ||
    holds.length > 0
  );
}

/** Nothing for GRIDGO to pay: the shop took the client's cash at its counter. */
export const NO_PAYOUT_DUE: StatePresentation = {
  label: "No payout due",
  tone: "neutral",
  icon: "ban",
};

export function milestoneReadiness(
  order: Pick<Order, "payoutHold" | "payments" | "state" | "deliveryEvidence"> &
    Partial<Pick<Order, "refundHold">> &
    PlanOrder,
  milestone: Pick<PayoutMilestone, "code" | "status" | "pofFileIds"> &
    Partial<Pick<PayoutMilestone, "releaseRequires" | "label" | "sharePercent">>,
  holds: readonly Claim[] = [],
): MilestoneReadiness {
  if (milestoneIsReleased(milestone)) return "released";
  if (milestoneIsSuperseded(milestone)) return "superseded";
  if (isCashCounterPickup(order)) return "no_payout_due";
  if (payoutIsHeld(order, holds)) {
    return "held";
  }
  if (stageNeedsProof(order, milestone) && !milestoneHasProof(milestone)) {
    return "waiting_proof";
  }
  if (milestoneReleaseBlocker(order, milestone) !== null) return "not_reached";
  return "ready";
}

export function presentReadiness(readiness: MilestoneReadiness): StatePresentation {
  switch (readiness) {
    case "released":
      return { label: "Released", tone: "success", icon: "circle-check" };
    case "superseded":
      // Never "paid": this share closed unpaid when a refund was settled.
      return { label: "Replaced by settlement", tone: "neutral", icon: "ban" };
    case "no_payout_due":
      return NO_PAYOUT_DUE;
    case "ready":
      return { label: "Ready to release", tone: "info", icon: "circle-check" };
    case "waiting_proof":
      return { label: "Proof needed", tone: "warning", icon: "clock" };
    case "held":
      return { label: "Held", tone: "error", icon: "triangle-alert" };
    default:
      return { label: "Not reached yet", tone: "neutral", icon: "clock" };
  }
}

/** The first share still to be released, in release order. */
export function nextMilestone(
  order: Pick<Order, "payoutMilestones">,
): PayoutMilestone | null {
  return (order.payoutMilestones ?? []).find((m) => !milestoneIsClosed(m)) ?? null;
}

/** Shares Operations could release right now. */
export function releasableMilestones(
  order: Pick<
    Order,
    "payoutHold" | "payments" | "state" | "deliveryEvidence" | "payoutMilestones"
  > &
    Partial<Pick<Order, "refundHold">> &
    PlanOrder,
  holds: readonly Claim[] = [],
): PayoutMilestone[] {
  return (order.payoutMilestones ?? []).filter(
    (m) => milestoneReadiness(order, m, holds) === "ready",
  );
}

/**
 * The last share of an escrow-plan order, once the complaint window has closed
 * with no claim open and nothing else stands in its way (gridgo-web#58).
 *
 * This is the "everything looks good" moment: the client has had the job for
 * the whole window and raised nothing, so Operations gets one clear action to
 * pay the rest. Null on a legacy order, whose retention releases on its own,
 * and whenever the share is not ready.
 */
export function readyWindowShare(
  order: Pick<
    Order,
    "payoutHold" | "payments" | "state" | "deliveryEvidence" | "payoutMilestones"
  > &
    Partial<Pick<Order, "refundHold">> &
    PlanOrder,
  holds: readonly Claim[] = [],
): PayoutMilestone | null {
  const share = windowStageOf(order);
  if (!share) return null;
  return milestoneReadiness(order, share, holds) === "ready" ? share : null;
}

// ---------------------------------------------------------------------------
// Proof of Fulfilment, with who filed it and when
// ---------------------------------------------------------------------------

export type MilestoneProof = EvidenceItem & {
  attachedAt: string | null;
  attachedBy: string | null;
  /** Retention carries the delivered photo rather than its own upload. */
  inherited: boolean;
};

function attachRow(
  timeline: readonly TimelineEntry[] | undefined,
  fileId: string,
  milestoneCode: string,
): TimelineEntry | undefined {
  return (timeline ?? []).find(
    (entry) => entry.fileId === fileId && entry.milestoneCode === milestoneCode,
  );
}

/**
 * Every proof behind one share. The attach row the API writes to the timeline
 * is the only record of when a proof arrived and from whom, so it is joined
 * here rather than guessed from the file.
 */
export function milestoneProofs(
  order: Pick<Order, "timeline"> &
    Partial<Pick<Order, "deliveryEvidence" | "supplierId" | "riderId">>,
  milestone: Pick<PayoutMilestone, "code" | "pofFileIds">,
): MilestoneProof[] {
  const seen = new Set<string>();
  const ids = (milestone.pofFileIds ?? []).filter((id) => {
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return ids.map((fileId, index) => {
    const own = attachRow(order.timeline, fileId, milestone.code);
    const carried =
      !own && milestone.code === "retention"
        ? attachRow(order.timeline, fileId, "delivered")
        : undefined;
    const row = own ?? carried;
    // The escrow plan records the rider's delivery evidence as the delivered
    // proof without an attach row of its own; the evidence says when and who.
    const evidence =
      !row && order.deliveryEvidence?.fileId === fileId ? order.deliveryEvidence : null;
    return {
      fileId,
      kind: "pof",
      label:
        ids.length > 1 ? `Proof ${index + 1} of ${ids.length}` : "Proof of fulfilment",
      attachedAt: row?.at ?? evidence?.recordedAt ?? null,
      attachedBy: row ? proofFiler(order, row.by) : evidence ? "Rider" : null,
      inherited: Boolean(carried),
    };
  });
}

/**
 * Who filed a proof. The attach row carries a user id, which the generic
 * timeline words read as "Team"; on a proof it is almost always the order's
 * own shop or rider, so it is named as that.
 */
function proofFiler(
  order: Partial<Pick<Order, "supplierId" | "riderId">>,
  by: string | null | undefined,
): string | null {
  if (by && order.supplierId && by === order.supplierId) return "the shop";
  if (by && order.riderId && by === order.riderId) return "the rider";
  return presentTimelineActor(by) || null;
}

/** "Filed Sep 15, 7:48 PM by Supplier", or where the file came from instead. */
export function describeProof(
  proof: Pick<MilestoneProof, "attachedAt" | "attachedBy" | "inherited">,
  formatWhen: (iso: string) => string,
): string {
  if (proof.inherited) {
    return proof.attachedAt
      ? `The rider's delivery photo, filed ${formatWhen(proof.attachedAt)}`
      : "The rider's delivery photo";
  }
  if (proof.attachedAt && proof.attachedBy) {
    return `Filed ${formatWhen(proof.attachedAt)} by ${proof.attachedBy}`;
  }
  if (proof.attachedAt) return `Filed ${formatWhen(proof.attachedAt)}`;
  return "On file";
}

/** Who released this share, when, and the note they left. */
export function releaseRecord(
  order: Pick<Order, "timeline">,
  milestone: Pick<PayoutMilestone, "code" | "releasedAt" | "releasedBy">,
): { at: string | null; by: string | null } {
  const row = (order.timeline ?? []).find(
    (entry) =>
      entry.milestoneCode === milestone.code &&
      !entry.fileId &&
      /released/i.test(entry.note ?? ""),
  );
  const by = milestone.releasedBy ?? row?.by ?? null;
  return {
    at: milestone.releasedAt ?? row?.at ?? null,
    by: by ? presentTimelineActor(by) : null,
  };
}

// ---------------------------------------------------------------------------
// The payout queue
// ---------------------------------------------------------------------------

export type PayoutQueueGroup = "ready" | "held" | "waiting" | "settled";

export const PAYOUT_QUEUE_GROUPS: readonly {
  id: PayoutQueueGroup;
  label: string;
  hint: string;
}[] = [
  {
    id: "ready",
    label: "Ready to release",
    hint: "What the share waits on is in: its proof, a closed complaint window, or an agreed refund settlement. Your call.",
  },
  {
    id: "held",
    label: "Held",
    hint: "A claim or an open refund request stops every payout until it is resolved.",
  },
  {
    id: "waiting",
    label: "Waiting on the shop or the rider",
    hint: "A proof has not been filed yet, the job has not reached the next share, or the complaint window is still open.",
  },
  {
    id: "settled",
    label: "Fully paid",
    hint: "Every share has gone out or was replaced by a refund settlement. Kept here for the record.",
  },
];

type QueueOrder = Pick<
  Order,
  "payoutHold" | "payments" | "state" | "deliveryEvidence" | "payoutMilestones"
> &
  Partial<
    Pick<
      Order,
      | "refundHold"
      | "supplierSettlementPayouts"
      | "supplierPriceMinor"
      | "supplierSettlement"
    >
  > &
  PlanOrder;

/** Settlement payouts still waiting to be recorded. */
export function pendingSettlementPayouts(
  order: Partial<Pick<Order, "supplierSettlementPayouts">>,
): SupplierSettlementPayout[] {
  return (order.supplierSettlementPayouts ?? []).filter((p) => p.status === "pending");
}

/**
 * A pending settlement payout is held by a claim or payout hold. An open
 * refund request that has not been settled also holds it, but the order
 * cannot say which request is open, so the server's `payout_held` answers that.
 */
export function settlementPayoutHeld(
  order: Pick<Order, "payoutHold">,
  holds: readonly Claim[] = [],
): boolean {
  return orderHasPayoutHold(order) || holds.length > 0;
}

export function payoutQueueGroup(
  order: QueueOrder,
  holds: readonly Claim[] = [],
): PayoutQueueGroup {
  const milestones = order.payoutMilestones ?? [];
  // Nothing to pay and nothing a hold could stop, so it never waits on a decision.
  if (payoutProgress(order).noPayoutDue) {
    return isCollectedCounterPickup(order) ? "settled" : "waiting";
  }
  const pending = pendingSettlementPayouts(order);
  if (pending.length > 0) {
    return settlementPayoutHeld(order, holds) ? "held" : "ready";
  }
  if (milestones.length > 0 && milestones.every(milestoneIsClosed)) return "settled";
  if (payoutIsHeld(order, holds)) {
    return "held";
  }
  if (releasableMilestones(order, holds).length > 0) return "ready";
  return "waiting";
}

export function payoutSummary(
  order: Pick<
    Order,
    | "payoutHold"
    | "payments"
    | "state"
    | "deliveryEvidence"
    | "payoutMilestones"
    | "supplierPriceMinor"
    | "supplierSettlement"
  > &
    Partial<
      Pick<
        Order,
        "refundHold" | "supplierSettlementPayouts" | "orderType" | "fulfillmentMode"
      >
    > &
    PlanOrder,
  holds: readonly Claim[] = [],
): string {
  const milestones = order.payoutMilestones ?? [];
  if (milestones.length === 0) {
    return "Shares are set up when the shop accepts and names its price.";
  }
  const progress = payoutProgress(order);
  if (progress.noPayoutDue) return cashCounterPickupCopy(order);
  const money = (minor: number | null) => (minor === null ? null : formatPhp(minor));
  const group = payoutQueueGroup(order, holds);
  const pending = pendingSettlementPayouts(order);
  const pendingSum = pending.reduce((total, p) => total + p.amountMinor, 0);

  if (group === "settled") {
    const paid = money(progress.releasedMinor);
    if (progress.supersededCount > 0) {
      return paid
        ? `Settled with a client refund. ${paid} paid to the shop in all.`
        : "Settled with a client refund. Nothing more is owed to the shop.";
    }
    return paid
      ? `All ${progress.count} shares released, ${paid} paid.`
      : "Every share released.";
  }
  if (group === "held") {
    if (pending.length > 0) {
      return `A claim holds the agreed refund settlement payout, ${formatPhp(pendingSum)}.`;
    }
    const left = money(progress.outstandingMinor);
    if (orderHasRefundHold(order)) {
      return left
        ? `Paused for a client refund request, ${left} not released.`
        : "Paused for a client refund request.";
    }
    return left ? `Held by a claim, ${left} still to release.` : "Held by a claim.";
  }
  if (group === "ready") {
    if (pending.length > 0) {
      return `Agreed refund settlement payout ready to record, ${formatPhp(pendingSum)}.`;
    }
    const ready = releasableMilestones(order, holds);
    const sum = ready.every((m) => m.amountMinor !== undefined)
      ? formatPhp(ready.reduce((total, m) => total + (m.amountMinor ?? 0), 0))
      : null;
    if (ready.length === 1) {
      if (isWindowStage(order, ready[0])) {
        const closed = `Complaint window closed with nothing raised. The last ${ready[0].sharePercent}%`;
        return sum
          ? `${closed} is ready to release, ${sum}.`
          : `${closed} is ready to release.`;
      }
      if (isCounterPickupStage(order, ready[0])) {
        return sum
          ? `Client collected at the shop counter. ${sum} is ready to release.`
          : "Client collected at the shop counter. The payout is ready to release.";
      }
      const name = milestoneName(ready[0]);
      return sum ? `${name} ready to release, ${sum}.` : `${name} ready to release.`;
    }
    return sum
      ? `${ready.length} shares ready to release, ${sum} together.`
      : `${ready.length} shares ready to release.`;
  }
  const next = nextMilestone(order);
  if (!next) return "Nothing to release yet.";
  const name = milestoneName(next);
  if (
    isCounterPickupStage(order, next) &&
    order.state !== "cancelled" &&
    !isCollectedCounterPickup(order)
  ) {
    return "Waiting on the client's pickup code at the shop counter.";
  }
  if (stageNeedsProof(order, next) && !milestoneHasProof(next)) {
    const requirement = releaseRequirementOf(next);
    if (requirement === "delivery_proof" || requirement === "issue_window_closed") {
      if (isExpressCounterPickup(order)) {
        if (order.state === "cancelled") {
          return "Order cancelled before collection.";
        }
        return isCollectedCounterPickup(order)
          ? "Client collected at the shop counter. Payout not released yet."
          : "Waiting on the client's pickup code at the shop counter.";
      }
      return `Waiting on the rider's delivery photo for ${name.toLowerCase()}.`;
    }
    return `Waiting on the shop's proof for ${name.toLowerCase()}.`;
  }
  const blocker = milestoneReleaseBlocker(order, next);
  return blocker ?? `${name} is next.`;
}
