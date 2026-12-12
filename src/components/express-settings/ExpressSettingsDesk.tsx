"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { SkeletonLines } from "@/components/ui/loading";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { getSettings, isApiError, listAuditPage, updateSettings } from "@/lib/api/client";
import type { AuditEntry } from "@/lib/api/types";
import { formatManilaDateTime } from "@/lib/early-access";
import {
  EXPRESS_FIXED_RULES,
  LATER_UPDATE_NOTE,
  ROUNDING_CHOICES,
  WEEKDAYS,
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
  type ExpressFieldError,
  type ExpressSettingsDraft,
  type ExpressSettingsPatch,
  type ExpressSettingsSource,
  type ExpressTab,
  type RoundingChoice,
} from "@/lib/express-settings";

class SaveConflict extends Error {}

function failureText(err: unknown, fallback: string): string {
  if (isApiError(err)) return expressSettingsError(err.code) ?? fallback;
  return fallback;
}

async function loadSource(): Promise<ExpressSettingsSource> {
  return expressSettingsSource(await getSettings());
}

/**
 * Super Admin Express settings (issue report 05702B2F).
 *
 * Two tabs, Pricing & payments and Suppliers & ranking, each a stack of
 * cards. Values the API stores are editable; a rule an older API keeps fixed
 * is shown read-only with a later-update note. Saving quotes the settings
 * version and a reason; the audit log is the change log. A version conflict
 * reloads the other person's values and keeps this person's edits.
 */
