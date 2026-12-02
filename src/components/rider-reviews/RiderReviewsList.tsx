"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileSearch } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatusChip } from "@/components/ui/StatusChip";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { listRiders } from "@/lib/api/client";
import type { RiderList, RiderListUser } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import {
  RIDER_FILTER_LABEL,
  RIDER_STATUS_FILTERS,
  filterRiders,
  presentRiderDocumentStatus,
  riderDocumentStatusOf,
  riderReviewHref,
  riderStatusCounts,
  riderStatusFilterOf,
  type RiderStatusFilter,
} from "@/lib/rider-review";

const EMPTY_FILTER_BODY: Record<RiderStatusFilter, string> = {
  all: "A rider shows here as soon as they sign up in the GRIDGO Rider app.",
  waiting_for_review:
    "Nobody is waiting. A rider shows here once every document is in and they send it for review.",
  starter: "No Starter riders. A rider becomes one when they start riding before full review.",
  needs_documents: "Every rider has uploaded their documents.",
  reupload_requested: "No rider is retaking a document.",
  approved: "No approved riders yet.",
  rejected: "No rejected riders.",
  suspended: "No suspended riders.",
};

/**
 * Every rider for Operations and Super Admin, with their real status
 * (gridgo-web#380): Waiting for review, Starter, Needs documents, Re-upload
 * requested, Approved, Rejected, Suspended. Each row opens that rider's own
 * review page inside the caller's tree. The filter lives in `?show=`.
 */
export function RiderReviewsList({ tree }: { tree: "ops" | "admin" }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const filter = riderStatusFilterOf(search.get("show"));
  const [list, setList] = useState<RiderList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        setList(await listRiders());
      } catch (err) {
        setError(opsErrorMessage(err, "Could not load riders. Check the API is running, then retry."));
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useLiveReload("approvals", load);

  useEffect(() => {
    void load();
  }, [load]);

  function setFilter(next: RiderStatusFilter) {
    const params = new URLSearchParams(search.toString());
    if (next === "all") params.delete("show");
    else params.set("show", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const riders = list?.users;
  const counts = useMemo(
    () => riderStatusCounts(riders ?? [], list?.documentStatusCounts),
    [riders, list?.documentStatusCounts],
  );
  const rows = useMemo(() => filterRiders(riders ?? [], filter), [riders, filter]);

  const columns = useMemo<DataTableColumn<RiderListUser>[]>(
    () => [
      {
        id: "rider",
        header: "Rider",
        primary: true,
        sortValue: (row) => row.name ?? "",
        filterValue: (row) => `${row.name ?? ""} ${row.email ?? ""} ${row.phone ?? ""}`,
        cell: (row) => (
          <div className="min-w-0">
            <p
              className="text-body text-text-primary m-0 truncate"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {row.name || "Unnamed rider"}
            </p>
            {row.email ? (
              <p className="text-caption text-text-muted m-0 mt-0.5 truncate">{row.email}</p>
            ) : null}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        sortValue: (row) => presentRiderDocumentStatus(riderDocumentStatusOf(row), row.starter).label,
        cell: (row) => {
          const status = presentRiderDocumentStatus(riderDocumentStatusOf(row), row.starter);
          return <StatusChip tone={status.tone} label={status.label} icon={status.icon} />;
        },
      },
      {
        id: "signed-up",
        header: "Signed up",
        sortValue: (row) => row.createdAt ?? "",
        cell: (row) => (
          <span className="text-body text-text-secondary">
            {row.createdAt ? formatDateTime(row.createdAt) : "—"}
          </span>
        ),
      },
    ],
    [],
  );

  const waiting = counts.waiting_for_review;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-body text-text-secondary m-0 max-w-prose">
          Every rider and where they are. Open one to see their details, every document and
          what is still missing. Only riders waiting for review need a decision.
        </p>
        <Button variant="secondary" disabled={loading} onClick={() => void load()}>
          Refresh
        </Button>
      </div>

      <ToggleGroup
        value={[filter]}
        onValueChange={(values) => {
          const next = values[0] as RiderStatusFilter | undefined;
          if (next) setFilter(next);
        }}
        variant="outline"
        spacing={0}
        aria-label="Show riders"
        className="flex-wrap"
      >
        {RIDER_STATUS_FILTERS.filter(
          (option) =>
            option === "all" ||
            option === "waiting_for_review" ||
            option === "starter" ||
            option === "needs_documents" ||
            option === "approved" ||
            option === filter ||
            counts[option] > 0,
        ).map((option) => (
          <ToggleGroupItem key={option} value={option} className="min-h-11 gap-1.5 px-3">
            {RIDER_FILTER_LABEL[option]}
            {list ? (
              <span className="text-text-muted tabular-nums">{counts[option]}</span>
            ) : null}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {list ? (
        <p className="text-caption text-text-muted m-0" aria-live="polite">
          {waiting === 0
            ? "No rider is waiting for your review."
            : waiting === 1
              ? "1 rider waits for your review."
              : `${waiting} riders wait for your review.`}
        </p>
      ) : null}

      {loading && !list ? (
        <DataTable columns={columns} data={[]} loading getRowId={(row) => row.id} caption="Riders" />
      ) : error && !list ? (
        <ErrorState
          body={error}
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : !rows.length ? (
        <EmptyState
          title={filter === "all" ? "No riders yet" : `No riders: ${RIDER_FILTER_LABEL[filter]}`}
          body={EMPTY_FILTER_BODY[filter]}
          action={
            filter === "all" ? (
              <Button variant="secondary" onClick={() => void load()}>
                Refresh
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setFilter("all")}>
                Show all riders
              </Button>
            )
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          caption="Riders"
          filterPlaceholder="Search riders…"
          itemLabel="riders"
          pageSize={25}
          rowActionsDensity="labeled"
          rowActions={(row) => {
            const href = riderReviewHref(tree, row);
            return (
              <DataTableRowAction
                label={href ? "Review documents" : "No application yet"}
                icon={FileSearch}
                href={href ?? undefined}
                disabled={!href}
              />
            );
          }}
        />
      )}
      {error && list ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
