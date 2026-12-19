/**
 * What a supplier is owed, and where each part of it has got to.
 *
 * A supplier is paid in milestones against its own asking price, as many as the
 * order's payout plan has, each one released by Operations. The escrow plan
 * pays the start of production on the shop's proof, delivery on the rider's
 * evidence, and the last share once the client's complaint window has closed;
 * a legacy order keeps its four. The server shows a supplier its own price and
 * its own milestone amounts — never GRIDGO's commission, which this module
 * must never try to derive either.
 */

import { isCashCounterPickup, type CounterPickupPaymentFacts } from "@/lib/express-shop";
import { changeRequestsOf, finalPayoutStageCode } from "@/lib/order-changes";
import type { Issue, Order, PayoutMilestone } from "@/lib/api/types";
import { milestoneName, type StatusIconName, type StatusTone } from "@/lib/order-state";
import {
  CASH_PAYOUT_PLAN_VERSION,
  EXPRESS_PAYOUT_PLAN_VERSION,
  isLegacyPayoutPlan,
  payoutPlanVersionOf,
  releaseRequirementOf,
  shopProofStages,
  shopProofNotStarted,
  windowStageOf,
} from "@/lib/payout-plan";

/** States where a milestone can already have been earned. */
export const PAYOUT_RELEVANT_STATES = [
  "production",
  "supplier_self_qc",
  "ready_for_dispatch",
  "rider_assigned",
  "picked_up",
  "out_for_delivery",
  "awaiting_collection",
  "delivered",
  "issue_window_open",
  "completed",
  "payout_released",
] as const;

export function isPayoutRelevant(state: string): boolean {
  return (PAYOUT_RELEVANT_STATES as readonly string[]).includes(state);
}

export type SettlementPresentation = {
  label: string;
  tone: StatusTone;
  icon: StatusIconName;
  detail: string;
};

/**
 * Where this order's payout stands overall, from its milestones and any hold.
 * Never invents an amount the server did not send.
 */
export function presentSettlement(
  order: Pick<Order, "state" | "payoutHold" | "payoutMilestones"> &
    Partial<Pick<Order, "payoutPlanVersion" | "supplierSettlementPayouts">> &
    CounterPickupPaymentFacts,
): SettlementPresentation {
  const milestones = order.payoutMilestones ?? [];
  const released = milestones.filter((m) => m.status === "released").length;
  const total = milestones.length;
  // An order with no stages yet reads as it always did.
  const legacy = total === 0 || isLegacyPayoutPlan(order);

  // A client refund was settled: unpaid shares closed unpaid, and what the shop
  // agreed it is still owed is one separate settlement payout.
  if (milestones.some((m) => m.status === "superseded")) {
    const settlement = (order.supplierSettlementPayouts ?? []).find(
      (p) => p.status !== "superseded",
    );
    if (settlement?.status === "pending") {
      return {
        label: "Settlement payout pending",
        tone: "info",
        icon: "clock",
        detail:
          "A client refund was settled. Your unpaid shares were replaced by the amount you agreed; Operations pays it as one settlement payout.",
      };
    }
    return {
      label: "Settled after a refund",
      tone: "success",
      icon: "circle-check",
      detail: settlement
        ? "A client refund was settled and your agreed settlement payout has been released."
        : "A client refund was settled. The shares already paid stay yours; nothing more is owed on this order.",
    };
  }

  if (released < total && isCashCounterPickup(order)) {
    return {
      label: "No payout due",
      tone: "neutral",
      icon: "ban",
      detail:
        "The client pays you in cash at your counter, so GRIDGO sends no payout for this job.",
    };
  }

  if (order.payoutHold) {
    return {
      label: "Payout on hold",
      tone: "warning",
      icon: "triangle-alert",
      detail:
        "A claim holds this order. Nothing further releases until Operations lifts it — the milestones you have already been paid are unaffected.",
    };
  }

  if (total && released === total) {
    return {
      label: "Paid in full",
      tone: "success",
      icon: "circle-check",
      detail: legacy
        ? "All four milestones have been released to you."
        : "Every milestone has been released to you.",
    };
  }

  if (released > 0) {
    return {
      label: `${released} of ${total} milestones paid`,
      tone: "info",
      icon: "clock",
      detail:
        "The rest release as the job reaches each stage and its proof is reviewed.",
    };
  }

  if (!legacy) return escrowNothingReleased(order);

  switch (order.state) {
    case "issue_window_open":
      return {
        label: "Waiting on the issue window",
        tone: "warning",
        icon: "clock",
        detail:
          "Delivered. The final 10% retention releases when the client's issue window closes with nothing raised.",
      };
    case "production":
    case "supplier_self_qc":
      return {
        label: "Nothing released yet",
        tone: "neutral",
        icon: "clock",
        detail:
          "Upload a Proof of Fulfilment for printing, and Operations can release the first 50%.",
      };
    default:
      return {
        label: "Nothing released yet",
        tone: "neutral",
        icon: "clock",
        detail: "Milestones begin releasing once production starts.",
      };
  }
}

