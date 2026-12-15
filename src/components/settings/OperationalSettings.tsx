"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { useLiveReload } from "@/lib/live/useLiveReload";

/**
 * Platform settings held in configuration rather than code: GRIDGO's service
 * fee on top of every shop price, the rider's share of each delivery fee, how much
 * of a new order the client pays at checkout, how long a client has to raise an issue
 * after delivery, what delivery costs in each distance zone, and the GCash
 * plate checkout scans.
 *
 * The service fee is folded into the client's printing price. Super Admin can
 * name that fee on checkout or hide the row; Operations and Super Admin still
 * see the split on every order. The screen shows both receipts side by side
 * so a rate change can be read as money before it is saved.
 *
 * The zone prices ship as placeholders, not the captain's — the screen marks
 * them so, because someone has to decide the real ones.
 *
 * Super Admin only (gridgo-web#112): mounted at `/admin/settings`, and the API
 * refuses every settings write from anyone else. `/ops/settings` is the
 * Super Admin only screen, never this form.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import {
  bpsToPercentInput,
  formatRatePercent,
  percentInputToBps,
  workedExample,
} from "@/components/settings/service-fee";
import {
  RiderDeliveryShare,
  RiderDeliveryShareSkeleton,
  riderShareInput,
} from "@/components/settings/RiderDeliveryShare";
import { CheckoutPayment, checkoutPaymentLabel } from "@/components/settings/CheckoutPayment";
import { DeliveryZones, DeliveryZonesSkeleton } from "@/components/settings/DeliveryZones";
import { SupplierOnboardingSettings } from "./SupplierOnboardingSettings";
import { WaitingShops } from "./WaitingShops";
import { CashSettings } from "@/components/settings/CashSettings";
import { HandoverCodeSettings } from "@/components/settings/HandoverCodeSettings";
import { ShopMoveCover } from "@/components/settings/ShopMoveCover";
import { ShopMoneySettings } from "@/components/settings/ShopMoneySettings";
import { QuoteValiditySettings } from "@/components/settings/QuoteValiditySettings";
import { SampleBatchHoldSettings } from "@/components/settings/SampleBatchHoldSettings";
import { CoverSpineSettings } from "@/components/settings/CoverSpineSettings";
import { FoundingTesterLaunch } from "@/components/settings/FoundingTesterLaunch";
import { TesterInviteSettings } from "@/components/settings/TesterInviteSettings";
import { OrderSwitches } from "@/components/order-controls/OrderSwitches";
import { ShopEarlyAccessSettings } from "@/components/settings/ShopEarlyAccessSettings";
import { ColourDetectionSettings } from "@/components/settings/ColourDetectionSettings";
import { RiderTrackingSettings } from "@/components/settings/RiderTrackingSettings";
import { HubPickupSettings } from "@/components/settings/HubPickupSettings";
import { OperatingHoursSettings } from "@/components/settings/OperatingHoursSettings";
import {
  ORGANIZATION_DISCOUNT_INVALID,
  OrganizationDiscount,
} from "@/components/settings/OrganizationDiscount";
import { ProductionPenalties } from "@/components/settings/ProductionPenalties";
import { ArtworkGuidanceSettings } from "@/components/settings/ArtworkGuidanceSettings";
import { ServiceFeeBrackets } from "@/components/settings/ServiceFeeBrackets";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ApiError,
  getApiBase,
  getSettings,
  updateSettings,
  uploadPaymentQr,
} from "@/lib/api/client";
import { ISSUE_WINDOW_MAX_HOURS, ISSUE_WINDOW_MIN_HOURS, productionNudgeValueBounds, PRODUCTION_NUDGE_MAX_COUNT, PRODUCTION_NUDGE_MIN_COUNT } from "@/lib/api/constraints";
import type { DeliveryFeeBand, PlatformSettings, ProductionNudge, ProductionNudgeUnit } from "@/lib/api/types";
import { Switch } from "@/components/ui/switch";
import { RIDER_SHARE_INVALID } from "@/lib/delivery-split";
import { discountRuleProblem } from "@/lib/organization-discount";
import {
  applyZoneDraft,
  isZonedTable,
  limitsMoved,
  mergeZoneDrafts,
  zoneChanges,
  zoneDraft,
  zoneLimitErrorMessage,
  type ZoneDraft,
} from "@/lib/delivery-zones";
import { formatPhp } from "@/lib/format";
import { hasBracketSettings, scheduleInForce, serviceFeeFor } from "@/lib/service-fee-brackets";
import type { ServiceFeeSchedule } from "@/lib/api/types";

/**
 * Section copy is the same whether or not the values have arrived, so both the
 * form and its loading view read it from here.
 */
const SERVICE_FEE_COPY = (
  <>
    GRIDGO&rsquo;s charge on every order, as a percentage of the shop&rsquo;s own price. It
    is added on top, so the shop is paid its price in full and the client pays the price
    plus the fee plus delivery.
  </>
);

const SERVICE_FEE_VISIBILITY = (
  <>
    The fee always sits inside the client&rsquo;s printing price. This switch only names
    it on checkout &mdash; hide the row when you do not want clients to see
    &ldquo;Service fee&rdquo;. Operations and Super Admin still see the split on every
    order.
  </>
);

const RATE_HELP = (
  <>
    0 to 100, up to two decimals. Applies to orders placed from now on &mdash; every order
    already placed keeps the rate it was priced at.
  </>
);

const ISSUE_WINDOW_COPY = (
  <>
    How long a client has after delivery to raise a problem. While it is open a claim can
    hold the supplier&rsquo;s payout; when it closes with nothing raised, the order
    completes and the shop&rsquo;s last share is ready for Operations to release. Closing
    the window never pays anyone by itself; only orders placed before 25 September 2026
    still release their retention automatically.
  </>
);

const PHYSICAL_INVOICE_COPY = (
  <>
    Clients can ask GRIDGO to send a printed invoice to an office. Off until you turn it
    on. While it is off, no screen offers a new request and the API refuses one. A request
    already on file stays visible, and Operations can still promise a delivery time on that
    order.
  </>
);

