"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderOpen, Zap } from "lucide-react";

import { ActionLabel } from "@/app/supplier/_components/express/ExpressJobCard";
import { useExpressJobActions } from "@/app/supplier/_components/express/useExpressJobActions";
import { firstHeadline } from "@/app/supplier/_lib/today";
import { AnswerClock } from "@/components/shop/AnswerClock";
import { OrderLabels } from "@/components/shop/OrderLabels";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { Order } from "@/lib/api/types";
import { COUNTER_CODE_VERB, EXPRESS_READY_VERB } from "@/lib/express-shop";
import { formatPhp } from "@/lib/format";
import type { BoardTicket } from "@/lib/shop-board";
import { ticketEarningsMinor, ticketQuantity, ticketWhen } from "@/lib/shop-board-ticket";
import { cn } from "@/lib/utils";

/**
 * The one ink button on the yellow card. The card is the page's yellow; its
 * buttons are ink on yellow in both themes, as the prototype draws them.
 */
export const INK = "rounded-pill border-transparent bg-action-yellow-on text-action-yellow hover:opacity-90";

/** A quiet text step on the yellow card, still a 44px target. */
export const LINK =
  "text-action-yellow-on text-body inline-flex min-h-11 cursor-pointer items-center underline underline-offset-2 disabled:opacity-50";

/** "25 pages, ready Today, 2:00 PM. You get ₱75.00." Money for the Owner only. */
export function firstSubline(ticket: BoardTicket, showMoney: boolean, now: Date = new Date()): string {
  const quantity = ticketQuantity(ticket.order);
  const when = ticket.order.readyBy ? ticketWhen(ticket.order.readyBy, now) : null;
  const earn = showMoney ? ticketEarningsMinor(ticket.order) : null;
  const parts = [
    [quantity ? `${quantity.count} ${quantity.unit}` : null, when ? `ready ${when.replace(/^Today/, "today").replace(/^Tomorrow/, "tomorrow")}` : null]
      .filter(Boolean)
      .join(", "),
    earn != null && earn > 0 ? `You get ${formatPhp(earn)}` : null,
  ].filter(Boolean);
  return parts.length ? `${parts.join(". ")}.` : "";
}

function Chip() {
  return (
    <span
      className="bg-action-yellow-on text-action-yellow inline-flex w-fit items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-[12px] leading-5"
      style={{ fontFamily: "var(--font-bold)" }}
    >
      <Zap className="size-3.5" strokeWidth={2.5} aria-hidden />
      Do this first
    </span>
  );
}

/**
 * An Express job as the first thing to do: the same steps as its card on the
 * job page (`useExpressJobActions`): Accept (A), It's ready (R), the client's
 * code, Can't do it, and the note tick, plus See the job for everything else.
 */
function ExpressFirst({
  ticket,
  showMoney,
  shortcuts,
  onOpen,
  onChanged,
  onHandedOver,
}: {
  ticket: BoardTicket;
  showMoney: boolean;
  shortcuts: boolean;
  onOpen: (orderId: string) => void;
  onChanged: (id: string, order: Order | null) => void;
  onHandedOver: (order: Order) => void;
}) {
  const router = useRouter();
  const order = ticket.order;
  const actions = useExpressJobActions({
    order,
    shortcuts,
    onChanged: (next) => onChanged(order.id, next),
    onHandedOver,
  });
  const { stage, now, busy, expired } = actions;
  const jobHref = `/supplier/jobs/${encodeURIComponent(order.id)}`;

  return (
    <FirstCard
      ticket={ticket}
      showMoney={showMoney}
      now={now}
      clock={stage === "offer" ? <AnswerClock order={order} now={now} surface="yellow" /> : null}
      links={
        <span className="inline-flex flex-wrap items-center justify-end gap-x-4">
          <button type="button" className={LINK} onClick={() => onOpen(order.id)}>
            See the job
          </button>
          {stage === "offer" ? (
            <button
              type="button"
              className={LINK}
              disabled={busy !== null}
              onClick={actions.openDecline}
            >
              Can&rsquo;t do it
            </button>
          ) : null}
        </span>
      }
      extra={
        <>
          {stage === "offer" && actions.notes.length ? (
            <p className="text-body m-0 max-w-prose">
              <span className="opacity-75">Client&rsquo;s note: </span>
              &ldquo;{actions.notes.join(" / ")}&rdquo;
            </p>
          ) : null}
          {stage === "offer" && actions.needsTick ? (
            <label className="flex min-h-11 items-center gap-3">
              <Checkbox
                checked={actions.noteRead}
                onCheckedChange={(checked) => actions.setNoteRead(Boolean(checked))}
              />
              <span className="text-body">I&rsquo;ve read the client&rsquo;s note</span>
            </label>
          ) : null}
          {actions.tickMissing && !actions.noteRead ? (
            <p className="text-body m-0" role="alert" style={{ fontFamily: "var(--font-bold)" }}>
              Tick that you read the client&rsquo;s note, then accept.
            </p>
          ) : null}
          {actions.error ? (
            <p className="text-body m-0" role="alert" style={{ fontFamily: "var(--font-bold)" }}>
              {actions.error}{" "}
              {actions.needsStep ? (
                <Link href={jobHref} className="underline">
                  Open the job
                </Link>
              ) : null}
            </p>
          ) : null}
          {expired ? (
            <p className="text-body m-0" role="status">
              {order.expressOrder?.fromKnock
                ? "Time to accept ran out. The client can try another shop."
                : "Time to accept ran out. GRIDGO is sending it to the next shop."}
            </p>
          ) : null}
        </>
      }
      actions={
        <>
          {stage === "offer" ? (
            <Button
              variant="default"
              className={cn(INK, "h-14 min-w-32 px-5")}
              disabled={busy !== null || expired}
              aria-keyshortcuts={shortcuts ? "A" : undefined}
              onClick={() => void actions.accept()}
            >
              {busy === "accept" ? "Accepting…" : <ActionLabel verb="Accept" local="Dawata" shortcut={shortcuts ? "A" : undefined} />}
            </Button>
          ) : null}
          {stage === "working" ? (
            <>
              <Button
                variant="outline"
                className="h-14 border-action-yellow-on/40 bg-transparent px-4 text-action-yellow-on hover:bg-action-yellow-on/10"
                onClick={() => router.push(`${jobHref}/files`)}
              >
                <FolderOpen data-icon="inline-start" aria-hidden />
                Open files
              </Button>
              <Button
                variant="default"
                className={cn(INK, "h-14 min-w-32 px-5")}
                disabled={busy !== null}
                aria-keyshortcuts={shortcuts ? "R" : undefined}
                onClick={() => void actions.ready()}
              >
                {busy === "ready" ? "Marking ready…" : <ActionLabel verb={EXPRESS_READY_VERB} local="Andam na" shortcut={shortcuts ? "R" : undefined} />}
              </Button>
            </>
          ) : null}
          {stage === "counter" ? (
            <Button variant="default" className={cn(INK, "h-14 min-w-32 px-5")} onClick={actions.openCode}>
              <ActionLabel verb={COUNTER_CODE_VERB} local="Ihatag" />
            </Button>
          ) : null}
          {actions.dialogs}
        </>
      }
    />
  );
}

