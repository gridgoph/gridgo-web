"use client";

import { useMemo, type ReactNode } from "react";
import { Eye } from "lucide-react";

import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
  type DataTableFacet,
} from "@/components/ui/data-table";
import { TestOrderChip } from "@/components/orders/TestOrders";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { StatusChip } from "@/components/ui/StatusChip";
import type { Order } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { isExpressOrder } from "@/lib/express";
import { orderReference } from "@/lib/order-reference";
import { isExpressDocumentOrder, paymentLine, workLine } from "@/lib/express-shop";
import { formatDateTime, formatPhp } from "@/lib/format";
import { presentSupplierJobStatus, primaryAction } from "@/lib/supplier-actions";
import { deliveryPositionLabel } from "@/lib/baskets";
import { activitySortValue, jobActivity, relativeTime } from "../_lib/job-activity";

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

/**
 * The shop's jobs as one sortable, filterable table: All jobs, and the Board's
 * Table view. Staff and Managers never see what a job pays (the API strips it
 * from their orders too).
 */
export function JobsTable({
  rows,
  now,
  loading,
  initialFilter,
  toolbar,
  onOpen,
}: {
  rows: Order[];
  now: Date;
  loading: boolean;
  initialFilter?: string;
  toolbar?: ReactNode;
  /** Opens a row in the ticket drawer; without it, Open goes to the job page. */
  onOpen?: (orderId: string) => void;
}) {
  const { staff: shopStaff } = useShopAccess();

  const columns = useMemo<DataTableColumn<Order>[]>(
    () =>
      (
        [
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
                {isExpressOrder(job) || isExpressDocumentOrder(job) ? (
                  <ExpressChip />
                ) : null}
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
              <span className="text-body text-text-secondary">
                {nextStepLabel(job, now)}
              </span>
            ),
          },
        ] satisfies DataTableColumn<Order>[]
      ).filter((column) => !(shopStaff && column.id === "earnings")),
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

  return (
    <DataTable
      columns={columns}
      data={rows}
      loading={loading}
      getRowId={(job) => job.id}
      caption="Assigned jobs"
      filterPlaceholder="Search jobs, sizes, materials…"
      facets={facets}
      defaultSortId="updated"
      defaultSortDirection="desc"
      itemLabel="jobs"
      pageSize={15}
      initialFilter={initialFilter}
      toolbar={toolbar}
      rowActions={(job) =>
        onOpen ? (
          <DataTableRowAction label="Open" icon={Eye} onClick={() => onOpen(job.id)} />
        ) : (
          <DataTableRowAction label="Open" icon={Eye} href={`/supplier/jobs/${job.id}`} />
        )
      }
    />
  );
}
