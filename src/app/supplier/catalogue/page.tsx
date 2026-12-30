"use client";

import { templateStanding } from "@/lib/product-templates";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";

import { useLiveReload } from "@/lib/live/useLiveReload";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { LayoutGrid, List, Plus, Search, TriangleAlert } from "lucide-react";

import { ListingCard } from "@/app/supplier/_components/ListingCard";
import { CheckProductsCard } from "@/components/product-templates/supplier/CheckProductsCard";
import {
  useCheckProducts,
  useTemplateSummary,
} from "@/components/product-templates/supplier/useCheckProducts";
import {
  listingErrorMessage,
  loadShopServiceLines,
} from "@/app/supplier/_lib/listings-api";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAuth } from "@/lib/auth/AuthProvider";
import {
  CATALOGUE_SORTS,
  DEFAULT_BOARD_QUERY,
  EMPTY_CUT_SENTENCE,
  EMPTY_HUNT_SENTENCE,
  MAX_BOARD_PAGES,
  MAX_HUNT_LENGTH,
  isHunting,
  kindsWithListings,
  matchesStanding,
  orderByAttention,
  standingChoices,
  standingCounts,
  toListQuery,
  type BoardQuery,
  type CatalogueSort,
  type StandingFilter,
} from "@/lib/catalogue-board";
import {
  boardContextFor,
  boardStanding,
  normalizeBoardPage,
  normalizeListingReadiness,
  normalizeServiceLines,
  type Listing,
  type ListingReadiness,
  type ServiceLine,
} from "@/lib/listings";
import { cn } from "@/lib/utils";
import {
  ApiError,
  getSupplierReadiness,
  getTaxonomy,
  listCatalogItems,
  type CatalogListQuery,
} from "@/lib/api/client";
import type { Taxonomy } from "@/lib/api/types";
import { usePreviewShop } from "@/lib/auth/design-preview";
import { PRODUCTION_TIME_REVIEW_TITLE } from "@/lib/production-time-choice";