/**
 * Nothing released yet on an escrow-plan order. The shares named are the
 * order's own, so the words follow the plan rather than a list of four.
 */
function escrowNothingReleased(
  order: Pick<Order, "state" | "payoutMilestones"> &
    Partial<Pick<Order, "payoutPlanVersion">>,
): SettlementPresentation {
  const waiting = {
    label: "Nothing released yet",
    tone: "neutral" as const,
    icon: "clock" as const,
  };
  const firstShop = shopProofStages(order)[0];
  const lastShare = windowStageOf(order);
  switch (order.state) {
    case "issue_window_open":
      return {
        label: "Waiting on the issue window",
        tone: "warning",
        icon: "clock",
        detail: lastShare
          ? `Delivered. The last ${lastShare.sharePercent}% is released by Operations once the client's complaint window closes with nothing raised.`
          : "Delivered. The last share is released by Operations once the client's complaint window closes with nothing raised.",
      };
    case "production":
    case "supplier_self_qc":
      return {
        ...waiting,
        detail:
          firstShop && firstShop.status === "pending_pof"
            ? `Upload your ${
                firstShop.code === "production_started"
                  ? "start-of-production photo"
                  : `${milestoneName(firstShop).toLowerCase()} proof`
              }, and Operations can release the first ${firstShop.sharePercent}%.`
            : "Your proof is in. Operations releases this share once they have looked at it.",
      };
    default:
      return { ...waiting, detail: "Milestones begin releasing once production starts." };
  }
}

export type PayoutRow = {
  order: Order;
  /** The supplier's own asking price, when the server sent it. */
  earnsMinor: number | null;
  /** Milestone amounts already released. */
  releasedMinor: number | null;
  /** Milestone amounts not yet released. */
  outstandingMinor: number | null;
  milestones: PayoutMilestone[];
  settlement: SettlementPresentation;
  holdReason: string | null;
};

function sumMilestones(
  milestones: PayoutMilestone[],
  keep: (m: PayoutMilestone) => boolean,
): number | null {
  const relevant = milestones.filter(keep);
  if (!relevant.length) return 0;
  // A milestone without an amount means the server withheld it; say so rather
  // than reporting a total that quietly leaves money out.
  if (relevant.some((m) => m.amountMinor === undefined)) return null;
  return relevant.reduce((total, m) => total + (m.amountMinor ?? 0), 0);
}

/**
 * Build payout rows from the supplier's own jobs, plus any issues visible to
 * them. The claims list is Operations-only, so a hold arrives as a flag.
 */
