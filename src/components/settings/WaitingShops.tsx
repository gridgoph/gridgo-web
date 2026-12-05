"use client";

import Link from "next/link";
import { Check, X } from "lucide-react";
import { StatusChip } from "@/components/ui/StatusChip";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { useCallback, useEffect, useRef, useState } from "react";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import {
  ApiError,
  approveSelectedWaitingShops,
  approveWaitingShop,
  listWaitingShops,
} from "@/lib/api/client";
import type {
  WaitingShop,
  WaitingShopDecision,
  WaitingShopResult,
} from "@/lib/api/types";
import { formatDate } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { WaitingShopReview } from "./WaitingShopReview";

const reasons: Record<string, string> = {
  no_document_prices: "No document prices yet",
  no_print_layouts: "No print layouts",
  no_map_pin: "No map pin",
  supplier_profile_incomplete: "Shop profile incomplete",
  invalid_approval_transition: "Shop verification needs review",
  listing_incomplete: "Listing incomplete",
  manual_listing_review_required: "Listings need manual review",
  service_not_live: "The owning service line needs review or restoration.",
  item_inactive: "The listing is hidden or taken down.",
  waiting_shop_stale: "The shop changed. Review it again.",
  waiting_shop_not_found: "This shop is no longer waiting.",
  photo_review_required: "Check every photo before approving.",
  forbidden: "Only Super Admin can approve here.",
};

