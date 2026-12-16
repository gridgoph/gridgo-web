"use client";

/**
 * Express price changes (issue report 14BC3220, gridgo-api#529), one list for
 * Operations and Super Admin. Every Express price discussion that ended:
 * when, which order and shop, the listed and new printing price, the shop's
 * reason and note, and whether the client agreed, disagreed or let the time
 * run out, or the shop lowered the price (applied at once, gridgo-api#570),
 * with the order's chat one tap away. Read-only: GRIDGO observes
 * and sets no limits, warnings or pauses. Rules live in
 * `src/lib/express-price-changes.ts`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFacet,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatusChip } from "@/components/ui/StatusChip";
import { listExpressPriceChanges } from "@/lib/api/client";
import {
  RESULT_ORDER,
  chatHref,
  increaseMinor,
  orderHref,
  productLine,
  readAllPriceChanges,
  reasonLabel,
  resultChip,
  type ExpressPriceChange,
} from "@/lib/express-price-changes";
import { formatDate, formatPhp } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { cn } from "@/lib/utils";

type Tree = "ops" | "admin";

const medium = { fontFamily: "var(--font-medium)" } as const;

function rowId(row: ExpressPriceChange): string {
  return `${row.orderId}|${row.at}`;
}

export function ExpressPriceChanges({ tree }: { tree: Tree }) {
  const testOrders = useShowTestOrders();
  const includeReviewData = testOrders.include;
  const [rows, setRows] = useState<ExpressPriceChange[] | null>(null);
  const [hasSeenReview, setHasSeenReview] = useState(false);
  const [complete, setComplete] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Only the newest read lands: a refresh started later wins over an earlier one.
  const generation = useRef(0);

  // The API has no search or filter, so every page is read and the table
  // searches, filters and sorts the whole list. A live refresh reads it all
  // again and keeps the rows on screen until it lands.
  const load = useSerializedLoad(
    useCallback(async () => {
      const turn = ++generation.current;
      setLoading(true);
      try {
        const all = await readAllPriceChanges((offset, limit) =>
          listExpressPriceChanges({ limit, offset, includeReviewData }),
        );
        if (turn !== generation.current) return;
        setRows(all.rows);
        // Keep the old menu until the API sends this result. Once selected,
        // it must stay available to clear even if a refresh drops the last row.
        if (all.rows.some((row) => row.result === "pending_review")) setHasSeenReview(true);
        setComplete(all.complete);
        setError(null);
      } catch (err) {
        if (turn !== generation.current) return;
        setError(opsErrorMessage(err, "Could not read the Express price changes."));
      } finally {
        if (turn === generation.current) setLoading(false);
      }
    }, [includeReviewData]),
  );

  useEffect(() => {
    void load();
  }, [load]);
  // The API asks staff lists to refresh on chat invalidates.
  useLiveReload(["chat", "orders"], load);

  const columns = useMemo<DataTableColumn<ExpressPriceChange>[]>(
    () => [
      {
        id: "date",
        header: "Date",
        sortValue: (row) => row.at,
        cell: (row) => (
          <span className="flex flex-col whitespace-nowrap tabular-nums">
            <span className="text-body text-text-primary">{formatDate(row.at)}</span>
            <span className="text-caption text-text-muted">{formatTime(row.at)}</span>
          </span>
        ),
      },
      {
        id: "order",
        header: "Order",
        primary: true,
        sortValue: (row) => row.orderNumber,
        filterValue: (row) => `${row.orderNumber} ${productLine(row.product) ?? ""}`,
        cell: (row) => {
          const product = productLine(row.product);
          return (
            <span className="flex min-w-0 flex-col">
              <Link
                href={orderHref(tree, row)}
                className="text-body text-text-primary underline-offset-4 hover:underline"
                style={medium}
              >
                {row.orderNumber}
              </Link>
              {product ? <span className="text-caption text-text-muted">{product}</span> : null}
            </span>
          );
        },
      },
      {
        id: "shop",
        header: "Shop",
        sortValue: (row) => row.shopName,
        filterValue: (row) => row.shopName,
        // A long trading name wraps in full within its own width, so it reads
        // without a mouse and Note and Result stay in view.
        cell: (row) => (
          <span className="text-body text-text-primary block break-words whitespace-normal md:min-w-24 md:max-w-32">
            {row.shopName}
          </span>
        ),
      },
      {
        id: "listed",
        header: "Listed price",
        sortValue: (row) => row.listedPrintingMinor ?? -1,
        cell: (row) =>
          row.listedPrintingMinor == null ? (
            // Ask price (gridgo-api#530): the shop had no price for this product.
            <span className="flex flex-col">
              <span className="text-body text-text-secondary">None listed</span>
              <span className="text-caption text-text-muted">Ask price</span>
            </span>
          ) : (
            <span className="text-body text-text-secondary tabular-nums">
              {formatPhp(row.listedPrintingMinor)}
            </span>
          ),
      },
      {
        id: "new",
        header: "New price",
        sortValue: (row) => row.newPrintingMinor ?? -1,
        cell: (row) => <NewPrice row={row} />,
      },
      // The outcome sits beside the prices, so it never scrolls out of view.
      {
        id: "result",
        header: "Result",
        sortValue: (row) => row.result,
        filterValue: (row) =>
          row.result === "pending_review" ? resultChip(row.result).label : row.result,
        cell: (row) => {
          const chip = resultChip(row.result);
          return (
            <span className="inline-flex whitespace-nowrap">
              <StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} />
            </span>
          );
        },
      },
      {
        id: "reason",
        header: "Reason",
        sortValue: (row) => reasonLabel(row.reason) ?? "",
        filterValue: (row) => reasonLabel(row.reason) ?? "",
        cell: (row) => {
          const reason = reasonLabel(row.reason);
          return reason ? (
            <span className="text-body text-text-primary block whitespace-normal md:min-w-20 md:max-w-28">{reason}</span>
          ) : (
            <span className="text-body text-text-muted">—</span>
          );
        },
      },
      {
        id: "note",
        header: "Note",
        filterValue: (row) => row.note ?? "",
        cell: (row) =>
          row.note ? (
            // Notes are at most 100 characters: shown in full, wrapped.
            <span className="text-body text-text-primary block break-words whitespace-normal md:min-w-32 md:max-w-44">
              &ldquo;{row.note}&rdquo;
            </span>
          ) : (
            <span className="text-body text-text-muted">—</span>
          ),
      },
    ],
    [tree],
  );

  const facets = useMemo<DataTableFacet[]>(
    () => [
      {
        columnId: "result",
        title: "Result",
        options: RESULT_ORDER
          .filter((result) => result !== "pending_review" || hasSeenReview)
          .map((result) => ({ value: result, label: resultChip(result).label })),
      },
    ],
    [hasSeenReview],
  );

  const switchControl = testOrders.switchable ? (
    <ShowTestOrdersSwitch checked={testOrders.show} onCheckedChange={testOrders.setShow} />
  ) : null;

  if (error && !rows) {
    return (
      <ErrorState
        body={error}
        action={<Button onClick={() => void load()}>Try again</Button>}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="text-body text-text-secondary m-0 max-w-prose">
          When a shop asks a higher price on an Express job, the client agrees or not
          in chat. A lower price applies at once, without asking the client. A shop with no
          price yet sets one when a client asks (Ask price). Each change lands here.
        </p>
        {switchControl}
      </div>

      {error ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}

      <DataTable
        caption="Express price changes"
        columns={columns}
        data={rows ?? []}
        getRowId={rowId}
        loading={loading && !rows}
        facets={facets}
        filterPlaceholder="Search order, shop or note"
        itemLabel="price changes"
        pageSize={25}
        keepPageOnRefresh
        rowActions={(row) => <ChatLink href={chatHref(tree, row)} orderNumber={row.orderNumber} />}
        empty={
          <EmptyState
            title="No price changes yet"
            body="When a shop discusses an Express price and the client agrees, disagrees or runs out of time, or the shop lowers the price, it shows here."
          />
        }
      />

      {!complete && rows ? (
        <p className="text-caption text-text-muted m-0">
          Showing the newest {rows.length.toLocaleString("en-PH")} price changes. Search and
          the Result filter cover these only.
        </p>
      ) : null}
    </div>
  );
}

/**
 * A real link (not a button) to the order's chat, named with its order so a
 * screen reader's list of links tells the rows apart.
 */
