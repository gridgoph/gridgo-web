"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { ApiError, listJobs } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { parseJobFilter, type JobFilterId } from "@/lib/shop-jobs";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { JobKnocks } from "@/app/supplier/_components/knocks/KnockCards";
import { JobsTable } from "../_components/JobsTable";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";

/** `useSearchParams` needs a Suspense boundary for the production build. */
export default function SupplierJobsPage() {
  return (
    <Suspense fallback={null}>
      <div className="flex flex-col gap-4">
        <JobKnocks />
        <SupplierJobsBoard />
      </div>
    </Suspense>
  );
}

function SupplierJobsBoard() {
  const router = useRouter();
  const pathname = usePathname() ?? "/supplier/jobs";
  const params = useSearchParams();
  // A search typed elsewhere lands here with `?q=`; the chosen chip is `?show=`.
  const query = params?.get("q") ?? "";
  const filter = parseJobFilter(params?.get("show"));
  const search = params?.toString() ?? "";
  const setFilter = (next: JobFilterId) => {
    const nextParams = new URLSearchParams(search);
    if (next === "all") nextParams.delete("show");
    else nextParams.set("show", next);
    const qs = nextParams.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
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
      <JobsTable
        rows={rows}
        now={now}
        loading={pending}
        initialFilter={query}
        filter={filter}
        onFilterChange={setFilter}
        onOpen={(id) => openTicket(id, { onChange: () => void load() })}
        toolbar={
          // Live updates keep a phone's list current; on a phone the button
          // would take a row of its own above the first job.
          <IconButton
            label="Refresh jobs"
            variant="outline"
            className="hidden md:inline-flex"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw aria-hidden />
          </IconButton>
        }
      />
    </div>
  );
}
