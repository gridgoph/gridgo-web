import { formatPhp } from "@/lib/format";

/**
 * Super Admin Express settings (issue report 05702B2F, gridgo-web#360).
 *
 * Every editable value is a key of the versioned operational settings
 * (`GET`/`PATCH /settings` with `expectedVersion` and a reason). A value the
 * API keeps as a fixed rule is shown read-only, never stored here. The four
 * rules in `EXPRESS_FIXED_RULES` became settings in gridgo-api#482; they show
 * read-only only against an older API that does not send them. The weekly netting, overdue pause and other production
 * switches inside `shopMoney` are never sent from this page.
 */

/** Printing plus the Express fee rounds up to this while `roundTotalUpTo50Centavos` is on. */
export const EXPRESS_FEE_ROUNDING_MINOR = 50;

/**
 * "Round order total up to": on is ₱0.50, off is the centavo. The API keeps
 * a yes/no (`roundTotalUpTo50Centavos`), so these are the only two choices.
 */
export const ROUNDING_CHOICES = [
  { value: "0.50", on: true, hint: "Totals end in .00 or .50." },
  { value: "0.01", on: false, hint: "Totals round up to the next centavo." },
] as const;

export type RoundingChoice = (typeof ROUNDING_CHOICES)[number]["value"];

/** The built-in values, shown read-only against an API from before gridgo-api#482. */
export const EXPRESS_FIXED_RULES = {
  shopsPerRound: 3,
  keepTryingMinutes: 5,
  starsAfterReviews: 5,
} as const;

export const LATER_UPDATE_NOTE = "Fixed for now. Set in a later update.";

export type ExpressCheckoutSettings = {
  feeMinimumMinor: number;
  feeRateBps: number;
  paymentConfirmation: "manual" | "gateway";
  manualQrInstantMaxMinor: number;
  manualQrReviewMinutes: number;
  manualQrReviewOpens: string;
  manualQrReviewCloses: string;
  /** Absent on an API from before gridgo-api#482, as are the next two. */
  shopsPerRound?: number;
  keepTryingNearbyMinutes?: number;
  roundTotalUpTo50Centavos?: boolean;
};

export type ShopLeaderboardSettings = {
  weights: { stars: number; acceptance: number; onTime: number; answerSpeed: number };
  minimumOrders: number;
  radiusKm: number;
  monthlyTopCount: number;
  /** Absent on an API from before gridgo-api#482. */
  minimumReviewsForStars?: number;
};

export type SupplierVerificationSettings = {
  payoutCapMinor: number;
  windowDays: number;
};

/** The Express keys of `settings.shopMoney`. Its money switches are left out on purpose. */
export type ShopRuleSettings = {
  acceptanceSeconds: number;
  demandAlertsPerDay: number;
  knockWaitMinutes?: number;
  knocksPerClientPerDay?: number;
  missedJobLimit: number;
  weeklyDueWeekday: number;
  weeklyDueTime: string;
};

/** The settings this page is allowed to read. A missing key means that API has not landed. */
export type ExpressSettingsSource = {
  version: number;
  expressCheckout?: ExpressCheckoutSettings;
  shopLeaderboard?: ShopLeaderboardSettings;
  expressLightColourMaxBps?: number;
  shopTeamJoinQrRefreshSeconds?: number;
  supplierVerification?: SupplierVerificationSettings;
  expressDeliveryMinimumMinor?: number;
  paymentGatewayDisplayName?: string;
  orderChatCloseAfterPickupHours?: number;
  shopRules?: ShopRuleSettings;
};

export type ExpressCheckoutDraft = {
  feePercent: string;
  minimumFeePesos: string;
  paymentConfirmation: "manual" | "gateway";
  instantLimitPesos: string;
  reviewMinutes: string;
  reviewOpens: string;
  reviewCloses: string;
  /** `null` when this API does not hold the setting yet (shown read-only). */
  shopsPerRound: string | null;
  keepTryingMinutes: string | null;
  roundUpTo: RoundingChoice | null;
};

export type LeaderboardDraft = {
  stars: string;
  acceptance: string;
  onTime: string;
  answerSpeed: string;
  minimumOrders: string;
  radiusKm: string;
  monthlyTopCount: string;
  /** `null` when this API does not hold the setting yet (shown read-only). */
  starsAfterReviews: string | null;
};

