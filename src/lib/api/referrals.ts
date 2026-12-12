/**
 * Invite a friend referrals (gridgo-api#596; contract `gridgo-api/docs/INVITE_FRIEND_API.md`).
 *
 * Operations and Super Admin read the referral list (`GET /ops/referrals`);
 * only Super Admin cancels a referral (`POST /admin/referrals/:id/cancel`) or
 * resumes a budget-paused one (`POST /admin/referrals/:id/resume`), both with
 * a written reason for the audit log.
 */

import { apiRequest } from "@/lib/api/client";
import type { TesterBudget } from "@/lib/api/types";

export const REFERRAL_STATUSES = [
  "counted",
  "paused",
  "rewarded",
  "not_counted",
  "cancelled",
] as const;

export type ReferralStatus = (typeof REFERRAL_STATUSES)[number];

export type ReferralSource = "link" | "mapped";

export type ReferralPerson = {
  id: string;
  name: string | null;
  email: string | null;
};

export type ReferralVoucherStatus = "available" | "used" | "void" | "expired";

export type ReferralVoucherSummary = {
  id: string;
  status: ReferralVoucherStatus;
  issuedAt: string;
  expiresAt: string;
};

/** One row of `GET /ops/referrals`. Never carries the installation UUID. */
export type StaffReferral = {
  id: string;
  source: ReferralSource;
  status: ReferralStatus;
  reason: string | null;
  inviter: ReferralPerson;
  friend: ReferralPerson;
  downloadedAt: string;
  firstOrderId: string | null;
  firstOrderAt: string | null;
  rewardedAt: string | null;
  amountMinor: number | null;
  vouchers: {
    friend: ReferralVoucherSummary | null;
    inviter: ReferralVoucherSummary | null;
    legacyRewardId: string | null;
  };
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
};

export type ReferralsPage = {
  serverTime: string;
  enabled: boolean;
  total: number;
  referrals: StaffReferral[];
  budget: TesterBudget;
};

export type ReferralsQuery = {
  status?: ReferralStatus;
  inviterId?: string;
  clientId?: string;
  /** Default 0. */
  offset?: number;
  /** 1–500; default 100. */
  limit?: number;
};

export type ReferralMutationResult = {
  referral: StaffReferral;
  budget: TesterBudget;
};

/** Operations and Super Admin: referrals newest first, with the shared monthly budget. */
export async function listReferrals(
  query: ReferralsQuery = {},
): Promise<ReferralsPage> {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  const inviterId = query.inviterId?.trim();
  if (inviterId) params.set("inviterId", inviterId);
  const clientId = query.clientId?.trim();
  if (clientId) params.set("clientId", clientId);
  params.set("offset", String(query.offset ?? 0));
  params.set("limit", String(query.limit ?? 100));
  return apiRequest<ReferralsPage>(`/ops/referrals?${params.toString()}`);
}

/**
 * Super Admin: cancel a counted, paused, or rewarded referral with a written reason.
 * Voids both unused vouchers on a rewarded referral; used vouchers remain as history.
 */
export async function cancelReferral(
  referralId: string,
  reason: string,
): Promise<ReferralMutationResult> {
  return apiRequest<ReferralMutationResult>(
    `/admin/referrals/${encodeURIComponent(referralId)}/cancel`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

/**
 * Super Admin: resume a budget-paused referral with a written reason.
 * Requires the Invite a friend switch to be on; re-checks every rule and budget.
 */
export async function resumeReferral(
  referralId: string,
  reason: string,
): Promise<ReferralMutationResult> {
  return apiRequest<ReferralMutationResult>(
    `/admin/referrals/${encodeURIComponent(referralId)}/resume`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}
