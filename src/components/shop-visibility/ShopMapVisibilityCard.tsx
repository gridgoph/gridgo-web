"use client";

/**
 * "Visible to" on a shop's page (gridgo-web#381): one switch each for
 * Clients, Other shops and Riders, what hidden means, an optional reason, and
 * the change history (`GET`/`PATCH /ops/shops/:supplierId/map-visibility`).
 * Operations and Super Admin only; mounted under `/ops` and `/admin`.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { SkeletonLines } from "@/components/ui/loading";
import { StatusChip, StatusMark } from "@/components/ui/StatusChip";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { getShopMapVisibility, isApiError, updateShopMapVisibility } from "@/lib/api/client";
import type { ShopMapAudience, ShopMapVisibilityDetail } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import {
  HIDDEN_MEANS,
  SHOP_MAP_AUDIENCES,
  SHOP_MAP_REASON_MAX,
  audienceLabel,
  changeActor,
  changeSummary,
  shopMapVisibilityError,
  shopMapVisibilityMissing,
  visibilityLevel,
  visibilityPatch,
  visibilitySummary,
} from "@/lib/shop-map-visibility";

const HISTORY_PREVIEW = 5;
const medium = { fontFamily: "var(--font-medium)" } as const;

type Pending = { audience: ShopMapAudience; shown: boolean };

export function ShopMapVisibilityCard({
  supplierId,
  shopLabel,
}: {
  supplierId: string;
  shopLabel: string;
}) {
  const [detail, setDetail] = useState<ShopMapVisibilityDetail | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const busy = useRef(false);

  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        setDetail(await getShopMapVisibility(supplierId));
        setError(null);
        setState("ready");
      } catch (err) {
        if (shopMapVisibilityMissing(err)) setState("missing");
        else {
          setError(shopMapVisibilityError(err, "Who sees this shop did not load."));
          setState((current) => (current === "ready" ? current : "error"));
        }
      }
    }, [supplierId]),
  );

  useEffect(() => {
    void load();
  }, [load]);

  // A change sends staff a notice and invalidates the catalogue.
  useLiveReload(["catalog", "notifications"], () => {
    if (!busy.current) return load();
  });

  const heading = (
    <h3 id="map-visibility-heading" className="text-h3 text-text-primary m-0">
      Visible to
    </h3>
  );

  if (state === "missing") {
    return (
      <section
        className="rounded-card border border-outline bg-surface flex flex-col gap-2 p-4"
        aria-labelledby="map-visibility-heading"
      >
        {heading}
        <p className="text-body text-text-secondary m-0">
          This connection to GRIDGO does not have shop visibility yet. Every shop is shown to
          everyone.
        </p>
      </section>
    );
  }

  if (!detail) {
    return (
      <section
        className="rounded-card border border-outline bg-surface flex flex-col gap-2 p-4"
        aria-labelledby="map-visibility-heading"
      >
        {heading}
        {state === "error" ? (
          <>
            <p className="text-body text-error m-0" role="alert">
              {error}
            </p>
            <div>
              <Button variant="secondary" onClick={() => void load()}>
                Try again
              </Button>
            </div>
          </>
        ) : (
          <SkeletonLines lines={4} />
        )}
      </section>
    );
  }

  const visibility = detail.mapVisibility;
  const level = visibilityLevel(visibility);
  const history = detail.history ?? [];
  const shownHistory = showAll ? history : history.slice(0, HISTORY_PREVIEW);

  return (
    <section
      className="rounded-card border border-outline bg-surface flex flex-col gap-3 p-4"
      aria-labelledby="map-visibility-heading"
      data-testid="shop-map-visibility"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {heading}
        <StatusChip
          tone={level === 0 ? "success" : level === 2 ? "error" : "warning"}
          icon={level === 0 ? "circle-check" : level === 2 ? "ban" : "triangle-alert"}
          label={visibilitySummary(visibility)}
        />
      </div>
      <p className="text-body text-text-secondary m-0 max-w-prose">{HIDDEN_MEANS}</p>

      <ul className="m-0 flex list-none flex-col p-0">
        {SHOP_MAP_AUDIENCES.map((row, index) => {
          const shown = visibility[row.key];
          const id = `map-visibility-${row.key}`;
          return (
            <li
              key={row.key}
              className={`flex items-center justify-between gap-4 py-2 ${
                index < SHOP_MAP_AUDIENCES.length - 1 ? "border-b border-outline-subtle" : ""
              }`}
            >
              <div className="flex min-w-0 flex-col gap-0.5">
                <label htmlFor={id} className="text-body text-text-primary" style={medium}>
                  {row.label}
                </label>
                <span className="text-caption">
                  {shown ? (
                    <StatusMark tone="success" icon="circle-check" label="Shown" />
                  ) : (
                    <StatusMark tone="warning" icon="ban" label="Hidden" />
                  )}
                </span>
                {!shown ? (
                  <span className="text-caption text-text-secondary">{row.hidden}</span>
                ) : null}
              </div>
              <span className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
                <Switch
                  id={id}
                  checked={shown}
                  disabled={pending !== null}
                  aria-describedby="map-visibility-means"
                  onCheckedChange={(checked) => {
                    setNotice(null);
                    setPending({ audience: row.key, shown: Boolean(checked) });
                  }}
                />
              </span>
            </li>
          );
        })}
      </ul>
      <span id="map-visibility-means" className="sr-only">
        {HIDDEN_MEANS}
      </span>

      {notice ? (
        <p className="text-caption text-success m-0" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="text-caption text-error m-0" role="alert">
          {error}
        </p>
      ) : null}

      <div className="border-outline-subtle flex flex-col gap-2 border-t pt-3">
        <h4 className="text-body text-text-primary m-0" style={medium}>
          Change history
        </h4>
        {history.length ? (
          <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Visibility changes, newest first">
            {shownHistory.map((change) => (
              <li key={change.id} className="flex flex-col gap-0.5">
                <span className="text-body text-text-primary">{changeSummary(change)}</span>
                <span className="text-caption text-text-muted">
                  {changeActor(change)} · {formatDateTime(change.at)}
                </span>
                {change.reason ? (
                  <span className="text-caption text-text-secondary whitespace-pre-line break-words">
                    “{change.reason}”
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-caption text-text-muted m-0">
            No changes yet. Every shop starts shown to everyone.
          </p>
        )}
        {history.length > HISTORY_PREVIEW ? (
          <div>
            <Button variant="ghost" onClick={() => setShowAll((value) => !value)}>
              {showAll ? "Show fewer" : `Show all ${history.length} changes`}
            </Button>
          </div>
        ) : null}
      </div>

      <VisibilityDialog
        key={pending ? `${pending.audience}-${pending.shown}` : "idle"}
        pending={pending}
        shopLabel={shopLabel}
        onCancel={() => setPending(null)}
        onConfirm={async (reason) => {
          if (!pending) return null;
          busy.current = true;
          try {
            const next = await updateShopMapVisibility(
              supplierId,
              visibilityPatch(visibility, pending.audience, pending.shown, reason),
            );
            setDetail(next);
            setError(null);
            setNotice(
              pending.shown
                ? `${shopLabel} is shown to ${audienceLabel(pending.audience)} again.`
                : `${shopLabel} is hidden from ${audienceLabel(pending.audience)}.`,
            );
            setPending(null);
            return null;
          } catch (err) {
            if (shopMapVisibilityMissing(err)) {
              setPending(null);
              setState("missing");
              return null;
            }
            if (isApiError(err) && err.code === "shop_map_visibility_stale") void load();
            return shopMapVisibilityError(err, "The change was not saved. Try again.");
          } finally {
            busy.current = false;
          }
        }}
      />
    </section>
  );
}

function VisibilityDialog({
  pending,
  shopLabel,
  onCancel,
  onConfirm,
}: {
  pending: Pending | null;
  shopLabel: string;
  onCancel: () => void;
  /** Resolves to a refusal, or null once saved. */
  onConfirm: (reason: string) => Promise<string | null>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audience = pending ? audienceLabel(pending.audience) : "";
  const row = SHOP_MAP_AUDIENCES.find((item) => item.key === pending?.audience);

  async function confirm() {
    setBusy(true);
    setError(await onConfirm(reason));
    setBusy(false);
  }

  return (
    <AlertDialog open={pending !== null} onOpenChange={(open) => !open && !busy && onCancel()}>
      <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {pending?.shown ? `Show ${shopLabel} to ${audience}?` : `Hide ${shopLabel} from ${audience}?`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {pending?.shown
              ? `${audience} can find and pick this shop on the map and in lists again.`
              : `${row?.hidden ?? ""} Orders already placed carry on, the team can still assign it work, and a rider on an accepted job still sees the pickup.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor="map-visibility-reason">Reason (optional)</FieldLabel>
          <Textarea
            id="map-visibility-reason"
            rows={3}
            maxLength={SHOP_MAP_REASON_MAX}
            value={reason}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            placeholder={
              pending?.shown
                ? "e.g. The shop's pin is fixed."
                : "e.g. The shop's pin is wrong until it moves."
            }
            onChange={(event) => setReason(event.target.value)}
          />
          <FieldDescription>Kept in this shop&rsquo;s history with your name and the time.</FieldDescription>
        </Field>
        {error ? (
          <p className="text-body text-error m-0" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={busy} onClick={onCancel}>
            Cancel
          </AlertDialogCancel>
          <Button variant="primary" disabled={busy} onClick={() => void confirm()}>
            {busy ? "Saving…" : pending?.shown ? `Show to ${audience}` : `Hide from ${audience}`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
