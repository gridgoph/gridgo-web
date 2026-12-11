"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banknote, CircleAlert, Clock3 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatCard } from "@/components/ui/StatCard";
import { ApiError, listJobs } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useShopAccess } from "@/lib/auth/shop-access";
import { formatPhp } from "@/lib/format";
import { needsSupplierAction } from "@/lib/supplier-actions";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { JobsTable } from "../_components/JobsTable";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";

/** Whether a due date falls inside the next `hours`. */
function isDueWithin(when: string | null | undefined, hours: number): boolean {
  if (!when) return false;
  const at = Date.parse(when);
  if (Number.isNaN(at)) return false;
  return at - Date.now() <= hours * 3_600_000;
}

/** `useSearchParams` needs a Suspense boundary for the production build. */
export default function SupplierJobsPage() {
  return (
    <Suspense fallback={null}>
      <SupplierJobsBoard />
    </Suspense>
  );
}

function SupplierJobsBoard() {
  // "Find a job" in the header lands here with `?q=`.
  const query = useSearchParams()?.get("q") ?? "";
  const [jobs, setJobs] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        // Order is the table's own concern now: it opens on last movement,
        // descending, and every other order is one click on a header away.
        setJobs(await listJobs());
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          setJobs(null);
          setError("This inbox is only available to supplier accounts.");
        } else {
          let kept = false;
          setJobs((current) => {
            kept = current != null;
            return current;
          });
          setError(
            kept
              ? "Could not refresh jobs. The list on screen is unchanged."
              : "Could not load jobs. Try again.",
          );
        }
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useLiveReload("jobs", load);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => jobs ?? [], [jobs]);
  // Staff never see what a job pays (the API strips it from their orders).
  const { staff: shopStaff } = useShopAccess();
  const now = useAcceptDeadlines(rows);
  // A row opens its ticket in the drawer; the drawer links to the full page.
  const { openTicket } = useTicketDrawer();
  const opened = useRef(true);
  useEffect(() => {
    if (opened.current) {
      opened.current = false;
      return;
    }
    void load();
  }, [now, load]);

  const pending = loading && !jobs;

  if (error && !jobs) {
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
  if (!pending && !jobs?.length) {
    return (
      <EmptyState
        title="No assigned jobs"
        body="When Operations matches work to your shop, new jobs appear here for accept or decline."
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Refresh inbox
          </Button>
        }
      />
    );
  }

  const actionRequired = rows.filter((j) => needsSupplierAction(j, now)).length;
  const dueSoon = rows.filter((j) => isDueWithin(j.readyBy || j.deadline, 24)).length;
  const onTheBoard = rows.reduce((total, j) => total + (j.supplierSubtotalMinor ?? 0), 0);

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <p className="text-body text-error m-0" role="alert">
          {error}{" "}
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        </p>
      ) : null}
      {/*
        Three figures across the top instead of one sentence above a short
        table. A shop opening this wants to know what needs its attention, what
        runs out of time today, and what the board is worth -- and on a quiet
        day this page was a line of text with a screen of nothing under it.

        They use the portal's own StatCard now rather than a local box, so the
        hint line under each number says where it came from and the loading
        state holds its own layout.
      */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <StatCard
          label="Need your action"
          value={String(actionRequired)}
          hint={
            actionRequired > 0
              ? "Filter the board by Next step to see them"
              : "Nothing is waiting on you"
          }
          icon={CircleAlert}
          loading={pending}
        />
        <StatCard
          label="Due within a day"
          value={String(dueSoon)}
          hint="Counted from your own ready-by date"
          icon={Clock3}
          loading={pending}
        />
        {shopStaff ? null : (
          <StatCard
            label="On the board"
            value={formatPhp(onTheBoard)}
            hint="What every assigned job pays your shop"
            icon={Banknote}
            loading={pending}
            className="col-span-2 lg:col-span-1"
          />
        )}
      </div>

      <JobsTable
        rows={rows}
        now={now}
        loading={pending}
        initialFilter={query}
        onOpen={(id) => openTicket(id, { onChange: () => void load() })}
        toolbar={
          <Button variant="secondary" disabled={loading} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />
    </div>
  );
}
