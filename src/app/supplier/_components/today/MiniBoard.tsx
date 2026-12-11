"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { Timer } from "lucide-react";

import { answerClockView } from "@/components/shop/AnswerClock";
import { ticketHref } from "@/components/shop/BoardTicketCard";
import { OrderLabels, OrderLabelsLegend } from "@/components/shop/OrderLabels";
import { TestOrderChip } from "@/components/orders/TestOrders";
import { Skeleton } from "@/components/ui/skeleton";
import type { BoardColumn, BoardTicket } from "@/lib/shop-board";
import { ticketName, ticketQuantity } from "@/lib/shop-board-ticket";
import { useAcceptClock } from "@/lib/use-accept-clock";
import { cn } from "@/lib/utils";

/** Done keeps every finished job; Today shows the latest few and links the rest. */
export const MINI_DONE_LIMIT = 6;

const TIME = new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit" });
const DAY = new Intl.DateTimeFormat("en-PH", { weekday: "short", day: "numeric", month: "short" });

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/** "3:00 PM" today, "Wed 21 Oct, 3:00 PM" any other day; null without a ready-by. */
export function miniReadyBy(iso: string | null | undefined, now: Date): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return sameDay(at, now) ? TIME.format(at) : `${DAY.format(at)}, ${TIME.format(at)}`;
}

/** The New ticket's clock, ticking on its own: "0:43" for Express, "52 min" for Regular. */
function MiniClock({ ticket }: { ticket: BoardTicket }) {
  const now = useAcceptClock(ticket.order);
  const view = answerClockView(ticket.order, now);
  if (!view) return null;
  let text: string;
  let alert = false;
  if (view.kind === "paused") {
    text = `By ${view.answerBy}`;
  } else if (view.expired) {
    text = "Time's up";
    alert = true;
  } else if (view.kind === "express") {
    text = view.urgent ? `Hurry ${view.display}` : view.display;
    alert = view.urgent;
  } else {
    text = `${view.display} min`;
  }
  return (
    <span
      className={cn("flex items-center gap-0.5", alert ? "text-error" : "text-text-secondary")}
      aria-label={view.ariaLabel}
      data-testid="mini-clock"
    >
      <Timer className="size-3 shrink-0" aria-hidden />
      <span className="gg-shop-num">{text}</span>
    </span>
  );
}

/** The short key line on the right of a mini ticket, beside the quantity. */
function MiniKeyInfo({ ticket, now }: { ticket: BoardTicket; now: Date }) {
  const info = ticket.keyInfo;
  switch (info.kind) {
    case "answer_clock":
      return <MiniClock ticket={ticket} />;
    case "ready_by": {
      const when = miniReadyBy(info.readyBy, now);
      return when ? <span className="gg-shop-num text-text-secondary">{when}</span> : null;
    }
    case "counter_code":
      return <span className="text-text-secondary">Client&rsquo;s code</span>;
    case "waiting":
    case "done":
      return <span className="text-text-muted">{info.text}</span>;
    case "none":
      return null;
  }
}

/**
 * One small ticket: both labels (short form, read aloud in full), the name,
 * the quantity and one key fact. An ink edge and the words "Your move" mark
 * the shop's turn; colour is never the only sign. A plain click opens the
 * ticket drawer; a new-tab click follows the job page link.
 */
function MiniTicket({
  ticket,
  now,
  onOpen,
}: {
  ticket: BoardTicket;
  now: Date;
  onOpen: (orderId: string) => void;
}) {
  const { order, yourMove } = ticket;
  const quantity = ticketQuantity(order);
  const name = ticketName(order);

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(order.id);
  };

  return (
    <Link
      href={ticketHref(order.id)}
      onClick={open}
      aria-label={`${name}${yourMove ? ", your move" : ""}`}
      className={cn(
        "gg-shop-ticket text-text-primary relative flex min-h-11 flex-col gap-1 px-2 py-2 text-left no-underline",
        "hover:bg-overlay-hover",
        yourMove && "border-l-[3px] border-l-[var(--shop-ticket-move)] pt-3 pl-1.5",
      )}
      data-testid="mini-ticket"
      data-order-id={order.id}
      data-your-move={yourMove ? "true" : undefined}
    >
      {yourMove ? (
        // The Board's "Your move" flag (BoardTicketCard), smaller.
        <span
          className="text-canvas absolute -top-2 left-2 -rotate-[1.5deg] bg-[var(--shop-ticket-move)] px-1.5 text-[10.5px] leading-4"
          style={{ fontFamily: "var(--font-bold)" }}
          aria-hidden
          data-testid="mini-your-move"
        >
          Your move
        </span>
      ) : null}
      <span className="flex flex-wrap items-center gap-1">
        <OrderLabels order={order} form="short" className="gap-1" />
        <TestOrderChip order={order} />
      </span>
      <span className="line-clamp-2 text-[13px] leading-snug" style={{ fontFamily: "var(--font-bold)" }}>
        {name}
      </span>
      <span className="flex flex-wrap items-baseline justify-between gap-x-2 text-[11.5px] leading-4">
        {quantity ? (
          <span className="text-text-muted">
            <span className="gg-shop-num text-text-secondary">{quantity.count}</span> {quantity.unit}
          </span>
        ) : null}
        <MiniKeyInfo ticket={ticket} now={now} />
      </span>
    </Link>
  );
}