function reasonLabel(code: string, text?: string | null) {
  if (text?.trim()) return text.trim();
  if (Object.hasOwn(reasons, code)) return reasons[code];
  if (/\s/.test(code.trim())) return code.trim();
  const words = code.trim().replace(/[_-]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function SetupValue({ set, compact = false }: { set: boolean; compact?: boolean }) {
  const Icon = set ? Check : X;
  return (
    <span
      className={
        set
          ? "inline-flex items-center"
          : "inline-flex items-center gap-1 font-medium text-warning"
      }
    >
      {(compact || !set) && <Icon aria-hidden className="size-3.5 shrink-0" />}
      <span className={compact ? "sr-only" : undefined}>{set ? "Yes" : "No"}</span>
    </span>
  );
}

const settingsColumns: DataTableColumn<WaitingShop>[] = [
  {
    id: "signup",
    header: "Signup date",
    className: "w-[12%] whitespace-normal",
    cell: (row) => formatDate(row.signupAt),
  },
  {
    id: "area",
    header: "Area",
    className: "w-[12%] whitespace-normal [overflow-wrap:anywhere]",
    cell: (row) => row.area || "—",
  },
  {
    id: "waiting",
    header: "Waiting",
    headerLabel: "Listings waiting",
    className: "w-[9%]",
    cell: (row) => row.listingsWaiting,
  },
  {
    id: "prices",
    header: "Prices",
    headerLabel: "Document prices set",
    className: "w-[7%]",
    cell: (row) => <SetupValue set={row.documentPricesSet} />,
  },
  {
    id: "layouts",
    header: "Layouts",
    headerLabel: "Print layouts set",
    className: "w-[8%]",
    cell: (row) => <SetupValue set={row.printLayoutsSet} />,
  },
  {
    id: "pin",
    header: "Map pin",
    headerLabel: "Map pin set",
    className: "w-[8%]",
    cell: (row) => <SetupValue set={row.mapPinSet} />,
  },
];

function blocker(row: WaitingShop, canApprove: boolean) {
  const code = row.blockingReason;
  if (!code) return null;
  const listingReviews: [string, string] = [
    canApprove ? "/admin/listing-reviews" : "/ops/listing-reviews",
    "Open Listing reviews",
  ];
  const verification: [string, string] | undefined = canApprove
    ? ["/admin/verification", "Open Shop verification"]
    : undefined;
  const links: Record<string, [string, string] | undefined> = {
    listing_incomplete: listingReviews,
    manual_listing_review_required: listingReviews,
    supplier_profile_incomplete: verification,
    invalid_approval_transition: verification,
    service_not_live: [
      canApprove ? "/admin/verification?tab=services" : "/ops/service-lines",
      "Open service lines",
    ],
    item_inactive: canApprove
      ? [
          `/admin/supplier-products?shop=${encodeURIComponent(row.shopId)}`,
          "Open supplier products",
        ]
      : undefined,
  };
  const destination = Object.hasOwn(links, code) ? links[code] : undefined;
  return (
    <span className="text-caption text-text-secondary block whitespace-normal">
      <StatusChip
        tone="warning"
        icon="triangle-alert"
        label={row.blockingReasonText?.trim() || reasonLabel(code).replace(/\.$/, "")}
      />
      {destination && (
        <>
          <Link href={destination[0]} className="mt-1 block underline">
            {destination[1]}
          </Link>
        </>
      )}
    </span>
  );
}

function resultText(row: WaitingShopResult) {
  if ("error" in row) return reasonLabel(row.error, row.blockingReasonText);
  if (row.outcome === "already_approved") return "Already approved";
  const n = row.approvedListingIds.length;
  return `Approved · ${n} ${n === 1 ? "listing" : "listings"} approved`;
}

export function WaitingShops({ canApprove }: { canApprove: boolean }) {
  const [rows, setRows] = useState<WaitingShop[] | null>(null);
  const [error, setError] = useState("");
  const [selection, setSelection] = useState(new Map<string, string>());
  const [review, setReview] = useState<{ shops: WaitingShop[]; bulk: boolean } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [results, setResults] = useState<{ name: string; message: string }[]>([]);
  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        const shops = await listWaitingShops();
        setRows(shops);
        setSelection(
          (current) =>
            new Map(
              shops
                .filter(
                  (s) => !s.blockingReason && current.get(s.shopId) === s.reviewVersion,
                )
                .map((s) => [s.shopId, s.reviewVersion]),
            ),
        );
        setError("");
      } catch (err) {
        setError(opsErrorMessage(err, "Could not read the waiting shops."));
      }
    }, []),
  );
  useEffect(() => {
    void load();
  }, [load]);
  useLiveReload(["catalog", "approvals", "services", "location"], load);

  async function approve(decisions: WaitingShopDecision[]) {
    if (!canApprove || !review || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const outcomes = review.bulk
        ? await approveSelectedWaitingShops(decisions)
        : [await approveWaitingShop(decisions[0])];
      setResults(
        outcomes.map((result) => ({
          name:
            review.shops.find((s) => s.shopId === result.shopId)?.shopName ||
            "Unnamed shop",
          message: resultText(result),
        })),
      );
    } catch (err) {
      const message =
        (err instanceof ApiError &&
          Object.hasOwn(reasons, err.code) &&
          reasons[err.code]) ||
        opsErrorMessage(
          err,
          "Could not confirm the approval. Check the refreshed list before trying again.",
        );
      setResults(
        review.shops.map((shop) => ({ name: shop.shopName || "Unnamed shop", message })),
      );
    } finally {
      setReview(null);
      setSelection(new Map());
      await load();
      setBusy(false);
      lock.current = false;
    }
  }
  const selected =
    rows?.filter(
      (row) => selection.get(row.shopId) === row.reviewVersion && !row.blockingReason,
    ) ?? [];
  function shopName(row: WaitingShop) {
    return (
      <div>
        <div className="flex min-h-8 items-center gap-2">
          {canApprove && (
            <Checkbox
              aria-label={`Select ${row.shopName || row.shopId}`}
              disabled={
                busy ||
                !!error ||
                !!row.blockingReason ||
                (!selection.has(row.shopId) && selected.length >= 50)
              }
              checked={selection.get(row.shopId) === row.reviewVersion}
              onCheckedChange={(value) =>
                setSelection((prev) => {
                  const next = new Map(prev);
                  if (value) next.set(row.shopId, row.reviewVersion);
                  else next.delete(row.shopId);
                  return next;
                })
              }
            />
          )}
          <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
            {row.shopName || "Unnamed shop"}
          </span>
        </div>
        {blocker(row, canApprove)}
      </div>
    );
  }
  function approvalButton(row: WaitingShop) {
    return (
      <Button
        variant="secondary"
        size="sm"
        className="h-auto max-w-full whitespace-normal"
        disabled={busy || !!error || !!row.blockingReason}
        onClick={() => setReview({ shops: [row], bulk: false })}
      >
        Approve shop and listings
      </Button>
    );
  }
  const columns: DataTableColumn<WaitingShop>[] = [
    {
      id: "name",
      header: "Shop name",
      primary: true,
      className: "w-[26%] whitespace-normal",
      cell: shopName,
    },
    ...settingsColumns,
  ].map((column) => ({ ...column, alwaysVisible: true }));
  return (
    <section className="gg-card min-w-0 p-3" aria-labelledby="shops-waiting-for-approval">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="shops-waiting-for-approval" className="text-h3">
          Shops waiting for approval
        </h2>
        {canApprove && !!rows?.length && (
          <Button
            variant="secondary"
            disabled={!selected.length || busy || !!error}
            onClick={() => setReview({ shops: selected, bulk: true })}
          >
            Approve selected{selected.length ? ` (${selected.length})` : ""}
          </Button>
        )}
      </div>
      {selected.length === 50 && <p role="status">Approve up to 50 shops at a time.</p>}
      {error && (
        <ErrorState
          title="Could not load waiting shops"
          body={error}
          action={
            <Button variant="secondary" onClick={load}>
              Retry
            </Button>
          }
        />
      )}
      {results.length > 0 && (
        <div aria-live="polite" className="mb-3 rounded-field border border-outline p-3">
          <h3 className="text-body font-medium">Approval results</h3>
          <ul>
            {results.map((r, i) => (
              <li key={i} className="text-body">
                {r.name} · {r.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {!rows ? (
        !error && <LoadingBlock label="Loading waiting shops…" />
      ) : !rows.length ? (
        !error && (
          <EmptyState
            title="No shops waiting for approval."
            body="This list covers shops awaiting approval, listings awaiting review, and approved shops missing the setup to appear on the Express map."
          />
        )
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(row) => row.shopId}
          caption="Shops waiting for approval"
          itemLabel="shops"
          className="[&_table]:table-fixed"
          rowActions={canApprove ? approvalButton : undefined}
          renderMobileCard={(row) => (
            <div className="grid gap-2">
              {shopName(row)}
              <p className="flex flex-wrap items-center gap-x-2 text-caption">
                <span className="inline-flex items-center gap-0.5">
                  Prices <SetupValue compact set={row.documentPricesSet} />
                </span>
                <span className="inline-flex items-center gap-0.5">
                  Layouts <SetupValue compact set={row.printLayoutsSet} />
                </span>
                <span className="inline-flex items-center gap-0.5">
                  Pin <SetupValue compact set={row.mapPinSet} />
                </span>
                <span>
                  {row.listingsWaiting}{" "}
                  {row.listingsWaiting === 1 ? "listing" : "listings"} waiting
                </span>
              </p>
              <p className="text-caption text-text-secondary">
                {formatDate(row.signupAt)} · {row.area || "—"}
              </p>
              {canApprove && <div>{approvalButton(row)}</div>}
            </div>
          )}
        />
      )}
      {canApprove && review && (
        <WaitingShopReview
          shops={review.shops}
          bulk={review.bulk}
          busy={busy}
          onCancel={() => setReview(null)}
          onApprove={approve}
        />
      )}
    </section>
  );
}
