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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { listApprovalCases } from "@/lib/api/client";
import type { ApprovalCaseQueueItem } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import {
  presentRiderStatus,
  riderStatusOf,
  ridersWaitingForReview,
  sortWaitingRiders,
} from "@/lib/rider-review";

type View = "waiting" | "approved";

/** The waiting queue is read whole (50 a page); this caps a runaway cursor. */
const MAX_WAITING_PAGES = 20;

/**
 * Riders who sent their documents, for Operations and Super Admin (issue
 * report 3D146B7C). Waiting lists riders under review first, then riders
 * retaking a document; Approved lists riders already cleared. Each row opens
 * that rider's review screen inside the caller's own tree.
 */
export function RiderReviewsList({ tree }: { tree: "ops" | "admin" }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const view: View = search.get("show") === "approved" ? "approved" : "waiting";
  const [rows, setRows] = useState<ApprovalCaseQueueItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        if (view === "approved") {
          const page = await listApprovalCases({ kind: "rider", status: "approved" });
          setRows(page.approvalCases);
          setCursor(page.nextCursor);
        } else {
          const all: ApprovalCaseQueueItem[] = [];
          let next: string | undefined;
          for (let i = 0; i < MAX_WAITING_PAGES; i += 1) {
            const page = await listApprovalCases({ kind: "rider", status: "pending", cursor: next });
            all.push(...page.approvalCases);
            if (!page.nextCursor) break;
            next = page.nextCursor;
          }
          setRows(sortWaitingRiders(all));
          setCursor(null);
        }
      } catch (err) {
        setRows(null);
        setError(opsErrorMessage(err, "Could not load riders. Check the API is running, then retry."));
      } finally {
        setLoading(false);
      }
    }, [view]),
  );

  useLiveReload("approvals", load);

  useEffect(() => {
    void load();
  }, [load]);

  async function loadMore() {
    if (!cursor) return;
    setMore(true);
    try {
      const page = await listApprovalCases({ kind: "rider", status: "approved", cursor });
      setRows((current) => [...(current ?? []), ...page.approvalCases]);
      setCursor(page.nextCursor);
    } catch (err) {
      setError(opsErrorMessage(err, "Could not load more riders. Try again."));
    } finally {
      setMore(false);
    }
  }

  function setView(next: View) {
    const params = new URLSearchParams(search.toString());
    if (next === "waiting") params.delete("show");
    else params.set("show", next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  const columns = useMemo<DataTableColumn<ApprovalCaseQueueItem>[]>(
    () => [
      {
        id: "rider",
        header: "Rider",
        primary: true,
        sortValue: (row) => row.applicant?.name ?? "",
        filterValue: (row) => `${row.applicant?.name ?? ""} ${row.applicant?.email ?? ""}`,
        cell: (row) => (
          <div className="min-w-0">
            <p
              className="text-body text-text-primary m-0 truncate"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {row.applicant?.name || "Unnamed rider"}
            </p>
            {row.applicant?.email ? (
              <p className="text-caption text-text-muted m-0 mt-0.5 truncate">
                {row.applicant.email}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        id: "status",
        header: "Status",
        sortValue: (row) => presentRiderStatus(riderStatusOf(row)).label,
        cell: (row) => {
          const status = presentRiderStatus(riderStatusOf(row));
          return <StatusChip tone={status.tone} label={status.label} icon={status.icon} />;
        },
      },
      {
        id: "sent",
        header: view === "approved" ? "Approved" : "Sent",
        sortValue: (row) => (view === "approved" ? row.decidedAt : row.submittedAt) ?? "",
        hideOnMobile: false,
        cell: (row) => (
          <span className="text-body text-text-secondary">
            {formatDateTime(view === "approved" ? row.decidedAt : row.submittedAt)}
          </span>
        ),
      },
    ],
    [view],
  );

  const waiting = view === "waiting" && rows ? ridersWaitingForReview(rows) : 0;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-text-secondary m-0 max-w-prose">
        Riders who sent their documents. Open one to check every document, then
        approve or ask for a re-upload. A rider can take jobs only after approval.
      </p>
      <Tabs value={view} onValueChange={(value) => setView(value as View)}>
        <TabsList>
          <TabsTrigger value="waiting">Waiting</TabsTrigger>
          <TabsTrigger value="approved">Approved</TabsTrigger>
        </TabsList>
      </Tabs>
      {view === "waiting" && rows?.length ? (
        <p className="text-caption text-text-muted m-0" aria-live="polite">
          {waiting === 1 ? "1 rider waits for your review" : `${waiting} riders wait for your review`}
          {rows.length > waiting ? `, ${rows.length - waiting} retaking a document` : ""}.
        </p>
      ) : null}
      {loading && !rows ? (
        <DataTable
          columns={columns}
          data={[]}
          loading
          getRowId={(row) => row.id}
          caption="Riders"
        />
      ) : error && !rows ? (
        <ErrorState
          body={error}
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          }
        />
      ) : !rows?.length ? (
        <EmptyState
          title={view === "approved" ? "No approved riders yet" : "No riders waiting"}
          body={
            view === "approved"
              ? "A rider shows here once you approve their documents."
              : "A rider shows here the moment they send their documents for review."
          }
          action={
            <Button variant="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          }
        />
      ) : (
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          caption="Riders"
          filterPlaceholder="Filter riders…"
          itemLabel="riders"
          rowActionsDensity="labeled"
          rowActions={(row) => (
            <DataTableRowAction
              label={riderStatusOf(row) === "under_review" ? "Review" : "Open"}
              icon={FileSearch}
              href={`/${tree}/rider-reviews/${encodeURIComponent(row.id)}`}
            />
          )}
        />
      )}
      {error && rows ? (
        <p className="text-body text-error m-0" role="alert">
          {error}
        </p>
      ) : null}
      {cursor ? (
        <div>
          <Button variant="secondary" disabled={more} onClick={() => void loadMore()}>
            {more ? "Loading…" : "Show more riders"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
