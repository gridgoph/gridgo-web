"use client";

import { useCallback, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";

import { answerClockView } from "@/components/shop/AnswerClock";
import { OrderTypeLabel, PaymentLabel } from "@/components/shop/OrderLabels";
import { TestOrderChip } from "@/components/orders/TestOrders";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { StatusChip } from "@/components/ui/StatusChip";
import type { Order } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { deliveryPositionLabel } from "@/lib/baskets";
import { isExpressDocumentOrder, workLine } from "@/lib/express-shop";
import { formatDateTime, formatPhp } from "@/lib/format";
import { orderReference } from "@/lib/order-reference";
import {
  ticketEarningsMinor,
  ticketName,
  ticketQuantity,
  ticketWhen,
} from "@/lib/shop-board-ticket";
import {
  filterJobs,
  jobFilterCounts,
  jobLane,
  jobNextStep,
  visibleJobFilters,
  type JobFilterId,
} from "@/lib/shop-jobs";
import { orderTypeOf, orderTypeLabel, paymentLabel, paymentOf } from "@/lib/shop-labels";
import { presentOrderState } from "@/lib/order-state";
import { needsSupplierAction, presentSupplierJobStatus } from "@/lib/supplier-actions";
import { useAcceptClock } from "@/lib/use-accept-clock";
import { cn } from "@/lib/utils";
import { activitySortValue } from "../_lib/job-activity";

/** The job page a row links to; a plain click opens the ticket drawer instead. */
function jobHref(orderId: string): string {
  return `/supplier/jobs/${encodeURIComponent(orderId)}`;
}

/** "450 pages · Document printing", or the name alone when the API sent no count. */
function ticketTitle(job: Order): string {
  const quantity = ticketQuantity(job);
  const name = ticketName(job);
  return quantity ? `${quantity.count} ${quantity.unit} · ${name}` : name;
}

/** The reference and specs under the title: "Delivery 1 of 2 · 3FF0-128E, A4, Matte". */
function ticketSubline(job: Order): string {
  const reference = orderReference(job.id) ?? job.id;
  // Express's page count is already in the title; keep only its colour.
  const specs = isExpressDocumentOrder(job)
    ? [workLine(job).replace(/^\d[\d,]* pages?( · |$)/, "")]
    : [job.size, job.material, job.finish];
  const text = [reference, ...specs]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(", ");
  const position = deliveryPositionLabel(job);
  return position ? `${position} · ${text}` : text;
}

/** The ready-by line: the shop's own ready-by (GRIDGO withholds the client's promise). */
function readyByOf(job: Order, now: Date): string {
  const when = job.readyBy || job.deadline;
  if (!when) return "—";
  return ticketWhen(when, now) ?? formatDateTime(when);
}

/**
 * A New job's time to answer, ticking on its own: seconds for Express,
 * minutes for a Regular job, the answer-by time when the hour pauses across
 * closed hours. Read only from the API's `acceptBy` and `deadlineAt`.
 */
function RowAnswerClock({ order, fallback }: { order: Order; fallback: string }) {
  const now = useAcceptClock(order);
  const view = answerClockView(order, now);
  if (!view) return <>{fallback}</>;
  let before: string;
  let figure: string;
  let after = "";
  let alert = false;
  if (view.kind === "paused") {
    before = "Answer by ";
    figure = view.answerBy;
    after = " · paused while closed";
  } else if (view.expired) {
    before = "Time's up";
    figure = "";
    alert = true;
  } else if (view.kind === "express") {
    before = view.urgent ? "Hurry · accept in " : "Accept in ";
    figure = view.display;
    alert = view.urgent;
  } else {
    before = "Answer in ";
    figure = view.display;
    after = " min";
  }
  return (
    <span className={cn(alert && "text-error")} data-testid="row-clock">
      {before}
      {figure ? <span className="gg-shop-num whitespace-nowrap">{figure}</span> : null}
      {after}
    </span>
  );
}

/** The prototype's `.tag`: 11px bold, a pill with no outline, a tint per meaning. */
const TAG =
  "inline-flex items-center rounded-pill px-[9px] py-[3px] text-[11px] leading-4 whitespace-nowrap";

/**
 * The row's Board lane. The shop's move is a yellow-tint tag with the words
 * read aloud; Done reads as finished; a job off the Board shows its status chip
 * (passed on, cancelled, refunded), and a stop such as Paused or Pickup
 * blocked shows beside its lane.
 */
function LaneCell({ job, now }: { job: Order; now: Date }) {
  const lane = jobLane(job, now);
  const status = presentSupplierJobStatus(job, now);
  if (!lane.name) {
    return <StatusChip tone={status.tone} label={status.label} icon={status.icon} />;
  }
  const yourMove = needsSupplierAction(job, now);
  // Only a stop the shop's own words add (Paused, Pickup blocked, a refund),
  // never the plain state the lane already says.
  const stop =
    (status.tone === "warning" || status.tone === "error") &&
    status.label !== presentOrderState(job.state).label;
  return (
    <span className="flex flex-col items-start gap-1">
      <span
        className={cn(
          TAG,
          // Your move: the rail's yellow tint (never a yellow fill); Done: the
          // QR label's green tint; anything else: quiet grey.
          yourMove
            ? "bg-action-yellow/30 text-text-primary dark:bg-action-yellow/18"
            : lane.home === "done"
              ? "bg-[var(--shop-label-qr-bg)] text-[var(--shop-label-qr-fg)]"
              : "bg-surface-variant text-text-secondary",
        )}
        style={{ fontFamily: "var(--font-bold)" }}
        data-testid="row-lane"
        data-your-move={yourMove ? "true" : undefined}
      >
        {lane.name}
        {yourMove ? <span className="sr-only">, your move</span> : null}
      </span>
      {stop ? <StatusChip tone={status.tone} label={status.label} icon={status.icon} /> : null}
    </span>
  );
}

/**
 * A row as a phone card, read like a small ticket: the two labels and the
 * lane, the name and reference, when it is due and what it pays (the Owner
 * only), then the next step.
 */
function JobCard({
  job,
  now,
  showMoney,
  onOpen,
}: {
  job: Order;
  now: Date;
  showMoney: boolean;
  onOpen: (event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const payment = paymentOf(job);
  const earnings = showMoney ? ticketEarningsMinor(job) : null;
  const yourMove = needsSupplierAction(job, now);
  return (
    <div className="flex flex-col gap-1.5" data-testid="job-card">
      <div className="flex flex-wrap items-center gap-1.5">
        <OrderTypeLabel type={orderTypeOf(job)} />
        {payment ? <PaymentLabel payment={payment} /> : null}
        <span className="ml-auto">
          <LaneCell job={job} now={now} />
        </span>
      </div>
      <Link
        href={jobHref(job.id)}
        onClick={onOpen}
        className="text-body text-text-primary no-underline"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {ticketTitle(job)}
      </Link>
      <p className="text-caption text-text-muted m-0">{ticketSubline(job)}</p>
      <TestOrderChip order={job} />
      <p className="text-caption text-text-secondary m-0 flex flex-wrap items-baseline gap-x-3">
        <span>Ready by {readyByOf(job, now)}</span>
        {earnings != null ? (
          <span className="gg-shop-num text-text-primary text-sm">{formatPhp(earnings)}</span>
        ) : null}
      </p>
      <span className="flex flex-col items-start">
        <span
          className={cn("text-sm", yourMove ? "text-text-primary" : "text-text-secondary")}
          style={yourMove ? { fontFamily: "var(--font-bold)" } : undefined}
        >
          {yourMove ? "Next: " : ""}
          {job.state === "supplier_assigned" && yourMove ? (
            <RowAnswerClock order={job} fallback={jobNextStep(job, now)} />
          ) : (
            jobNextStep(job, now)
          )}
        </span>
      </span>
    </div>
  );
}

/**
 * The shop's jobs as one table: All jobs, and the Board's Table view. The
 * prototype's filter chips sit above it (All, Needs you, Express, Regular,
 * Big orders when there are any, Cash on counter, Done), each with its count
 * over every job. Rows come newest update first; every header still sorts.
 * A row opens its ticket in the drawer; the title is also a real link to the
 * job page, for the keyboard and for a new tab.
 *
 * Staff and Managers never see what a job pays: the You earn column is left
 * out for them (the API strips it from their orders too).
 */
export function JobsTable({
  rows,
  now,
  loading,
  initialFilter,
  toolbar,
  onOpen,
  filter: controlledFilter,
  onFilterChange,
  searchable = true,
}: {
  rows: Order[];
  now: Date;
  loading: boolean;
  initialFilter?: string;
  toolbar?: ReactNode;
  /** Opens a row in the ticket drawer; without it, a row goes to the job page. */
  onOpen?: (orderId: string) => void;
  /** The chosen chip, when the page keeps it (in the address). */
  filter?: JobFilterId;
  onFilterChange?: (filter: JobFilterId) => void;
  /**
   * The table's own search box. The Board's Table view leaves it out: the
   * Board's "Find a job" already narrows the rows it passes in.
   */
  searchable?: boolean;
}) {
  const router = useRouter();
  const { staff: shopStaff } = useShopAccess();
  // The caption names the order only while no header sort replaces it.
  const [headerSort, setHeaderSort] = useState<string | null>(null);
  const [ownFilter, setOwnFilter] = useState<JobFilterId>("all");
  const filter = controlledFilter ?? ownFilter;
  const chooseFilter = (next: JobFilterId) => {
    if (onFilterChange) onFilterChange(next);
    else setOwnFilter(next);
  };

  const counts = useMemo(() => jobFilterCounts(rows, now), [rows, now]);
  const chips = visibleJobFilters(counts, filter);
  const chosen = chips.find((chip) => chip.id === filter);
  const shown = useMemo(
    () =>
      filterJobs(rows, filter, now).sort(
        (a, b) => activitySortValue(b) - activitySortValue(a),
      ),
    [rows, filter, now],
  );

  const open = useCallback(
    (job: Order) => (event: MouseEvent<HTMLAnchorElement>) => {
      if (!onOpen) return;
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      onOpen(job.id);
    },
    [onOpen],
  );

  const columns = useMemo<DataTableColumn<Order>[]>(() => {
    const all: DataTableColumn<Order>[] = [
      {
        id: "ticket",
        header: "Ticket",
        primary: true,
        alwaysVisible: true,
        // Table cells default to one line; a ticket's name and specs wrap.
        className: "min-w-44 whitespace-normal",
        sortValue: (job) => ticketName(job),
        filterValue: (job) => {
          const payment = paymentOf(job);
          return [
            ticketTitle(job),
            ticketSubline(job),
            job.id,
            orderTypeLabel(orderTypeOf(job)),
            payment ? paymentLabel(payment, "long") : "",
          ].join(" ");
        },
        cell: (job) => (
          <div className="min-w-0">
            <Link
              href={jobHref(job.id)}
              onClick={open(job)}
              className="text-body text-text-primary m-0 block no-underline hover:underline"
              style={{ fontFamily: "var(--font-bold)" }}
            >
              {ticketTitle(job)}
            </Link>
            <p className="text-caption text-text-muted m-0 mt-0.5">{ticketSubline(job)}</p>
            <TestOrderChip order={job} />
          </div>
        ),
      },
      {
        id: "order",
        header: "Order",
        sortValue: (job) => orderTypeLabel(orderTypeOf(job)),
        cell: (job) => <OrderTypeLabel type={orderTypeOf(job)} />,
      },
      {
        id: "paid-by",
        header: "Paid by",
        sortValue: (job) => {
          const payment = paymentOf(job);
          return payment ? paymentLabel(payment, "long") : "";
        },
        cell: (job) => {
          const payment = paymentOf(job);
          return payment ? (
            <PaymentLabel payment={payment} />
          ) : (
            <span className="text-text-muted text-caption">Not known yet</span>
          );
        },
      },
      {
        id: "lane",
        header: "Lane",
        sortValue: (job) => jobLane(job, now).rank,
        cell: (job) => <LaneCell job={job} now={now} />,
      },
      {
        id: "ready-by",
        header: "Ready by",
        sortValue: (job) => job.readyBy || job.deadline || "",
        cell: (job) => (
          <span className="text-body text-text-primary whitespace-nowrap">
            {readyByOf(job, now)}
          </span>
        ),
      },
      {
        id: "earnings",
        header: "You earn",
        sortValue: (job) => ticketEarningsMinor(job) ?? -1,
        className: "text-right",
        cell: (job) => {
          const earnings = ticketEarningsMinor(job);
          return earnings != null ? (
            <span className="gg-shop-num text-body text-text-primary whitespace-nowrap">
              {formatPhp(earnings)}
            </span>
          ) : (
            <span className="text-caption text-text-muted">Set on accept</span>
          );
        },
      },
      {
        id: "next",
        header: "Next step",
        className: "min-w-36 whitespace-normal",
        sortValue: (job) => jobNextStep(job, now),
        filterValue: (job) => jobNextStep(job, now),
        cell: (job) => {
          const yourMove = needsSupplierAction(job, now);
          return (
            <span className="flex flex-col items-start">
              {/* A New offer's step is its clock, as the prototype words it. */}
              <span
                className={cn("text-body", yourMove ? "text-text-primary" : "text-text-secondary")}
              >
                {job.state === "supplier_assigned" && yourMove ? (
                  <RowAnswerClock order={job} fallback={jobNextStep(job, now)} />
                ) : (
                  jobNextStep(job, now)
                )}
              </span>
            </span>
          );
        },
      },
    ];
    return all.filter((column) => !(shopStaff && column.id === "earnings"));
  }, [now, shopStaff, open]);

  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* One scrolling row on a phone, so the first job stays in view. */}
        <div
          role="group"
          aria-label="Show jobs"
          className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-2 overflow-x-auto px-3 pb-1 md:mx-0 md:w-auto md:flex-wrap md:overflow-visible md:p-0"
        >
          {chips.map((chip) => {
            const on = chip.id === filter;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={on}
                onClick={() => chooseFilter(chip.id)}
                className={cn(
                  "rounded-pill relative inline-flex min-h-11 shrink-0 items-center gap-1.5 border px-4 text-sm transition-colors",
                  on
                    ? "bg-primary text-primary-foreground border-transparent"
                    : "bg-surface text-text-primary border-outline hover:bg-surface-variant",
                )}
                style={{ fontFamily: "var(--font-medium)" }}
                data-testid={`job-filter-${chip.id}`}
              >
                {chip.label}
                <span className="gg-shop-num" aria-hidden>
                  {counts[chip.id]}
                </span>
                <span className="sr-only">, {counts[chip.id]} jobs</span>
              </button>
            );
          })}
        </div>
        {headerSort ? null : (
          <p className="text-caption text-text-muted m-0 md:ml-auto">Newest update first</p>
        )}
      </div>

      <DataTable
        columns={columns}
        data={shown}
        loading={loading}
        getRowId={(job) => job.id}
        caption="Assigned jobs"
        filterPlaceholder={searchable ? "Search jobs, sizes, materials…" : undefined}
        itemLabel="jobs"
        pageSize={15}
        initialFilter={initialFilter}
        toolbar={toolbar}
        empty={
          rows.length > 0 && filter !== "all" ? (
            <div className="border-outline rounded-card flex flex-col items-center gap-2 border p-6 text-center">
              <p className="text-body text-text-primary m-0">
                No jobs under {chosen?.label ?? "this filter"} right now.
              </p>
              <Button variant="ghost" onClick={() => chooseFilter("all")}>
                Show all jobs
              </Button>
            </div>
          ) : undefined
        }
        renderMobileCard={(job) => (
          <JobCard job={job} now={now} showMoney={!shopStaff} onOpen={open(job)} />
        )}
        onRowClick={(job) => {
          if (onOpen) onOpen(job.id);
          else router.push(jobHref(job.id));
        }}
        onSortChange={setHeaderSort}
      />
    </div>
  );
}
