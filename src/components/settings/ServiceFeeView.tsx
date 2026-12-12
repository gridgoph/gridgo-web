"use client";

/**
 * The service fee brackets for Operations, read-only (gridgo-api#220: "Super
 * Admin only in Operational Settings, Operations can view"). Operational
 * settings stay Super Admin's screen (gridgo-web#112); this card is the one
 * part of them Operations reads, under the "Super Admin only" notice at
 * `/ops/settings`. Every order's own working is on its workspace Money card.
 */

import { useCallback, useEffect, useState } from "react";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { ServiceFeeBrackets } from "@/components/settings/ServiceFeeBrackets";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { getSettings } from "@/lib/api/client";
import type { PlatformSettings } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { hasBracketSettings } from "@/lib/service-fee-brackets";

export function ServiceFeeView() {
  const [settings, setSettings] = useState<PlatformSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSettings(await getSettings());
      setError(null);
    } catch (err) {
      setError(opsErrorMessage(err, "Could not load the service fee. Try again."));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useLiveReload("settings", load);

  if (error && !settings) {
    return (
      <ErrorState
        body={error}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }
  if (!settings) return <LoadingBlock label="Loading the service fee…" />;
  // An API from before brackets holds one rate, which Operations reads on each order.
  return (
    <>
      {hasBracketSettings(settings) ? <ServiceFeeBrackets settings={settings} canEdit={false} /> : null}
      <KnockLimits money={settings.shopMoney} />
    </>
  );
}

/** Reuse the same settings read. Only the Super Admin form can change these. */
export function KnockLimits({ money }: { money: PlatformSettings["shopMoney"] }) {
  if (money?.knockWaitMinutes == null || money.knocksPerClientPerDay == null) return null;
  return (
    <section className="gg-card flex flex-col gap-2" aria-label="Express knocks">
      <h2 className="text-h3 text-text-primary m-0">Express knocks</h2>
      <dl className="text-body m-0 flex flex-col gap-2">
        <div className="flex justify-between gap-3">
          <dt>Knock wait</dt>
          <dd className="m-0 tabular-nums">{money.knockWaitMinutes} min</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Daily knock limit per client</dt>
          <dd className="m-0 tabular-nums">{money.knocksPerClientPerDay}</dd>
        </div>
      </dl>
    </section>
  );
}