function ChatLink({ href, orderNumber }: { href: string; orderNumber: string }) {
  return (
    <Link
      href={href}
      aria-label={`Open chat for ${orderNumber}`}
      className={cn(buttonVariants({ variant: "outline", size: "sm" }), "whitespace-nowrap")}
    >
      <MessagesSquare aria-hidden data-icon="inline-start" />
      <span className="text-foreground">Open chat</span>
    </Link>
  );
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-PH", { timeStyle: "short" }).format(new Date(iso));
  } catch {
    return "";
  }
}

function NewPrice({ row }: { row: ExpressPriceChange }) {
  if (row.result === "pending_review") {
    return <span className="text-body text-text-muted">Submitted for review</span>;
  }
  if (row.newPrintingMinor == null) {
    return <span className="text-body text-text-muted">No price sent</span>;
  }
  const increase = increaseMinor(row);
  if (increase == null) {
    // Ask price: the shop's first price, with nothing listed to compare.
    return (
      <span className="text-body text-text-primary tabular-nums" style={medium}>
        {formatPhp(row.newPrintingMinor)}
      </span>
    );
  }
  return (
    <span className="flex flex-col">
      <span className="text-body text-text-primary tabular-nums" style={medium}>
        {formatPhp(row.newPrintingMinor)}
      </span>
      <span className="text-caption text-text-muted tabular-nums">
        {increase < 0 ? `−${formatPhp(-increase)}` : `+${formatPhp(increase)}`}
      </span>
    </span>
  );
}