const QR_COPY = (
  <>
    The GCash InstaPay plate clients scan at checkout. One receiving wallet for the
    platform. Replacing it here is live — phones pick it up the next time checkout loads
    settings, without an app rebuild.
  </>
);

const NUDGE_COPY = (
  <>
    If a shop has not moved a job that is waiting on them — start production, file proof, or
    mark it ready — GRIDGO reminds that shop on this cadence. Changing it here is live.
    Phones pick it up on the next check. No app release. Seconds and minutes are for
    checking the reminder; the check itself runs about every 30 seconds, so a shorter
    wait still lands on the next check.
  </>
);

const DEFAULT_PRODUCTION_NUDGE: ProductionNudge = {
  enabled: true,
  afterValue: 4,
  afterUnit: "hours",
  repeatValue: 4,
  repeatUnit: "hours",
  maxCount: 3,
};

type NudgeDraft = {
  enabled: boolean;
  afterValue: string;
  afterUnit: ProductionNudgeUnit;
  repeatValue: string;
  repeatUnit: ProductionNudgeUnit;
  maxCount: string;
};

function nudgeFrom(settings: PlatformSettings): ProductionNudge {
  return settings.productionNudge ?? DEFAULT_PRODUCTION_NUDGE;
}

/** The stored discount as typed in the field; empty when the API holds none. */
function discountInput(bps: number | undefined): string {
  return bps === undefined ? "" : bpsToPercentInput(bps);
}

function feeVisibleOf(settings: Pick<PlatformSettings, "serviceFeeVisibleToClient">): boolean {
  return settings.serviceFeeVisibleToClient !== false;
}

/** Absent on an older settings row. New requests stay off until Super Admin turns them on. */
function physicalInvoiceRequestsOf(
  settings: Pick<PlatformSettings, "physicalInvoiceRequestsEnabled">,
): boolean {
  return settings.physicalInvoiceRequestsEnabled === true;
}

function toNudgeDraft(settings: PlatformSettings): NudgeDraft {
  const nudge = nudgeFrom(settings);
  return {
    enabled: nudge.enabled,
    afterValue: String(nudge.afterValue),
    afterUnit: nudge.afterUnit,
    repeatValue: String(nudge.repeatValue),
    repeatUnit: nudge.repeatUnit,
    maxCount: String(nudge.maxCount),
  };
}

function unitWord(value: number, unit: ProductionNudgeUnit): string {
  const words: Record<ProductionNudgeUnit, [string, string]> = {
    seconds: ["second", "seconds"],
    minutes: ["minute", "minutes"],
    hours: ["hour", "hours"],
    days: ["day", "days"],
  };
  return value === 1 ? words[unit][0] : words[unit][1];
}

/** One sentence from the saved policy, for the “in force” line. */
export function productionNudgeInForce(nudge: ProductionNudge): string {
  if (!nudge.enabled) return "Off. Shops are not reminded.";
  return `First after ${nudge.afterValue} ${unitWord(nudge.afterValue, nudge.afterUnit)}, then every ${nudge.repeatValue} ${unitWord(nudge.repeatValue, nudge.repeatUnit)}, up to ${nudge.maxCount} times.`;
}

function parseNudge(draft: NudgeDraft): { nudge: ProductionNudge } | { problem: string } {
  const after = readSpan(draft.afterValue, draft.afterUnit, "First reminder");
  if ("problem" in after) return after;
  const repeat = readSpan(draft.repeatValue, draft.repeatUnit, "The next reminder");
  if ("problem" in repeat) return repeat;
  const maxCount = Number(draft.maxCount.trim());
  if (!Number.isInteger(maxCount) || maxCount < PRODUCTION_NUDGE_MIN_COUNT || maxCount > PRODUCTION_NUDGE_MAX_COUNT) {
    return {
      problem: `Stop after a whole number from ${PRODUCTION_NUDGE_MIN_COUNT} to ${PRODUCTION_NUDGE_MAX_COUNT}, including the first reminder.`,
    };
  }
  return {
    nudge: {
      enabled: draft.enabled,
      afterValue: after.value,
      afterUnit: draft.afterUnit,
      repeatValue: repeat.value,
      repeatUnit: draft.repeatUnit,
      maxCount,
    },
  };
}

function readSpan(
  raw: string,
  unit: ProductionNudgeUnit,
  label: string,
): { value: number } | { problem: string } {
  const bounds = productionNudgeValueBounds(unit);
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value < bounds.min || value > bounds.max) {
    return {
      problem: `${label} is a whole number from ${bounds.min} to ${bounds.max} ${unit}.`,
    };
  }
  return { value };
}

const HOURS_HELP = (
  <>
    Whole hours, {ISSUE_WINDOW_MIN_HOURS} to {ISSUE_WINDOW_MAX_HOURS}. Applies to windows
    opened from now on — orders already delivered keep the length they were given.
  </>
);

/** The zone limits and prices as typed, or null when the API does not hold the four zones. */
function zonesFrom(bands: DeliveryFeeBand[]): ZoneDraft | null {
  return isZonedTable(bands) ? zoneDraft(bands) : null;
}