export type ShopRulesDraft = {
  acceptanceSeconds: string;
  demandAlertsPerDay: string;
  knockWaitMinutes: string | null;
  knocksPerClientPerDay: string | null;
  missedJobLimit: string;
  weeklyDueWeekday: string;
  weeklyDueTime: string;
};

export type ExpressSettingsDraft = {
  checkout: ExpressCheckoutDraft | null;
  lightColourPercent: string | null;
  joinQrSeconds: string | null;
  verificationDays: string | null;
  payoutCapPesos: string | null;
  leaderboard: LeaderboardDraft | null;
  deliveryMinimumPesos: string | null;
  gatewayName: string | null;
  chatCloseHours: string | null;
  shop: ShopRulesDraft | null;
};

export type ExpressSettingsPatch = {
  expressCheckout?: ExpressCheckoutSettings;
  shopLeaderboard?: ShopLeaderboardSettings;
  expressLightColourMaxBps?: number;
  shopTeamJoinQrRefreshSeconds?: number;
  supplierVerification?: SupplierVerificationSettings;
  expressDeliveryMinimumMinor?: number;
  paymentGatewayDisplayName?: string;
  orderChatCloseAfterPickupHours?: number;
  shopMoney?: Partial<ShopRuleSettings>;
};

export type ExpressFieldError = { field: string; message: string };

export type ExpressTab = "pricing" | "suppliers";

/** Which tab holds a field, so a refused save can open the right one. */
export function tabOfField(field: string): ExpressTab {
  return [
    "feePercent",
    "minimumFeePesos",
    "instantLimitPesos",
    "reviewMinutes",
    "reviewHours",
    "paymentConfirmation",
    "roundUpTo",
    "gatewayName",
    "deliveryMinimumPesos",
    "lightColourPercent",
    "acceptanceSeconds",
  ].includes(field)
    ? "pricing"
    : "suppliers";
}

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

export function bpsToPercent(bps: number): string {
  const whole = Math.trunc(bps / 100);
  const frac = Math.abs(bps % 100);
  if (frac === 0) return String(whole);
  if (frac % 10 === 0) return `${whole}.${frac / 10}`;
  return `${whole}.${String(frac).padStart(2, "0")}`;
}

/** A percent from 0 to 100, with at most two decimals, as basis points. */
export function percentToBps(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const bps = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) return null;
  return bps;
}

/** Whole pesos only ("5,000" reads as 5000). Centavos belong to the fixed ₱0.50 rounding. */
export function wholePesosToMinor(text: string): number | null {
  const trimmed = text.trim().replace(/,(?=\d{3}(\D|$))/g, "");
  if (!/^\d+$/.test(trimmed)) return null;
  const pesos = Number(trimmed);
  if (!Number.isSafeInteger(pesos)) return null;
  const minor = pesos * 100;
  return Number.isSafeInteger(minor) ? minor : null;
}

/** Whole pesos with thousands separators, as the screens write them ("5,000"). */
export function minorToWholePesos(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) return "";
  if (minor % 100 === 0) return (minor / 100).toLocaleString("en-PH");
  return (minor / 100).toFixed(2);
}

function wholeNumber(text: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const value = Number(text.trim());
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

function radiusKm(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0 || value > 500) return null;
  return value;
}

