import { formatPhp } from "@/lib/format";

/** Printing plus the Express fee rounds up to this. It is fixed, not a setting. */
export const EXPRESS_FEE_ROUNDING_MINOR = 50;

export type ExpressCheckoutSettings = {
  feeMinimumMinor: number;
  feeRateBps: number;
  paymentConfirmation: "manual" | "gateway";
  manualQrInstantMaxMinor: number;
  manualQrReviewMinutes: number;
  manualQrReviewOpens: string;
  manualQrReviewCloses: string;
};

export type ShopLeaderboardSettings = {
  weights: { stars: number; acceptance: number; onTime: number; answerSpeed: number };
  minimumOrders: number;
  radiusKm: number;
  monthlyTopCount: number;
};

export type SupplierVerificationSettings = {
  payoutCapMinor: number;
  windowDays: number;
};

/** The settings this page is allowed to read. A missing key means that API has not landed. */
export type ExpressSettingsSource = {
  version: number;
  expressCheckout?: ExpressCheckoutSettings;
  shopLeaderboard?: ShopLeaderboardSettings;
  expressLightColourMaxBps?: number;
  shopTeamJoinQrRefreshSeconds?: number;
  supplierVerification?: SupplierVerificationSettings;
};

export type ExpressCheckoutDraft = {
  feePercent: string;
  minimumFeePesos: string;
  paymentConfirmation: "manual" | "gateway";
  instantLimitPesos: string;
  reviewMinutes: string;
  reviewOpens: string;
  reviewCloses: string;
};

export type LeaderboardDraft = {
  stars: string;
  acceptance: string;
  onTime: string;
  answerSpeed: string;
  minimumOrders: string;
  radiusKm: string;
  monthlyTopCount: string;
};

export type ExpressSettingsDraft = {
  checkout: ExpressCheckoutDraft | null;
  lightColourPercent: string | null;
  joinQrSeconds: string | null;
  verificationDays: string | null;
  payoutCapPesos: string | null;
  leaderboard: LeaderboardDraft | null;
};

export type ExpressSettingsPatch = {
  expressCheckout?: ExpressCheckoutSettings;
  shopLeaderboard?: ShopLeaderboardSettings;
  expressLightColourMaxBps?: number;
  shopTeamJoinQrRefreshSeconds?: number;
  supplierVerification?: SupplierVerificationSettings;
};

export type ExpressFieldError = { field: string; message: string };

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

/** Whole pesos only. Centavos belong to the fixed ₱0.50 rounding, not this field. */
export function wholePesosToMinor(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const pesos = Number(text.trim());
  if (!Number.isSafeInteger(pesos)) return null;
  const minor = pesos * 100;
  return Number.isSafeInteger(minor) ? minor : null;
}

export function minorToWholePesos(minor: number): string {
  if (!Number.isSafeInteger(minor) || minor < 0) return "";
  if (minor % 100 === 0) return String(minor / 100);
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

export function expressSettingsDraft(source: ExpressSettingsSource): ExpressSettingsDraft {
  const checkout = source.expressCheckout;
  const board = source.shopLeaderboard;
  const verification = source.supplierVerification;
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
        }
      : null,
    lightColourPercent:
      source.expressLightColourMaxBps === undefined
        ? null
        : bpsToPercent(source.expressLightColourMaxBps),
    joinQrSeconds:
      source.shopTeamJoinQrRefreshSeconds === undefined
        ? null
        : String(source.shopTeamJoinQrRefreshSeconds),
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
        }
      : null,
  };
}

