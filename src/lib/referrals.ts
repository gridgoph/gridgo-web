/**
 * Invite a friend referral presentation and rules
 * (gridgo-api#596; contract `gridgo-api/docs/INVITE_FRIEND_API.md`).
 *
 * Pure helpers mirroring `src/lib/tester-program.ts`. Never invents amounts
 * or fields that the server did not return.
 */

import { ApiError } from "@/lib/api/client";
import {
  REFERRAL_STATUSES,
  type ReferralPerson,
  type ReferralStatus,
  type ReferralVoucherSummary,
  type StaffReferral,
} from "@/lib/api/referrals";
import { formatPhp } from "@/lib/format";
import type { StatusIconName, StatusTone } from "@/lib/order-state";
import { formatManila } from "@/lib/vouchers";

type Presentation = { label: string; tone: StatusTone; icon: StatusIconName };

/** Reasons the API accepts on cancel and resume (1–1,000 characters). */
export const REFERRAL_REASON_MAX = 1000;

/** Page size for `GET /ops/referrals` (the API allows 1–500). */
export const REFERRAL_PAGE_SIZE = 100;

export const REFERRAL_FILTERS: readonly {
  value: ReferralStatus | "all";
  label: string;
}[] = [
  { value: "all", label: "All" },
  { value: "counted", label: "Counted" },
  { value: "paused", label: "Paused" },
  { value: "rewarded", label: "Rewarded" },
  { value: "not_counted", label: "Not counted" },
  { value: "cancelled", label: "Cancelled" },
];

export function referralFilterOf(value: string | null): ReferralStatus | "all" {
  if (value && (REFERRAL_STATUSES as readonly string[]).includes(value)) {
    return value as ReferralStatus;
  }
  return "all";
}

/** Plain display name for an inviter or friend returned by the server. */
export function personDisplayName(person: ReferralPerson): string {
  const name = person.name?.trim();
  if (name) return name;
  const email = person.email?.trim();
  if (email) return email;
  return person.id;
}

/** Secondary email line only when the primary line is the person's name. */
export function personSecondaryEmail(person: ReferralPerson): string | null {
  const name = person.name?.trim();
  const email = person.email?.trim();
  return name && email ? email : null;
}

const NOT_COUNTED_WORDS: Record<string, string> = {
  same_phone: "Same phone as an earlier account. No vouchers were issued.",
  review_account: "Test account. No vouchers were issued.",
};

export type ReferralStatePresentation = Presentation & { detail: string };

export function presentReferralState(referral: StaffReferral): ReferralStatePresentation {
  switch (referral.status) {
    case "counted":
      return {
        label: "Counted",
        tone: "info",
        icon: "circle-dot",
        detail: referral.firstOrderAt
          ? "First paid order recorded. Waiting to award vouchers."
          : "Signed up with the link. Waiting for their first paid order.",
      };
    case "paused":
      return {
        label: "Paused by budget",
        tone: "warning",
        icon: "clock",
        detail:
          "The monthly Founding User budget had no room for both vouchers. Waits for Super Admin to resume it.",
      };
    case "rewarded": {
      const each =
        referral.amountMinor != null ? ` (${formatPhp(referral.amountMinor)} each)` : "";
      const when = referral.rewardedAt ? ` ${formatManila(referral.rewardedAt)}` : "";
      if (referral.reason === "existing_tester_referral") {
        return {
          label: "Rewarded",
          tone: "success",
          icon: "circle-check",
          detail: `Earlier Founding User referral reward${when}${each}.`,
        };
      }
      return {
        label: "Rewarded",
        tone: "success",
        icon: "circle-check",
        detail: `Vouchers awarded${when}${each}.`,
      };
    }
    case "not_counted":
      return {
        label: "Not counted",
        tone: "error",
        icon: "ban",
        detail: referral.reason
          ? (NOT_COUNTED_WORDS[referral.reason] ??
            "Did not meet the referral rules. No vouchers were issued.")
          : "Did not meet the referral rules. No vouchers were issued.",
      };
    case "cancelled":
      return {
        label: "Cancelled",
        tone: "neutral",
        icon: "circle-x",
        detail: referral.cancelReason
          ? `Cancelled${referral.cancelledAt ? ` ${formatManila(referral.cancelledAt)}` : ""}: “${referral.cancelReason}”`
          : `Cancelled${referral.cancelledAt ? ` ${formatManila(referral.cancelledAt)}` : ""}.`,
      };
    default:
      return { label: "Unknown", tone: "neutral", icon: "circle-help", detail: "" };
  }
}

