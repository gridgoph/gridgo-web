import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { StaffReferral } from "@/lib/api/referrals";
import {
  cancelImpactText,
  missingVoucherText,
  personDisplayName,
  personSecondaryEmail,
  presentReferralState,
  presentReferralVoucher,
  referralActionErrorText,
  referralActions,
  referralFilterOf,
} from "@/lib/referrals";

const base: StaffReferral = {
  id: "ref_1",
  source: "link",
  status: "rewarded",
  reason: null,
  inviter: { id: "usr_a", name: "Ana Inviter", email: "ana@example.invalid" },
  friend: { id: "usr_b", name: "Ben Friend", email: "ben@example.invalid" },
  downloadedAt: "2026-12-01T02:00:00.000Z",
  firstOrderId: "ord_1",
  firstOrderAt: "2026-12-02T03:00:00.000Z",
  rewardedAt: "2026-12-02T03:05:00.000Z",
  amountMinor: 1500,
  vouchers: {
    friend: {
      id: "vch_f",
      status: "available",
      issuedAt: "2026-12-02T03:05:00.000Z",
      expiresAt: "2027-01-01T03:05:00.000Z",
    },
    inviter: {
      id: "vch_i",
      status: "used",
      issuedAt: "2026-12-02T03:05:00.000Z",
      expiresAt: "2027-01-01T03:05:00.000Z",
    },
    legacyRewardId: null,
  },
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};

describe("referrals helpers", () => {
  it("parses valid status filters and falls back to all", () => {
    expect(referralFilterOf("counted")).toBe("counted");
    expect(referralFilterOf("paused")).toBe("paused");
    expect(referralFilterOf("rewarded")).toBe("rewarded");
    expect(referralFilterOf("not_counted")).toBe("not_counted");
    expect(referralFilterOf("cancelled")).toBe("cancelled");
    expect(referralFilterOf("bogus")).toBe("all");
    expect(referralFilterOf(null)).toBe("all");
  });

  it("formats people cleanly without repeating email", () => {
    expect(personDisplayName(base.inviter)).toBe("Ana Inviter");
    expect(personSecondaryEmail(base.inviter)).toBe("ana@example.invalid");
    expect(personDisplayName({ id: "usr_c", name: null, email: "c@example.invalid" })).toBe(
      "c@example.invalid",
    );
    expect(
      personSecondaryEmail({ id: "usr_c", name: null, email: "c@example.invalid" }),
    ).toBeNull();
    expect(personDisplayName({ id: "usr_d", name: "  ", email: null })).toBe("usr_d");
  });

  it("presents each referral state and voucher state accurately", () => {
    expect(presentReferralState(base)).toMatchObject({
      label: "Rewarded",
      tone: "success",
    });
    expect(presentReferralState(base).detail).toContain("₱15.00 each");

    const noAmount = { ...base, amountMinor: null };
    expect(presentReferralState(noAmount).detail).not.toContain("₱");

    expect(
      presentReferralState({ ...base, status: "counted", firstOrderAt: null }),
    ).toMatchObject({
      label: "Counted",
      tone: "info",
    });
    expect(
      presentReferralState({ ...base, status: "paused", reason: "monthly_budget" }),
    ).toMatchObject({
      label: "Paused by budget",
      tone: "warning",
    });
    expect(
      presentReferralState({ ...base, status: "not_counted", reason: "same_phone" }).detail,
    ).toContain("Same phone");
    expect(
      presentReferralState({
        ...base,
        status: "cancelled",
        cancelledAt: "2026-12-03T01:00:00.000Z",
        cancelReason: "Duplicate account",
      }).detail,
    ).toContain("Duplicate account");

    expect(presentReferralVoucher(base.vouchers.friend!).label).toBe("Available");
    expect(presentReferralVoucher(base.vouchers.inviter!).label).toBe("Used");
    expect(
      presentReferralVoucher({ ...base.vouchers.friend!, status: "void" }).label,
    ).toBe("Voided");
    expect(
      presentReferralVoucher({ ...base.vouchers.friend!, status: "expired" }).label,
    ).toBe("Expired");

    expect(missingVoucherText({ status: "counted" })).toBe("Waiting for first order");
    expect(missingVoucherText({ status: "paused" })).toBe("Paused by budget");
    expect(missingVoucherText({ status: "cancelled" })).toBe("Not issued");
  });

  it("computes allowed actions per status and release switch", () => {
    expect(referralActions({ status: "counted" }, true)).toEqual({
      canCancel: true,
      canResume: false,
    });
    expect(referralActions({ status: "paused" }, true)).toEqual({
      canCancel: true,
      canResume: true,
    });
    expect(referralActions({ status: "paused" }, false)).toEqual({
      canCancel: true,
      canResume: false,
    });
    expect(referralActions({ status: "rewarded" }, false)).toEqual({
      canCancel: true,
      canResume: false,
    });
    expect(referralActions({ status: "not_counted" }, true)).toEqual({
      canCancel: false,
      canResume: false,
    });
    expect(referralActions({ status: "cancelled" }, true)).toEqual({
      canCancel: false,
      canResume: false,
    });
  });

  it("describes what the clients lose when cancelling", () => {
    // One available (friend), one used (inviter).
    const mixed = cancelImpactText(base);
    expect(mixed).toContain("Ben Friend's unused voucher (₱15.00) will be voided");
    expect(mixed).toContain("Ana Inviter's voucher was already used");

    // Both available.
    const bothUnused = cancelImpactText({
      ...base,
      vouchers: {
        ...base.vouchers,
        inviter: { ...base.vouchers.inviter!, status: "available" },
      },
    });
    expect(bothUnused).toContain("Both unused vouchers");

    // Not yet awarded.
    const counted = cancelImpactText({
      ...base,
      status: "counted",
      vouchers: { friend: null, inviter: null, legacyRewardId: null },
    });
    expect(counted).toContain("stops this referral from ever awarding");

    // Linked legacy reward.
    const legacy = cancelImpactText({
      ...base,
      vouchers: { ...base.vouchers, legacyRewardId: "trwd_1" },
    });
    expect(legacy).toContain("earlier Founding Tester referral reward");
  });

  it("maps server error codes to plain guidance", () => {
    expect(
      referralActionErrorText(new ApiError(400, { error: "referral_reason_required" })),
    ).toContain("1,000 characters");
    expect(
      referralActionErrorText(
        new ApiError(409, { error: "voucher_payment_reconciliation_required" }),
      ),
    ).toContain("checkout waiting for payment review");
    expect(
      referralActionErrorText(new ApiError(409, { error: "invite_friend_off" })),
    ).toContain("turned off");
    expect(
      referralActionErrorText(new ApiError(403, { error: "forbidden" })),
    ).toContain("Only Super Admin");
    expect(referralActionErrorText(new Error("boom"))).toBeNull();
  });
});