function same(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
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

  if (draft.checkout && !same(draft.checkout, loaded.checkout)) {
    const feeRateBps = percentToBps(draft.checkout.feePercent);
    const feeMinimumMinor = wholePesosToMinor(draft.checkout.minimumFeePesos);
    const instant = wholePesosToMinor(draft.checkout.instantLimitPesos);
    const reviewMinutes = wholeNumber(draft.checkout.reviewMinutes, 1, 60);
    const opens = draft.checkout.reviewOpens;
    const closes = draft.checkout.reviewCloses;
    const confirmation = draft.checkout.paymentConfirmation;
    if (feeRateBps === null) errors.push({ field: "feePercent", message: "Enter a percent from 0 to 100." });
    if (feeMinimumMinor === null) {
      errors.push({ field: "minimumFeePesos", message: "Enter a whole peso amount." });
    }
    if (instant === null) errors.push({ field: "instantLimitPesos", message: "Enter a whole peso amount." });
    if (reviewMinutes === null) {
      errors.push({ field: "reviewMinutes", message: "Enter a whole number of minutes from 1 to 60." });
    }
    if (
      !CLOCK.test(opens) ||
      !CLOCK.test(closes) ||
      minutesOf(opens) >= minutesOf(closes)
    ) {
      errors.push({
        field: "reviewHours",
        message: "Review hours use 24-hour times, and opening is before closing.",
      });
    }
    if (confirmation !== "manual" && confirmation !== "gateway") {
      errors.push({ field: "paymentConfirmation", message: "Choose manual or gateway." });
    }
    if (
      feeRateBps !== null &&
      feeMinimumMinor !== null &&
      instant !== null &&
      reviewMinutes !== null &&
      CLOCK.test(opens) &&
      CLOCK.test(closes) &&
      minutesOf(opens) < minutesOf(closes) &&
      (confirmation === "manual" || confirmation === "gateway")
    ) {
      patch.expressCheckout = {
        feeRateBps,
        feeMinimumMinor,
        paymentConfirmation: confirmation,
        manualQrInstantMaxMinor: instant,
        manualQrReviewMinutes: reviewMinutes,
        manualQrReviewOpens: opens,
        manualQrReviewCloses: closes,
      };
    }
  }

  if (draft.lightColourPercent !== null && draft.lightColourPercent !== loaded.lightColourPercent) {
    const bps = percentToBps(draft.lightColourPercent);
    if (bps === null) errors.push({ field: "lightColourPercent", message: "Enter a percent from 0 to 100." });
    else patch.expressLightColourMaxBps = bps;
  }

  if (draft.joinQrSeconds !== null && draft.joinQrSeconds !== loaded.joinQrSeconds) {
    const seconds = wholeNumber(draft.joinQrSeconds, 15, 300);
    if (seconds === null) {
      errors.push({ field: "joinQrSeconds", message: "Enter a whole number of seconds from 15 to 300." });
    } else patch.shopTeamJoinQrRefreshSeconds = seconds;
  }

  const verificationChanged =
    draft.verificationDays !== null &&
    (draft.verificationDays !== loaded.verificationDays || draft.payoutCapPesos !== loaded.payoutCapPesos);
  if (verificationChanged) {
    const windowDays = wholeNumber(draft.verificationDays ?? "", 1, 3650);
    const payoutCapMinor = wholePesosToMinor(draft.payoutCapPesos ?? "");
    if (windowDays === null) {
      errors.push({ field: "verificationDays", message: "Enter a whole number of days from 1 to 3,650." });
    }
    if (payoutCapMinor === null) errors.push({ field: "payoutCapPesos", message: "Enter a whole peso amount." });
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
    if (weightValues.some((value) => value === null) || weightValues.reduce<number>((sum, value) => sum + (value ?? 0), 0) !== 100) {
      errors.push({
        field: "weights",
        message: "The four weights are whole numbers from 0 to 100 and total 100.",
      });
    }
    const minimumOrders = wholeNumber(draft.leaderboard.minimumOrders, 1, 10000);
    const radius = radiusKm(draft.leaderboard.radiusKm);
    const monthlyTopCount = wholeNumber(draft.leaderboard.monthlyTopCount, 1, 100);
    if (minimumOrders === null) {
      errors.push({ field: "minimumOrders", message: "Enter a whole number of orders from 1 to 10,000." });
    }
    if (radius === null) errors.push({ field: "radiusKm", message: "Enter a distance above 0 km, up to 500 km." });
    if (monthlyTopCount === null) {
      errors.push({ field: "monthlyTopCount", message: "Enter a whole number from 1 to 100." });
    }
    if (
      weightValues.every((value) => value !== null) &&
      weightValues.reduce<number>((sum, value) => sum + (value ?? 0), 0) === 100 &&
      minimumOrders !== null &&
      radius !== null &&
      monthlyTopCount !== null
    ) {
      patch.shopLeaderboard = {
        weights: weights as ShopLeaderboardSettings["weights"],
        minimumOrders,
        radiusKm: radius,
        monthlyTopCount,
      };
    }
  }

  if (errors.length) return { patch: {}, errors };
  return { patch, errors };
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
      return "Check the fee, the QR limit and the review hours.";
    case "invalid_shop_leaderboard_settings":
      return "Check the weights, the order count and the radius. A closed month's badges stay as they were.";
    case "invalid_express_light_colour_threshold":
      return "Enter a light colour percent from 0 to 100.";
    case "invalid_shop_join_qr_refresh":
      return "Enter a whole number of seconds from 15 to 300.";
    case "invalid_supplier_verification_settings":
      return "Check the verification window and the payout cap.";
    case "verification_policy_reconciliation_required":
      return "That payout cap is below money already reserved. Raise it, or settle those payouts first.";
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

const CHANGE_FIELDS: ChangeField[] = [
  { path: ["expressCheckout", "feeRateBps"], label: "Fee percent", format: percentWords },
  { path: ["expressCheckout", "feeMinimumMinor"], label: "Minimum fee", format: pesoWords },
  {
    path: ["expressCheckout", "paymentConfirmation"],
    label: "Payment confirmation",
    format: (value) => (value === "manual" ? "Manual" : value === "gateway" ? "Gateway" : "—"),
  },
  { path: ["expressCheckout", "manualQrInstantMaxMinor"], label: "QR instant limit", format: pesoWords },
  {
    path: ["expressCheckout", "manualQrReviewMinutes"],
    label: "QR review time",
    format: (value) => (typeof value === "number" ? `${value} min` : "—"),
  },
  { path: ["expressCheckout", "manualQrReviewOpens"], label: "Review opens", format: plain },
  { path: ["expressCheckout", "manualQrReviewCloses"], label: "Review closes", format: plain },
  { path: ["expressLightColourMaxBps"], label: "Light colour", format: percentWords },
  {
    path: ["shopTeamJoinQrRefreshSeconds"],
    label: "Join QR refresh",
    format: (value) => (typeof value === "number" ? `${value} s` : "—"),
  },
  {
    path: ["supplierVerification", "windowDays"],
    label: "Verification window",
    format: (value) => (typeof value === "number" ? `${value} days` : "—"),
  },
  { path: ["supplierVerification", "payoutCapMinor"], label: "Payout cap until verified", format: pesoWords },
  { path: ["shopLeaderboard", "weights", "stars"], label: "Stars weight", format: plain },
  { path: ["shopLeaderboard", "weights", "acceptance"], label: "Acceptance weight", format: plain },
  { path: ["shopLeaderboard", "weights", "onTime"], label: "On-time weight", format: plain },
  { path: ["shopLeaderboard", "weights", "answerSpeed"], label: "Answer-speed weight", format: plain },
  { path: ["shopLeaderboard", "minimumOrders"], label: "Orders to rank", format: plain },
  {
    path: ["shopLeaderboard", "radiusKm"],
    label: "Ranking radius",
    format: (value) => (typeof value === "number" ? `${value} km` : "—"),
  },
  { path: ["shopLeaderboard", "monthlyTopCount"], label: "Top Shop count", format: plain },
];

/** Old and new values for the settings this page owns. Other audit detail is ignored. */
export function expressSettingChanges(before: unknown, after: unknown): SettingChange[] {
  const changes: SettingChange[] = [];
  for (const field of CHANGE_FIELDS) {
    const from = readPath(before, field.path);
    const to = readPath(after, field.path);
    if (from === undefined && to === undefined) continue;
    if (Object.is(from, to)) continue;
    changes.push({ label: field.label, from: field.format(from), to: field.format(to) });
  }
  return changes;
}
