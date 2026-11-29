import { describe, expect, it } from "vitest";

import {
  EXPRESS_FEE_ROUNDING_MINOR,
  bpsToPercent,
  expressSettingChanges,
  expressSettingsDraft,
  expressSettingsError,
  expressSettingsPatch,
  percentToBps,
  wholePesosToMinor,
  type ExpressSettingsSource,
} from "@/lib/express-settings";

const SOURCE: ExpressSettingsSource = {
  version: 4,
  expressCheckout: {
    feeMinimumMinor: 500,
    feeRateBps: 2000,
    paymentConfirmation: "manual",
    manualQrInstantMaxMinor: 30000,
    manualQrReviewMinutes: 3,
    manualQrReviewOpens: "08:00",
    manualQrReviewCloses: "17:00",
  },
  shopLeaderboard: {
    weights: { stars: 40, acceptance: 30, onTime: 20, answerSpeed: 10 },
    minimumOrders: 5,
    radiusKm: 5,
    monthlyTopCount: 3,
  },
  expressLightColourMaxBps: 2500,
  shopTeamJoinQrRefreshSeconds: 60,
  supplierVerification: { payoutCapMinor: 500000, windowDays: 30 },
};

describe("express settings", () => {
  it("turns percents and whole pesos into the API's units", () => {
    expect(bpsToPercent(2000)).toBe("20");
    expect(bpsToPercent(2550)).toBe("25.5");
    expect(bpsToPercent(2501)).toBe("25.01");
    expect(percentToBps("20")).toBe(2000);
    expect(percentToBps("25.5")).toBe(2550);
    expect(percentToBps("100.01")).toBeNull();
    expect(percentToBps("101")).toBeNull();
    expect(wholePesosToMinor("5")).toBe(500);
    expect(wholePesosToMinor("5.50")).toBeNull();
    expect(EXPRESS_FEE_ROUNDING_MINOR).toBe(50);
  });

  it("hides a setting the loaded API did not send", () => {
    expect(expressSettingsDraft({ version: 1 }).checkout).toBeNull();
    expect(expressSettingsDraft({ version: 1 }).leaderboard).toBeNull();
    expect(expressSettingsDraft({ version: 1 }).lightColourPercent).toBeNull();
    expect(expressSettingsDraft(SOURCE).checkout?.feePercent).toBe("20");
    expect(expressSettingsDraft(SOURCE).leaderboard?.stars).toBe("40");
  });

  it("sends only the section that changed, in the API's units", () => {
    const draft = expressSettingsDraft(SOURCE);
    expect(expressSettingsPatch(SOURCE, draft).patch).toEqual({});
    draft.checkout!.minimumFeePesos = "8";
    const saved = expressSettingsPatch(SOURCE, draft);
    expect(saved.errors).toEqual([]);
    expect(saved.patch).toEqual({
      expressCheckout: { ...SOURCE.expressCheckout, feeMinimumMinor: 800 },
    });
  });

  it("refuses a fee in centavos, a weight total other than 100, and hours that run backwards", () => {
    const draft = expressSettingsDraft(SOURCE);
    draft.checkout!.minimumFeePesos = "5.50";
    draft.checkout!.reviewOpens = "17:00";
    draft.checkout!.reviewCloses = "08:00";
    draft.leaderboard!.stars = "50";
    const saved = expressSettingsPatch(SOURCE, draft);
    expect(saved.patch).toEqual({});
    expect(saved.errors.map((error) => error.field)).toEqual(
      expect.arrayContaining(["minimumFeePesos", "reviewHours", "weights"]),
    );
  });

  it("names the API errors, including a gateway that is not connected", () => {
    expect(expressSettingsError("payment_gateway_not_configured")).toMatch(/stays manual/);
    expect(expressSettingsError("settings_version_conflict")).toMatch(/Reload/);
    expect(expressSettingsError("verification_policy_reconciliation_required")).toMatch(/reserved/);
    expect(expressSettingsError("unknown")).toBeNull();
  });

  it("reads who changed which value, and ignores the rest of the settings log", () => {
    expect(
      expressSettingChanges(
        { expressCheckout: { feeRateBps: 2000 }, serviceFeeRateBps: 1000 },
        { expressCheckout: { feeRateBps: 2500 }, serviceFeeRateBps: 1500 },
      ),
    ).toEqual([{ label: "Fee percent", from: "20%", to: "25%" }]);
    expect(expressSettingChanges({ issueWindowHours: 24 }, { issueWindowHours: 48 })).toEqual([]);
  });
});
