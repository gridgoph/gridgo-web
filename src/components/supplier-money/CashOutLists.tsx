"use client";

import Link from "next/link";
import { useState, type MouseEvent, type ReactNode } from "react";

import { OrderTypeLabel, PaymentLabel } from "@/components/shop/OrderLabels";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/format";
import {
  CASH_OUT_STATUS_WORDS,
  counterCashLine,
  counterFeeLine,
  qrCashOutEmpty,
  qrCashOutLine,
  qrCashOutTitle,
  type CashOutStatus,
  type CounterCashRow,
  type QrCashOutRow,
} from "@/lib/money-page";
import { ticketName } from "@/lib/shop-board-ticket";
import type { ShopMoneyEntry, ShopMoneySchedule } from "@/lib/supplier-money";

/** First screenful of each list; "Show all" opens the rest. */
const SHOWN = 6;

/**
 * The two cash-out lists side by side (the prototype's "QR orders: daily
 * cash-out" and "Cash on counter", the QR title following GRIDGO's rhythm): what each job pays and whether it is in
 * the next cash-out, and for counter cash what to collect, as GRIDGO says it.
 * A row opens the job in the ticket drawer; Ctrl/⌘-click opens the full page.
 */
export function CashOutLists({
  qr,
  cash,
  schedule,
  counterCashEnabled,
  history = [],
  onOpenJob,
}: {
  qr: QrCashOutRow[];
  cash: CounterCashRow[];
  schedule: ShopMoneySchedule | null;
  /** The Owner's money history: says whether GRIDGO waived a job's counter fee. */
  history?: readonly ShopMoneyEntry[];
  /** From the Owner's money read; null when GRIDGO did not say. */
  counterCashEnabled: boolean | null;
  onOpenJob: (orderId: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
      <MoneyListCard
        testId="qr-cash-out"
        title={qrCashOutTitle(schedule)}
        lead={qrCashOutLine(schedule)}
        empty={qrCashOutEmpty(schedule)}
        rows={qr.map((row) => (
          <JobRow
            key={row.order.id}
            orderId={row.order.id}
            labels={
              <>
                <OrderTypeLabel type={row.type} />
                <PaymentLabel payment={row.payment} form="short" />
              </>
            }
            name={ticketName(row.order)}
            figure={row.amountMinor != null ? formatPhp(row.amountMinor) : "Not shown"}
            under={<CashOutTag status={row.status} />}
            onOpenJob={onOpenJob}
          />
        ))}
      />
      <MoneyListCard
        testId="counter-cash"
        title="Cash on counter"
        lead={counterCashLine(schedule)}
        empty={
          counterCashEnabled === false
            ? "Cash on counter is off for your shop. GRIDGO turns it on for verified shops."
            : "No cash-on-counter jobs yet."
        }
        rows={cash.map((row) => (
          <JobRow
            key={row.order.id}
            orderId={row.order.id}
            labels={
              <>
                <OrderTypeLabel type={row.type} />
                <PaymentLabel payment="cash" form="short" />
              </>
            }
            name={ticketName(row.order)}
            figure={
              row.status === "collected"
                ? "Collected"
                : row.collectMinor != null
                  ? `Collect ${formatPhp(row.collectMinor)}`
                  : "Collect at hand-over"
            }
            under={
              row.status === "collect_at_handover" ? (
                <span className="text-caption text-text-muted">
                  GRIDGO shows the amount when the client is on the way
                </span>
              ) : row.status === "collected" ? (
                <span className="text-caption text-text-muted">
                  {counterFeeLine(row.order.id, history, schedule)}
                </span>
              ) : null
            }
            onOpenJob={onOpenJob}
          />
        ))}
      />
    </div>
  );
}

function MoneyListCard({
  testId,
  title,
  lead,
  empty,
  rows,
}: {
  testId: string;
  title: string;
  lead: string;
  empty: string;
  rows: ReactNode[];
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, SHOWN);
  return (
    <section
      className="gg-card flex min-w-0 flex-col gap-2"
      aria-labelledby={`${testId}-title`}
      data-testid={testId}
    >
      <h2
        id={`${testId}-title`}
        className="text-body-lg text-text-primary m-0"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {title}
      </h2>
      <p className="text-caption text-text-muted m-0 max-w-prose">{lead}</p>
      {rows.length ? (
        <ul className="m-0 flex list-none flex-col p-0">{shown}</ul>
      ) : (
        <p className="text-body text-text-secondary m-0 py-2">{empty}</p>
      )}
      {rows.length > SHOWN ? (
        <div>
          <Button variant="ghost" onClick={() => setAll((value) => !value)}>
            {all ? "Show fewer" : `Show all ${rows.length}`}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function JobRow({
  orderId,
  labels,
  name,
  figure,
  under,
  onOpenJob,
}: {
  orderId: string;
  labels: ReactNode;
  name: string;
  figure: string;
  under: ReactNode;
  onOpenJob: (orderId: string) => void;
}) {
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    onOpenJob(orderId);
  };
  return (
    <li className="border-b border-outline-subtle last:border-b-0">
      <Link
        href={`/supplier/jobs/${encodeURIComponent(orderId)}`}
        onClick={onClick}
        className="-mx-2 flex min-h-11 items-start justify-between gap-3 rounded-field px-2 py-2.5 hover:bg-surface-variant"
        data-testid={`money-row-${orderId}`}
      >
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex flex-wrap gap-1">{labels}</span>
          <span
            className="text-body text-text-primary truncate"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {name}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="gg-shop-num text-body text-text-primary">{figure}</span>
          {under}
        </span>
      </Link>
    </li>
  );
}

/** A tag, not a status chip: its words carry the meaning, the tint only echoes it. */
function CashOutTag({ status }: { status: CashOutStatus }) {
  const tone =
    status === "finished"
      ? "gg-shop-label gg-shop-label-qr"
      : status === "held"
        ? "gg-shop-label border-warning text-warning"
        : "gg-shop-label gg-shop-label-cash";
  return (
    <span className={tone} data-status={status}>
      {CASH_OUT_STATUS_WORDS[status]}
    </span>
  );
}
