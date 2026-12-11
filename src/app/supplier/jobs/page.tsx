"use client";

import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Banknote, CircleAlert, Clock3, Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
  type DataTableFacet,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatCard } from "@/components/ui/StatCard";
import { TestOrderChip } from "@/components/orders/TestOrders";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { StatusChip } from "@/components/ui/StatusChip";
import { ApiError, listJobs } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useShopAccess } from "@/lib/auth/shop-access";
import { isExpressOrder } from "@/lib/express";
import { orderReference } from "@/lib/order-reference";
import { isExpressDocumentOrder, paymentLine, workLine } from "@/lib/express-shop";
import { formatDateTime, formatPhp } from "@/lib/format";
import { needsSupplierAction, presentSupplierJobStatus, primaryAction } from "@/lib/supplier-actions";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { activitySortValue, jobActivity, relativeTime } from "../_lib/job-activity";
import { deliveryPositionLabel } from "@/lib/baskets";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";

/** The label the queue shows — and therefore facets on — for a job with nothing owed. */
const NO_ACTION = "No action needed";

function nextStepLabel(job: Order, now: Date): string {
  const action = primaryAction(job, now);
  if (!action) return NO_ACTION;
  // A claim hold blocks packing: the shop waits on Operations, not on itself.
  return action.blockedReason ? "Waiting on Operations (claim)" : action.label;
}

/** The job's status in the shop's words: a stop speaks over the plain state. */
function jobStatus(job: Order, now: Date) {
  return presentSupplierJobStatus(job, now);
}

/** Whether a due date falls inside the next `hours`. */
function isDueWithin(when: string | null | undefined, hours: number): boolean {
  if (!when) return false;
  const at = Date.parse(when);
  if (Number.isNaN(at)) return false;
  return at - Date.now() <= hours * 3_600_000;
}

/**
 * Facet options built from the rows actually on the board.
 *
 * A fixed list would offer states this shop has never held and read as a broken
 * filter; the toolbar already shows a live count beside each value, and an
 * option that can only ever return zero is noise.
 */
function facetOptions(jobs: Order[], value: (job: Order) => string) {
  const seen = new Map<string, number>();
  for (const job of jobs) {
    const label = value(job);
    if (!label) continue;
    seen.set(label, (seen.get(label) ?? 0) + 1);
  }
  return [...seen.keys()]
    .sort((a, b) => a.localeCompare(b))
    .map((label) => ({ value: label, label }));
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

  const columns = useMemo<DataTableColumn<Order>[]>(
    () => ([
      {
        id: "job",
        header: "Job",
        primary: true,
        alwaysVisible: true,
        sortValue: (job) => job.title,
        filterValue: (job) =>
          `${job.title} ${job.size} ${job.material} ${job.id} ${orderReference(job.id) ?? ""} ${isExpressDocumentOrder(job) ? `${workLine(job)} Express` : "Regular"}`,
        cell: (job) => (
          <div className="min-w-0">
            <p
              className="text-body text-text-primary m-0 truncate"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {isExpressDocumentOrder(job) ? workLine(job) : job.title}
            </p>
            <p className="text-caption text-text-muted m-0 mt-0.5 truncate">
              {deliveryPositionLabel(job) ? `${deliveryPositionLabel(job)} · ` : ""}
              Order {job.id}
            </p>
            <p className="text-caption text-text-muted m-0 mt-0.5 truncate">
              {job.size || "—"} · {job.material || "—"}
            </p>
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        sortValue: (job) => jobStatus(job, now).label,
        filterValue: (job) => jobStatus(job, now).label,
        cell: (job) => {
          const status = jobStatus(job, now);
          return (
            <StatusChip tone={status.tone} label={status.label} icon={status.icon} />
          );
        },
      },
      {
        /*
          The column this queue opens on.

          Sorting ran on "needs action, then deadline" before, which is a rule
          about importance, not recency — a job that moved an hour ago sat below
          quiet jobs with nearer deadlines, and nothing on screen said why the
          rows were in that order. Last movement is both the shop's real
          question and the column the orders table is indexed on.
        */
        id: "updated",
        header: "Last update",
        sortValue: activitySortValue,
        filterValue: (job) => jobActivity(job).what,
        cell: (job) => {
          const activity = jobActivity(job);
          return (
            <div
              className="min-w-0"
              title={activity.iso ? formatDateTime(activity.iso) : undefined}
            >
              <p
                className="text-body text-text-primary m-0 whitespace-nowrap"
                style={{ fontFamily: "var(--font-medium)" }}
              >
                {relativeTime(activity.at)}
              </p>
              <p className="text-caption text-text-muted m-0 mt-0.5 truncate">
                {activity.who ? `${activity.what} · ${activity.who}` : activity.what}
              </p>
            </div>
          );
        },
      },
      {
        id: "ready-by",
        header: "Ready by",
        sortValue: (job) => job.readyBy || job.deadline || "",
        // The shop's own ready-by only. GRIDGO withholds the client's promise
        // from shops, and `promisedDate` on a job is this same ready-by.
        cell: (job) => (
          <div className="flex flex-col items-start gap-1">
            <span className="text-body text-text-secondary whitespace-nowrap">
              {formatDateTime(job.readyBy || job.deadline)}
            </span>
            {isExpressOrder(job) || isExpressDocumentOrder(job) ? <ExpressChip /> : null}
            {isExpressDocumentOrder(job) && paymentLine(job) ? (
              <span className="text-caption text-text-muted">{paymentLine(job)}</span>
            ) : null}
            <TestOrderChip order={job} />
          </div>
        ),
      },
      {
        id: "earnings",
        header: "You earn",
        sortValue: (job) => job.supplierPriceMinor ?? -1,
        cell: (job) => (
          <span className="text-body text-text-primary tabular-nums whitespace-nowrap">
            {job.supplierPriceMinor !== undefined
              ? formatPhp(job.supplierPriceMinor)
              : "Set on accept"}
          </span>
        ),
      },
      {
        id: "next",
        header: "Next step",
        // Matches the rendered text so the facet's values are the words on screen.
        sortValue: (job) => nextStepLabel(job, now),
        filterValue: (job) => nextStepLabel(job, now),
        cell: (job) => (
          <span className="text-body text-text-secondary">{nextStepLabel(job, now)}</span>
        ),
      },
    ] satisfies DataTableColumn<Order>[]).filter(
      (column) => !(shopStaff && column.id === "earnings"),
    ),
    [now, shopStaff],
  );

  const facets = useMemo<DataTableFacet[]>(
    () => [
      {
        columnId: "status",
        title: "Status",
        options: facetOptions(rows, (job) => jobStatus(job, now).label),
      },
      {
        columnId: "next",
        title: "Next step",
        options: facetOptions(rows, (job) => nextStepLabel(job, now)),
      },
    ],
    [rows, now],
  );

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

      <DataTable
        columns={columns}
        data={rows}
        loading={pending}
        getRowId={(job) => job.id}
        caption="Assigned jobs"
        filterPlaceholder="Search jobs, sizes, materials…"
        facets={facets}
        defaultSortId="updated"
        defaultSortDirection="desc"
        itemLabel="jobs"
        pageSize={15}
        initialFilter={query}
        toolbar={
          <Button variant="secondary" disabled={loading} onClick={() => void load()}>
            Refresh
          </Button>
        }
        rowActions={(job) => (
          <DataTableRowAction
            label="Open"
            icon={Eye}
            onClick={() => openTicket(job.id, { onChange: () => void load() })}
          />
        )}
      />
    </div>
  );
}
