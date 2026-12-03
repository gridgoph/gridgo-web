"use client";

/**
 * Express price changes (issue report 14BC3220, gridgo-api#529), one list for
 * Operations and Super Admin. Every Express price discussion that ended:
 * when, which order and shop, the listed and new printing price, the shop's
 * reason and note, and whether the client agreed, disagreed or let the time
 * run out, with the order's chat one tap away. Read-only: GRIDGO observes
 * and sets no limits, warnings or pauses. Rules live in
 * `src/lib/express-price-changes.ts`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { MessagesSquare } from "lucide-react";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
  type DataTableFacet,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatusChip } from "@/components/ui/StatusChip";
import { listExpressPriceChanges } from "@/lib/api/client";
import {
  PRICE_CHANGES_PAGE_SIZE,
  RESULT_ORDER,
  chatHref,
  increaseMinor,
  mergePriceChanges,
  orderHref,
  productLine,
  readPriceChangesPage,
  reasonLabel,
  resultChip,
  type ExpressPriceChange,
} from "@/lib/express-price-changes";
import { formatDateTime, formatPhp } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

type Tree = "ops" | "admin";

const medium = { fontFamily: "var(--font-medium)" } as const;

function rowId(row: ExpressPriceChange): string {
  return `${row.orderId}|${row.at}`;
}

export function ExpressPriceChanges({ tree }: { tree: Tree }) {
  const testOrders = useShowTestOrders();
  const includeReviewData = testOrders.include;
  const [rows, setRows] = useState<ExpressPriceChange[] | null>(null);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  // A refresh reads the first page again; a "Show more" from before it is dropped.
  const generation = useRef(0);

  const load = useSerializedLoad(
    useCallback(async () => {
      const turn = ++generation.current;
      setLoading(true);
      try {
        const page = readPriceChangesPage(
          await listExpressPriceChanges({
            limit: PRICE_CHANGES_PAGE_SIZE,
            offset: 0,
            includeReviewData,
          }),
        );
        if (turn !== generation.current) return;
        setRows(page.priceChanges);
        setNextOffset(page.nextOffset);
        setError(null);
        setMoreError(null);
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

  const showMore = useCallback(async () => {
    if (nextOffset == null || loadingMore) return;
    const turn = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = readPriceChangesPage(
        await listExpressPriceChanges({
          limit: PRICE_CHANGES_PAGE_SIZE,
          offset: nextOffset,
          includeReviewData,
        }),
      );
      if (turn !== generation.current) return;
      setRows((shown) => mergePriceChanges(shown ?? [], page.priceChanges));
      setNextOffset(page.nextOffset);
    } catch (err) {
      if (turn !== generation.current) return;
      setMoreError(opsErrorMessage(err, "Could not read more price changes."));
    } finally {
      setLoadingMore(false);
    }
  }, [includeReviewData, loadingMore, nextOffset]);

  const columns = useMemo<DataTableColumn<ExpressPriceChange>[]>(
    () => [
      {
        id: "date",
        header: "Date",
        sortValue: (row) => row.at,
        cell: (row) => (
          <span className="text-body text-text-secondary tabular-nums whitespace-nowrap">
            {formatDateTime(row.at)}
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
        cell: (row) => <span className="text-body text-text-primary">{row.shopName}</span>,
      },
      {
        id: "listed",
        header: "Listed price",
        sortValue: (row) => row.listedPrintingMinor,
        cell: (row) => (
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
      {
        id: "reason",
        header: "Reason",
        sortValue: (row) => reasonLabel(row.reason) ?? "",
        filterValue: (row) => reasonLabel(row.reason) ?? "",
        cell: (row) => {
          const reason = reasonLabel(row.reason);
          return reason ? (
            <span className="text-body text-text-primary">{reason}</span>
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
            <span className="text-body text-text-primary block max-w-64 whitespace-normal">
              &ldquo;{row.note}&rdquo;
            </span>
          ) : (
            <span className="text-body text-text-muted">—</span>
          ),
      },
      {
        id: "result",
        header: "Result",
        sortValue: (row) => row.result,
        cell: (row) => {
          const chip = resultChip(row.result);
          return <StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} />;
        },
      },
    ],
    [tree],
  );

  const facets = useMemo<DataTableFacet[]>(
    () => [
      {
        columnId: "result",
        title: "Result",
        options: RESULT_ORDER.map((result) => ({ value: result, label: resultChip(result).label })),
      },
    ],
    [],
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
          in chat. Each result lands here.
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
        rowActionsDensity="labeled"
        rowActions={(row) => (
          <DataTableRowAction label="Open chat" icon={MessagesSquare} href={chatHref(tree, row)} />
        )}
        empty={
          <EmptyState
            title="No price changes yet"
            body="When a shop discusses an Express price and the client agrees, disagrees or runs out of time, it shows here."
          />
        }
      />

      {nextOffset != null ? (
        <div className="flex flex-col items-start gap-1">
          <Button variant="secondary" disabled={loadingMore} onClick={() => void showMore()}>
            {loadingMore ? "Reading…" : "Show more price changes"}
          </Button>
          {moreError ? (
            <p className="text-caption text-error m-0" role="alert">
              {moreError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function NewPrice({ row }: { row: ExpressPriceChange }) {
  const increase = increaseMinor(row);
  if (row.newPrintingMinor == null || increase == null) {
    return <span className="text-body text-text-muted">No price sent</span>;
  }
  return (
    <span className="flex flex-col">
      <span className="text-body text-text-primary tabular-nums" style={medium}>
        {formatPhp(row.newPrintingMinor)}
      </span>
      <span className="text-caption text-text-muted tabular-nums">+{formatPhp(increase)}</span>
    </span>
  );
}
