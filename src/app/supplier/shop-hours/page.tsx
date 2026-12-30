"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useSetupScope, useSetupRequests } from "@/components/shop-setup/useSetupScope";
import { useSetupReturn } from "@/components/shop-setup/useSetupReturn";
import { ClosureDatesCard } from "@/app/supplier/shop-hours/_components/ClosureDatesCard";
import { OpenNowCard } from "@/app/supplier/shop-hours/_components/OpenNowCard";
import { useConfirm, useTicker } from "@/components/shop-hours/useConfirm";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyShopHours, getSettings, isApiError, updateMyShopHours } from "@/lib/api/client";
import { usePreviewOwnerShop } from "@/lib/auth/design-preview";
import { SHOP_STATUS_CHANGED } from "@/lib/shop-status";
import type { ScheduleClosure, ShopHours, ShopHoursPatch, WeeklyWindow } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { overridesFromDraft, schedulePatch, timeLabel, weekFromDraft } from "@/lib/shop-hours";
import { shopHoursErrorMessage, shopHoursRouteMissing } from "@/lib/shop-hours-errors";

type Load =
  | { status: "loading" }
  | { status: "ready" }
  | { status: "not_open_yet" }
  | { status: "failed"; message: string };

/**
 * When the shop is open, as GRIDGO counts it (gridgo-api `docs/SHOP_HOURS_API.md`).
 *
 * Open now or not, closing for a while, staying open later today, the weekly
 * hours and the closure dates, on one page, because they are one calendar to
 * GRIDGO: a job's hour to answer, its production time and its lateness all run
 * on it. Each section saves on its own; nothing here touches a job the shop
 * has already accepted. Mirrors the shop app's Shop hours screen.
 */
export default function SupplierShopHoursPage() {
  const { key, shopId, blocked } = useSetupScope();
  if (blocked) return <ErrorState body="Choose an active shop to edit opening hours." />;
  return <HoursEditor key={key} shopId={shopId} />;
}