export function ExpressSettingsDesk() {
  const formId = useId();
  const [tab, setTab] = useState<ExpressTab>("pricing");
  const [source, setSource] = useState<ExpressSettingsSource | null>(null);
  const [draft, setDraft] = useState<ExpressSettingsDraft | null>(null);
  const [errors, setErrors] = useState<ExpressFieldError[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<ChangeRow[] | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [logLoading, setLogLoading] = useState(false);
  const pending = useRef<ExpressSettingsPatch | null>(null);
  const request = useRef(0);

  const load = useCallback(async () => {
    const token = ++request.current;
    setLoading(true);
    setLoadError(null);
    try {
      const next = await loadSource();
      if (token !== request.current) return;
      setSource(next);
      setDraft(expressSettingsDraft(next));
      setErrors([]);
    } catch (err) {
      if (token !== request.current) return;
      setSource(null);
      setDraft(null);
      setLoadError(failureText(err, "Could not load Express settings. Try again."));
    } finally {
      if (token === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function errorFor(field: string): string | null {
    return errors.find((error) => error.field === field)?.message ?? null;
  }

  function update(change: (current: ExpressSettingsDraft) => ExpressSettingsDraft) {
    setDraft((current) => (current ? change(current) : current));
    setNotice(null);
  }

  function reviewSave() {
    if (!source || !draft) return;
    const result = expressSettingsPatch(source, draft);
    setErrors(result.errors);
    if (result.errors.length) {
      setTab(tabOfField(result.errors[0].field));
      setNotice(null);
      return;
    }
    if (!Object.keys(result.patch).length) {
      setNotice("Nothing has changed.");
      return;
    }
    pending.current = result.patch;
    setConfirming(true);
  }

  async function loadLog() {
    setLogLoading(true);
    setLogError(null);
    try {
      const page = await listAuditPage({
        action: "settings.operational_update",
        entityType: "settings",
        entityId: "operational",
        limit: 20,
      });
      setLog(changeRows(page.audit));
    } catch (err) {
      setLogError(failureText(err, "Could not load the change log. Try again."));
    } finally {
      setLogLoading(false);
    }
  }

  function openLog() {
    setLogOpen(true);
    void loadLog();
  }

  const landed =
    draft !== null &&
    Boolean(
      draft.checkout ||
        draft.leaderboard ||
        draft.shop ||
        draft.lightColourPercent !== null ||
        draft.joinQrSeconds !== null ||
        draft.verificationDays !== null ||
        draft.deliveryMinimumPesos !== null ||
        draft.gatewayName !== null ||
        draft.chatCloseHours !== null,
    );

  return (
    <div className="flex w-full flex-col gap-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="text-h2 m-0 text-text-primary">Express settings</h2>
          <p className="m-0 text-body text-text-secondary">
            Changes apply to new orders. Every change is logged with your name.
          </p>
        </div>
        <div className="flex shrink-0 gap-3">
          <Button variant="outline" className="flex-1 md:flex-none" onClick={openLog}>
            View change log
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            className="flex-1 md:flex-none"
            disabled={!landed || loading}
          >
            Save changes
          </Button>
        </div>
      </div>

      {notice ? (
        <p className="gg-card m-0 text-body text-text-primary" role="status">
          {notice}
        </p>
      ) : null}

      {loadError ? (
        <ErrorState
          body={loadError}
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : loading && !draft ? (
        <SkeletonLines lines={6} />
      ) : draft && !landed ? (
        <EmptyState
          title="Express settings"
          body="These settings are not on this API yet. They appear here once that API item has landed."
        />
      ) : draft && source ? (
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            reviewSave();
          }}
        >
          <Tabs value={tab} onValueChange={(value) => setTab(value as ExpressTab)}>
            <TabsList
              variant="line"
              className="h-auto w-full justify-start gap-6 border-b border-outline p-0"
            >
              <TabsTrigger value="pricing" className={TAB_CLASS}>
                <span className="text-body-lg in-data-active:[font-family:var(--font-bold)]">Pricing &amp; payments</span>
              </TabsTrigger>
              <TabsTrigger value="suppliers" className={TAB_CLASS}>
                <span className="text-body-lg in-data-active:[font-family:var(--font-bold)]">Suppliers &amp; ranking</span>
              </TabsTrigger>
            </TabsList>
            <TabsContent value="pricing" keepMounted className="mt-6 flex flex-col gap-6">
              <PricingTab draft={draft} update={update} errorFor={errorFor} />
            </TabsContent>
            <TabsContent value="suppliers" keepMounted className="mt-6 flex flex-col gap-6">
              <SuppliersTab draft={draft} update={update} errorFor={errorFor} />
            </TabsContent>
          </Tabs>
        </form>
      ) : null}

      <ReasonDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={async (reason) => {
          if (!source || !pending.current || !draft) return;
          try {
            const saved = expressSettingsSource(
              await updateSettings({
                ...pending.current,
                expectedVersion: source.version,
                reason,
              }),
            );
            setSource(saved);
            setDraft(expressSettingsDraft(saved));
            setErrors([]);
            setNotice("Saved. The change is in the change log under your name.");
            setLog(null);
            setConfirming(false);
          } catch (err) {
            if (isApiError(err) && err.code === "settings_version_conflict") {
              let latest: ExpressSettingsSource;
              try {
                latest = await loadSource();
              } catch {
                throw new Error("Someone else saved settings. Reload, then try again.");
              }
              setDraft(rebaseExpressDraft(source, draft, latest));
              setSource(latest);
              setConfirming(false);
              setNotice(
                "Someone else saved settings while you were editing. Their values are loaded and your edits are kept. Check them, then save again.",
              );
              throw new SaveConflict();
            }
            throw new Error(failureText(err, "Could not save Express settings. Try again."));
          }
        }}
      />

      <Sheet open={logOpen} onOpenChange={setLogOpen}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>Change log</SheetTitle>
            <SheetDescription>Who changed an Express setting, when, and the old and new value.</SheetDescription>
          </SheetHeader>
          <div className="flex flex-col gap-4 px-4 pb-6">
            {logLoading ? <SkeletonLines lines={4} /> : null}
            {logError ? (
              <ErrorState
                body={logError}
                action={
                  <Button variant="secondary" onClick={() => void loadLog()}>
                    Retry
                  </Button>
                }
              />
            ) : null}
            {log && !logLoading ? <ChangeLog rows={log} /> : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const TAB_CLASS =
  "h-11 flex-none rounded-none px-1 text-text-muted data-active:text-text-primary data-active:[font-family:var(--font-bold)] group-data-horizontal/tabs:after:bottom-[-1px] group-data-horizontal/tabs:after:h-[3px]";

type TabProps = {
  draft: ExpressSettingsDraft;
  update: (change: (current: ExpressSettingsDraft) => ExpressSettingsDraft) => void;
  errorFor: (field: string) => string | null;
};

function PricingTab({ draft, update, errorFor }: TabProps) {
  const checkout = draft.checkout;
  const setCheckout = (key: keyof NonNullable<ExpressSettingsDraft["checkout"]>) => (value: string) =>
    update((current) => ({
      ...current,
      checkout: current.checkout && { ...current.checkout, [key]: value },
    }));
  const feeBps = checkout ? percentToBps(checkout.feePercent) : null;
  const minimumMinor = checkout ? wholePesosToMinor(checkout.minimumFeePesos) : null;
  const breakpoint =
    feeBps !== null && minimumMinor !== null ? minimumFeeBreakpointMinor(minimumMinor, feeBps) : null;
  const limit = checkout ? checkout.instantLimitPesos || "0" : null;
  const gateway = draft.gatewayName?.trim() || "the gateway";

  return (
    <>
      {checkout ? (
        <SettingsCard
          title="GRIDGO fee"
          description="Students pay the shop's own price + this fee. The higher of the two applies."
        >
          <SettingsGrid>
            <NumberSetting
              label="Fee percent"
              suffix="%"
              value={checkout.feePercent}
              onChange={setCheckout("feePercent")}
              hint="Applied to printing + agreed extras."
              error={errorFor("feePercent")}
            />
            <NumberSetting
              label="Minimum fee per order"
              suffix="₱"
              value={checkout.minimumFeePesos}
              onChange={setCheckout("minimumFeePesos")}
              hint={
                breakpoint !== null
                  ? `Used when ${checkout.feePercent}% is lower (orders under ₱${minorToWholePesos(breakpoint)}).`
                  : `Used when ${checkout.feePercent}% is lower.`
              }
              error={errorFor("minimumFeePesos")}
            />
            {checkout.roundUpTo !== null ? (
              <RoundingSetting
                value={checkout.roundUpTo}
                onChange={(value) => setCheckout("roundUpTo")(value)}
                error={errorFor("roundUpTo")}
              />
            ) : (
              <NumberSetting
                label="Round order total up to"
                suffix="₱"
                value="0.50"
                readOnly
                hint="Totals end in .00 or .50."
                note={LATER_UPDATE_NOTE}
              />
            )}
          </SettingsGrid>
        </SettingsCard>
      ) : null}

      {checkout || draft.gatewayName !== null ? (
        <SettingsCard
          title="Payments"
          description="Cash at pickup is the default. QR Ph confirmation is manual until the gateway is on."
        >
          <SettingsGrid>
            {checkout ? (
              <Field data-invalid={errorFor("paymentConfirmation") ? true : undefined}>
                <FieldLabel id="express-confirmation-label">
                  <Label>Payment confirmation</Label>
                </FieldLabel>
                <ToggleGroup
                  aria-labelledby="express-confirmation-label"
                  value={[checkout.paymentConfirmation]}
                  onValueChange={(values) => {
                    const next = values[0];
                    if (next === "manual" || next === "gateway") setCheckout("paymentConfirmation")(next);
                  }}
                  spacing={0}
                  className="grid h-12 w-full grid-cols-2 rounded-[var(--radius-field)] bg-surface-variant p-1"
                >
                  <ToggleGroupItem value="manual" className={SEGMENT_CLASS}>
                    Manual check
                  </ToggleGroupItem>
                  <ToggleGroupItem value="gateway" className={SEGMENT_CLASS}>
                    Gateway
                  </ToggleGroupItem>
                </ToggleGroup>
                <Hint>Gateway on = instant confirmation, ₱{limit} rule off.</Hint>
              </Field>
            ) : null}
            {checkout ? (
              <NumberSetting
                label="QR prints right away up to"
                suffix="₱"
                value={checkout.instantLimitPesos}
                onChange={setCheckout("instantLimitPesos")}
                hint="Over this, GRIDGO checks first."
                error={errorFor("instantLimitPesos")}
              />
            ) : null}
            {checkout ? (
              <NumberSetting
                label="Hold the shop slot while checking"
                suffix="min"
                value={checkout.reviewMinutes}
                onChange={setCheckout("reviewMinutes")}
                hint="Then ask the student to switch to cash."
                error={errorFor("reviewMinutes")}
              />
            ) : null}
            {checkout ? (
              <HoursSetting
                opens={checkout.reviewOpens}
                closes={checkout.reviewCloses}
                onOpens={setCheckout("reviewOpens")}
                onCloses={setCheckout("reviewCloses")}
                error={errorFor("reviewHours")}
              />
            ) : null}
            {draft.gatewayName !== null ? (
              <TextSetting
                label="Gateway name shown"
                value={draft.gatewayName}
                onChange={(value) => update((current) => ({ ...current, gatewayName: value }))}
                hint={`"Powered by ${gateway}" on the QR card.`}
                error={errorFor("gatewayName")}
              />
            ) : null}
            {checkout ? (
              <NumberSetting
                label="Home printer order cap"
                suffix="₱"
                value={checkout.paymentConfirmation === "manual" ? checkout.instantLimitPesos : "No cap"}
                readOnly
                hint="Home printers take QR only."
                note="Follows QR prints right away while checks are manual."
              />
            ) : null}
          </SettingsGrid>
        </SettingsCard>
      ) : null}

      {draft.deliveryMinimumPesos !== null || draft.lightColourPercent !== null || draft.shop ? (
        <SettingsCard title="Delivery and colour">
          <SettingsGrid>
            {draft.deliveryMinimumPesos !== null ? (
              <NumberSetting
                label="Delivery minimum (printing)"
                suffix="₱"
                value={draft.deliveryMinimumPesos}
                onChange={(value) => update((current) => ({ ...current, deliveryMinimumPesos: value }))}
                hint="Pick up has no minimum."
                error={errorFor("deliveryMinimumPesos")}
              />
            ) : null}
            {draft.lightColourPercent !== null ? (
              <NumberSetting
                label="Light colour = strong colour up to"
                suffix="% of page"
                value={draft.lightColourPercent}
                onChange={(value) => update((current) => ({ ...current, lightColourPercent: value }))}
                hint="Above this a page is Full colour."
                error={errorFor("lightColourPercent")}
              />
            ) : null}
            {draft.shop ? (
              <NumberSetting
                label="Accept window"
                suffix="sec"
                value={draft.shop.acceptanceSeconds}
                onChange={(value) =>
                  update((current) => ({
                    ...current,
                    shop: current.shop && { ...current.shop, acceptanceSeconds: value },
                  }))
                }
                hint="Then the order moves to the next shop."
                error={errorFor("acceptanceSeconds")}
              />
            ) : null}
          </SettingsGrid>
        </SettingsCard>
      ) : null}
    </>
  );
}

function SuppliersTab({ draft, update, errorFor }: TabProps) {
  const shop = draft.shop;
  const board = draft.leaderboard;
  const checkout = draft.checkout;
  const setCheckout = (key: "shopsPerRound" | "keepTryingMinutes") => (value: string) =>
    update((current) => ({
      ...current,
      checkout: current.checkout && { ...current.checkout, [key]: value },
    }));
  const setShop = (key: keyof NonNullable<ExpressSettingsDraft["shop"]>) => (value: string) =>
    update((current) => ({ ...current, shop: current.shop && { ...current.shop, [key]: value } }));
  const setBoard = (key: keyof NonNullable<ExpressSettingsDraft["leaderboard"]>) => (value: string) =>
    update((current) => ({
      ...current,
      leaderboard: current.leaderboard && { ...current.leaderboard, [key]: value },
    }));
  const weightsError = errorFor("weights");

  return (
    <>
      <SettingsCard title="Reroute and alerts">
        <SettingsGrid>
          {checkout && checkout.shopsPerRound !== null ? (
            <NumberSetting
              label="Shops tried before asking the student"
              value={checkout.shopsPerRound}
              onChange={setCheckout("shopsPerRound")}
              hint="Same or cheaper price: automatic. Pricier: ask."
              error={errorFor("shopsPerRound")}
            />
          ) : (
            <NumberSetting
              label="Shops tried before asking the student"
              value={String(EXPRESS_FIXED_RULES.shopsPerRound)}
              readOnly
              hint="Same or cheaper price: automatic. Pricier: ask."
              note={LATER_UPDATE_NOTE}
            />
          )}
          {checkout && checkout.keepTryingMinutes !== null ? (
            <NumberSetting
              label="Keep trying Nearby for"
              suffix="min"
              value={checkout.keepTryingMinutes}
              onChange={setCheckout("keepTryingMinutes")}
              hint="Then notify the student."
              error={errorFor("keepTryingMinutes")}
            />
          ) : (
            <NumberSetting
              label="Keep trying Nearby for"
              suffix="min"
              value={String(EXPRESS_FIXED_RULES.keepTryingMinutes)}
              readOnly
              hint="Then notify the student."
              note={LATER_UPDATE_NOTE}
            />
          )}
          {shop ? (
            <NumberSetting
              label="Job alerts to closed shops, max per day"
              value={shop.demandAlertsPerDay}
              onChange={setShop("demandAlertsPerDay")}
              hint="Shops can mute alerts."
              error={errorFor("demandAlertsPerDay")}
            />
          ) : null}
          {shop && shop.knockWaitMinutes !== null ? (
            <NumberSetting
              label="Knock wait"
              suffix="min"
              value={shop.knockWaitMinutes}
              onChange={setShop("knockWaitMinutes")}
              hint="Give a closed shop 1 to 120 minutes to answer."
              error={errorFor("knockWaitMinutes")}
            />
          ) : null}
          {shop && shop.knocksPerClientPerDay !== null ? (
            <NumberSetting
              label="Daily knock limit per client"
              value={shop.knocksPerClientPerDay}
              onChange={setShop("knocksPerClientPerDay")}
              hint="1 to 20 knocks per Manila day."
              error={errorFor("knocksPerClientPerDay")}
            />
          ) : null}
        </SettingsGrid>
      </SettingsCard>

      {shop || draft.verificationDays !== null || draft.joinQrSeconds !== null || draft.chatCloseHours !== null ? (
        <SettingsCard title="Performance and pauses">
          <SettingsGrid>
            {shop ? (
              <NumberSetting
                label="Missed jobs in a row before pause"
                value={shop.missedJobLimit}
                onChange={setShop("missedJobLimit")}
                hint="Shop sees which jobs it missed."
                error={errorFor("missedJobLimit")}
              />
            ) : null}
            {shop ? (
              <WeeklyDueSetting
                weekday={shop.weeklyDueWeekday}
                time={shop.weeklyDueTime}
                onWeekday={setShop("weeklyDueWeekday")}
                onTime={setShop("weeklyDueTime")}
                error={errorFor("weeklyDue")}
              />
            ) : null}
            {draft.verificationDays !== null ? (
              <NumberSetting
                label="Verification window"
                suffix="days"
                value={draft.verificationDays}
                onChange={(value) => update((current) => ({ ...current, verificationDays: value }))}
                hint="Then new orders pause."
                error={errorFor("verificationDays")}
              />
            ) : null}
            {draft.payoutCapPesos !== null ? (
              <NumberSetting
                label="Payout cap until verified"
                suffix="₱"
                value={draft.payoutCapPesos}
                onChange={(value) => update((current) => ({ ...current, payoutCapPesos: value }))}
                hint="Per shop."
                error={errorFor("payoutCapPesos")}
              />
            ) : null}
            {draft.joinQrSeconds !== null ? (
              <NumberSetting
                label="Join QR refreshes every"
                suffix="sec"
                value={draft.joinQrSeconds}
                onChange={(value) => update((current) => ({ ...current, joinQrSeconds: value }))}
                hint="Works once."
                error={errorFor("joinQrSeconds")}
              />
            ) : null}
            {draft.chatCloseHours !== null ? (
              <NumberSetting
                label="Chat closes after pickup"
                suffix="hours"
                value={draft.chatCloseHours}
                onChange={(value) => update((current) => ({ ...current, chatCloseHours: value }))}
                error={errorFor("chatCloseHours")}
              />
            ) : null}
          </SettingsGrid>
        </SettingsCard>
      ) : null}

      {board ? (
        <SettingsCard title="Leaderboards" description="Score weights must add up to 100%.">
          <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-4">
            <NumberSetting
              label="Stars"
              suffix="%"
              value={board.stars}
              onChange={setBoard("stars")}
              invalid={Boolean(weightsError)}
            />
            <NumberSetting
              label="Accept rate"
              suffix="%"
              value={board.acceptance}
              onChange={setBoard("acceptance")}
              hint="Declines and missed jobs count."
              invalid={Boolean(weightsError)}
            />
            <NumberSetting
              label="Ready on time"
              suffix="%"
              value={board.onTime}
              onChange={setBoard("onTime")}
              invalid={Boolean(weightsError)}
            />
            <NumberSetting
              label="Answer speed"
              suffix="%"
              value={board.answerSpeed}
              onChange={setBoard("answerSpeed")}
              invalid={Boolean(weightsError)}
            />
            {weightsError ? (
              <p className="m-0 text-body text-error md:col-span-2 lg:col-span-4" role="alert">
                {weightsError}
              </p>
            ) : null}
            <NumberSetting
              label="Orders needed to rank"
              value={board.minimumOrders}
              onChange={setBoard("minimumOrders")}
              hint="Per week / month."
              error={errorFor("minimumOrders")}
            />
            <NumberSetting
              label="Ranking radius"
              suffix="km"
              value={board.radiusKm}
              onChange={setBoard("radiusKm")}
              hint="Around each shop."
              error={errorFor("radiusKm")}
            />
            {board.starsAfterReviews !== null ? (
              <NumberSetting
                label="Stars show after"
                value={board.starsAfterReviews}
                onChange={setBoard("starsAfterReviews")}
                hint="reviews"
                error={errorFor("starsAfterReviews")}
              />
            ) : (
              <NumberSetting
                label="Stars show after"
                value={String(EXPRESS_FIXED_RULES.starsAfterReviews)}
                readOnly
                hint="reviews"
                note={LATER_UPDATE_NOTE}
              />
            )}
            <NumberSetting
              label="Top Shop badge"
              prefix="Top"
              suffix="monthly"
              value={board.monthlyTopCount}
              onChange={setBoard("monthlyTopCount")}
              hint={`Per ${board.radiusKm || "—"} km group.`}
              error={errorFor("monthlyTopCount")}
            />
          </div>
        </SettingsCard>
      ) : null}
    </>
  );
}

const BOLD = "[font-family:var(--font-bold)]";

function Label({ children }: { children: ReactNode }) {
  return <span className={`text-body text-text-primary ${BOLD}`}>{children}</span>;
}
const SEGMENT_CLASS =
  "h-full min-h-0 w-full rounded-[10px] text-body text-text-muted hover:bg-transparent aria-pressed:bg-foreground aria-pressed:font-bold aria-pressed:text-background data-[pressed]:bg-foreground data-[pressed]:text-background";

function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="gg-card flex flex-col gap-5 p-5 md:p-8">
      <div className="flex flex-col gap-1">
        <h3 className="m-0 text-h3 text-text-primary">{title}</h3>
        {description ? <p className="m-0 text-body text-text-secondary">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function SettingsGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

function Hint({ children }: { children: ReactNode }) {
  return <FieldDescription>{children}</FieldDescription>;
}

function FieldMessages({
  hint,
  note,
  error,
}: {
  hint?: string;
  note?: string;
  error?: string | null;
}) {
  return (
    <>
      {hint ? <Hint>{hint}</Hint> : null}
      {note ? <Hint>{note}</Hint> : null}
      {error ? (
        <p className="m-0 text-caption text-error" role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}

function NumberSetting({
  label,
  value,
  onChange,
  suffix,
  prefix,
  hint,
  note,
  error,
  invalid,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  suffix?: string;
  prefix?: string;
  hint?: string;
  note?: string;
  error?: string | null;
  invalid?: boolean;
  readOnly?: boolean;
}) {
  const id = useId();
  const bad = Boolean(error) || Boolean(invalid);
  return (
    <Field data-invalid={bad ? true : undefined}>
      <FieldLabel htmlFor={id}>
        <Label>{label}</Label>
      </FieldLabel>
      <InputGroup className={`h-12 rounded-[var(--radius-field)] text-body-lg ${readOnly ? "bg-surface-variant" : "bg-card"}`}>
        {prefix ? (
          <InputGroupAddon align="inline-start" className="pl-4 text-[length:inherit] text-text-primary">
            {prefix}
          </InputGroupAddon>
        ) : null}
        <InputGroupInput
          id={id}
          value={value}
          inputMode="decimal"
          readOnly={readOnly}
          aria-readonly={readOnly || undefined}
          aria-invalid={bad || undefined}
          className={`h-full text-[length:inherit] ${prefix ? "pl-1" : "pl-4"} ${readOnly ? "text-text-secondary" : ""}`}
          onChange={(event) => onChange?.(event.target.value)}
        />
        {suffix ? (
          <InputGroupAddon align="inline-end" className="pr-4 text-text-muted">
            {suffix}
          </InputGroupAddon>
        ) : null}
      </InputGroup>
      <FieldMessages hint={hint} note={note} error={error} />
    </Field>
  );
}

function TextSetting({
  label,
  value,
  onChange,
  hint,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
}) {
  const id = useId();
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        <Label>{label}</Label>
      </FieldLabel>
      <InputGroup className="h-12 rounded-[var(--radius-field)] bg-card text-body-lg">
        <InputGroupInput
          id={id}
          value={value}
          maxLength={80}
          aria-invalid={error ? true : undefined}
          className="h-full pl-4 text-[length:inherit]"
          onChange={(event) => onChange(event.target.value)}
        />
      </InputGroup>
      <FieldMessages hint={hint} error={error} />
    </Field>
  );
}

function HoursSetting({
  opens,
  closes,
  onOpens,
  onCloses,
  error,
}: {
  opens: string;
  closes: string;
  onOpens: (value: string) => void;
  onCloses: (value: string) => void;
  error: string | null;
}) {
  const id = useId();
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        <Label>Manual check hours</Label>
      </FieldLabel>
      <InputGroup className="h-12 rounded-[var(--radius-field)] bg-card text-body-lg">
        <InputGroupInput
          id={id}
          type="time"
          aria-label="Manual check starts"
          value={opens}
          aria-invalid={error ? true : undefined}
          className="h-full pl-4 text-[length:inherit]"
          onChange={(event) => onOpens(event.target.value)}
        />
        <span aria-hidden className="text-text-primary">
          –
        </span>
        <InputGroupInput
          type="time"
          aria-label="Manual check ends"
          value={closes}
          aria-invalid={error ? true : undefined}
          className="h-full pl-3 text-[length:inherit]"
          onChange={(event) => onCloses(event.target.value)}
        />
      </InputGroup>
      <FieldMessages hint="Outside: QR over the limit hidden, cash only." error={error} />
    </Field>
  );
}

function RoundingSetting({
  value,
  onChange,
  error,
}: {
  value: RoundingChoice;
  onChange: (value: RoundingChoice) => void;
  error: string | null;
}) {
  const id = useId();
  const choice = ROUNDING_CHOICES.find((option) => option.value === value) ?? ROUNDING_CHOICES[0];
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        <Label>Round order total up to</Label>
      </FieldLabel>
      <InputGroup className="h-12 rounded-[var(--radius-field)] bg-card text-body-lg">
        <select
          id={id}
          value={value}
          aria-invalid={error ? true : undefined}
          className="h-full min-w-0 flex-1 appearance-none bg-transparent pl-4 text-body-lg text-text-primary"
          onChange={(event) => {
            const next = ROUNDING_CHOICES.find((option) => option.value === event.target.value);
            if (next) onChange(next.value);
          }}
        >
          {ROUNDING_CHOICES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.value}
            </option>
          ))}
        </select>
        <InputGroupAddon align="inline-end" className="pr-4 text-text-muted">
          ₱
        </InputGroupAddon>
      </InputGroup>
      <FieldMessages hint={choice.hint} error={error} />
    </Field>
  );
}

function WeeklyDueSetting({
  weekday,
  time,
  onWeekday,
  onTime,
  error,
}: {
  weekday: string;
  time: string;
  onWeekday: (value: string) => void;
  onTime: (value: string) => void;
  error: string | null;
}) {
  const id = useId();
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        <Label>Weekly settlement due</Label>
      </FieldLabel>
      <InputGroup className="h-12 rounded-[var(--radius-field)] bg-card text-body-lg">
        <select
          id={id}
          aria-label="Weekly settlement day"
          value={weekday}
          className="h-full flex-1 appearance-none bg-transparent pl-4 text-body-lg text-text-primary"
          onChange={(event) => onWeekday(event.target.value)}
        >
          {WEEKDAYS.map((day, index) => (
            <option key={day} value={String(index)}>
              {day}
            </option>
          ))}
        </select>
        <InputGroupInput
          type="time"
          aria-label="Weekly settlement time"
          value={time}
          aria-invalid={error ? true : undefined}
          className="h-full flex-1 pl-2 text-[length:inherit]"
          onChange={(event) => onTime(event.target.value)}
        />
      </InputGroup>
      <FieldMessages hint="Unpaid = paused and hidden from the map." error={error} />
    </Field>
  );
}

type ChangeRow = {
  id: string;
  who: string;
  when: string;
  reason: string | null;
  changes: { label: string; from: string; to: string }[];
};

function changeRows(audit: AuditEntry[]): ChangeRow[] {
  return audit.flatMap((entry) => {
    const changes = expressSettingChanges(entry.before, entry.after);
    if (!changes.length) return [];
    return [
      {
        id: entry.id,
        who: entry.actorName?.trim() || "GRIDGO",
        when: formatManilaDateTime(entry.at),
        reason: entry.reason,
        changes,
      },
    ];
  });
}

function ChangeLog({ rows }: { rows: ChangeRow[] }) {
  if (!rows.length) {
    return (
      <EmptyState
        title="No Express setting changes"
        body="Each change shows here with the person, the time, and the old and new value."
      />
    );
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-4 p-0">
      {rows.map((row) => (
        <li key={row.id} className="gg-card flex flex-col gap-2 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="m-0 text-body font-bold text-text-primary">{row.who}</p>
            <p className="m-0 text-caption text-text-muted">{row.when}</p>
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {row.changes.map((change) => (
              <li key={change.label} className="text-body text-text-primary">
                {change.label}: {change.from} → {change.to}
              </li>
            ))}
          </ul>
          {row.reason ? <p className="m-0 text-caption text-text-secondary">{row.reason}</p> : null}
        </li>
      ))}
    </ul>
  );
}

function ReasonDialog({
  open,
  onConfirm,
  onClose,
}: {
  open: boolean;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (busy) return;
    const written = reason.trim();
    if (!written || written.length > 2000) {
      setError("Write why, for the audit log.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onConfirm(written);
      setReason("");
    } catch (err) {
      if (err instanceof SaveConflict) {
        setReason("");
        return;
      }
      setError(err instanceof Error ? err.message : "Could not save Express settings.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (next || busy) return;
        setError(null);
        setReason("");
        onClose();
      }}
    >
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Save Express settings</AlertDialogTitle>
          <AlertDialogDescription>
            This applies to new orders. An order already placed keeps its fee, and a closed
            month keeps its badges.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor={id}>Why</FieldLabel>
          <Textarea
            id={id}
            rows={3}
            maxLength={2000}
            value={reason}
            disabled={busy}
            onChange={(event) => {
              setReason(event.target.value);
              setError(null);
            }}
          />
          <FieldDescription>Kept in the change log with your name.</FieldDescription>
        </Field>
        {error ? (
          <p className="text-body text-error m-0" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={busy}>
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            variant="primary"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              void confirm();
            }}
          >
            {busy ? "Saving…" : "Save changes"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
