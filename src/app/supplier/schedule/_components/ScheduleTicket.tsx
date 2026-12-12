"use client";

import type { MouseEvent } from "react";
import Link from "next/link";

import { ticketHref } from "@/components/shop/BoardTicketCard";
import { OrderLabels } from "@/components/shop/OrderLabels";
import { TestOrderChip } from "@/components/orders/TestOrders";
import type { ScheduleEntry } from "@/app/supplier/_lib/schedule";
import { scheduleDateIso } from "@/app/supplier/_lib/schedule";
import { ticketName } from "@/lib/shop-board-ticket";
import { cn } from "@/lib/utils";

const TIME = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  hour: "numeric",
  minute: "2-digit",
});
const DATE_TIME = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * One small ticket on a Schedule day (the prototype's `.mt`): both labels in
 * their short form, what to make, and when it must be ready. `withDate` adds
 * the day, for a ticket listed outside its day's column. A plain click opens
 * the ticket drawer; a new-tab click follows the job page link.
 */
export function ScheduleTicket({
  entry,
  onOpen,
  withDate = false,
}: {
  entry: ScheduleEntry;
  onOpen: (orderId: string) => void;
  withDate?: boolean;
}) {
  const { job } = entry;
  const name = ticketName(job);
  const iso = scheduleDateIso(job);
  const when = iso ? (withDate ? DATE_TIME : TIME).format(new Date(iso)) : null;

  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onOpen(job.id);
  };

  return (
    <Link
      href={ticketHref(job.id)}
      onClick={open}
      aria-label={`${name}${when ? `, ready by ${when}` : ", ready-by not recorded"}`}
      className={cn(
        "gg-shop-ticket text-text-primary flex min-h-11 flex-col gap-1 px-2 py-2 text-left no-underline",
        "hover:bg-overlay-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground",
      )}
      data-testid="schedule-ticket"
    >
      <span className="flex flex-wrap items-center gap-1">
        <OrderLabels order={job} form="short" />
        <TestOrderChip order={job} />
      </span>
      <span
        className="text-[0.8125rem] leading-snug break-words"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {name}
      </span>
      <span className="text-caption text-text-muted">
        {when ?? "Ready-by not recorded"}
      </span>
    </Link>
  );
}
