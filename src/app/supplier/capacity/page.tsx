"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";

import {
  ServiceLineDialog,
  saveErrorMessage,
} from "@/app/supplier/_components/ServiceLineDialog";
import {
  buildCapacitySnapshot,
  dailyCapacityChange,
  promisedNow,
  serviceLineTime,
} from "@/app/supplier/_lib/capacity";
import { categoryName } from "@/app/supplier/_lib/taxonomy-labels";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusChip } from "@/components/ui/StatusChip";
import {
  ApiError,
  getTaxonomy,
  listJobs,
  listSupplierServices,
  updateSupplierService,
} from "@/lib/api/client";
import type { Order, SupplierService, Taxonomy } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { timeLabel } from "@/lib/production-time";
import { cn } from "@/lib/utils";

type LoadState = {
  services: SupplierService[];
  jobs: Order[];
  taxonomy: Taxonomy;
};

/** The columns, shared by the header row and every line at 768px and up. */
const ROW_GRID =
  "md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.5fr)_minmax(0,1.1fr)_auto] md:items-center md:gap-4";

/**
 * How much you can make (shop redesign, plan PR 12; the prototype's Capacity
 * page, a day only). One row per live line: its daily figure, typed straight
 * in and saved on its own, and its usual time; Change opens the line's full
 * editor (daily, weekly and time) as before. Under it, what the shop has
 * promised now against a day's work, from the jobs still in production.
 *
 * Read from the shop's own service lines and jobs only: GRIDGO sends no
 * per-line "promised today" or "full" flag, so the page shows neither.
 */
export default function SupplierCapacityPage() {
  const [data, setData] = useState<LoadState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<SupplierService | null>(null);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        const [services, jobs, taxonomy] = await Promise.all([
          listSupplierServices(),
          listJobs(),
          getTaxonomy(),
        ]);
        setData({ services, jobs, taxonomy });
      } catch (err) {
        setData(null);
        if (err instanceof ApiError) {
          setError(
            err.status === 403
              ? "Capacity is only for shop accounts."
              : `Could not load your capacity (${err.code}). Try again.`,
          );
        } else {
          setError(
            "Could not load your capacity. Check this PC's connection and try again.",
          );
        }
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useLiveReload(["jobs", "services", "catalog", "availability"], load);

  useEffect(() => {
    void load();
  }, [load]);

  const snapshot = useMemo(
    () => (data ? buildCapacitySnapshot(data.services, data.jobs) : null),
    [data],
  );
  const liveLines = useMemo(
    () => (data ? data.services.filter((s) => s.state === "live") : []),
    [data],
  );

  const saved = useCallback((next: SupplierService) => {
    setData((current) =>
      current
        ? {
            ...current,
            services: current.services.map((s) => (s.id === next.id ? next : s)),
          }
        : current,
    );
  }, []);

  const pending = loading && !data;

  if (!pending && (error || !data || !snapshot)) {
    return (
      <ErrorState
        body={error ?? "Could not load your capacity."}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Try again
          </Button>
        }
      />
    );
  }

  const unsetDaily = liveLines.filter((s) => s.capacityDaily == null).length;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-caption text-text-secondary m-0 max-w-prose">
        GRIDGO times new jobs on what you can make in a day. Jobs you already accepted
        keep their dates.
      </p>

      {pending || !data ? (
        <Skeleton
          className="h-64 w-full rounded-card"
          aria-label="Loading your capacity"
        />
      ) : !liveLines.length ? (
        <EmptyState
          title="No live lines yet"
          body="Once GRIDGO checks a line you print, set how much of it you can make in a day here."
          action={
            <Button
              variant="primary"
              nativeButton={false}
              render={<Link href="/supplier/catalogue" />}
            >
              Open Listings
            </Button>
          }
        />
      ) : (
        <section
          className="gg-card overflow-hidden p-0"
          aria-labelledby="capacity-lines-heading"
        >
          <h2 id="capacity-lines-heading" className="sr-only">
            Your lines
          </h2>
          <div
            className={cn(
              "text-caption text-text-muted hidden border-b border-outline px-4 py-2",
              ROW_GRID,
            )}
            style={{ fontFamily: "var(--font-bold)" }}
            aria-hidden
          >
            <span>Line</span>
            <span>A day</span>
            <span>Usual time</span>
            <span className="w-20" />
          </div>
          <ul className="m-0 list-none p-0">
            {liveLines.map((service) => (
              <CapacityRow
                key={`${service.id}-${service.capacityDaily ?? ""}`}
                service={service}
                name={categoryName(service.categoryCode, data.taxonomy)}
                onSaved={saved}
                onChange={() => setEditing(service)}
              />
            ))}
          </ul>
        </section>
      )}

      {snapshot && liveLines.length ? <PromisedCard snapshot={snapshot} /> : null}

      {unsetDaily > 0 ? (
        <p className="text-caption text-text-muted m-0" data-testid="capacity-unset">
          {unsetDaily === 1
            ? "One line has no daily figure yet. Type one so GRIDGO can time big jobs on it."
            : `${unsetDaily} lines have no daily figure yet. Type one so GRIDGO can time big jobs on them.`}
        </p>
      ) : null}

      <ServiceLineDialog
        service={editing}
        categoryName={
          editing && data ? categoryName(editing.categoryCode, data.taxonomy) : ""
        }
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        onSaved={saved}
      />
    </div>
  );
}

