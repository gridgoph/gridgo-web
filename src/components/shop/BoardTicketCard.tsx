"use client";

import type { MouseEvent } from "react";
import Link from "next/link";
import { Timer } from "lucide-react";

import { answerClockView } from "@/components/shop/AnswerClock";
import { OrderLabels } from "@/components/shop/OrderLabels";
import { TestOrderChip } from "@/components/orders/TestOrders";
import type { Order } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import { orderReference } from "@/lib/order-reference";
import type { BoardTicket } from "@/lib/shop-board";
import {
  keyInfoLine,
  ticketEarningsMinor,
  ticketName,
  ticketNextStep,
  ticketQuantity,
} from "@/lib/shop-board-ticket";
import { useAcceptClock } from "@/lib/use-accept-clock";
import { cn } from "@/lib/utils";

/** Keep a real job link for new tabs and screens without a drawer. */
export function ticketHref(orderId: string): string {
  return `/supplier/jobs/${encodeURIComponent(orderId)}`;
}

/**
 * The New ticket's time to answer, ticking on its own: seconds for Express,
 * minutes for a Regular job, and the answer-by time when the hour pauses
 * across closed hours. Read only from the API's `acceptBy` and `deadlineAt`.
 */
function TicketAnswerClock({ order }: { order: Order }) {
  const now = useAcceptClock(order);
  const view = answerClockView(order, now);
  if (!view) return null;

  let text: string;
  let alert = false;
  if (view.kind === "paused") {
    text = `Answer by ${view.answerBy} · paused while closed`;
  } else if (view.expired) {
    text = "Time's up";
    alert = true;
  } else if (view.kind === "express") {
    text = view.urgent
      ? `Hurry · accept in ${view.display}`
      : `Accept in ${view.display}`;
    alert = view.urgent;
  } else {
    text = `Answer in ${view.display} min`;
  }

  return (
    <p
      className={cn(
        "m-0 mt-1 flex items-center gap-1 text-xs",
        alert ? "text-error" : "text-text-secondary",
      )}
      data-testid="ticket-clock"
      data-clock-alert={alert ? "true" : undefined}
    >
      <Timer className="size-3.5 shrink-0" aria-hidden />
      <span className="gg-shop-num">{text}</span>
    </p>
  );
}

/**
 * One paper ticket on the Board: the "your move" tape and ink edge, the two
 * labels, the quantity and reference, the name, one key line, the next step,
 * what the job pays (the Owner only), and the counter pickup box.
 *
 * The whole ticket is a link to the job page. `onOpen` is the one hook for
 * the ticket drawer: when given, a plain click opens the drawer instead,
 * while a new-tab click still follows the link.
 */
export function BoardTicketCard({
  ticket,
  showMoney,
  now,
  onOpen,
}: {
  ticket: BoardTicket;
  /** The Owner only. Staff and Managers never see what a job pays. */
  showMoney: boolean;
  now: Date;
  onOpen?: (orderId: string) => void;
}) {
  const { order, keyInfo, yourMove } = ticket;
  const quantity = ticketQuantity(order);
  const reference = orderReference(order.id);
  const line = keyInfo.kind === "counter_code" ? null : keyInfoLine(keyInfo, now);
  const nextStep = ticketNextStep(ticket, now);
  const earnings = showMoney ? ticketEarningsMinor(order) : null;

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (!onOpen) return;
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onOpen(order.id);
  };

  return (
    <Link
      href={ticketHref(order.id)}
      prefetch={onOpen ? false : undefined}
      onClick={open}
      className={cn(
        "gg-shop-ticket text-text-primary relative block px-3 pt-2.5 pb-3 text-left no-underline",
        "transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0",
        yourMove && "gg-shop-ticket-move pl-4",
      )}
      data-testid="board-ticket"
      data-order-id={order.id}
      data-your-move={yourMove ? "true" : undefined}
    >
      {yourMove ? (
        <span
          className="text-canvas absolute -top-2.5 left-3 -rotate-[1.5deg] bg-[var(--shop-ticket-move)] px-2 py-0.5 text-[11px] leading-4"
          style={{ fontFamily: "var(--font-bold)" }}
          data-testid="your-move"
        >
          Your move
        </span>
      ) : null}

      <span className={cn("flex flex-wrap items-center gap-1", yourMove && "mt-1.5")}>
        <OrderLabels order={order} />
        <TestOrderChip order={order} />
      </span>

      <span className="mt-1.5 flex flex-wrap items-baseline gap-x-1">
        {quantity ? (
          <>
            <span className="gg-shop-num text-[22px] leading-7">{quantity.count}</span>
            <span className="text-text-muted text-xs">{quantity.unit}</span>
          </>
        ) : null}
        {reference ? (
          <span className="gg-shop-num text-text-muted ml-auto text-[11.5px]">
            {reference}
          </span>
        ) : null}
      </span>

      <hr className="-mx-3 my-2 border-0 border-t-[1.5px] border-dashed border-[var(--shop-ticket-rule)]" />

      <span
        className="block text-[14.5px] leading-snug"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {ticketName(order)}
      </span>

      {keyInfo.kind === "answer_clock" ? <TicketAnswerClock order={order} /> : null}
      {line ? <span className="text-text-muted mt-1 block text-xs">{line}</span> : null}
      {nextStep ? (
        <span className="mt-1 block text-xs" style={{ fontFamily: "var(--font-bold)" }}>
          Next: {nextStep}
        </span>
      ) : null}

      {earnings != null ? (
        <span className="gg-shop-num mt-1.5 block text-sm" data-testid="ticket-earnings">
          {formatPhp(earnings)}
        </span>
      ) : null}

      {keyInfo.kind === "counter_code" ? (
        <span
          className="mt-2 flex flex-col rounded-md border-[1.5px] border-dashed border-[var(--shop-ticket-rule)] px-2 py-1.5 text-[11.5px] leading-4"
          data-testid="ticket-pickup"
        >
          <span style={{ fontFamily: "var(--font-bold)" }}>Pickup at the counter</span>
          <span className="text-text-secondary">Type the code the client shows</span>
        </span>
      ) : null}
    </Link>
  );
}