export function buildPayoutRows(
  jobs: Order[],
  issues: Issue[] = [],
): PayoutRow[] {
  const issueByOrder = new Map<string, Issue[]>();
  for (const issue of issues) {
    const list = issueByOrder.get(issue.orderId) ?? [];
    list.push(issue);
    issueByOrder.set(issue.orderId, list);
  }

  const rows = jobs
    .filter(
      (j) =>
        isPayoutRelevant(j.state) ||
        j.payoutHold ||
        // A cancelled settlement may owe nothing more and still have paid history.
        Boolean(
          j.payoutMilestones?.some((m) => m.status === "released" || m.status === "superseded"),
        ) ||
        // A refund settlement can cancel the job and still owe the shop.
        Boolean(j.supplierSettlementPayouts?.length),
    )
    .map((order) => {
      const orderIssues = issueByOrder.get(order.id) ?? [];
      const openOrHoldIssue = orderIssues.find(
        (i) =>
          i.status === "open" ||
          i.consequence === "payout_hold" ||
          i.claimId != null,
      );
      let holdReason: string | null = null;
      if (order.payoutHold) {
        holdReason =
          openOrHoldIssue?.description ||
          openOrHoldIssue?.resolution ||
          "A claim hold is active on this order. Operations can tell you more.";
      }

      const milestones = order.payoutMilestones ?? [];
      const settlements = (order.supplierSettlementPayouts ?? []).filter(
        (p) => p.status !== "superseded",
      );
      const settlementSum = (status: string) =>
        settlements.filter((p) => p.status === status).reduce((t, p) => t + p.amountMinor, 0);
      const plus = (value: number | null, extra: number) =>
        value === null ? null : value + extra;

      return {
        order,
        earnsMinor:
          order.supplierEarningsMinor ??
          order.supplierSettlement?.totalSupplierEarningsMinor ??
          order.supplierPriceMinor ??
          null,
        releasedMinor: plus(
          sumMilestones(milestones, (m) => m.status === "released"),
          settlementSum("released"),
        ),
        // A share replaced by a refund settlement is neither paid nor owed.
        outstandingMinor: plus(
          sumMilestones(
            milestones,
            (m) =>
              m.status !== "released" &&
              m.status !== "superseded" &&
              !isCashCounterPickup(order),
          ),
          settlementSum("pending"),
        ),
        milestones,
        settlement: presentSettlement(order),
        holdReason,
      };
    });

  return rows.sort((a, b) => {
    const da = a.order.updatedAt || a.order.createdAt || "";
    const db = b.order.updatedAt || b.order.createdAt || "";
    return db.localeCompare(da);
  });
}

const PRODUCING = new Set([
  "production",
  "supplier_self_qc",
  "ready_for_dispatch",
  "rider_assigned",
  "picked_up",
  "out_for_delivery",
  "awaiting_collection",
  "delivered",
  "issue_window_open",
  "completed",
  "payout_released",
]);

const WINDOW_CLOSED = new Set(["completed", "payout_released"]);

/** The client has the job, at the door or off the shop counter. */
const HANDED_OVER = new Set([
  "delivered",
  "issue_window_open",
  "completed",
  "payout_released",
]);

/**
 * Whether a paid change extra can go into the next GRIDGO payout. It waits
 * for the plan's last share (gridgo-api `docs/SHOP_MONEY_API.md`, "Extras the
 * client paid online"): the closed complaint window on plans 1 and 2, and the
 * handover on Express and on an order the shop was paid for in cash.
 */
export function changeExtraPayable(order: Order): boolean {
  if (WINDOW_CLOSED.has(order.state)) return true;
  const version = payoutPlanVersionOf(order);
  const fromHandover =
    version === EXPRESS_PAYOUT_PLAN_VERSION ||
    version === CASH_PAYOUT_PLAN_VERSION ||
    Boolean(order.cash) ||
    isCashCounterPickup(order);
  return fromHandover && HANDED_OVER.has(order.state);
}

export type ShopEarnings = {
  totalMinor: number;
  releasedMinor: number;
  awaitingReleaseMinor: number;
  needsProofMinor: number;
  laterMinor: number;
  heldMinor: number;
  pausedMinor: number;
  /** Replaced by a settlement. Never paid, and not part of `totalMinor`. */
  supersededMinor: number;
  /** Already taken out of the stage amounts. Said beside them, not subtracted again. */
  lateDeductionMinor: number;
};

export type PayoutHoldKind = "claim" | "refund" | null;

export function payoutHoldKind(
  order: Pick<Order, "payoutHold" | "refundHold" | "refundDisposition">,
): PayoutHoldKind {
  if (order.payoutHold === true) return "claim";
  if (order.refundHold === true && !order.refundDisposition) return "refund";
  return null;
}

function emptyEarnings(): ShopEarnings {
  return {
    totalMinor: 0,
    releasedMinor: 0,
    awaitingReleaseMinor: 0,
    needsProofMinor: 0,
    laterMinor: 0,
    heldMinor: 0,
    pausedMinor: 0,
    supersededMinor: 0,
    lateDeductionMinor: 0,
  };
}