export function OperationalSettings() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveOk, setSaveOk] = useState<string | null>(null);
  /**
   * A background re-read that failed: the values on screen are the last ones
   * read, not necessarily the ones in force. Drafts stay; the page says so.
   */
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const refreshFailed = useRef(false);

  const [rate, setRate] = useState("");
  const [riderShare, setRiderShare] = useState("");
  /** Empty while the API holds no organization discount; nothing is sent for it then. */
  const [orgDiscount, setOrgDiscount] = useState("");
  /** Undefined while the API holds no checkout split; nothing is sent for it then. */
  const [checkoutPercent, setCheckoutPercent] = useState<number | undefined>(undefined);
  const [hours, setHours] = useState("");
  const [zones, setZones] = useState<ZoneDraft | null>(null);
  const [nudge, setNudge] = useState<NudgeDraft>(toNudgeDraft({ version: 0, issueWindowHours: 24, serviceFeeRateBps: 1000, deliveryFeeBands: [] }));
  const [feeVisible, setFeeVisible] = useState(true);
  const [physicalInvoiceRequests, setPhysicalInvoiceRequests] = useState(false);
  const [qrBusy, setQrBusy] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);
  const [qrOk, setQrOk] = useState<string | null>(null);

  const load = useSerializedLoad(
    useCallback(async (preserveDraft = false) => {
      setLoading(true);
      setError(null);
      try {
        const next = await getSettings();
        const previous = settingsRef.current;
        setRate((current) =>
          preserveDraft &&
          previous &&
          current !== bpsToPercentInput(previous.serviceFeeRateBps)
            ? current
            : bpsToPercentInput(next.serviceFeeRateBps),
        );
        setRiderShare((current) =>
          preserveDraft && previous && current !== riderShareInput(previous.riderCommissionBps)
            ? current
            : riderShareInput(next.riderCommissionBps),
        );
        setOrgDiscount((current) =>
          preserveDraft &&
          previous &&
          current !== discountInput(previous.organizationDiscountRateBps)
            ? current
            : discountInput(next.organizationDiscountRateBps),
        );
        setCheckoutPercent((current) =>
          preserveDraft && previous && current !== previous.downpaymentPercent
            ? current
            : next.downpaymentPercent,
        );
        setHours((current) =>
          preserveDraft && previous && current !== String(previous.issueWindowHours)
            ? current
            : String(next.issueWindowHours),
        );
        setZones((current) =>
          preserveDraft && previous
            ? mergeZoneDrafts(
                current,
                zonesFrom(previous.deliveryFeeBands),
                zonesFrom(next.deliveryFeeBands),
              )
            : zonesFrom(next.deliveryFeeBands),
        );
        setNudge((current) =>
          preserveDraft &&
          previous &&
          JSON.stringify(current) !== JSON.stringify(toNudgeDraft(previous))
            ? current
            : toNudgeDraft(next),
        );
        setFeeVisible((current) =>
          preserveDraft && previous && current !== feeVisibleOf(previous)
            ? current
            : feeVisibleOf(next),
        );
        setPhysicalInvoiceRequests((current) =>
          preserveDraft && previous && current !== physicalInvoiceRequestsOf(previous)
            ? current
            : physicalInvoiceRequestsOf(next),
        );
        settingsRef.current = next;
        setSettings(next);
        refreshFailed.current = false;
        setRefreshError(null);
      } catch (err) {
        if (preserveDraft) {
          refreshFailed.current = true;
          setRefreshError(
            opsErrorMessage(err, "Could not re-read the settings. Check the connection, then retry."),
          );
          return;
        }
        setSettings(null);
        setError(
          opsErrorMessage(
            err,
            "Could not load platform settings. Confirm the demo API is running, then retry.",
          ),
        );
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useEffect(() => {
    void load();
  }, [load]);

  useLiveReload("settings", () => load(true));

  /**
   * The full table to send: the four zones with the typed limits and prices,
   * or, on an API from before the zones, its bands exactly as stored.
   */
  function readBands(stored: DeliveryFeeBand[]): { bands: DeliveryFeeBand[] } | { problem: string } {
    if (!zones || !isZonedTable(stored)) return { bands: stored };
    return applyZoneDraft(stored, zones);
  }

  async function save() {
    if (!settings) return;
    // Under brackets the flat rate prices nothing new; the brackets card saves the fee.
    const brackets = hasBracketSettings(settings);
    const parsedRate = brackets ? settings.serviceFeeRateBps : percentInputToBps(rate);
    if (parsedRate === null) {
      setSaveError(
        "The service fee is a percentage from 0 to 100 with up to two decimals, like 10 or 12.5.",
      );
      return;
    }
    // An API without the split holds no rider rate; nothing is sent for it.
    const riderSupported = settings.riderCommissionBps !== undefined;
    const parsedRiderShare = riderSupported ? percentInputToBps(riderShare) : null;
    if (riderSupported && parsedRiderShare === null) {
      setSaveError(RIDER_SHARE_INVALID);
      return;
    }
    // An API without organization discounts holds no rate; nothing is sent for it.
    const discountSupported = settings.organizationDiscountRateBps !== undefined;
    const parsedDiscount = discountSupported ? percentInputToBps(orgDiscount) : null;
    if (discountSupported && parsedDiscount === null) {
      setSaveError(ORGANIZATION_DISCOUNT_INVALID);
      return;
    }
    // The discount is paid out of the fee, so a flat fee may never be below it.
    // Under brackets the API caps each order's discount at its own fee instead.
    const discountProblem =
      parsedDiscount !== null && !brackets ? discountRuleProblem(parsedRate, parsedDiscount) : null;
    if (discountProblem) {
      setSaveError(discountProblem);
      return;
    }
    const parsedHours = Number(hours.trim());
    if (
      !Number.isInteger(parsedHours) ||
      parsedHours < ISSUE_WINDOW_MIN_HOURS ||
      parsedHours > ISSUE_WINDOW_MAX_HOURS
    ) {
      setSaveError(
        `The issue window is a whole number of hours between ${ISSUE_WINDOW_MIN_HOURS} and ${ISSUE_WINDOW_MAX_HOURS}.`,
      );
      return;
    }
    const parsedBands = readBands(settings.deliveryFeeBands);
    if ("problem" in parsedBands) {
      setSaveError(parsedBands.problem);
      return;
    }
    const parsedNudge = parseNudge(nudge);
    if ("problem" in parsedNudge) {
      setSaveError(parsedNudge.problem);
      return;
    }

    setBusy(true);
    setSaveError(null);
    setSaveOk(null);
    try {
      const next = await updateSettings({
        expectedVersion: settings.version,
        ...(brackets ? {} : { serviceFeeRateBps: parsedRate }),
        serviceFeeVisibleToClient: feeVisible,
        physicalInvoiceRequestsEnabled: physicalInvoiceRequests,
        ...(parsedRiderShare !== null ? { riderCommissionBps: parsedRiderShare } : {}),
        ...(parsedDiscount !== null ? { organizationDiscountRateBps: parsedDiscount } : {}),
        // An API without the setting holds no checkout split; nothing is sent for it.
        ...(checkoutPercent !== undefined ? { downpaymentPercent: checkoutPercent } : {}),
        issueWindowHours: parsedHours,
        deliveryFeeBands: parsedBands.bands,
        productionNudge: parsedNudge.nudge,
        reason: settingsChangeReason(
          settings.riderCommissionBps,
          parsedRiderShare,
          { from: settings.downpaymentPercent, to: checkoutPercent },
          { from: settings.deliveryFeeBands, to: parsedBands.bands },
          { from: settings.organizationDiscountRateBps, to: parsedDiscount ?? undefined },
          {
            from: physicalInvoiceRequestsOf(settings),
            to: physicalInvoiceRequests,
          },
        ),
      });
      setSettings(next);
      setRate(bpsToPercentInput(next.serviceFeeRateBps));
      setFeeVisible(feeVisibleOf(next));
      setPhysicalInvoiceRequests(physicalInvoiceRequestsOf(next));
      setRiderShare(riderShareInput(next.riderCommissionBps));
      setOrgDiscount(discountInput(next.organizationDiscountRateBps));
      setCheckoutPercent(next.downpaymentPercent);
      setHours(String(next.issueWindowHours));
      setZones(zonesFrom(next.deliveryFeeBands));
      setNudge(toNudgeDraft(next));
      const riderPart =
        next.riderCommissionBps !== undefined
          ? `, give the rider ${formatRatePercent(next.riderCommissionBps)} of each delivery fee,`
          : "";
      const discountPart =
        next.organizationDiscountRateBps !== undefined
          ? ` Approved organizations get ${formatRatePercent(next.organizationDiscountRateBps)} off, out of that fee.`
          : "";
      const checkoutPart =
        next.downpaymentPercent !== undefined
          ? ` Checkout: ${checkoutPaymentLabel(next.downpaymentPercent)}.`
          : "";
      const feePart = hasBracketSettings(next)
        ? `Saved. Orders placed from now on${riderPart ? ` ${riderPart.slice(2, -1)} and` : ""}`
        : `Saved. Orders placed from now on carry a ${formatRatePercent(next.serviceFeeRateBps)} service fee${riderPart} and`;
      setSaveOk(
        `${feePart} price delivery from these zones, and issue windows opened from now use the new length.${next.heldPayments ? " Held payment windows stay at 24 hours." : ""}${discountPart}${checkoutPart} Orders already placed keep the figures they were given.`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === "settings_version_conflict") {
        // Someone saved first. Their values load in underneath; the draft the
        // person here typed is kept so they can compare and save again.
        setSaveError(
          "Someone else saved these settings a moment ago. Their values are now shown as in force — check your changes against them, then save again.",
        );
        await load(true);
      } else if (
        err instanceof ApiError &&
        err.code === "organization_discount_exceeds_service_fee"
      ) {
        setSaveError(
          "The service fee cannot be lower than the organization discount, which is paid out of it. Raise the fee or lower the discount, then save again.",
        );
      } else if (
        err instanceof ApiError &&
        err.code === "invalid_delivery_fee_bands" &&
        isZonedTable(settings.deliveryFeeBands) &&
        isZonedTable(parsedBands.bands) &&
        limitsMoved(settings.deliveryFeeBands, parsedBands.bands)
      ) {
        // An API from before editable limits refuses any limit but its own.
        setSaveError(
          "The API behind this portal does not take new zone limits yet. Put the limits back to the ones in force to save the other changes.",
        );
      } else {
        setSaveError(
          zoneLimitErrorMessage(err) ??
            opsErrorMessage(err, "Could not save these settings. Try again."),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function onPickPaymentQr(file: File | undefined) {
    if (!file) return;
    setQrBusy(true);
    setQrError(null);
    setQrOk(null);
    try {
      const next = await uploadPaymentQr(file);
      setSettings(next);
      setQrOk("Saved. Checkout will show this plate the next time it loads settings.");
    } catch (err) {
      setQrError(
        opsErrorMessage(
          err,
          "Could not store that QR. Use a JPEG, PNG or WebP under 5 MB and try again.",
        ),
      );
    } finally {
      setQrBusy(false);
    }
  }

  function paymentQrPreviewSrc(): string | null {
    const value = settings?.paymentQr?.imageUrl?.trim() ?? "";
    if (!value) return null;
    if (value.startsWith("/")) return `${getApiBase().replace(/\/$/, "")}${value}`;
    return value;
  }

  if (loading && !settings) return <SettingsSkeleton />;
  if (error || !settings) {
    return (
      <ErrorState
        body={error ?? "No data."}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }

  const brackets = hasBracketSettings(settings);
  const feeSchedule: ServiceFeeSchedule | null = brackets ? scheduleInForce(settings) : null;
  const dirty =
    (!brackets && rate !== bpsToPercentInput(settings.serviceFeeRateBps)) ||
    feeVisible !== feeVisibleOf(settings) ||
    physicalInvoiceRequests !== physicalInvoiceRequestsOf(settings) ||
    riderShare !== riderShareInput(settings.riderCommissionBps) ||
    orgDiscount !== discountInput(settings.organizationDiscountRateBps) ||
    checkoutPercent !== settings.downpaymentPercent ||
    hours !== String(settings.issueWindowHours) ||
    JSON.stringify(zones) !== JSON.stringify(zonesFrom(settings.deliveryFeeBands)) ||
    JSON.stringify(nudge) !== JSON.stringify(toNudgeDraft(settings));

  // The example follows the field as it is typed; an unreadable draft shows
  // the rate in force so the receipts never go blank mid-edit.
  const draftRateBps = percentInputToBps(rate) ?? settings.serviceFeeRateBps;
  const rateInvalid = !brackets && rate.trim() !== "" && percentInputToBps(rate) === null;
  const draftRiderBps =
    percentInputToBps(riderShare) ?? settings.riderCommissionBps ?? 0;
  const discountInvalid =
    settings.organizationDiscountRateBps !== undefined &&
    percentInputToBps(orgDiscount) === null;
  const draftDiscountBps =
    percentInputToBps(orgDiscount) ?? settings.organizationDiscountRateBps ?? 0;
  const discountProblem =
    settings.organizationDiscountRateBps !== undefined && !brackets && !rateInvalid && !discountInvalid
      ? discountRuleProblem(draftRateBps, draftDiscountBps)
      : null;
  const riderShareInvalid =
    settings.riderCommissionBps !== undefined && percentInputToBps(riderShare) === null;

  return (
    <div className="flex w-full flex-col gap-3">
      {refreshError ? (
        <div
          className="gg-card border-warning flex flex-wrap items-center justify-between gap-3 p-3"
          role="alert"
        >
          <p className="text-body text-text-primary m-0 max-w-prose">
            These may be out of date: {refreshError} Someone may have changed a setting
            since this page last read them.
          </p>
          <Button variant="secondary" disabled={loading} onClick={() => void load(true)}>
            Retry
          </Button>
        </div>
      ) : null}
      <p className="text-body text-text-secondary m-0 max-w-prose">
        Platform-wide numbers and the GCash plate checkout scans, changed here rather than
        in a release.
      </p>

      {settings.supplierOnboarding && (
        <>
          <SupplierOnboardingSettings
            settings={settings}
            disabled={busy || refreshError !== null}
            onSaved={(next) => {
              settingsRef.current = next;
              setSettings(next);
            }}
            onReload={() => load(true)}
          />
          <WaitingShops canApprove />
        </>
      )}

      {/* Every clock on the platform counts against this week. */}
      <OperatingHoursSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      {feeSchedule ? (
        <>
          <ServiceFeeBrackets
            settings={settings}
            canEdit
            disabled={busy}
            onSaved={(next) => {
              settingsRef.current = next;
              setSettings(next);
            }}
            onConflict={() => load(true)}
          />
          <section className="gg-card p-3" aria-labelledby="service-fee-checkout-heading">
            <h2 id="service-fee-checkout-heading" className="text-h3 text-text-primary m-0">
              Service fee on checkout
            </h2>
            <p className="text-body text-text-primary m-0 mt-1 max-w-prose">
              {SERVICE_FEE_VISIBILITY}
            </p>
            <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
              <FieldGroup>
                <Field orientation="horizontal">
                  <FieldLabel htmlFor="service-fee-visible">Show on client checkout</FieldLabel>
                  <Switch
                    id="service-fee-visible"
                    checked={feeVisible}
                    onCheckedChange={(checked) => setFeeVisible(Boolean(checked))}
                    aria-label="Show on client checkout"
                  />
                </Field>
              </FieldGroup>
              <WorkedReceipts
                rateBps={draftRateBps}
                schedule={feeSchedule}
                feeVisible={feeVisible}
              />
            </div>
          </section>
        </>
      ) : (
        <section className="gg-card p-3" aria-labelledby="service-fee-heading">
          <h2 id="service-fee-heading" className="text-h3 text-text-primary m-0">
            Service fee
          </h2>
          <p className="text-body text-text-secondary m-0 mt-1 max-w-prose">
            {SERVICE_FEE_COPY}
          </p>
          <p className="text-body text-text-primary m-0 mt-2 max-w-prose">
            {SERVICE_FEE_VISIBILITY}
          </p>

          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
            <FieldGroup>
              <Field orientation="horizontal">
                <FieldLabel htmlFor="service-fee-visible">Show on client checkout</FieldLabel>
                <Switch
                  id="service-fee-visible"
                  checked={feeVisible}
                  onCheckedChange={(checked) => setFeeVisible(Boolean(checked))}
                  aria-label="Show on client checkout"
                />
              </Field>
              <Field data-invalid={rateInvalid || discountProblem ? true : undefined}>
                <FieldLabel htmlFor="service-fee-rate">Rate on the shop price</FieldLabel>
                <div className="relative max-w-40">
                  <Input
                    id="service-fee-rate"
                    inputMode="decimal"
                    className="pr-9"
                    value={rate}
                    aria-invalid={rateInvalid || discountProblem ? true : undefined}
                    aria-describedby={
                      discountProblem ? "service-fee-help fee-below-discount" : "service-fee-help"
                    }
                    onChange={(e) => setRate(e.target.value)}
                  />
                  <span
                    aria-hidden
                    className="text-body text-text-muted pointer-events-none absolute inset-y-0 right-3 flex items-center"
                  >
                    %
                  </span>
                </div>
                <FieldDescription id="service-fee-help">{RATE_HELP}</FieldDescription>
                {discountProblem ? (
                  <p
                    id="fee-below-discount"
                    className="text-body text-error m-0 max-w-prose"
                    data-testid="fee-below-discount"
                  >
                    This fee is below the {formatRatePercent(draftDiscountBps)} organization
                    discount, which is paid out of it. Raise the fee to at least{" "}
                    {formatRatePercent(draftDiscountBps)}, or lower the discount under
                    Organization discount below.
                  </p>
                ) : null}
              </Field>
              <p className="text-body text-text-secondary m-0" data-testid="rate-in-force">
                In force right now:{" "}
                <span
                  className="text-text-primary tabular-nums"
                  style={{ fontFamily: "var(--font-medium)" }}
                >
                  {formatRatePercent(settings.serviceFeeRateBps)}
                </span>
                {draftRateBps !== settings.serviceFeeRateBps ? (
                  <>
                    {" "}
                    &middot; after saving:{" "}
                    <span
                      className="text-text-primary tabular-nums"
                      style={{ fontFamily: "var(--font-medium)" }}
                    >
                      {formatRatePercent(draftRateBps)}
                    </span>
                  </>
                ) : null}
              </p>
            </FieldGroup>

            <WorkedReceipts rateBps={draftRateBps} feeVisible={feeVisible} />
          </div>
        </section>
      )}

      <OrganizationDiscount
        value={orgDiscount}
        onChange={setOrgDiscount}
        inForceBps={settings.organizationDiscountRateBps}
        draftBps={draftDiscountBps}
        feeBps={draftRateBps}
        feeSchedule={feeSchedule}
        invalid={discountInvalid}
        problem={discountProblem}
      />

      <RiderDeliveryShare
        value={riderShare}
        onChange={setRiderShare}
        inForceBps={settings.riderCommissionBps}
        draftBps={draftRiderBps}
        invalid={riderShareInvalid}
      />

      <RiderTrackingSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <CheckoutPayment
        value={checkoutPercent ?? settings.downpaymentPercent ?? 100}
        onChange={setCheckoutPercent}
        inForce={settings.downpaymentPercent}
        disabled={busy}
      />

      <CashSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <ShopMoveCover
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <ShopMoneySettings
        settings={settings}
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <QuoteValiditySettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <SampleBatchHoldSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <OrderSwitches
        settings={settings}
        disabled={busy || refreshError !== null}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <section className="gg-card p-3" aria-labelledby="window-heading">
        <h2 id="window-heading" className="text-h3 text-text-primary m-0">
          Issue window
        </h2>
        <p className="text-body text-text-secondary m-0 mt-1 mb-3 max-w-prose">
          {ISSUE_WINDOW_COPY}
          {settings.heldPayments && " Orders under the held payments rule always have 24 hours after handover."}
        </p>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="issue-hours">Hours after delivery</FieldLabel>
            <Input
              id="issue-hours"
              inputMode="numeric"
              className="max-w-40"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
            <FieldDescription>{HOURS_HELP}</FieldDescription>
          </Field>
        </FieldGroup>
      </section>

      <section className="gg-card p-3" aria-labelledby="physical-invoice-heading">
        <h2 id="physical-invoice-heading" className="text-h3 text-text-primary m-0">
          Physical invoices
        </h2>
        <p className="text-body text-text-secondary m-0 mt-1 mb-3 max-w-prose">
          {PHYSICAL_INVOICE_COPY}
        </p>
        <Field orientation="horizontal">
          <FieldLabel htmlFor="physical-invoice-requests">Accept physical invoice requests</FieldLabel>
          <Switch
            id="physical-invoice-requests"
            checked={physicalInvoiceRequests}
            onCheckedChange={(checked) => setPhysicalInvoiceRequests(Boolean(checked))}
            aria-label="Accept physical invoice requests"
          />
        </Field>
      </section>

      <DeliveryZones
        stored={settings.deliveryFeeBands}
        draft={zones}
        onChange={(field, value) =>
          setZones((current) => (current ? { ...current, [field]: value } : current))
        }
        disabled={busy}
      />

      {/* Next to the delivery zones: the other way a client gets their order. */}
      <HubPickupSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <HandoverCodeSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <section className="gg-card p-3" aria-labelledby="production-nudge-heading">
        <h2 id="production-nudge-heading" className="text-h3 text-text-primary m-0">
          Production inactivity reminders
        </h2>
        <p className="text-body text-text-secondary m-0 mt-1 mb-3 max-w-prose">{NUDGE_COPY}</p>
        <FieldGroup>
          <Field orientation="horizontal">
            <FieldLabel htmlFor="production-nudge-enabled">Enabled</FieldLabel>
            <Switch
              id="production-nudge-enabled"
              checked={nudge.enabled}
              onCheckedChange={(checked) =>
                setNudge((current) => ({ ...current, enabled: Boolean(checked) }))
              }
              aria-label="Enabled"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <NudgeSpan
              id="production-nudge-after"
              label="First reminder after"
              value={nudge.afterValue}
              unit={nudge.afterUnit}
              onValue={(afterValue) => setNudge((current) => ({ ...current, afterValue }))}
              onUnit={(afterUnit) => setNudge((current) => ({ ...current, afterUnit }))}
            />
            <NudgeSpan
              id="production-nudge-repeat"
              label="Then remind every"
              value={nudge.repeatValue}
              unit={nudge.repeatUnit}
              onValue={(repeatValue) => setNudge((current) => ({ ...current, repeatValue }))}
              onUnit={(repeatUnit) => setNudge((current) => ({ ...current, repeatUnit }))}
            />
          </div>
          <Field>
            <FieldLabel htmlFor="production-nudge-count">Stop after</FieldLabel>
            <Input
              id="production-nudge-count"
              inputMode="numeric"
              className="max-w-40"
              value={nudge.maxCount}
              onChange={(event) =>
                setNudge((current) => ({ ...current, maxCount: event.target.value }))
              }
            />
            <FieldDescription>Including the first reminder.</FieldDescription>
          </Field>
        </FieldGroup>
        <p className="text-body text-text-secondary m-0 mt-3" data-testid="production-nudge-in-force">
          In force right now: {productionNudgeInForce(nudgeFrom(settings))}
        </p>
      </section>

      <ProductionPenalties
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <ArtworkGuidanceSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <CoverSpineSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <FoundingTesterLaunch
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <TesterInviteSettings
        settings={settings}
        canEdit
        disabled={busy}
        stale={refreshError !== null}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={async () => {
          await load(true);
          return !refreshFailed.current;
        }}
      />

      <ShopEarlyAccessSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <ColourDetectionSettings
        settings={settings}
        canEdit
        disabled={busy}
        onSaved={(next) => {
          settingsRef.current = next;
          setSettings(next);
        }}
        onConflict={() => load(true)}
      />

      <section className="gg-card p-3" aria-labelledby="payment-qr-heading">
        <h2 id="payment-qr-heading" className="text-h3 text-text-primary m-0">
          Payment QR
        </h2>
        <p className="text-body text-text-secondary m-0 mt-1 mb-3 max-w-prose">
          {QR_COPY}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="w-40 max-w-full overflow-hidden rounded-card border border-outline bg-surface-variant">
            {paymentQrPreviewSrc() ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={paymentQrPreviewSrc() ?? undefined}
                alt="Current GRIDGO payment QR"
                className="block h-auto w-full"
              />
            ) : (
              <p className="text-caption text-text-muted m-0 p-3">
                No plate uploaded yet. Checkout uses the bundled GCash screenshot until
                you add one here.
              </p>
            )}
          </div>
          <FieldGroup className="min-w-0 flex-1">
            <Field>
              <FieldLabel htmlFor="payment-qr-file">Replace the plate</FieldLabel>
              <input
                id="payment-qr-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={qrBusy}
                className="text-caption text-text-secondary file:mr-3 file:rounded-field file:border file:border-outline file:bg-surface file:px-3 file:py-1.5 file:text-caption file:text-text-primary"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void onPickPaymentQr(file);
                }}
              />
              <FieldDescription>
                JPEG, PNG or WebP, up to 5 MB. A phone screenshot of the GCash InstaPay
                plate is the right shape — do not square-crop it.
              </FieldDescription>
            </Field>
            {qrBusy ? (
              <p className="text-body text-text-secondary m-0" role="status">
                Uploading…
              </p>
            ) : null}
            {qrOk ? (
              <p className="text-body text-success m-0" role="status">
                {qrOk}
              </p>
            ) : null}
            {qrError ? (
              <p className="text-body text-error m-0" role="alert">
                {qrError}
              </p>
            ) : null}
          </FieldGroup>
        </div>
      </section>

      {saveOk ? (
        <p className="text-body text-success m-0" role="status">
          {saveOk}
        </p>
      ) : null}
      {saveError ? (
        <p className="text-body text-error m-0" role="alert">
          {saveError}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={busy || !dirty || Boolean(discountProblem)}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Save settings"}
        </Button>
        <Button
          variant="secondary"
          disabled={busy || !dirty}
          onClick={() => {
            setRate(bpsToPercentInput(settings.serviceFeeRateBps));
            setFeeVisible(feeVisibleOf(settings));
            setPhysicalInvoiceRequests(physicalInvoiceRequestsOf(settings));
            setRiderShare(riderShareInput(settings.riderCommissionBps));
            setOrgDiscount(discountInput(settings.organizationDiscountRateBps));
            setCheckoutPercent(settings.downpaymentPercent);
            setHours(String(settings.issueWindowHours));
            setZones(zonesFrom(settings.deliveryFeeBands));
            setNudge(toNudgeDraft(settings));
            setSaveError(null);
            setSaveOk(null);
          }}
        >
          Discard changes
        </Button>
      </div>
    </div>
  );
}

/**
 * The audit line saved with the change. The API requires one; a rider share,
 * checkout payment, delivery zone limit or price change is named in it so the audit
 * log says who moved that money and to what.
 */
export function settingsChangeReason(
  previousRiderBps: number | undefined,
  nextRiderBps: number | null,
  checkout: { from: number | undefined; to: number | undefined } = {
    from: undefined,
    to: undefined,
  },
  zones: { from: DeliveryFeeBand[]; to: DeliveryFeeBand[] } = { from: [], to: [] },
  discount: { from: number | undefined; to: number | undefined } = {
    from: undefined,
    to: undefined,
  },
  physicalInvoices: { from: boolean; to: boolean } = { from: false, to: false },
): string {
  const changes: string[] = [];
  if (previousRiderBps !== undefined && nextRiderBps !== null && previousRiderBps !== nextRiderBps) {
    changes.push(
      `rider delivery share ${formatRatePercent(previousRiderBps)} to ${formatRatePercent(nextRiderBps)}`,
    );
  }
  if (checkout.from !== undefined && checkout.to !== undefined && checkout.from !== checkout.to) {
    changes.push(`checkout payment ${checkout.from}% to ${checkout.to}% up front`);
  }
  if (isZonedTable(zones.from) && isZonedTable(zones.to)) {
    const moved = zoneChanges(zones.from, zones.to);
    if (moved.length) changes.push(`delivery zones ${moved.join(", ")}`);
  }
  if (discount.from !== undefined && discount.to !== undefined && discount.from !== discount.to) {
    changes.push(
      `organization discount ${formatRatePercent(discount.from)} to ${formatRatePercent(discount.to)}`,
    );
  }
  if (physicalInvoices.from !== physicalInvoices.to) {
    changes.push(
      `physical invoice requests ${physicalInvoices.from ? "on" : "off"} to ${physicalInvoices.to ? "on" : "off"}`,
    );
  }
  return changes.length
    ? `Updated from the portal: ${changes.join("; ")}`
    : "Updated from the portal";
}

type ReceiptLine = {
  label: string;
  value: string;
  /** The one line that is the point: present on one receipt, absent on the other. */
  emphasis?: boolean;
  total?: boolean;
};

function Receipt({
  title,
  note,
  lines,
  testId,
}: {
  title: string;
  note: string;
  lines: ReceiptLine[];
  testId: string;
}) {
  return (
    <div
      className="rounded-card bg-surface-variant flex min-w-0 flex-col gap-2 p-3"
      data-testid={testId}
    >
      <p className="text-body text-text-primary m-0" style={{ fontFamily: "var(--font-medium)" }}>
        {title}
      </p>
      <dl className="m-0 flex flex-col gap-1">
        {lines.map((line) => (
          <div
            key={line.label}
            className={`flex items-baseline justify-between gap-x-3 ${
              line.total ? "border-outline mt-1 border-t pt-2" : ""
            }`}
          >
            <dt
              className={`text-body m-0 min-w-0 ${
                line.emphasis || line.total ? "text-text-primary" : "text-text-secondary"
              }`}
              style={line.emphasis || line.total ? { fontFamily: "var(--font-medium)" } : undefined}
            >
              {line.label}
            </dt>
            <dd
              className="text-body text-text-primary m-0 tabular-nums whitespace-nowrap"
              style={{ fontFamily: line.total ? "var(--font-bold)" : "var(--font-medium)" }}
            >
              {line.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-caption text-text-muted m-0 mt-auto">{note}</p>
    </div>
  );
}

/**
 * One sample order, twice: as the client's receipt shows it and as Operations
 * sees it. Same total on both. The client never sees the fee as pesos — at
 * most, with "Show on client checkout" on, a named row with no amount, since
 * its pesos are already inside the price of the work.
 */
function WorkedReceipts({
  rateBps,
  schedule = null,
  feeVisible,
}: {
  rateBps: number;
  /** The bracket table in force; null prices the flat rate. */
  schedule?: ServiceFeeSchedule | null;
  feeVisible: boolean;
}) {
  const example = workedExample(
    rateBps,
    schedule ? { feeFor: (price) => serviceFeeFor(price, schedule).grossServiceFeeMinor } : {},
  );
  // Under brackets no single rate describes the fee, so none is named.
  const rateWords = schedule ? "" : formatRatePercent(rateBps);
  return (
    <div aria-label="Worked example" className="flex min-w-0 flex-col gap-2">
      <p className="text-caption text-text-muted m-0">
        A {formatPhp(example.shopPriceMinor)} job with {formatPhp(example.deliveryFeeMinor)}{" "}
        delivery, {rateWords ? `at ${rateWords}` : "under the brackets in force"}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Receipt
          testId="receipt-client"
          title="What the client sees"
          note={
            feeVisible
              ? "The fee is named but not charged again. Its pesos are inside the price of the work."
              : "No fee line. The fee is inside the price of the work."
          }
          lines={[
            { label: "Items", value: formatPhp(example.clientItemsMinor) },
            ...(feeVisible
              ? [
                  {
                    label: rateWords ? `Service fee · ${rateWords}` : "Service fee",
                    value: "Included",
                  },
                ]
              : []),
            { label: "Delivery", value: formatPhp(example.deliveryFeeMinor) },
            { label: "Total", value: formatPhp(example.clientTotalMinor), total: true },
          ]}
        />
        <Receipt
          testId="receipt-ops"
          title="What Operations sees"
          note="The shop is paid its price in full. The fee is GRIDGO's."
          lines={[
            { label: "Shop price", value: formatPhp(example.shopPriceMinor) },
            {
              label: rateWords ? `Service fee (${rateWords})` : "Service fee",
              value: formatPhp(example.serviceFeeMinor),
              emphasis: true,
            },
            { label: "Delivery", value: formatPhp(example.deliveryFeeMinor) },
            { label: "Client total", value: formatPhp(example.clientTotalMinor), total: true },
          ]}
        />
      </div>
    </div>
  );
}

function NudgeSpan({
  id,
  label,
  value,
  unit,
  onValue,
  onUnit,
}: {
  id: string;
  label: string;
  value: string;
  unit: ProductionNudgeUnit;
  onValue: (value: string) => void;
  onUnit: (unit: ProductionNudgeUnit) => void;
}) {
  const bounds = productionNudgeValueBounds(unit);
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <div className="flex max-w-md gap-2">
        <Input
          id={id}
          inputMode="numeric"
          className="max-w-28"
          value={value}
          onChange={(event) => onValue(event.target.value)}
        />
        <select
          aria-label={`${label} unit`}
          className="h-12 rounded-[var(--radius-field)] border border-input bg-card px-3 text-body text-foreground"
          value={unit}
          onChange={(event) => {
            const next = event.target.value;
            onUnit(
              next === "seconds" || next === "minutes" || next === "days" || next === "hours"
                ? next
                : "hours",
            );
          }}
        >
          <option value="seconds">Seconds</option>
          <option value="minutes">Minutes</option>
          <option value="hours">Hours</option>
          <option value="days">Days</option>
        </select>
      </div>
      <FieldDescription>
        Whole {unit}, {bounds.min} to {bounds.max}.
      </FieldDescription>
    </Field>
  );
}

/**
 * The settings page while the stored values are on their way: every heading,
 * description, and field label is already correct, and only the figures the
 * API owns are reserved.
 */
function SettingsSkeleton() {
  return (
    <div className="flex w-full flex-col gap-3" role="status" aria-busy="true">
      <span className="sr-only">Loading platform settings</span>
      <p className="text-body text-text-secondary m-0 max-w-prose">
        Platform-wide numbers and the GCash plate checkout scans, changed here rather than
        in a release.
      </p>

      <section className="gg-card p-3">
        <h2 className="text-h3 text-text-primary m-0">Service fee</h2>
        <p className="text-body text-text-secondary m-0 mt-1 max-w-prose">
          {SERVICE_FEE_COPY}
        </p>
        <p className="text-body text-text-primary m-0 mt-2 max-w-prose">
          {SERVICE_FEE_VISIBILITY}
        </p>
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
          <div>
            <p className="text-caption text-text-secondary m-0 mb-1">Rate on the shop price</p>
            <Skeleton className="h-11 max-w-40 rounded-field" aria-hidden />
            <p className="text-caption text-text-muted m-0 mt-2 max-w-prose">{RATE_HELP}</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2" aria-hidden>
            <Skeleton className="h-36 w-full rounded-card" />
            <Skeleton className="h-36 w-full rounded-card" />
          </div>
        </div>
      </section>

      <RiderDeliveryShareSkeleton />

      <section className="gg-card p-3">
        <h2 className="text-h3 text-text-primary m-0">Issue window</h2>
        <p className="text-body text-text-secondary m-0 mt-1 mb-3 max-w-prose">
          {ISSUE_WINDOW_COPY}
        </p>
        <p className="text-caption text-text-secondary m-0 mb-1">
          Hours after delivery
        </p>
        <Skeleton className="h-11 max-w-40 rounded-field" aria-hidden />
        <p className="text-caption text-text-muted m-0 mt-2 max-w-prose">
          {HOURS_HELP}
        </p>
      </section>

      <DeliveryZonesSkeleton />

      <section className="gg-card p-3">
        <h2 className="text-h3 text-text-primary m-0">Payment QR</h2>
        <p className="text-body text-text-secondary m-0 mt-1 mb-3 max-w-prose">
          {QR_COPY}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Skeleton className="h-40 w-40 max-w-full rounded-card" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-caption text-text-secondary m-0 mb-1">Replace the plate</p>
            <Skeleton className="h-9 w-64 max-w-full rounded-field" aria-hidden />
          </div>
        </div>
      </section>
    </div>
  );
}