function minutesOf(value: string): number {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

/** "08:00" → "8:00 AM". */
export function clockWords(value: string): string {
  if (!CLOCK.test(value)) return value;
  const hours = Number(value.slice(0, 2));
  const suffix = hours < 12 ? "AM" : "PM";
  const twelve = hours % 12 === 0 ? 12 : hours % 12;
  return `${twelve}:${value.slice(3)} ${suffix}`;
}

/** The fee percent at or below which the minimum fee applies, e.g. ₱5 at 20% → under ₱25. */
export function minimumFeeBreakpointMinor(feeMinimumMinor: number, feeRateBps: number): number | null {
  if (feeRateBps <= 0 || feeMinimumMinor <= 0) return null;
  return Math.ceil((feeMinimumMinor * 10000) / feeRateBps);
}

/** Pick the page's keys out of `GET /settings`. */
export function expressSettingsSource(settings: {
  version: number;
  expressCheckout?: ExpressCheckoutSettings;
  shopLeaderboard?: ShopLeaderboardSettings;
  expressLightColourMaxBps?: number;
  shopTeamJoinQrRefreshSeconds?: number;
  supplierVerification?: SupplierVerificationSettings;
  expressDeliveryMinimumMinor?: number;
  paymentGatewayDisplayName?: string;
  orderChatCloseAfterPickupHours?: number;
  shopMoney?: Partial<ShopRuleSettings> | null;
}): ExpressSettingsSource {
  const money = settings.shopMoney;
  const shopRules =
    money &&
    typeof money.acceptanceSeconds === "number" &&
    typeof money.demandAlertsPerDay === "number" &&
    typeof money.missedJobLimit === "number" &&
    typeof money.weeklyDueWeekday === "number" &&
    typeof money.weeklyDueTime === "string"
      ? {
          acceptanceSeconds: money.acceptanceSeconds,
          demandAlertsPerDay: money.demandAlertsPerDay,
          knockWaitMinutes: money.knockWaitMinutes,
          knocksPerClientPerDay: money.knocksPerClientPerDay,
          missedJobLimit: money.missedJobLimit,
          weeklyDueWeekday: money.weeklyDueWeekday,
          weeklyDueTime: money.weeklyDueTime,
        }
      : undefined;
  return {
    version: settings.version,
    expressCheckout: settings.expressCheckout,
    shopLeaderboard: settings.shopLeaderboard,
    expressLightColourMaxBps: settings.expressLightColourMaxBps,
    shopTeamJoinQrRefreshSeconds: settings.shopTeamJoinQrRefreshSeconds,
    supplierVerification: settings.supplierVerification,
    expressDeliveryMinimumMinor: settings.expressDeliveryMinimumMinor,
    paymentGatewayDisplayName: settings.paymentGatewayDisplayName,
    orderChatCloseAfterPickupHours: settings.orderChatCloseAfterPickupHours,
    shopRules,
  };
}

const textOf = (value: number | undefined) => (value === undefined ? null : String(value));

export function expressSettingsDraft(source: ExpressSettingsSource): ExpressSettingsDraft {
  const checkout = source.expressCheckout;
  const board = source.shopLeaderboard;
  const verification = source.supplierVerification;
  const shop = source.shopRules;
  return {
    checkout: checkout
      ? {
          feePercent: bpsToPercent(checkout.feeRateBps),
          minimumFeePesos: minorToWholePesos(checkout.feeMinimumMinor),
          paymentConfirmation: checkout.paymentConfirmation === "gateway" ? "gateway" : "manual",
          instantLimitPesos: minorToWholePesos(checkout.manualQrInstantMaxMinor),
          reviewMinutes: String(checkout.manualQrReviewMinutes),
          reviewOpens: checkout.manualQrReviewOpens,
          reviewCloses: checkout.manualQrReviewCloses,
          shopsPerRound: textOf(checkout.shopsPerRound),
          keepTryingMinutes: textOf(checkout.keepTryingNearbyMinutes),
          roundUpTo:
            typeof checkout.roundTotalUpTo50Centavos === "boolean"
              ? checkout.roundTotalUpTo50Centavos
                ? "0.50"
                : "0.01"
              : null,
        }
      : null,
    lightColourPercent:
      source.expressLightColourMaxBps === undefined
        ? null
        : bpsToPercent(source.expressLightColourMaxBps),
    joinQrSeconds: textOf(source.shopTeamJoinQrRefreshSeconds),
    verificationDays: verification ? String(verification.windowDays) : null,
    payoutCapPesos: verification ? minorToWholePesos(verification.payoutCapMinor) : null,
    leaderboard: board
      ? {
          stars: String(board.weights.stars),
          acceptance: String(board.weights.acceptance),
          onTime: String(board.weights.onTime),
          answerSpeed: String(board.weights.answerSpeed),
          minimumOrders: String(board.minimumOrders),
          radiusKm: String(board.radiusKm),
          monthlyTopCount: String(board.monthlyTopCount),
          starsAfterReviews: textOf(board.minimumReviewsForStars),
        }
      : null,
    deliveryMinimumPesos:
      source.expressDeliveryMinimumMinor === undefined
        ? null
        : minorToWholePesos(source.expressDeliveryMinimumMinor),
    gatewayName: source.paymentGatewayDisplayName ?? null,
    chatCloseHours: textOf(source.orderChatCloseAfterPickupHours),
    shop: shop
      ? {
          acceptanceSeconds: String(shop.acceptanceSeconds),
          demandAlertsPerDay: String(shop.demandAlertsPerDay),
          knockWaitMinutes: textOf(shop.knockWaitMinutes),
          knocksPerClientPerDay: textOf(shop.knocksPerClientPerDay),
          missedJobLimit: String(shop.missedJobLimit),
          weeklyDueWeekday: String(shop.weeklyDueWeekday),
          weeklyDueTime: shop.weeklyDueTime,
        }
      : null,
  };
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * After a version conflict: start from what the other person saved and keep
 * only the fields this person had edited, so neither side is silently lost.
 */
export function rebaseExpressDraft(
  previous: ExpressSettingsSource,
  draft: ExpressSettingsDraft,
  latest: ExpressSettingsSource,
): ExpressSettingsDraft {
  const before = expressSettingsDraft(previous) as Record<string, unknown>;
  const after = expressSettingsDraft(latest) as Record<string, unknown>;
  const mine = draft as Record<string, unknown>;
  const out: Record<string, unknown> = { ...after };
  for (const key of Object.keys(after)) {
    const was = before[key];
    const now = mine[key];
    const theirs = after[key];
    if (same(was, now) || theirs === null) continue;
    if (now && typeof now === "object" && theirs && typeof theirs === "object" && was && typeof was === "object") {
      const merged: Record<string, unknown> = { ...(theirs as Record<string, unknown>) };
      for (const field of Object.keys(merged)) {
        const edited = (now as Record<string, unknown>)[field];
        if (merged[field] !== null && edited !== (was as Record<string, unknown>)[field]) merged[field] = edited;
      }
      out[key] = merged;
    } else {
      out[key] = now;
    }
  }
  return out as ExpressSettingsDraft;
}

/**
 * The fields that differ, ready for `PATCH /settings`. Invalid edits stay
 * here as errors and are not sent. Unchanged sections are omitted so the
 * rest of operational settings is left alone.
 */
export function expressSettingsPatch(
  source: ExpressSettingsSource,
  draft: ExpressSettingsDraft,
): { patch: ExpressSettingsPatch; errors: ExpressFieldError[] } {
  const loaded = expressSettingsDraft(source);
  const patch: ExpressSettingsPatch = {};
  const errors: ExpressFieldError[] = [];
  const wholePesos = "Enter whole pesos, no centavos.";
  const percent = "Enter a percent from 0 to 100.";

  if (draft.checkout && !same(draft.checkout, loaded.checkout)) {
    const feeRateBps = percentToBps(draft.checkout.feePercent);
    const feeMinimumMinor = wholePesosToMinor(draft.checkout.minimumFeePesos);
    const instant = wholePesosToMinor(draft.checkout.instantLimitPesos);
    const reviewMinutes = wholeNumber(draft.checkout.reviewMinutes, 1, 60);
    const opens = draft.checkout.reviewOpens;
    const closes = draft.checkout.reviewCloses;
    const confirmation = draft.checkout.paymentConfirmation;
    const hoursOk = CLOCK.test(opens) && CLOCK.test(closes) && minutesOf(opens) < minutesOf(closes);
    const { shopsPerRound: shopsText, keepTryingMinutes: keepText, roundUpTo } = draft.checkout;
    const shopsPerRound = shopsText === null ? undefined : wholeNumber(shopsText, 1, 20);
    const keepTrying = keepText === null ? undefined : wholeNumber(keepText, 1, 60);
    const rounding = ROUNDING_CHOICES.find((choice) => choice.value === roundUpTo);
    if (shopsPerRound === null) {
      errors.push({ field: "shopsPerRound", message: "Enter a whole number from 1 to 20." });
    }
    if (keepTrying === null) {
      errors.push({ field: "keepTryingMinutes", message: "Enter whole minutes from 1 to 60." });
    }
    if (roundUpTo !== null && !rounding) {
      errors.push({ field: "roundUpTo", message: "Choose ₱0.50 or ₱0.01." });
    }
    if (feeRateBps === null) errors.push({ field: "feePercent", message: percent });
    if (feeMinimumMinor === null) errors.push({ field: "minimumFeePesos", message: wholePesos });
    if (instant === null) errors.push({ field: "instantLimitPesos", message: wholePesos });
    if (reviewMinutes === null) {
      errors.push({ field: "reviewMinutes", message: "Enter whole minutes from 1 to 60." });
    }
    if (!hoursOk) {
      errors.push({ field: "reviewHours", message: "The start time comes before the end time." });
    }
    if (confirmation !== "manual" && confirmation !== "gateway") {
      errors.push({ field: "paymentConfirmation", message: "Choose Manual check or Gateway." });
    }
    if (
      feeRateBps !== null &&
      feeMinimumMinor !== null &&
      instant !== null &&
      reviewMinutes !== null &&
      hoursOk &&
      (confirmation === "manual" || confirmation === "gateway") &&
      shopsPerRound !== null &&
      keepTrying !== null &&
      (roundUpTo === null || rounding)
    ) {
      patch.expressCheckout = {
        feeRateBps,
        feeMinimumMinor,
        paymentConfirmation: confirmation,
        manualQrInstantMaxMinor: instant,
        manualQrReviewMinutes: reviewMinutes,
        manualQrReviewOpens: opens,
        manualQrReviewCloses: closes,
        ...(shopsPerRound === undefined ? {} : { shopsPerRound }),
        ...(keepTrying === undefined ? {} : { keepTryingNearbyMinutes: keepTrying }),
        ...(rounding ? { roundTotalUpTo50Centavos: rounding.on } : {}),
      };
    }
  }

  if (draft.gatewayName !== null && draft.gatewayName !== loaded.gatewayName) {
    const name = draft.gatewayName.trim();
    if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
      errors.push({ field: "gatewayName", message: "Enter a name of 1 to 80 characters." });
    } else if (name !== loaded.gatewayName) patch.paymentGatewayDisplayName = name;
  }

  if (draft.deliveryMinimumPesos !== null && draft.deliveryMinimumPesos !== loaded.deliveryMinimumPesos) {
    const minor = wholePesosToMinor(draft.deliveryMinimumPesos);
    if (minor === null) errors.push({ field: "deliveryMinimumPesos", message: wholePesos });
    else patch.expressDeliveryMinimumMinor = minor;
  }

  if (draft.lightColourPercent !== null && draft.lightColourPercent !== loaded.lightColourPercent) {
    const bps = percentToBps(draft.lightColourPercent);
    if (bps === null) errors.push({ field: "lightColourPercent", message: percent });
    else patch.expressLightColourMaxBps = bps;
  }

  if (draft.shop && loaded.shop && !same(draft.shop, loaded.shop)) {
    const rules: [keyof ShopRulesDraft, number, number, string][] = [
      ["acceptanceSeconds", 1, 3600, "Enter whole seconds from 1 to 3,600."],
      ["demandAlertsPerDay", 1, 100, "Enter a whole number from 1 to 100."],
      ["knockWaitMinutes", 1, 120, "Enter whole minutes from 1 to 120."],
      ["knocksPerClientPerDay", 1, 20, "Enter a whole number from 1 to 20."],
      ["missedJobLimit", 1, 100, "Enter a whole number from 1 to 100."],
      ["weeklyDueWeekday", 0, 6, "Choose a day."],
    ];
    const changed: Partial<ShopRuleSettings> = {};
    let ok = true;
    for (const [key, min, max, message] of rules) {
      const input = draft.shop[key];
      if (input === null || loaded.shop[key] === null || input === loaded.shop[key]) continue;
      const value = wholeNumber(input, min, max);
      if (value === null) {
        ok = false;
        errors.push({ field: key === "weeklyDueWeekday" ? "weeklyDue" : key, message });
      } else (changed as Record<string, number>)[key] = value;
    }
    if (draft.shop.weeklyDueTime !== loaded.shop.weeklyDueTime) {
      if (!CLOCK.test(draft.shop.weeklyDueTime)) {
        ok = false;
        errors.push({ field: "weeklyDue", message: "Choose a time." });
      } else changed.weeklyDueTime = draft.shop.weeklyDueTime;
    }
    if (ok && Object.keys(changed).length) patch.shopMoney = changed;
  }

  if (draft.joinQrSeconds !== null && draft.joinQrSeconds !== loaded.joinQrSeconds) {
    const seconds = wholeNumber(draft.joinQrSeconds, 15, 300);
    if (seconds === null) {
      errors.push({ field: "joinQrSeconds", message: "Enter whole seconds from 15 to 300." });
    } else patch.shopTeamJoinQrRefreshSeconds = seconds;
  }

  if (draft.chatCloseHours !== null && draft.chatCloseHours !== loaded.chatCloseHours) {
    const hours = wholeNumber(draft.chatCloseHours, 1, 168);
    if (hours === null) errors.push({ field: "chatCloseHours", message: "Enter whole hours from 1 to 168." });
    else patch.orderChatCloseAfterPickupHours = hours;
  }

  const verificationChanged =
    draft.verificationDays !== null &&
    (draft.verificationDays !== loaded.verificationDays || draft.payoutCapPesos !== loaded.payoutCapPesos);
  if (verificationChanged) {
    const windowDays = wholeNumber(draft.verificationDays ?? "", 1, 3650);
    const payoutCapMinor = wholePesosToMinor(draft.payoutCapPesos ?? "");
    if (windowDays === null) {
      errors.push({ field: "verificationDays", message: "Enter whole days from 1 to 3,650." });
    }
    if (payoutCapMinor === null) errors.push({ field: "payoutCapPesos", message: wholePesos });
    if (windowDays !== null && payoutCapMinor !== null) {
      patch.supplierVerification = { windowDays, payoutCapMinor };
    }
  }

  if (draft.leaderboard && !same(draft.leaderboard, loaded.leaderboard)) {
    const weights = {
      stars: wholeNumber(draft.leaderboard.stars, 0, 100),
      acceptance: wholeNumber(draft.leaderboard.acceptance, 0, 100),
      onTime: wholeNumber(draft.leaderboard.onTime, 0, 100),
      answerSpeed: wholeNumber(draft.leaderboard.answerSpeed, 0, 100),
    };
    const weightValues = Object.values(weights);
    const weightsOk =
      weightValues.every((value) => value !== null) &&
      weightValues.reduce<number>((sum, value) => sum + (value ?? 0), 0) === 100;
    if (!weightsOk) {
      errors.push({
        field: "weights",
        message: `The four weights are whole percents and add up to 100. Now: ${weightTotal(draft.leaderboard)}%.`,
      });
    }
    const minimumOrders = wholeNumber(draft.leaderboard.minimumOrders, 1, 10000);
    const radius = radiusKm(draft.leaderboard.radiusKm);
    const monthlyTopCount = wholeNumber(draft.leaderboard.monthlyTopCount, 1, 100);
    if (minimumOrders === null) {
      errors.push({ field: "minimumOrders", message: "Enter a whole number from 1 to 10,000." });
    }
    if (radius === null) errors.push({ field: "radiusKm", message: "Enter a distance above 0 km, up to 500 km." });
    if (monthlyTopCount === null) {
      errors.push({ field: "monthlyTopCount", message: "Enter a whole number from 1 to 100." });
    }
    const starsText = draft.leaderboard.starsAfterReviews;
    const starsAfter = starsText === null ? undefined : wholeNumber(starsText, 1, 10000);
    if (starsAfter === null) {
      errors.push({ field: "starsAfterReviews", message: "Enter a whole number from 1 to 10,000." });
    }
    if (
      weightsOk &&
      minimumOrders !== null &&
      radius !== null &&
      monthlyTopCount !== null &&
      starsAfter !== null
    ) {
      patch.shopLeaderboard = {
        weights: weights as ShopLeaderboardSettings["weights"],
        minimumOrders,
        radiusKm: radius,
        monthlyTopCount,
        ...(starsAfter === undefined ? {} : { minimumReviewsForStars: starsAfter }),
      };
    }
  }

  if (errors.length) return { patch: {}, errors };
  return { patch, errors };
}

/** The weights as typed, summed; a blank or non-number counts as 0. */
export function weightTotal(board: LeaderboardDraft): number {
  return [board.stars, board.acceptance, board.onTime, board.answerSpeed].reduce((sum, text) => {
    const value = Number(text.trim());
    return sum + (/^\d+$/.test(text.trim()) && Number.isFinite(value) ? value : 0);
  }, 0);
}

export function expressSettingsError(code: string): string | null {
  switch (code) {
    case "settings_reason_required":
      return "Write why, for the audit log.";
    case "settings_version_conflict":
      return "Someone else saved settings. Reload, then try again.";
    case "payment_gateway_not_configured":
      return "No payment gateway is connected, so confirmation stays manual.";
    case "invalid_express_checkout_settings":
      return "Check the fee, the rounding, the QR limit, the manual check hours, the shops tried and the Nearby minutes.";
    case "invalid_shop_leaderboard_settings":
      return "Check the weights, the order count, the radius and the reviews before stars show. A closed month's badges stay as they were.";
    case "invalid_express_light_colour_threshold":
      return "Enter a light colour percent from 0 to 100.";
    case "invalid_shop_join_qr_refresh":
      return "Enter a whole number of seconds from 15 to 300.";
    case "invalid_supplier_verification_settings":
      return "Check the verification window and the payout cap.";
    case "verification_policy_reconciliation_required":
      return "That payout cap is below money already reserved. Raise it, or settle those payouts first.";
    case "invalid_express_delivery_minimum":
      return "Enter the delivery minimum in whole pesos.";
    case "invalid_payment_gateway_display_name":
      return "Enter a gateway name of 1 to 80 characters.";
    case "invalid_order_chat_lifetime":
      return "Enter chat hours from 1 to 168.";
    case "invalid_shop_money_settings":
      return "Check the accept window, job alerts, missed jobs and settlement day.";
    case "forbidden":
      return "Only Super Admin can change Express settings.";
    default:
      return null;
  }
}

export type SettingChange = { label: string; from: string; to: string };

type ChangeField = {
  path: string[];
  label: string;
  format: (value: unknown) => string;
};

function readPath(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function percentWords(value: unknown): string {
  return typeof value === "number" && Number.isInteger(value) ? `${bpsToPercent(value)}%` : "—";
}

function pesoWords(value: unknown): string {
  return typeof value === "number" && Number.isSafeInteger(value) ? formatPhp(value) : "—";
}

function plain(value: unknown): string {
  return typeof value === "number" || typeof value === "string" ? String(value) : "—";
}

const unit = (suffix: string) => (value: unknown) =>
  typeof value === "number" ? `${value} ${suffix}` : "—";

const CHANGE_FIELDS: ChangeField[] = [
  { path: ["expressCheckout", "feeRateBps"], label: "Fee percent", format: percentWords },
  { path: ["expressCheckout", "feeMinimumMinor"], label: "Minimum fee per order", format: pesoWords },
  {
    path: ["expressCheckout", "roundTotalUpTo50Centavos"],
    label: "Round order total up to",
    format: (value) => (value === true ? "₱0.50" : value === false ? "₱0.01" : "—"),
  },
  {
    path: ["expressCheckout", "paymentConfirmation"],
    label: "Payment confirmation",
    format: (value) => (value === "manual" ? "Manual check" : value === "gateway" ? "Gateway" : "—"),
  },
  { path: ["expressCheckout", "manualQrInstantMaxMinor"], label: "QR prints right away up to", format: pesoWords },
  { path: ["expressCheckout", "manualQrReviewMinutes"], label: "Hold the shop slot", format: unit("min") },
  {
    path: ["expressCheckout", "manualQrReviewOpens"],
    label: "Manual check starts",
    format: (value) => (typeof value === "string" ? clockWords(value) : "—"),
  },
  {
    path: ["expressCheckout", "manualQrReviewCloses"],
    label: "Manual check ends",
    format: (value) => (typeof value === "string" ? clockWords(value) : "—"),
  },
  { path: ["paymentGatewayDisplayName"], label: "Gateway name shown", format: plain },
  { path: ["expressDeliveryMinimumMinor"], label: "Delivery minimum", format: pesoWords },
  { path: ["expressLightColourMaxBps"], label: "Light colour", format: percentWords },
  { path: ["shopMoney", "acceptanceSeconds"], label: "Accept window", format: unit("sec") },
  { path: ["expressCheckout", "shopsPerRound"], label: "Shops tried before asking", format: plain },
  { path: ["expressCheckout", "keepTryingNearbyMinutes"], label: "Keep trying Nearby", format: unit("min") },
  { path: ["shopMoney", "demandAlertsPerDay"], label: "Job alerts per day", format: plain },
  { path: ["shopMoney", "knockWaitMinutes"], label: "Knock wait (minutes)", format: plain },
  { path: ["shopMoney", "knocksPerClientPerDay"], label: "Daily knocks per client", format: plain },
  { path: ["shopMoney", "missedJobLimit"], label: "Missed jobs before pause", format: plain },
  {
    path: ["shopMoney", "weeklyDueWeekday"],
    label: "Weekly settlement day",
    format: (value) => (typeof value === "number" && WEEKDAYS[value] ? WEEKDAYS[value] : "—"),
  },
  {
    path: ["shopMoney", "weeklyDueTime"],
    label: "Weekly settlement time",
    format: (value) => (typeof value === "string" ? clockWords(value) : "—"),
  },
  { path: ["supplierVerification", "windowDays"], label: "Verification window", format: unit("days") },
  { path: ["supplierVerification", "payoutCapMinor"], label: "Payout cap until verified", format: pesoWords },
  { path: ["shopTeamJoinQrRefreshSeconds"], label: "Join QR refresh", format: unit("sec") },
  { path: ["orderChatCloseAfterPickupHours"], label: "Chat closes after pickup", format: unit("hours") },
  { path: ["shopLeaderboard", "weights", "stars"], label: "Stars weight", format: (v) => percentWords(typeof v === "number" ? v * 100 : v) },
  { path: ["shopLeaderboard", "weights", "acceptance"], label: "Accept rate weight", format: (v) => percentWords(typeof v === "number" ? v * 100 : v) },
  { path: ["shopLeaderboard", "weights", "onTime"], label: "Ready on time weight", format: (v) => percentWords(typeof v === "number" ? v * 100 : v) },
  { path: ["shopLeaderboard", "weights", "answerSpeed"], label: "Answer speed weight", format: (v) => percentWords(typeof v === "number" ? v * 100 : v) },
  { path: ["shopLeaderboard", "minimumOrders"], label: "Orders needed to rank", format: plain },
  { path: ["shopLeaderboard", "radiusKm"], label: "Ranking radius", format: unit("km") },
  { path: ["shopLeaderboard", "minimumReviewsForStars"], label: "Stars show after", format: unit("reviews") },
  { path: ["shopLeaderboard", "monthlyTopCount"], label: "Top Shop badge count", format: plain },
];

/**
 * The API's built-in values. Until a setting is first saved the stored
 * settings (and so the audit "before") lack it, while the API runs on these.
 */
const API_DEFAULTS: Record<string, unknown> = {
  "expressCheckout.feeRateBps": 2000,
  "expressCheckout.feeMinimumMinor": 500,
  "expressCheckout.paymentConfirmation": "manual",
  "expressCheckout.manualQrInstantMaxMinor": 30000,
  "expressCheckout.manualQrReviewMinutes": 3,
  "expressCheckout.manualQrReviewOpens": "08:00",
  "expressCheckout.manualQrReviewCloses": "17:00",
  "expressCheckout.roundTotalUpTo50Centavos": true,
  "expressCheckout.shopsPerRound": 3,
  "expressCheckout.keepTryingNearbyMinutes": 5,
  paymentGatewayDisplayName: "Payment gateway",
  expressDeliveryMinimumMinor: 5000,
  expressLightColourMaxBps: 2500,
  "shopMoney.acceptanceSeconds": 60,
  "shopMoney.demandAlertsPerDay": 3,
  "shopMoney.knockWaitMinutes": 15,
  "shopMoney.knocksPerClientPerDay": 3,
  "shopMoney.missedJobLimit": 3,
  "shopMoney.weeklyDueWeekday": 1,
  "shopMoney.weeklyDueTime": "23:59",
  "supplierVerification.windowDays": 30,
  "supplierVerification.payoutCapMinor": 500000,
  shopTeamJoinQrRefreshSeconds: 60,
  orderChatCloseAfterPickupHours: 24,
  "shopLeaderboard.weights.stars": 40,
  "shopLeaderboard.weights.acceptance": 30,
  "shopLeaderboard.weights.onTime": 20,
  "shopLeaderboard.weights.answerSpeed": 10,
  "shopLeaderboard.minimumOrders": 5,
  "shopLeaderboard.radiusKm": 5,
  "shopLeaderboard.monthlyTopCount": 3,
  "shopLeaderboard.minimumReviewsForStars": 5,
};

/** Old and new values for the settings this page owns. Other audit detail is ignored. */
export function expressSettingChanges(before: unknown, after: unknown): SettingChange[] {
  const changes: SettingChange[] = [];
  for (const field of CHANGE_FIELDS) {
    const fallback = API_DEFAULTS[field.path.join(".")];
    const stored = readPath(before, field.path);
    const saved = readPath(after, field.path);
    const from = stored === undefined && before ? fallback : stored;
    const to = saved === undefined && after ? fallback : saved;
    if (from === undefined && to === undefined) continue;
    if (Object.is(from, to)) continue;
    changes.push({ label: field.label, from: field.format(from), to: field.format(to) });
  }
  return changes;
}