/**
 * One live line. The daily box saves on Save (or Enter) with only the daily
 * figure; a second press while it saves is dropped.
 */
function CapacityRow({
  service,
  name,
  onSaved,
  onChange,
}: {
  service: SupplierService;
  name: string;
  onSaved: (service: SupplierService) => void;
  onChange: () => void;
}) {
  const initial = service.capacityDaily != null ? String(service.capacityDaily) : "";
  const [value, setValue] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const change = dailyCapacityChange(service, value);
  const dirty = change.kind !== "unchanged";
  const time = serviceLineTime(service);
  const inputId = `daily-${service.id}`;
  const problemId = `${inputId}-problem`;

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (busy.current) return;
    if (change.kind === "unchanged") return;
    if (change.kind === "problem") {
      setProblem(change.message);
      return;
    }
    busy.current = true;
    setSaving(true);
    setProblem(null);
    try {
      onSaved(await updateSupplierService(service.id, change.patch));
    } catch (err) {
      setProblem(saveErrorMessage(err));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <li
      className={cn(
        "flex flex-col gap-2 border-b border-outline-subtle px-4 py-3 last:border-b-0",
        ROW_GRID,
      )}
      data-testid={`capacity-row-${service.id}`}
    >
      <span
        className="text-body text-text-primary min-w-0"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {name}
      </span>

      <form
        className="flex flex-col gap-1"
        onSubmit={(event) => void save(event)}
        noValidate
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* The input fills the field, so its own focus outline goes round the whole box. */}
          <div className="relative h-11 w-36">
            <input
              id={inputId}
              aria-label={`${name}, how many a day`}
              inputMode="numeric"
              autoComplete="off"
              value={value}
              disabled={saving}
              placeholder="Not set"
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? problemId : undefined}
              className={cn(
                "gg-shop-num text-text-primary bg-canvas placeholder:text-text-muted h-full w-full rounded-field border pr-14 pl-3 text-base",
                problem ? "border-error" : "border-outline",
              )}
              onChange={(event) => {
                setValue(event.target.value);
                setProblem(null);
              }}
            />
            <span
              className="text-caption text-text-muted pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 whitespace-nowrap"
              aria-hidden
            >
              a day
            </span>
          </div>
          {dirty ? (
            <>
              <Button type="submit" disabled={saving}>
                {saving ? "Saving…" : "Save"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={() => {
                  setValue(initial);
                  setProblem(null);
                }}
              >
                Undo
              </Button>
            </>
          ) : null}
        </div>
        {problem ? (
          <p id={problemId} className="text-caption text-error m-0" role="alert">
            {problem}
          </p>
        ) : null}
      </form>

      <span className="text-body text-text-secondary">
        <span className="text-caption text-text-muted md:hidden">Usual time: </span>
        {time ? timeLabel(time) : "Not set"}
      </span>

      <Button
        variant="ghost"
        className="min-h-11 w-20 self-start px-2 underline underline-offset-4 md:self-center"
        style={{ fontFamily: "var(--font-bold)" }}
        aria-label={`Change ${name}: a day, a week and usual time`}
        onClick={onChange}
      >
        Change
      </Button>
    </li>
  );
}

/** What is promised now against a day's work, across every live line. */
function PromisedCard({
  snapshot,
}: {
  snapshot: ReturnType<typeof buildCapacitySnapshot>;
}) {
  const promised = promisedNow(snapshot);
  const units = promised.units.toLocaleString("en-PH");
  return (
    <section className="gg-card flex flex-col gap-2" aria-labelledby="promised-heading">
      <div className="flex flex-wrap items-center gap-2">
        <h2
          id="promised-heading"
          className="text-body text-text-primary m-0 flex-1"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          Promised now
        </h2>
        {promised.daily != null ? (
          promised.over ? (
            <StatusChip tone="error" icon="triangle-alert" label="More than a day" />
          ) : (
            <StatusChip tone="success" icon="circle-check" label="Room" />
          )
        ) : null}
      </div>
      <p className="text-body text-text-primary m-0" data-testid="promised-line">
        <span className="gg-shop-num">{units}</span>
        {promised.daily != null ? (
          <>
            {" of "}
            <span className="gg-shop-num">
              {promised.daily.toLocaleString("en-PH")}
            </span>{" "}
            a day
          </>
        ) : (
          " in production"
        )}
      </p>
      <p className="text-caption text-text-muted m-0">
        {promised.jobs} job{promised.jobs === 1 ? "" : "s"} still in production
      </p>
      {promised.percent != null ? (
        <div
          className="h-2 overflow-hidden rounded-full bg-surface-variant"
          role="progressbar"
          aria-label="Promised now against a day's work"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(promised.percent)}
        >
          <div
            className={cn(
              "h-full rounded-full",
              promised.over ? "bg-error" : "bg-foreground",
            )}
            style={{ width: `${promised.percent}%` }}
          />
        </div>
      ) : null}
      <p className="text-caption text-text-muted m-0">
        {promised.over
          ? "Your jobs in production add up to more than your lines make in a day. Raise a daily figure, or see the jobs on the "
          : "Units on jobs you accepted that are not yet handed over, against the daily figures above added together. See them on the "}
        <Link className="underline underline-offset-2" href="/supplier/board">
          Board
        </Link>
        .
      </p>
    </section>
  );
}
