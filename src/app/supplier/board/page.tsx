"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RefreshCw, Search } from "lucide-react";

import { JobKnocks } from "@/app/supplier/_components/knocks/KnockCards";
import { JobsTable } from "@/app/supplier/_components/JobsTable";
import { ShopBoard } from "@/components/shop/ShopBoard";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError, listJobs } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { boardSearchHref, useAddressSearch } from "@/lib/board-search";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import { boardColumns } from "@/lib/shop-board";
import { boardSummary, filterColumns, ticketMatches } from "@/lib/shop-board-ticket";
import { useAcceptDeadlines } from "@/lib/use-accept-clock";
import { useTicketDrawer } from "@/app/supplier/_components/ticket/TicketDrawer";

type BoardView = "board" | "table";

/** `useSearchParams` needs a Suspense boundary for the production build. */
export default function SupplierBoardPage() {
  return (
    <Suspense fallback={null}>
      <SupplierBoard />
    </Suspense>
  );
}

/**
 * The shop's Board (shop redesign, plan PR 6): every job as a paper ticket in
 * five lanes, or the same jobs as the All jobs table. "Find a job" in the
 * header (or the search here on a phone) narrows both as the shop types; the
 * view and the search live in the address (`?view=table`, `?q=`).
 */
function SupplierBoard() {
  const router = useRouter();
  const pathname = usePathname() ?? "/supplier/board";
  const params = useSearchParams();
  const query = params?.get("q") ?? "";
  const view: BoardView = params?.get("view") === "table" ? "table" : "board";
  const search = params?.toString() ?? "";

  const [jobs, setJobs] = useState<Order[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        setJobs(await listJobs());
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          setJobs(null);
          setError("The Board is only for shop accounts.");
        } else {
          let kept = false;
          setJobs((current) => {
            kept = current != null;
            return current;
          });
          setError(
            kept
              ? "Could not refresh the Board. The tickets on screen are unchanged."
              : "Could not load your jobs. Check this PC's connection and try again.",
          );
        }
      } finally {
        setLoading(false);
      }
    }, []),
  );

  useLiveReload("jobs", load);
  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => jobs ?? [], [jobs]);
  // Staff and Managers never see what a job pays (the API strips it too).
  const { staff } = useShopAccess();
  // Wakes when the soonest answer hour runs out: the ticket leaves New, and a
  // reload brings what GRIDGO did with it.
  const now = useAcceptDeadlines(rows);
  // A ticket opens in the drawer (plain left click); the drawer links to the
  // full page, and new-tab clicks still follow the ticket's own link.
  const { openTicket: openDrawer } = useTicketDrawer();
  const openTicket = useCallback(
    (orderId: string) => openDrawer(orderId, { onChange: () => void load() }),
    [openDrawer, load],
  );
  const opened = useRef(true);
  useEffect(() => {
    if (opened.current) {
      opened.current = false;
      return;
    }
    void load();
  }, [now, load]);

  const columns = useMemo(() => boardColumns(rows, now), [rows, now]);
  const summary = useMemo(() => boardSummary(columns, now), [columns, now]);
  const shown = useMemo(() => filterColumns(columns, query), [columns, query]);
  const tableRows = useMemo(
    () => (query.trim() ? rows.filter((job) => ticketMatches(job, query)) : rows),
    [rows, query],
  );

  const onBoard = columns.reduce((total, column) => total + column.tickets.length, 0);
  const matched = shown.reduce((total, column) => total + column.tickets.length, 0);
  const pending = loading && !jobs;

  const replace = (href: string) => router.replace(href, { scroll: false });
  const setView = (next: BoardView) => {
    const nextParams = new URLSearchParams(search);
    if (next === "table") nextParams.set("view", "table");
    else nextParams.delete("view");
    const qs = nextParams.toString();
    replace(qs ? `${pathname}?${qs}` : pathname);
  };
  const setQuery = (next: string) => replace(boardSearchHref(search, next));
  const phoneSearch = useAddressSearch(query, setQuery);

  if (error && !jobs) {
    return (
      <ErrorState
        body={error}
        action={
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex min-h-[32rem] flex-col gap-3 md:h-[calc(100dvh-5.5rem)]">
      <JobKnocks compact />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <ToggleGroup
          value={[view]}
          onValueChange={(values) => {
            const next = values[0] as BoardView | undefined;
            if (next) setView(next);
          }}
          variant="outline"
          spacing={0}
          aria-label="Show jobs as"
        >
          <ToggleGroupItem value="board">Board</ToggleGroupItem>
          <ToggleGroupItem value="table">Table</ToggleGroupItem>
        </ToggleGroup>

        {/* The header's "Find a job" has no room on a phone. */}
        <label className="relative min-w-0 flex-1 basis-48 md:hidden">
          <Search
            className="text-text-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            ref={phoneSearch.inputRef}
            type="search"
            value={phoneSearch.value}
            onChange={(event) => phoneSearch.change(event.target.value)}
            placeholder="Find a job"
            aria-label="Find a job on the Board"
            className="bg-surface border-outline h-11 rounded-pill pr-4 pl-10"
          />
        </label>

        <p className="text-text-muted m-0 hidden text-xs md:ml-auto md:block">
          Express and Regular: New, Printing, Ready, Done. Jobs whose photos GRIDGO
          reviews also pass GRIDGO checks.
        </p>
      </div>

      {error ? (
        <p className="text-body text-error m-0" role="alert">
          {error}{" "}
          <Button variant="secondary" onClick={() => void load()}>
            Retry
          </Button>
        </p>
      ) : null}

      {query.trim() ? (
        <p className="text-body text-text-secondary m-0 flex flex-wrap items-center gap-2">
          <span role="status">
            {view === "board"
              ? `${matched} of ${onBoard} ${onBoard === 1 ? "ticket" : "tickets"} match “${query.trim()}”.`
              : `${tableRows.length} of ${rows.length} ${rows.length === 1 ? "job" : "jobs"} match “${query.trim()}”.`}
          </span>
          <Button variant="ghost" onClick={() => setQuery("")}>
            Clear search
          </Button>
        </p>
      ) : null}

      {view === "board" ? (
        <>
          <ShopBoard
            columns={shown}
            summary={summary}
            showMoney={!staff}
            now={now}
            loading={pending}
            searching={Boolean(query.trim())}
            onOpenTicket={openTicket}
            className="min-h-[28rem] flex-1"
          />
          {!pending && rows.length === 0 ? (
            <p className="text-text-muted m-0 text-xs">
              No jobs yet. A new job from GRIDGO lands in New.
            </p>
          ) : !pending && onBoard < rows.length ? (
            <p className="text-text-muted m-0 text-xs">
              Jobs you let go, that ran out of time or were cancelled stay in{" "}
              <Link
                href="/supplier/jobs"
                className="text-text-primary underline underline-offset-2"
              >
                All jobs
              </Link>
              .
            </p>
          ) : null}
        </>
      ) : (
        <ScrollArea className="min-h-0 flex-1">
          <JobsTable
            rows={tableRows}
            now={now}
            loading={pending}
            onOpen={openTicket}
            searchable={false}
            toolbar={
              <IconButton
                label="Refresh jobs"
                variant="outline"
                disabled={loading}
                onClick={() => void load()}
              >
                <RefreshCw aria-hidden />
              </IconButton>
            }
          />
        </ScrollArea>
      )}
    </div>
  );
}