function MiniLane({
  column,
  now,
  loading,
  onOpen,
}: {
  column: BoardColumn;
  now: Date;
  loading: boolean;
  onOpen: (orderId: string) => void;
}) {
  const headingId = `today-lane-${column.id}`;
  const capped = column.id === "done" && column.tickets.length > MINI_DONE_LIMIT;
  const tickets = capped ? column.tickets.slice(0, MINI_DONE_LIMIT) : column.tickets;
  const hidden = column.tickets.length - tickets.length;
  return (
    <section
      aria-labelledby={headingId}
      className="bg-surface-variant flex min-h-0 snap-start flex-col rounded-field p-2 [--shop-ticket-bg:var(--color-surface-high)]"
      data-testid={`today-lane-${column.id}`}
    >
      <div className="flex items-start gap-1.5 px-0.5 pb-1.5">
        <h3
          id={headingId}
          className="text-text-primary m-0 text-[14px] leading-5"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {column.name}
        </h3>
        <span
          className="gg-shop-num ml-auto rounded-md bg-[var(--shop-lane-count-bg)] px-1.5 text-[11px] leading-5 text-[var(--shop-lane-count-fg)]"
          aria-label={`${column.tickets.length} ${column.tickets.length === 1 ? "ticket" : "tickets"}`}
        >
          {loading ? "–" : column.tickets.length}
        </span>
      </div>
      <ul
        className="relative m-0 flex max-h-[22rem] min-h-0 flex-1 list-none flex-col gap-3 overflow-y-auto px-0.5 pt-2.5 pb-0.5 lg:max-h-none"
        aria-label={`${column.name} tickets`}
      >
        {loading ? (
          <li>
            <Skeleton className="h-20 w-full rounded-sm" />
          </li>
        ) : tickets.length === 0 ? (
          <li className="text-text-muted px-0.5 text-xs">Nothing here</li>
        ) : (
          tickets.map((ticket) => (
            <li key={ticket.order.id}>
              <MiniTicket ticket={ticket} now={now} onOpen={onOpen} />
            </li>
          ))
        )}
        {hidden > 0 ? (
          <li className="px-0.5 text-xs">
            <Link href="/supplier/board" className="text-text-primary underline underline-offset-2">
              {hidden} more on the Board
            </Link>
          </li>
        ) : null}
      </ul>
    </section>
  );
}

/**
 * Today's small board: the Board's five lanes (New, Printing, GRIDGO checks,
 * Ready, Done) with small tickets, the label key and the way to the full
 * Board. The lanes come from `boardColumns`, the same as the Board's. At a
 * desktop width each lane scrolls on its own so the page never does; below
 * it the lanes wrap and the page scrolls.
 */
export function MiniBoard({
  columns,
  now,
  loading = false,
  onOpen,
  className,
}: {
  columns: readonly BoardColumn[];
  now: Date;
  loading?: boolean;
  onOpen: (orderId: string) => void;
  className?: string;
}) {
  return (
    <section
      aria-labelledby="today-board-heading"
      className={cn("gg-card @container flex min-h-0 flex-col gap-2 p-3", className)}
      data-testid="today-board"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 id="today-board-heading" className="text-h3 text-text-primary m-0">
          Your board
        </h2>
        <OrderLabelsLegend form="short" className="hidden @[40rem]:ml-auto @[40rem]:flex" />
        <Link
          href="/supplier/board"
          className="text-body text-text-primary ml-auto flex min-h-11 items-center underline underline-offset-2 @[40rem]:ml-0"
          style={{ fontFamily: "var(--font-medium)" }}
        >
          Full board
        </Link>
      </div>
      {/*
        Below 1024 px the lanes wrap and the page scrolls. From 1024 px they
        stay in one row that fills the height; where the column is too narrow
        for five (1024–1279 px with the rail open) each lane keeps its width
        and the row scrolls sideways, as the Board does.
      */}
      <div
        className={cn(
          "grid min-h-0 flex-1 grid-cols-2 gap-2 md:grid-cols-3",
          "lg:snap-x lg:snap-mandatory lg:auto-cols-[minmax(7.5rem,1fr)] lg:grid-flow-col lg:grid-cols-none lg:overflow-x-auto",
        )}
        data-testid="today-lanes"
      >
        {columns.map((column) => (
          <MiniLane key={column.id} column={column} now={now} loading={loading} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
