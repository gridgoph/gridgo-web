import { describe, expect, it } from "vitest";

import {
  EXPRESS_FEE_ROUNDING_MINOR,
  bpsToPercent,
  expressSettingChanges,
  expressSettingsDraft,
  expressSettingsError,
  expressSettingsPatch,
  expressSettingsSource,
  minimumFeeBreakpointMinor,
  minorToWholePesos,
  percentToBps,
  rebaseExpressDraft,
  tabOfField,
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
  expressDeliveryMinimumMinor: 5000,
  paymentGatewayDisplayName: "Payment gateway",
  orderChatCloseAfterPickupHours: 24,
  shopRules: {
    acceptanceSeconds: 60,
    demandAlertsPerDay: 2,
    missedJobLimit: 3,
    weeklyDueWeekday: 1,
    weeklyDueTime: "23:59",
  },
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
    expect(wholePesosToMinor("5,000")).toBe(500000);
    expect(minorToWholePesos(500000)).toBe("5,000");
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
    expect(
      expressSettingChanges(
        { shopMoney: { missedJobLimit: 3, weeklyNettingEnabled: false }, expressDeliveryMinimumMinor: 5000 },
        { shopMoney: { missedJobLimit: 4, weeklyNettingEnabled: true }, expressDeliveryMinimumMinor: 6000 },
      ),
    ).toEqual([
      { label: "Delivery minimum", from: "₱50.00", to: "₱60.00" },
      { label: "Missed jobs before pause", from: "3", to: "4" },
    ]);
    expect(expressSettingChanges({ issueWindowHours: 24 }, { issueWindowHours: 48 })).toEqual([]);
    // A setting first saved reads its old value as the API's built-in default.
    expect(expressSettingChanges({ shopMoney: {} }, { shopMoney: { missedJobLimit: 4 } })).toEqual([
      { label: "Missed jobs before pause", from: "3", to: "4" },
    ]);
    expect(expressSettingChanges({}, { shopMoney: { missedJobLimit: 3 } })).toEqual([]);
  });

  it("reads the shop rules out of shopMoney and never sends its money switches", () => {
    const source = expressSettingsSource({
      version: 2,
      shopMoney: {
        acceptanceSeconds: 60,
        demandAlertsPerDay: 2,
        missedJobLimit: 3,
        weeklyDueWeekday: 1,
        weeklyDueTime: "23:59",
        weeklyNettingEnabled: false,
      } as never,
    });
    expect(source.shopRules).toEqual(SOURCE.shopRules);
    const draft = expressSettingsDraft(source);
    draft.shop!.missedJobLimit = "4";
    draft.shop!.weeklyDueWeekday = "0";
    expect(expressSettingsPatch(source, draft).patch).toEqual({
      shopMoney: { missedJobLimit: 4, weeklyDueWeekday: 0 },
    });
    expect(expressSettingsSource({ version: 1, shopMoney: { missedJobLimit: 3 } }).shopRules).toBeUndefined();
  });

  it("sends the delivery minimum, the gateway name and the chat hours in API units", () => {
    const draft = expressSettingsDraft(SOURCE);
    draft.deliveryMinimumPesos = "60";
    draft.gatewayName = "  Example Pay ";
    draft.chatCloseHours = "48";
    expect(expressSettingsPatch(SOURCE, draft).patch).toEqual({
      expressDeliveryMinimumMinor: 6000,
      paymentGatewayDisplayName: "Example Pay",
      orderChatCloseAfterPickupHours: 48,
    });
  });

  it("refuses centavos on money, percents over 100, a blank gateway name and chat past a week", () => {
    const draft = expressSettingsDraft(SOURCE);
    draft.deliveryMinimumPesos = "50.50";
    draft.lightColourPercent = "120";
    draft.gatewayName = " ";
    draft.chatCloseHours = "200";
    draft.shop!.acceptanceSeconds = "0";
    const saved = expressSettingsPatch(SOURCE, draft);
    expect(saved.patch).toEqual({});
    expect(saved.errors.map((error) => error.field).sort()).toEqual(
      ["acceptanceSeconds", "chatCloseHours", "deliveryMinimumPesos", "gatewayName", "lightColourPercent"].sort(),
    );
    expect(tabOfField("acceptanceSeconds")).toBe("pricing");
    expect(tabOfField("weights")).toBe("suppliers");
  });

  it("names where the minimum fee takes over", () => {
    expect(minimumFeeBreakpointMinor(500, 2000)).toBe(2500);
    expect(minimumFeeBreakpointMinor(500, 0)).toBeNull();
  });

  it("after a version conflict keeps this person's edits on top of the other person's save", () => {
    const draft = expressSettingsDraft(SOURCE);
    draft.checkout!.minimumFeePesos = "8";
    draft.chatCloseHours = "36";
    const latest: ExpressSettingsSource = {
      ...SOURCE,
      version: 5,
      expressCheckout: { ...SOURCE.expressCheckout!, feeRateBps: 2500 },
      orderChatCloseAfterPickupHours: 12,
      expressDeliveryMinimumMinor: 7000,
    };
    const rebased = rebaseExpressDraft(SOURCE, draft, latest);
    expect(rebased.checkout).toMatchObject({ feePercent: "25", minimumFeePesos: "8" });
    expect(rebased.chatCloseHours).toBe("36");
    expect(rebased.deliveryMinimumPesos).toBe("70");
    expect(expressSettingsPatch(latest, rebased).patch).toEqual({
      expressCheckout: { ...latest.expressCheckout, feeMinimumMinor: 800 },
      orderChatCloseAfterPickupHours: 36,
    });
  });

  describe("the four rules from gridgo-api#482", () => {
    const LIVE: ExpressSettingsSource = {
      ...SOURCE,
      expressCheckout: {
        ...SOURCE.expressCheckout!,
        shopsPerRound: 3,
        keepTryingNearbyMinutes: 5,
        roundTotalUpTo50Centavos: true,
      },
      shopLeaderboard: { ...SOURCE.shopLeaderboard!, minimumReviewsForStars: 5 },
    };

    it("drafts them as text, and as null on an older API", () => {
      const draft = expressSettingsDraft(LIVE);
      expect(draft.checkout).toMatchObject({ shopsPerRound: "3", keepTryingMinutes: "5", roundUpTo: "0.50" });
      expect(draft.leaderboard?.starsAfterReviews).toBe("5");
      const old = expressSettingsDraft(SOURCE);
      expect(old.checkout).toMatchObject({ shopsPerRound: null, keepTryingMinutes: null, roundUpTo: null });
      expect(old.leaderboard?.starsAfterReviews).toBeNull();
      expect(
        expressSettingsDraft({
          ...LIVE,
          expressCheckout: { ...LIVE.expressCheckout!, roundTotalUpTo50Centavos: false },
        }).checkout?.roundUpTo,
      ).toBe("0.01");
    });

    it("patches only on change, never sends them to an older API, and checks the ranges", () => {
      const draft = expressSettingsDraft(LIVE);
      expect(expressSettingsPatch(LIVE, draft)).toEqual({ patch: {}, errors: [] });

      const fee = { ...draft, checkout: { ...draft.checkout!, feePercent: "18" } };
      expect(expressSettingsPatch(SOURCE, expressSettingsDraft(SOURCE)).patch).toEqual({});
      const old = expressSettingsDraft(SOURCE);
      const oldPatch = expressSettingsPatch(SOURCE, { ...old, checkout: { ...old.checkout!, feePercent: "18" } });
      expect(oldPatch.patch.expressCheckout).not.toHaveProperty("shopsPerRound");
      expect(oldPatch.patch.expressCheckout).not.toHaveProperty("roundTotalUpTo50Centavos");
      expect(expressSettingsPatch(LIVE, fee).patch.expressCheckout).toMatchObject({
        shopsPerRound: 3,
        keepTryingNearbyMinutes: 5,
        roundTotalUpTo50Centavos: true,
      });

      const changed = {
        ...draft,
        checkout: { ...draft.checkout!, shopsPerRound: "20", keepTryingMinutes: "60", roundUpTo: "0.01" as const },
        leaderboard: { ...draft.leaderboard!, starsAfterReviews: "10000" },
      };
      const { patch, errors } = expressSettingsPatch(LIVE, changed);
      expect(errors).toEqual([]);
      expect(patch.expressCheckout).toMatchObject({
        shopsPerRound: 20,
        keepTryingNearbyMinutes: 60,
        roundTotalUpTo50Centavos: false,
      });
      expect(patch.shopLeaderboard).toMatchObject({ minimumReviewsForStars: 10000 });

      const bad = {
        ...draft,
        checkout: { ...draft.checkout!, shopsPerRound: "0", keepTryingMinutes: "61" },
        leaderboard: { ...draft.leaderboard!, starsAfterReviews: "10001" },
      };
      const refused = expressSettingsPatch(LIVE, bad);
      expect(refused.patch).toEqual({});
      expect(refused.errors.map((error) => error.field).sort()).toEqual([
        "keepTryingMinutes",
        "shopsPerRound",
        "starsAfterReviews",
      ]);
      expect(tabOfField("shopsPerRound")).toBe("suppliers");
      expect(tabOfField("keepTryingMinutes")).toBe("suppliers");
      expect(tabOfField("starsAfterReviews")).toBe("suppliers");
      expect(tabOfField("roundUpTo")).toBe("pricing");
    });

    it("logs old and new values, reading a first save against the API defaults", () => {
      expect(
        expressSettingChanges(
          { expressCheckout: { feeRateBps: 2000 }, shopLeaderboard: { minimumOrders: 5 } },
          {
            expressCheckout: { feeRateBps: 2000, shopsPerRound: 4, keepTryingNearbyMinutes: 8, roundTotalUpTo50Centavos: false },
            shopLeaderboard: { minimumOrders: 5, minimumReviewsForStars: 10 },
          },
        ),
      ).toEqual([
        { label: "Round order total up to", from: "₱0.50", to: "₱0.01" },
        { label: "Shops tried before asking", from: "3", to: "4" },
        { label: "Keep trying Nearby", from: "5 min", to: "8 min" },
        { label: "Stars show after", from: "5 reviews", to: "10 reviews" },
      ]);
    });
  });
});
