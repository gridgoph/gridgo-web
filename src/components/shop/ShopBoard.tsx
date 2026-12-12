"use client";

import { memo, useEffect, useRef } from "react";
import Link from "next/link";

import { BoardTicketCard } from "@/components/shop/BoardTicketCard";
import { OrderLabelsLegend } from "@/components/shop/OrderLabels";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import type { BoardColumn, BoardLaneId } from "@/lib/shop-board";
import { DONE_LANE_LIMIT, type BoardSummary } from "@/lib/shop-board-ticket";
import { cn } from "@/lib/utils";

/** Below this width the lanes scroll sideways, one about a screen wide. */
const PHONE_QUERY = "(max-width: 767px)";

/**
 * The lane a phone's Board opens on: the first that has tickets, so the first
 * screen is work rather than "Nothing here". Null when the first lane already
 * has tickets, or no lane has any (the Board then opens on New, as on a PC).
 */
export function phoneStartLane(columns: readonly BoardColumn[]): BoardLaneId | null {
  if (columns.length === 0 || columns[0].tickets.length > 0) return null;
  return columns.find((column) => column.tickets.length > 0)?.id ?? null;
}

/** Lanes where the shop itself moves the ticket on carry a small ring. */
const SHOP_LANES: ReadonlySet<BoardLaneId> = new Set(["new", "printing", "ready"]);

function SummaryPill({ count, label }: { count: number; label: string }) {
  return (
    <span
      className="border-outline bg-surface flex items-baseline gap-1.5 rounded-xl border px-3 py-1.5 text-[13px]"
      style={{ fontFamily: "var(--font-medium)" }}
    >
      <span className="gg-shop-num text-[17px] leading-6">{count}</span>
      {label}
    </span>
  );
}

function Lane({
  column,
  first,
  showMoney,
  now,
  loading,
  searching,
  onOpenTicket,
}: {
  column: BoardColumn;
  first: boolean;
  showMoney: boolean;
  now: Date;
  loading: boolean;
  searching: boolean;
  onOpenTicket?: (orderId: string) => void;
}) {
  const headingId = `board-lane-${column.id}`;
  const capped = column.id === "done" && column.tickets.length > DONE_LANE_LIMIT;
  const tickets = capped ? column.tickets.slice(0, DONE_LANE_LIMIT) : column.tickets;
  const hidden = column.tickets.length - tickets.length;

  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "flex min-h-0 snap-start flex-col px-2.5",
        !first && "border-l-[1.5px] border-dashed border-[var(--shop-lane-border)]",
      )}
      data-testid={`board-lane-${column.id}`}
      data-lane={column.id}
    >
      <div className="flex items-center gap-1.5">
        {SHOP_LANES.has(column.id) ? (
          <span
            className="border-text-primary size-2.5 shrink-0 rounded-full border-2"
            aria-hidden
          />
        ) : null}
        <h2
          id={headingId}
          className="text-text-primary m-0 text-[17px] leading-6"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {column.name}
        </h2>
        <span
          className="gg-shop-num ml-auto rounded-md bg-[var(--shop-lane-count-bg)] px-1.5 text-xs leading-5 text-[var(--shop-lane-count-fg)]"
          aria-label={`${column.tickets.length} ${column.tickets.length === 1 ? "ticket" : "tickets"}`}
        >
          {loading ? "–" : column.tickets.length}
        </span>
      </div>
      <p
        className="text-text-muted m-0 text-xs"
        style={{ fontFamily: "var(--font-medium)" }}
      >
        {column.sub}
      </p>

      {/* Each lane scrolls on its own with the shared quiet thumb; a lane that
          overflows makes room for it, so the thumb never sits on a ticket. */}
      <ScrollArea className="min-h-0 flex-1">
        <ul
          className="m-0 flex list-none flex-col gap-4 px-0.5 pt-4 pb-2 in-data-has-overflow-y:pr-3"
          aria-label={`${column.name} tickets`}
        >
          {loading ? (
            [0, 1].map((key) => (
              <li key={key}>
                <Skeleton className="h-36 w-full rounded-sm" />
              </li>
            ))
          ) : tickets.length === 0 ? (
            <li className="text-text-muted text-xs">
              {searching ? "No match" : "Nothing here"}
            </li>
          ) : (
            tickets.map((ticket) => (
              <li key={ticket.order.id}>
                <BoardTicketCard
                  ticket={ticket}
                  showMoney={showMoney}
                  now={now}
                  onOpen={onOpenTicket}
                />
              </li>
            ))
          )}
          {hidden > 0 ? (
            <li className="text-xs">
              <Link
                href="/supplier/jobs"
                className="text-text-primary underline underline-offset-2"
              >
                {hidden} more in All jobs
              </Link>
            </li>
          ) : null}
        </ul>
      </ScrollArea>
    </section>
  );
}