export function presentReferralVoucher(voucher: ReferralVoucherSummary): Presentation {
  switch (voucher.status) {
    case "available":
      return { label: "Available", tone: "success", icon: "circle-check" };
    case "used":
      return { label: "Used", tone: "neutral", icon: "circle-check" };
    case "expired":
      return { label: "Expired", tone: "neutral", icon: "clock" };
    case "void":
      return { label: "Voided", tone: "error", icon: "ban" };
    default:
      return { label: "Unknown", tone: "neutral", icon: "circle-help" };
  }
}

/** Text for a voucher slot when the server returned null. */
export function missingVoucherText(referral: Pick<StaffReferral, "status">): string {
  switch (referral.status) {
    case "counted":
      return "Waiting for first order";
    case "paused":
      return "Paused by budget";
    case "not_counted":
    case "cancelled":
      return "Not issued";
    case "rewarded":
      return "None on record";
    default:
      return "—";
  }
}

/**
 * Which Super Admin actions the server allows for this referral.
 * Cancel works on counted, paused, and rewarded referrals (even while the
 * release switch is off). Resume applies only to paused referrals while the
 * switch is on.
 */
export function referralActions(
  referral: Pick<StaffReferral, "status">,
  enabled: boolean,
): { canCancel: boolean; canResume: boolean } {
  return {
    canCancel:
      referral.status === "counted" ||
      referral.status === "paused" ||
      referral.status === "rewarded",
    canResume: enabled && referral.status === "paused",
  };
}

/** Clear confirmation copy stating exactly what each client loses on cancel. */
export function cancelImpactText(referral: StaffReferral): string {
  const friend = personDisplayName(referral.friend);
  const inviter = personDisplayName(referral.inviter);
  const pair = `${friend}, invited by ${inviter}.`;
  const legacyNote = referral.vouchers.legacyRewardId
    ? " This also voids the earlier Founding User referral reward it is linked to."
    : "";

  if (referral.status === "counted" || referral.status === "paused") {
    return `${pair} No vouchers were issued yet; cancelling stops this referral from ever awarding a voucher to either person.${legacyNote} This cannot be undone.`;
  }

  const friendAvailable = referral.vouchers.friend?.status === "available";
  const inviterAvailable = referral.vouchers.inviter?.status === "available";
  const friendUsed = referral.vouchers.friend?.status === "used";
  const inviterUsed = referral.vouchers.inviter?.status === "used";
  const eachAmount =
    referral.amountMinor != null ? ` (${formatPhp(referral.amountMinor)} each)` : "";

  if (friendAvailable && inviterAvailable) {
    return `${pair} Both unused vouchers — ${friend}'s and ${inviter}'s${eachAmount} — will be voided right away, so neither can use them at checkout.${legacyNote} This cannot be undone.`;
  }

  if (friendAvailable || inviterAvailable) {
    const voidedSide = friendAvailable ? friend : inviter;
    const otherSide = friendAvailable ? inviter : friend;
    const otherWasUsed = friendAvailable ? inviterUsed : friendUsed;
    const singleAmount =
      referral.amountMinor != null ? ` (${formatPhp(referral.amountMinor)})` : "";
    const otherClause = otherWasUsed
      ? `${otherSide}'s voucher was already used on an order and stays as history; nobody is charged.`
      : `${otherSide}'s voucher is no longer available and stays as history.`;
    return `${pair} ${voidedSide}'s unused voucher${singleAmount} will be voided right away so they cannot use it at checkout. ${otherClause}${legacyNote} This cannot be undone.`;
  }

  return `${pair} Neither voucher is unused — any voucher already used on an order stays as history and nobody is charged. Cancelling marks this referral cancelled in the record.${legacyNote} This cannot be undone.`;
}

const REFERRAL_ERROR_WORDS: Record<string, string> = {
  referral_reason_required: "Write a reason (1,000 characters at most).",
  referral_not_found: "That referral no longer exists. The list was refreshed.",
  referral_not_cancellable:
    "A referral that was not counted cannot be cancelled. Nothing was issued.",
  referral_not_paused: "This referral is no longer paused. The list was refreshed.",
  invite_friend_off:
    "Invite a friend is turned off right now. Turn it on before resuming a paused referral.",
  voucher_payment_reconciliation_required:
    "One of these vouchers is on a checkout waiting for payment review. Confirm or reject that payment first, then cancel.",
  tester_budget_overflow: "The budget total is too large to count. Nothing was issued.",
  invalid_referral_status: "That status filter is not valid.",
  invalid_pagination: "Invalid page range. Reload and try again.",
};

/** Plain words for a referral action error, or null to use the caller's fallback. */
export function referralActionErrorText(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  if (err.status === 403 && err.code === "forbidden") {
    return "Only Super Admin can cancel or resume a referral.";
  }
  return REFERRAL_ERROR_WORDS[err.code] ?? null;
}