export default function SupplierCataloguesPage() {
  const { user } = useAuth();
  const previewShop = usePreviewShop();
  const shopApproved = user?.verificationStatus === "approved";
  const [query, setQuery] = useState<BoardQuery>(DEFAULT_BOARD_QUERY);
  const [listings, setListings] = useState<Listing[]>([]);
  const [kindSource, setKindSource] = useState<Listing[]>([]);
  const [total, setTotal] = useState(0);
  const [taxonomy, setTaxonomy] = useState<Taxonomy | null>(null);
  const [services, setServices] = useState<ServiceLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [readiness, setReadiness] = useState<Map<string, ListingReadiness> | null>(null);
  const [partial, setPartial] = useState(false);
  const [view, setView] = useState<"wall" | "list">("wall");
  // GRIDGO templates (gridgo-supplier#268): where Add goes, which products open
  // their price table, their stock photos, and what waits on the shop.
  const { summary } = useTemplateSummary();
  const { check } = useCheckProducts(summary);
  const addHref = summary?.offered ? "/supplier/catalogue/add" : "/supplier/catalogue/new";
  const templateCardProps = (listing: Listing) => {
    const template = summary?.byItem.get(listing.id);
    const facts = check?.factsByItem.get(listing.id);
    return template
      ? {
          stockPhotoSrc: template.photoUrl,
          editHref: `/supplier/catalogue/product/${encodeURIComponent(listing.id)}`,
          templateStanding: facts ? templateStanding({ ...listing, template: facts }) : null,
        }
      : {};
  };

  // Standing is not an API filter, so only the hunt, kind and sort go back to
  // the server; the standing cut is applied to what came back.
  const { q, kind, sort } = query;
  const listQuery = useMemo(
    () => toListQuery({ ...DEFAULT_BOARD_QUERY, q, kind, sort }),
    [q, kind, sort],
  );

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        const [board, servicesBody, tax, ready] = await Promise.all([
          readWholeBoard(listQuery),
          loadShopServiceLines().catch(() => ({ services: [] })),
          getTaxonomy(),
          // Readiness is what matching uses; without it the standing falls
          // back to the board's own checklist.
          getSupplierReadiness().then(normalizeListingReadiness, () => null),
        ]);
        setListings(board.listings);
        setTotal(board.total);
        setPartial(board.partial);
        setServices(normalizeServiceLines(servicesBody));
        setTaxonomy(tax);
        setReadiness(ready);
        if (!listQuery.q && !listQuery.subcategoryCode) {
          setKindSource(board.listings);
        }
      } catch (err) {
        setListings([]);
        setError(listingErrorMessage(err, "Could not load your products."));
        if (err instanceof ApiError && err.status === 403) {
          setError("Products are only available to supplier accounts.");
        }
      } finally {
        setLoading(false);
      }
    }, [listQuery]),
  );

  useLiveReload(["catalog", "services"], load);

  useEffect(() => {
    void load();
  }, [load]);

  const hunting = isHunting(query);
  const kinds = kindsWithListings(kindSource.length ? kindSource : listings, taxonomy);
  const hasBoard = kindSource.length > 0 || total > 0;

  function ask(next: Partial<BoardQuery>) {
    setQuery((current) => ({ ...current, ...next }));
  }

  const standings = useMemo(
    () =>
      listings.map((listing) =>
        boardStanding(
          listing,
          boardContextFor(listing, services),
          shopApproved,
          readiness?.get(listing.id) ?? null,
        ),
      ),
    [listings, services, shopApproved, readiness],
  );
  const counts = standingCounts(standings);
  // Counted over the whole board, whatever the standing filter shows.
  const toCheck = listings.filter((listing) => listing.productionTimeReview?.required).length;
  const shown = orderByAttention(
    listings
      .map((listing, index) => ({ listing, standing: standings[index]! }))
      .filter((row) => matchesStanding(row.standing, query.standing)),
    (row) => row.standing,
  ).map((row) => row.listing);

  const onListingSaved = useCallback(async (saved: Listing) => {
    setListings((current) => current.map((row) => (row.id === saved.id ? saved : row)));
    setKindSource((current) => current.map((row) => (row.id === saved.id ? saved : row)));
    // Hiding a matchable listing does not change `boardStanding` until readiness
    // agrees it is off the board. Flip that locally, then read the server.
    setReadiness((current) => reflectHidden(current, saved));
    try {
      setReadiness(normalizeListingReadiness(await getSupplierReadiness()));
    } catch {
      /* The saved listing stays; the next load rereads readiness. */
    }
  }, []);
  const cut = query.standing !== "all" || query.kind !== "all";
  const empty = !loading && shown.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-caption text-text-muted m-0 -mt-1 max-w-2xl">
        Your work, the way clients see it. GRIDGO still decides which shop gets each job.
      </p>

      {/* The prototype's top row: the standing chips, then the page's one yellow button. */}
      <div className="flex flex-wrap items-center gap-3">
        {hasBoard || hunting ? (
          <StandingFilterBar
            value={query.standing}
            counts={loading ? null : counts}
            onChange={(standing) => ask({ standing })}
          />
        ) : null}
        {previewShop && previewShop.role !== "staff" && (
          <Button nativeButton={false} render={<Link href="/supplier/paper-prices" />}>
            Paper and prices
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {hasBoard || hunting ? (
            <div className="flex gap-1" role="group" aria-label="How to show listings">
              <ViewButton
                label="Show as photos"
                pressed={view === "wall"}
                onPress={() => setView("wall")}
              >
                <LayoutGrid aria-hidden />
              </ViewButton>
              <ViewButton
                label="Show as a list"
                pressed={view === "list"}
                onPress={() => setView("list")}
              >
                <List aria-hidden />
              </ViewButton>
            </div>
          ) : null}
          <Button variant="primary" nativeButton={false} render={<Link href={addHref} />}>
            <Plus data-icon="inline-start" aria-hidden />
            Add a listing
          </Button>
        </div>
      </div>

      <CheckProductsCard check={check} />

      {!shopApproved ? (
        <div className="rounded-card border-outline bg-surface flex flex-col gap-1 border p-4">
          <p
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-medium)" }}
          >
            The GRIDGO team is still reviewing your shop
          </p>
          <p className="text-body text-text-secondary m-0">
            Add your products while you wait. Clients see them the moment your shop is approved, and
            the GRIDGO team wants at least one finished product before then.
          </p>
        </div>
      ) : null}

      {toCheck > 0 ? (
        <div
          role="note"
          className="rounded-card border-warning bg-surface flex items-start gap-2 border p-4"
        >
          <TriangleAlert
            aria-hidden
            className="mt-0.5 size-[18px] shrink-0"
            style={{ color: "var(--color-warning)" }}
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p
              className="text-body text-text-primary m-0"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {PRODUCTION_TIME_REVIEW_TITLE}
            </p>
            <p className="text-body text-text-secondary m-0">
              {toCheck === 1
                ? "One product needs you to confirm how long it takes. It is marked below."
                : `${toCheck} products need you to confirm how long they take. They are marked below.`}{" "}
              Open each one and answer &ldquo;How long does this take?&rdquo; so clients are offered
              the right dates.
            </p>
          </div>
        </div>
      ) : null}

      {/* Finding, kind and sort only earn their row on a board too long to scan. */}
      {hunting || query.kind !== "all" || total > HUNT_TOOLS_FROM ? (
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-2">
          <div className="relative lg:max-w-xs lg:min-w-0 lg:flex-1">
            <Search
              aria-hidden
              className="text-text-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              value={query.q}
              maxLength={MAX_HUNT_LENGTH}
              onChange={(event) => ask({ q: event.target.value })}
              placeholder="Find a listing"
              aria-label="Find a listing"
              className="rounded-pill pl-9"
            />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Select
              value={query.kind}
              onValueChange={(value) => {
                if (typeof value === "string") ask({ kind: value });
              }}
            >
              <SelectTrigger className="w-auto min-w-40" aria-label="Kind of work">
                <SelectValue>
                  {query.kind === "all"
                    ? "All work"
                    : (kinds.find((entry) => entry.code === query.kind)?.name ?? "All work")}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All work</SelectItem>
                  {kinds.map((entry) => (
                    <SelectItem key={entry.code} value={entry.code}>
                      {entry.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              value={query.sort}
              onValueChange={(value) => {
                if (typeof value === "string") ask({ sort: value as CatalogueSort });
              }}
            >
              <SelectTrigger className="w-auto min-w-40" aria-label="Sort">
                <SelectValue>
                  Sort: {CATALOGUE_SORTS.find((entry) => entry.value === query.sort)?.label}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {CATALOGUE_SORTS.map((entry) => (
                    <SelectItem key={entry.value} value={entry.value}>
                      {entry.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
      ) : null}

      {error ? (
        <ErrorState
          title="Your listings could not load"
          body={error}
          action={<Button onClick={() => void load()}>Refresh</Button>}
        />
      ) : null}

      {loading ? (
        <div className={LISTING_GRID}>
          <Skeleton className="aspect-[4/3] rounded-card" />
          <Skeleton className="aspect-[4/3] rounded-card" />
          <Skeleton className="aspect-[4/3] rounded-card" />
          <Skeleton className="aspect-[4/3] rounded-card" />
        </div>
      ) : empty ? (
        <EmptyState
          title={hunting ? "No matches" : cut ? "Nothing in this cut" : "No listings yet"}
          body={
            hunting
              ? EMPTY_HUNT_SENTENCE
              : cut
                ? EMPTY_CUT_SENTENCE
                : "Add a listing so clients can see what you print."
          }
          action={
            hunting || cut ? (
              <Button onClick={() => setQuery(DEFAULT_BOARD_QUERY)}>Show everything</Button>
            ) : (
              <Button variant="primary" nativeButton={false} render={<Link href={addHref} />}>
                Add a listing
              </Button>
            )
          }
        />
      ) : view === "wall" ? (
        <div className={LISTING_GRID}>
          {shown.map((listing) => (
            <ListingCard
              key={listing.id}
              listing={listing}
              taxonomy={taxonomy}
              services={services}
              shopApproved={shopApproved}
              readiness={readiness?.get(listing.id) ?? null}
              onSaved={onListingSaved}
              {...templateCardProps(listing)}
            />
          ))}
        </div>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {shown.map((listing) => (
            <li key={listing.id}>
              <ListingCard
                listing={listing}
                taxonomy={taxonomy}
                services={services}
                shopApproved={shopApproved}
                readiness={readiness?.get(listing.id) ?? null}
                layout="row"
                onSaved={onListingSaved}
                {...templateCardProps(listing)}
              />
            </li>
          ))}
        </ul>
      )}

      {!loading && listings.length > 0 ? (
        <p className="text-caption text-text-muted m-0">
          {query.standing === "all"
            ? `${listingCountLine(total)} on this shop.`
            : `${shown.length} of ${listingCountLine(listings.length)}.`}
          {partial ? ` Showing the first ${listings.length}; search to find the rest.` : ""}
        </p>
      ) : null}
    </div>
  );
}

/** "1 listing", "12 listings": the page's word for what the shop offers. */
function listingCountLine(count: number): string {
  if (count === 0) return "No listings yet";
  return count === 1 ? "1 listing" : `${count} listings`;
}

/** More listings than this and the board shows Find a listing, kind and sort. */
const HUNT_TOOLS_FROM = 8;

/** As many ~14rem tiles as fit: four beside the rail at 1280, one on a phone. */
const LISTING_GRID = "grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,13.5rem),1fr))]";

/**
 * Every page of the board for this hunt, kind and sort, in board order. The
 * API pages at 50; a shop past `MAX_BOARD_PAGES` pages is told it sees a part.
 */
async function readWholeBoard(
  query: CatalogListQuery,
): Promise<{ listings: Listing[]; total: number; partial: boolean }> {
  const listings: Listing[] = [];
  let cursor: string | null = null;
  let total = 0;
  for (let page = 0; page < MAX_BOARD_PAGES; page += 1) {
    const body = normalizeBoardPage(await listCatalogItems({ ...query, cursor }));
    listings.push(...body.listings);
    total = body.total;
    cursor = body.nextCursor;
    if (!cursor) return { listings, total, partial: false };
  }
  return { listings, total, partial: true };
}

/**
 * Standings that currently have listings, plus All and the one selected, as
 * the prototype's chips: the six shared words (D9-A) with their counts. A zero
 * count is left out. On a phone the chips are one scrolling row, so the first
 * listing stays in view.
 */
function StandingFilterBar({
  value,
  counts,
  onChange,
}: {
  value: StandingFilter;
  counts: Record<StandingFilter, number> | null;
  onChange: (value: StandingFilter) => void;
}) {
  const options = standingChoices(counts, value);
  return (
    <div
      role="group"
      aria-label="Show listings by status"
      className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-2 overflow-x-auto px-3 pb-1 md:mx-0 md:w-auto md:flex-wrap md:overflow-visible md:p-0"
    >
      {options.map((option) => {
        const on = option.value === value;
        const count = counts ? counts[option.value] : null;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            aria-label={
              count != null
                ? `${option.label}, ${count === 1 ? "1 listing" : `${count} listings`}`
                : undefined
            }
            onClick={() => onChange(option.value)}
            data-testid={`standing-${option.value}`}
            className={cn(
              "rounded-pill inline-flex min-h-11 shrink-0 items-center gap-1.5 border px-4 text-sm transition-colors",
              on
                ? "bg-primary text-primary-foreground border-transparent"
                : "bg-surface text-text-primary border-outline hover:bg-surface-variant",
            )}
            style={{ fontFamily: "var(--font-bold)" }}
          >
            {option.label}
            {count != null ? (
              <span className="gg-shop-num" aria-hidden>
                {count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * A shop hide is not a review. Until readiness is reread, a listing just taken
 * off the board must not keep reading as Live because matching last saw it ready.
 * Putting one back waits for that reread. A take-down is left untouched.
 */
function reflectHidden(
  readiness: Map<string, ListingReadiness> | null,
  saved: Listing,
): Map<string, ListingReadiness> | null {
  if (!readiness || saved.onTheBoard || saved.suspendReason) return readiness;
  const next = new Map(readiness);
  const prev = next.get(saved.id);
  const missing = prev?.missing ?? [];
  if (missing.some((step) => step.code === "item_inactive")) {
    next.set(saved.id, { ready: false, missing });
    return next;
  }
  next.set(saved.id, {
    ready: false,
    missing: [
      {
        code: "item_inactive",
        message: "This product is hidden.",
        action: "activate_listing",
      },
      ...missing,
    ],
  });
  return next;
}

/** An icon-only view switch: its name on hover and focus, and to screen readers. */
function ViewButton({
  label,
  pressed,
  onPress,
  children,
}: {
  label: string;
  pressed: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={pressed ? "default" : "outline"}
            size="icon"
            aria-label={label}
            aria-pressed={pressed}
            onClick={onPress}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