/**
 * The shop's Board: three counts and the label key over five lanes of paper
 * tickets (New, Printing, GRIDGO checks, Ready, Done). Each lane scrolls on
 * its own; across a narrow screen the lanes scroll sideways and snap.
 *
 * The caller sizes the board (its height decides how far lanes scroll),
 * sorts the jobs into `columns` (`boardColumns`) and filters them for a
 * search; the counts in `summary` are over every ticket.
 */
export const ShopBoard = memo(function ShopBoard({
  columns,
  summary,
  showMoney,
  now,
  loading = false,
  searching = false,
  onOpenTicket,
  className,
}: {
  columns: readonly BoardColumn[];
  summary: BoardSummary;
  /** The Owner only. */
  showMoney: boolean;
  now: Date;
  loading?: boolean;
  /** A search is narrowing the tickets: an empty lane says "No match". */
  searching?: boolean;
  /** The ticket drawer's opener; without it a ticket opens the job page. */
  onOpenTicket?: (orderId: string) => void;
  className?: string;
}) {
  // A phone opens on the first lane with tickets, once per visit: never
  // after the shop has scrolled, and never again on a live refresh.
  const lanes = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const start = loading ? null : phoneStartLane(columns);
  const anyTicket = columns.some((column) => column.tickets.length > 0);
  useEffect(() => {
    // An empty board (none yet, or the first read failed) waits for tickets.
    if (loading || placed.current || !anyTicket) return;
    placed.current = true;
    const scroller = lanes.current;
    if (!start || !scroller || scroller.scrollLeft > 0) return;
    if (typeof window.matchMedia !== "function" || !window.matchMedia(PHONE_QUERY).matches) return;
    const lane = scroller.querySelector<HTMLElement>(`[data-lane="${start}"]`);
    // The grid inside the viewport is the lanes' offset parent (relative) and
    // starts at the viewport's left edge, so offsetLeft is the scroll position.
    if (lane) scroller.scrollLeft = lane.offsetLeft;
  }, [loading, start, anyTicket]);

  return (
    <div
      className={cn("gg-shop-board flex min-h-0 flex-col gap-2 p-3", className)}
      data-testid="shop-board"
    >
      <div className="flex flex-wrap items-center gap-2">
        <SummaryPill count={summary.needYou} label="need you" />
        <SummaryPill count={summary.dueToday} label="due today" />
        <SummaryPill count={summary.onTheBoard} label="on the board" />
        <OrderLabelsLegend className="w-full lg:ml-auto lg:w-auto" />
      </div>

      <ScrollArea
        className="min-h-0 flex-1"
        scrollbars="horizontal"
        viewportRef={lanes}
        viewportClassName="snap-x snap-mandatory"
      >
        <div
          className={cn(
            "relative grid h-full pt-2",
            "[grid-template-columns:repeat(5,minmax(16rem,1fr))] md:[grid-template-columns:repeat(5,minmax(11.875rem,1fr))]",
          )}
        >
          {columns.map((column, index) => (
            <Lane
              key={column.id}
              column={column}
              first={index === 0}
              showMoney={showMoney}
              now={now}
              loading={loading}
              searching={searching}
              onOpenTicket={onOpenTicket}
            />
          ))}
        </div>
      </ScrollArea>
    </div>
  );
});