/** Shop money on one job. Superseded shares are left out of the total. */
export function shopEarnings(order: Order): ShopEarnings {
  const split = emptyEarnings();
  const hold = payoutHoldKind(order);
  for (const milestone of order.payoutMilestones ?? []) {
    const amount = milestone.amountMinor ?? 0;
    if (milestone.status === "superseded") {
      split.supersededMinor += amount;
      continue;
    }
    // Paid to the shop in cash at its own counter: GRIDGO never sends it.
    if (milestone.status !== "released" && isCashCounterPickup(order)) continue;
    split.totalMinor += amount;
    split.lateDeductionMinor += milestone.productionDeductionMinor ?? 0;
    if (milestone.status === "released") {
      split.releasedMinor += amount;
      continue;
    }
    if (hold === "refund") {
      split.pausedMinor += amount;
      continue;
    }
    if (hold === "claim") {
      split.heldMinor += amount;
      continue;
    }
    if (milestone.status === "pof_attached") {
      split.awaitingReleaseMinor += amount;
      continue;
    }
    const requirement = releaseRequirementOf(milestone);
    if (
      requirement === "shop_proof" &&
      PRODUCING.has(order.state) &&
      !shopProofNotStarted(order, milestone)
    ) {
      split.needsProofMinor += amount;
      continue;
    }
    if (requirement === "issue_window_closed" && WINDOW_CLOSED.has(order.state)) {
      split.awaitingReleaseMinor += amount;
      continue;
    }
    split.laterMinor += amount;
  }
  for (const payout of order.supplierSettlementPayouts ?? []) {
    if (payout.status === "superseded") continue;
    split.totalMinor += payout.amountMinor;
    if (payout.status === "released") split.releasedMinor += payout.amountMinor;
    else if (order.payoutHold === true) split.heldMinor += payout.amountMinor;
    else split.awaitingReleaseMinor += payout.amountMinor;
  }
  for (const request of changeRequestsOf(order)) {
    const payout = request.payout;
    if (request.status !== "applied" || !payout || payout.status === "superseded") continue;
    split.totalMinor += payout.amountMinor;
    if (payout.status === "released") split.releasedMinor += payout.amountMinor;
    else if (hold === "claim") split.heldMinor += payout.amountMinor;
    else if (hold === "refund") split.pausedMinor += payout.amountMinor;
    else if (changeExtraPayable(order)) split.awaitingReleaseMinor += payout.amountMinor;
    else split.laterMinor += payout.amountMinor;
  }
  return split;
}

export function addShopEarnings(rows: ShopEarnings[]): ShopEarnings {
  return rows.reduce((sum, row) => {
    (Object.keys(sum) as (keyof ShopEarnings)[]).forEach((key) => {
      sum[key] += row[key];
    });
    return sum;
  }, emptyEarnings());
}

export function unreleasedMinor(split: ShopEarnings): number {
  return (
    split.needsProofMinor +
    split.awaitingReleaseMinor +
    split.heldMinor +
    split.pausedMinor +
    split.laterMinor
  );
}

export type LedgerFilter = "unsettled" | "released" | "all";

export function matchesLedgerFilter(split: ShopEarnings, filter: LedgerFilter): boolean {
  if (filter === "all") return true;
  if (filter === "released") return split.releasedMinor > 0;
  return split.totalMinor > split.releasedMinor;
}

export function originalShopPrice(order: Pick<Order, "supplierSubtotalMinor" | "supplierPriceMinor">): number | null {
  const minor = order.supplierSubtotalMinor ?? order.supplierPriceMinor;
  return typeof minor === "number" && Number.isFinite(minor) ? minor : null;
}

/**
 * The agreed settlement is what is owed. The original price is shown only as
 * what it was, and only when the two differ.
 */
export function settlementContrast(order: Order, split: ShopEarnings): {
  replaced: boolean;
  originalMinor: number | null;
  agreedMinor: number;
} {
  const originalMinor = originalShopPrice(order);
  const agreedMinor = order.supplierSettlement?.totalSupplierEarningsMinor ?? split.totalMinor;
  const replaced =
    split.supersededMinor > 0 ||
    (Boolean(order.refundDisposition) && originalMinor !== null && originalMinor !== agreedMinor);
  return { replaced, originalMinor, agreedMinor };
}

export type ReleaseLine = {
  key: string;
  orderId: string;
  title: string;
  label: string;
  amountMinor: number;
  releasedAt: string;
  reference: string | null;
  receiptFileId: string | null;
};