function FirstCard({
  ticket,
  showMoney,
  now,
  ...props
}: {
  ticket: BoardTicket;
  showMoney: boolean;
  now: Date;
  clock: ReactNode;
  links?: ReactNode;
  extra?: ReactNode;
  actions: ReactNode;
}) {
  return <FirstOfferCard
    orderId={ticket.order.id}
    headline={firstHeadline(ticket, now)}
    sub={firstSubline(ticket, showMoney, now)}
    labels={<OrderLabels order={ticket.order} />}
    {...props}
  />;
}

export function FirstOfferCard({
  orderId,
  headline,
  sub,
  labels,
  clock,
  links,
  extra,
  actions,
}: {
  orderId?: string;
  headline: string;
  sub: string;
  labels?: ReactNode;
  clock: ReactNode;
  /** Secondary steps, under the main button. */
  links?: ReactNode;
  extra?: ReactNode;
  actions: ReactNode;
}) {
  return (
    <section
      aria-labelledby="do-first-heading"
      className="bg-action-yellow text-action-yellow-on flex flex-col gap-3 rounded-card p-4 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-5 lg:px-5 lg:py-3.5"
      data-testid="do-this-first"
      data-order-id={orderId}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-1 lg:basis-60">
        <Chip />
        <h2
          id="do-first-heading"
          className="m-0 text-[22px] leading-7 tracking-[-0.01em] lg:text-[20px] lg:leading-6"
          style={{ fontFamily: "var(--font-bold)" }}
        >
          {headline}
        </h2>
        {sub ? <p className="text-body m-0">{sub}</p> : null}
        {labels}
        {extra}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        {clock}
        <div className="flex flex-1 flex-col items-end lg:flex-none">
          <div className="flex flex-wrap items-center justify-end gap-3">{actions}</div>
          {links}
        </div>
      </div>
    </section>
  );
}

/**
 * Today's yellow card: the one ticket to do first (`doThisFirst`: Express
 * first, then the least time left). An Express job takes its step right here;
 * any other job opens in the ticket drawer, where every step of the job page
 * is. With nothing waiting, it says so.
 */
export function DoThisFirst({
  ticket,
  showMoney,
  shortcuts = true,
  now,
  onOpen,
  onChanged,
  onHandedOver,
}: {
  ticket: BoardTicket | null;
  /** The Owner only. */
  showMoney: boolean;
  /** A and R press this job; off while another panel (the ticket drawer) is open. */
  shortcuts?: boolean;
  now: Date;
  onOpen: (orderId: string) => void;
  onChanged: (id: string, order: Order | null) => void;
  onHandedOver: (order: Order) => void;
}) {
  if (!ticket) {
    return (
      <section
        aria-labelledby="do-first-heading"
        className="gg-card flex flex-col gap-1 p-4"
        data-testid="do-this-first-empty"
      >
        <h2 id="do-first-heading" className="text-h3 text-text-primary m-0">
          Do this first
        </h2>
        <p className="text-body text-text-secondary m-0">
          Nothing waiting on you right now. New jobs show here.
        </p>
      </section>
    );
  }

  if (ticket.express) {
    return (
      <ExpressFirst
        // A new job is a new card: nothing carries over from the last one.
        key={ticket.order.id}
        ticket={ticket}
        showMoney={showMoney}
        shortcuts={shortcuts}
        onOpen={onOpen}
        onChanged={onChanged}
        onHandedOver={onHandedOver}
      />
    );
  }

  return (
    <FirstCard
      ticket={ticket}
      showMoney={showMoney}
      now={now}
      clock={ticket.lane === "new" ? <AnswerClock order={ticket.order} surface="yellow" /> : null}
      actions={
        <Button
          variant="default"
          className={cn(INK, "h-12 px-6")}
          onClick={() => onOpen(ticket.order.id)}
        >
          See the job
        </Button>
      }
    />
  );
}