function HoursEditor({ shopId }: { shopId?: string }) {
  const scope = useSetupRequests(shopId);
  const returnToSetup = useSetupReturn("hours");
  const ownerShop = usePreviewOwnerShop();
  const [hours, setHours] = useState<ShopHours | null>(null);
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [operatingWeek, setOperatingWeek] = useState<WeeklyWindow[] | null>(null);
  const [closedError, setClosedError] = useState<string | null>(null);
  const now = useTicker(30_000);
  const { ask, dialog } = useConfirm();
  // The latest answer, for a save started from a confirmation that outlived a render.
  const hoursRef = useRef<ShopHours | null>(null);
  hoursRef.current = hours;

  const reload = useSerializedLoad(
    useCallback(async () => {
      try {
        const next = await getMyShopHours(...scope());
        setHours(next);
        setLoad({ status: "ready" });
      } catch (err) {
        if (shopHoursRouteMissing(err)) {
          setLoad({ status: "not_open_yet" });
          return;
        }
        setLoad({
          status: "failed",
          message: shopHoursErrorMessage(err, "shop", "Your shop hours did not load."),
        });
      }
    }, [scope]),
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    let live = true;
    getSettings()
      .then((settings) => {
        if (live) setOperatingWeek(settings.operatingHours?.schedule.week ?? null);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  // A change from the shop app, or the GRIDGO Team closing the shop, lands here.
  useLiveReload(["catalog", "settings"], () => {
    if (!savingRef.current) return reload();
  });

  /** One write; resolves to a refusal, or null once saved. A stale version reloads. */
  async function send(patch: ShopHoursPatch): Promise<string | null> {
    const current = hoursRef.current;
    if (!current) return "Your shop hours are still loading.";
    if (savingRef.current) return "Another change is still saving. Try again in a moment.";
    savingRef.current = true;
    setSaving(true);
    try {
      setHours(await updateMyShopHours(current.version, patch, ...scope()));
      // The rail's shop box reads "Open until …"; new hours or an extension move it.
      window.dispatchEvent(new Event(SHOP_STATUS_CHANGED));
      return null;
    } catch (err) {
      if (isApiError(err) && err.code === "supplier_profile_stale") void reload();
      return shopHoursErrorMessage(err, "shop", "Your change was not saved.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  /**
   * A new base schedule clears today's extension. Send it again when the API
   * would still take it, and ask before a save that has to end it.
   */
  async function saveSchedule(change: {
    week?: WeeklyWindow[];
    overrides?: WeeklyWindow[];
    closures?: ScheduleClosure[];
  }): Promise<string | null> {
    const current = hoursRef.current;
    if (!current) return "Your shop hours are still loading.";
    const { patch, dropsExtension } = schedulePatch(current, change, Date.now());
    if (dropsExtension && current.todayExtension) {
      const confirmed = await ask({
        title: `Save and end today's extension to ${timeLabel(current.todayExtension.closesMinute)}?`,
        body: "With this change GRIDGO cannot keep today's extra hours, so your shop goes back to its usual close today.",
        confirmLabel: "Save and end it",
        cancelLabel: "Keep the extension",
        destructive: true,
      });
      if (!confirmed) return "Nothing was saved. Today's extension is unchanged.";
    }
    const problem = await send(patch);
    if (!problem && change.week?.length) returnToSetup();
    return problem;
  }

  async function setTemporarilyClosed(next: boolean) {
    setClosedError(null);
    if (next) {
      const confirmed = await ask({
        title: "Close your shop for now?",
        body: "Clients still find your shop and listings, marked closed with no reopening date, and cannot order from you. GRIDGO sends you no new jobs until you reopen. Jobs you already accepted stay yours, on their dates.",
        confirmLabel: "Close for now",
        cancelLabel: "Stay open",
        destructive: true,
      });
      if (!confirmed) return;
    }
    setClosedError(await send({ temporarilyClosed: next }));
  }

  if (!hours) {
    if (load.status === "not_open_yet") {
      return (
        <EmptyState
          title="Shop hours are not open yet"
          body="GRIDGO has not opened shop hours on this connection. Your jobs keep their usual timing; check again after the next update."
          action={
            <Button variant="secondary" onClick={() => void reload()}>
              Check again
            </Button>
          }
        />
      );
    }
    if (load.status === "failed") {
      return (
        <ErrorState
          title="Shop hours did not load"
          body={load.message}
          action={
            <Button variant="secondary" onClick={() => void reload()}>
              Try again
            </Button>
          }
        />
      );
    }
    return (
      <div className="grid gap-3 lg:grid-cols-2" aria-label="Loading your shop hours" aria-busy>
        <Skeleton className="h-[28rem] w-full rounded-card" />
        <Skeleton className="h-64 w-full rounded-card" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption text-text-secondary m-0 max-w-prose">
        What GRIDGO and clients know about your shop. New jobs are timed on these hours; jobs
        you already accepted keep their dates.
      </p>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        <OpenNowCard
          hours={hours}
          now={now}
          saving={saving}
          operatingWeek={operatingWeek}
          ask={ask}
          onExtend={(closesMinute) =>
            send({ extension: closesMinute == null ? null : { closesMinute } })
          }
          onClosedChange={(closed) => void setTemporarilyClosed(closed)}
          closedError={closedError}
          onConfirmWeek={
            ownerShop && hours.week.length && new URLSearchParams(window.location.search).get("setup") === "hours"
              ? () => saveSchedule({ week: hours.week })
              : undefined
          }
          onSaveWeek={(draft) =>
            saveSchedule({ week: weekFromDraft(draft), overrides: overridesFromDraft(draft) })
          }
        />
        <ClosureDatesCard
          closures={hours.closures}
          now={now}
          saving={saving}
          ask={ask}
          onSave={(closures) => saveSchedule({ closures })}
        />
      </div>
      {dialog}
    </div>
  );
}