const MANILA = "Asia/Manila";

export function statementMonthKey(releasedAt: string): string | null {
  const parsed = Date.parse(releasedAt);
  if (Number.isNaN(parsed)) return null;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MANILA,
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date(parsed));
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  return year && month ? `${year}-${month}` : null;
}

export function statementMonthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return new Intl.DateTimeFormat("en-PH", {
    timeZone: MANILA,
    year: "numeric",
    month: "long",
  }).format(new Date(Date.UTC(year, month - 1, 15)));
}

/** A change extra paid on its own, in the words the transfer slip uses. */
export const CHANGE_EXTRA_LABEL = "Paid change extra";

export function releaseLines(jobs: Order[]): ReleaseLine[] {
  const lines: ReleaseLine[] = [];
  for (const job of jobs) {
    const releasedExtras = changeRequestsOf(job).reduce(
      (sum, request) =>
        request.status === "applied" && request.payout?.status === "released"
          ? sum + request.payout.amountMinor
          : sum,
      0,
    );
    const finalCode = finalPayoutStageCode(job);
    // A cash order's base is never released, so its extra is paid alone.
    const paidWithFinalStage = (job.payoutMilestones ?? []).some(
      (milestone) =>
        milestone.code === finalCode &&
        milestone.status === "released" &&
        Boolean(milestone.releasedAt),
    );
    if (!paidWithFinalStage) {
      for (const request of changeRequestsOf(job)) {
        const payout = request.payout;
        const releasedAt = payout?.createdAt ?? request.appliedAt;
        if (request.status !== "applied" || payout?.status !== "released" || !releasedAt)
          continue;
        lines.push({
          key: `${job.id}-change-${request.id}`,
          orderId: job.id,
          title: job.title,
          label: CHANGE_EXTRA_LABEL,
          amountMinor: payout.amountMinor,
          releasedAt,
          reference: payout.reference ?? null,
          receiptFileId: payout.receiptFileId ?? null,
        });
      }
    }
    for (const milestone of job.payoutMilestones ?? []) {
      if (milestone.status !== "released" || !milestone.releasedAt) continue;
      const extras = milestone.code === finalCode ? releasedExtras : 0;
      lines.push({
        key: `${job.id}-${milestone.code}`,
        orderId: job.id,
        title: job.title,
        label: `${milestoneName(milestone)}${extras > 0 ? " · including changes" : ""}`,
        amountMinor: (milestone.amountMinor ?? 0) + extras,
        releasedAt: milestone.releasedAt,
        reference: milestone.reference ?? null,
        receiptFileId: milestone.receiptFileId ?? null,
      });
    }
    for (const payout of job.supplierSettlementPayouts ?? []) {
      if (payout.status !== "released" || !payout.releasedAt) continue;
      lines.push({
        key: `${job.id}-${payout.id}`,
        orderId: job.id,
        title: job.title,
        label: payout.label?.trim() || "Agreed refund settlement payout",
        amountMinor: payout.amountMinor,
        releasedAt: payout.releasedAt,
        reference: payout.reference,
        receiptFileId: payout.receiptFileId,
      });
    }
  }
  return lines.sort((left, right) => right.releasedAt.localeCompare(left.releasedAt));
}

export type ReleaseMonth = { key: string; label: string; totalMinor: number; releaseCount: number };

export function releaseMonths(lines: ReleaseLine[]): ReleaseMonth[] {
  const totals = new Map<string, { totalMinor: number; releaseCount: number }>();
  for (const line of lines) {
    const key = statementMonthKey(line.releasedAt);
    if (!key) continue;
    const bucket = totals.get(key) ?? { totalMinor: 0, releaseCount: 0 };
    bucket.totalMinor += line.amountMinor;
    bucket.releaseCount += 1;
    totals.set(key, bucket);
  }
  return [...totals.entries()]
    .map(([key, bucket]) => ({ key, label: statementMonthLabel(key), ...bucket }))
    .sort((left, right) => right.key.localeCompare(left.key));
}

/** Display money, or say plainly that the figure is not available. */
export function formatMoneyOrUnavailable(
  minor: number | null | undefined,
  formatPhp: (n: number) => string,
): string {
  if (minor == null || !Number.isFinite(minor)) return "Unavailable";
  return formatPhp(minor);
}
