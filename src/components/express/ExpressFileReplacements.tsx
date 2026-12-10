"use client";

/**
 * Express "File replaced" log (issue report EFF9504F, gridgo-api#532), one
 * list for Operations and Super Admin. Every file a client replaced on an
 * Express order: when, which order and product, the old and new pages or
 * sheets, the difference the client paid, and the shop's answer. Observe
 * only: GRIDGO offers no action here. Rules live in
 * `src/lib/express-file-replacements.ts`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { ShowTestOrdersSwitch, useShowTestOrders } from "@/components/orders/TestOrders";
import { Button } from "@/components/ui/button";
import {
  DataTable,
  type DataTableColumn,
  type DataTableFacet,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatusChip } from "@/components/ui/StatusChip";
import { listExpressFileReplacements } from "@/lib/api/client";
import {
  ANSWER_ORDER,
  answerChip,
  answerKey,
  orderHref,
  productName,
  readAllFileReplacements,
  unitCountLine,
  type FileReplacement,
} from "@/lib/express-file-replacements";
import { formatDate, formatPhp } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

type Tree = "ops" | "admin";

const medium = { fontFamily: "var(--font-medium)" } as const;

export function ExpressFileReplacements({ tree }: { tree: Tree }) {
  const testOrders = useShowTestOrders();
  const includeReviewData = testOrders.include;
  const [rows, setRows] = useState<FileReplacement[] | null>(null);
  const [complete, setComplete] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Only the newest read lands: a refresh started later wins over an earlier one.
  const generation = useRef(0);

  // The API has no search or filter, so every page is read and the table
  // searches, filters and sorts the whole log. A live refresh reads it all
  // again and keeps the rows on screen until it lands.
  const load = useSerializedLoad(
    useCallback(async () => {
      const turn = ++generation.current;
      setLoading(true);
      try {
        const all = await readAllFileReplacements((offset, limit) =>
          listExpressFileReplacements({ limit, offset, includeReviewData }),
        );
        if (turn !== generation.current) return;
        setRows(all.rows);
        setComplete(all.complete);
        setError(null);
      } catch (err) {
        if (turn !== generation.current) return;
        setError(opsErrorMessage(err, "Could not read the File replaced log."));
      } finally {
        if (turn === generation.current) setLoading(false);
      }
    }, [includeReviewData]),
  );

  useEffect(() => {
    void load();
  }, [load]);
  // A replacement, its top-up and the shop's answer each change the order.
  useLiveReload(["orders"], load);

  const columns = useMemo<DataTableColumn<FileReplacement>[]>(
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
        filterValue: (row) => `${row.orderNumber} ${productName(row.product) ?? ""}`,
        cell: (row) => {
          const product = productName(row.product);
          return (
            <span className="flex min-w-0 flex-col">
              <Link
                href={orderHref(tree, row.orderId)}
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
        id: "file",
        header: "Pages or sheets",
        sortValue: (row) => row.newUnitCount ?? -1,
        cell: (row) => <UnitChange row={row} />,
      },
      {
        id: "paid",
        header: "Difference paid",
        sortValue: (row) => row.differencePaidMinor,
        cell: (row) =>
          row.differencePaidMinor > 0 ? (
            <span className="text-body text-text-primary tabular-nums" style={medium}>
              {formatPhp(row.differencePaidMinor)}
            </span>
          ) : (
            <span className="text-body text-text-muted">Nothing to pay</span>
          ),
      },
      {
        id: "answer",
        header: "Shop answer",
        sortValue: (row) => answerKey(row.shopAnswer),
        cell: (row) => <ShopAnswer row={row} tree={tree} />,
      },
    ],
    [tree],
  );

  const facets = useMemo<DataTableFacet[]>(
    () => [
      {
        columnId: "answer",
        title: "Shop answer",
        options: ANSWER_ORDER.map((answer) => ({ value: answer, label: answerChip(answer).label })),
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
          A client can replace the file on an Express order until the shop starts printing,
          at most twice. A higher cost is paid before the shop sees the new file. Each
          replacement lands here.
        </p>
        {switchControl}
      </div>

      {error ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}

      <DataTable
        caption="File replaced"
        columns={columns}
        data={rows ?? []}
        getRowId={(row) => row.id}
        loading={loading && !rows}
        facets={facets}
        filterPlaceholder="Search order or product"
        itemLabel="replacements"
        pageSize={25}
        keepPageOnRefresh
        empty={
          <EmptyState
            title="No files replaced yet"
            body="When a client replaces the file on an Express order, it shows here with the shop's answer."
          />
        }
      />

      {!complete && rows ? (
        <p className="text-caption text-text-muted m-0">
          Showing the newest {rows.length.toLocaleString("en-PH")} replacements. Search and the
          Shop answer filter cover these only.
        </p>
      ) : null}
    </div>
  );
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-PH", { timeStyle: "short" }).format(new Date(iso));
  } catch {
    return "";
  }
}

/** The new count, with the old one as "was …" beneath, in the product's own unit. */
function UnitChange({ row }: { row: FileReplacement }) {
  const now = unitCountLine(row.product, row.newUnitCount);
  const was = unitCountLine(row.product, row.oldUnitCount);
  if (!now) return <span className="text-body text-text-muted">—</span>;
  return (
    <span className="flex flex-col whitespace-nowrap">
      <span className="text-body text-text-primary tabular-nums">{now}</span>
      {was ? <span className="text-caption text-text-muted tabular-nums">was {was}</span> : null}
    </span>
  );
}

function ShopAnswer({ row, tree }: { row: FileReplacement; tree: Tree }) {
  const chip = answerChip(row.shopAnswer);
  return (
    <span className="flex flex-col items-start gap-1">
      <span className="inline-flex whitespace-nowrap">
        <StatusChip tone={chip.tone} icon={chip.icon} label={chip.label} />
      </span>
      {row.answeredAt ? (
        <span className="text-caption text-text-muted tabular-nums">
          {formatDate(row.answeredAt)}, {formatTime(row.answeredAt)}
        </span>
      ) : null}
      {row.refundRequired ? (
        <span className="text-caption text-text-secondary">Client is owed a refund</span>
      ) : null}
      {row.successorOrderId ? (
        // An unpaid re-send goes to the shop as a new order; the answer is that order's.
        <Link
          href={orderHref(tree, row.successorOrderId)}
          className="text-caption text-text-secondary underline underline-offset-4"
        >
          Sent as a new order
        </Link>
      ) : null}
    </span>
  );
}
