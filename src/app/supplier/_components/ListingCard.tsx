"use client";

import { useId, useState } from "react";
import Link from "next/link";

import { SamplePhoto } from "@/app/supplier/_components/SamplePhoto";
import { ListingPreviewBody } from "@/app/supplier/_components/ListingPreviewBody";
import { listingErrorMessage } from "@/app/supplier/_lib/listings-api";
import { OrderTypeLabel } from "@/components/shop/OrderLabels";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusChip, StatusMark } from "@/components/ui/StatusChip";
import {
  listAcceptedFileFormats,
  listCatalogItemPrepSteps,
  updateCatalogItem,
} from "@/lib/api/client";
import {
  boardContextFor,
  boardStanding,
  CHANGES_IN_REVIEW_NOTE,
  effectiveMinimumTurnaround,
  effectiveTurnaround,
  normalizeListing,
  normalizePrepSteps,
  priceLine,
  printerCapLine,
  type BoardStanding,
  type Listing,
  type ListingReadiness,
  type PrepStep,
  type ServiceLine,
} from "@/lib/listings";
import type { Taxonomy } from "@/lib/api/types";
import { readyInLine } from "@/lib/production-time";
import type { TemplateStanding } from "@/lib/product-templates";
import { PRODUCTION_TIME_REVIEW_TITLE } from "@/lib/production-time-choice";

type Props = {
  listing: Listing;
  taxonomy: Taxonomy | null;
  services: ServiceLine[];
  shopApproved: boolean;
  /** This listing's entry from `GET /me/supplier-readiness`, when it loaded. */
  readiness?: ListingReadiness | null;
  layout?: "tile" | "row";
  /**
   * Draw the tile without its link — the editor shows the shop what a client
   * will see, fed from the unsaved draft, and that picture must not navigate.
   */
  preview?: boolean;
  /** The board replaces this listing after Hide, then rereads readiness. */
  onSaved?: (listing: Listing) => void | Promise<void>;
  /** A GRIDGO template's stock photo, for a product with no photo of its own. */
  stockPhotoSrc?: string | null;
  /** Where Edit opens: a template product opens its price table. */
  editHref?: string;
  /**
   * A template product's standing in the words of gridgo-supplier#268 (Price
   * check today, Prices to confirm, Needs a price…). Live keeps the board's own.
   */
  templateStanding?: TemplateStanding | null;
};

type ClientFormats = Awaited<ReturnType<typeof listAcceptedFileFormats>>;

export function ListingCard({
  listing,
  taxonomy,
  services,
  shopApproved,
  readiness,
  layout = "tile",
  preview = false,
  onSaved,
  stockPhotoSrc = null,
  editHref,
  templateStanding = null,
}: Props) {
  const href = editHref ?? `/supplier/catalogue/${listing.id}`;
  const context = boardContextFor(listing, services);
  const standing = boardStanding(listing, context, shopApproved, readiness);
  const first = listing.photos[0];
  const readyIn = readyInLine(
    effectiveTurnaround(listing, context.inheritedTurnaround),
    effectiveMinimumTurnaround(listing),
  );
  const cap = printerCapLine(listing.printerMaxWidthFeet);
  const takenDown = Boolean(listing.suspendReason);
  const hideLabel = takenDown || listing.onTheBoard ? "Hide" : "Put it back";
  const hideHintId = useId();
  const [hiding, setHiding] = useState(false);
  const [hideError, setHideError] = useState<string | null>(null);
  const [clientOpen, setClientOpen] = useState(false);
  const [clientSteps, setClientSteps] = useState<PrepStep[] | null>(null);
  const [clientFormats, setClientFormats] = useState<ClientFormats | null>(null);

  const photo = (
    <SamplePhoto
      fileId={first?.fileId}
      src={first ? null : stockPhotoSrc}
      alt={first?.altText ?? listing.name}
      emptyLabel={layout === "row" ? "No photo" : "No photo yet"}
      className={
        layout === "row" ? "aspect-auto size-[5.5rem] shrink-0 md:size-[6.5rem]" : "aspect-[2/1]"
      }
    />
  );

  const name = listing.name || "Untitled product";
  const title = (
    <p
      className="text-body text-text-primary m-0 min-w-0 flex-1 line-clamp-2"
      style={{ fontFamily: "var(--font-bold)" }}
    >
      {preview ? (
        name
      ) : (
        <Link
          href={href}
          className="text-text-primary no-underline hover:underline"
        >
          {name}
        </Link>
      )}
    </p>
  );

  // An Add products Documents or Plans table with Express prices: the ticket's Express label.
  const identity = (
    <div className="flex min-w-0 items-start gap-2">
      {title}
      {listing.hasExpressPricing === true ? (
        <span className="shrink-0">
          <OrderTypeLabel type="express" />
        </span>
      ) : null}
    </div>
  );
  const price = (
    <p className="gg-shop-num text-body text-text-primary m-0" data-testid="listing-price">
      {priceLine(listing)}
    </p>
  );
  const quote = (
    <>
      {cap ? <p className="text-caption text-text-secondary m-0">{cap}</p> : null}
      <p className="text-caption text-text-muted m-0">{readyIn}</p>
      {/* Express is now Same day; a listing still flagged asks the shop to check it. */}
      {listing.productionTimeReview?.required ? (
        <span className="flex">
          <StatusChip tone="warning" icon="triangle-alert" label={PRODUCTION_TIME_REVIEW_TITLE} />
        </span>
      ) : null}
    </>
  );
  const status =
    templateStanding && templateStanding.label !== "Live" ? (
      <span className="flex flex-col gap-1">
        <span className="flex">
          <StatusChip
            tone={templateStanding.tone}
            label={templateStanding.label}
            icon={templateStanding.icon}
          />
        </span>
        {templateStanding.detail ? (
          <p className="text-caption text-text-secondary m-0 line-clamp-2">
            {templateStanding.detail}
          </p>
        ) : null}
      </span>
    ) : preview && standing.kind === "live" ? null : (
      <CardStatus standing={standing} />
    );

  /**
   * The editor's board switch: PATCH `active` only. That field does not open
   * a review. A GRIDGO take-down is not a hide, so this does not send
   * `active: true` while `suspendReason` is set.
   */
  async function hide() {
    if (takenDown || hiding) return;
    setHiding(true);
    setHideError(null);
    try {
      const saved = normalizeListing(
        await updateCatalogItem(listing.id, listing.version, {
          active: !listing.onTheBoard,
        }),
      );
      if (!saved) throw new Error("unreadable");
      await onSaved?.(saved);
    } catch (err) {
      setHideError(listingErrorMessage(err, "Could not update this product."));
    } finally {
      setHiding(false);
    }
  }

  async function openClientView() {
    setClientOpen(true);
    if (clientSteps && clientFormats) return;
    const [stepsBody, formatList] = await Promise.all([
      listCatalogItemPrepSteps(listing.id).catch(() => ({ prepSteps: [] })),
      listAcceptedFileFormats().catch(() => []),
    ]);
    setClientSteps(normalizePrepSteps(stepsBody));
    setClientFormats(formatList);
  }

  // Quiet text actions, as on the prototype's listing cards: the page keeps
  // its one yellow button for Add a listing.
  const actions = preview ? null : (
    <div className="mt-auto flex flex-col gap-1 pt-1">
      <div className="-ml-1 flex flex-wrap items-center gap-x-1">
        <Link href={href} className={TEXT_ACTION}>
          Edit
        </Link>
        <button
          type="button"
          className={TEXT_ACTION}
          disabled={takenDown || hiding}
          aria-describedby={takenDown ? hideHintId : undefined}
          onClick={() => void hide()}
        >
          {hideLabel}
        </button>
        <button type="button" className={TEXT_ACTION} onClick={() => void openClientView()}>
          View as client
        </button>
      </div>
      {takenDown ? (
        <p id={hideHintId} className="text-caption text-text-secondary m-0">
          Only GRIDGO can put this back on the board.
        </p>
      ) : null}
      {hideError ? (
        <p className="text-caption text-destructive m-0" role="alert">
          {hideError}
        </p>
      ) : null}
    </div>
  );

  const clientDialog = preview ? null : (
    <Dialog open={clientOpen} onOpenChange={setClientOpen}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader className="pr-8">
          <DialogTitle className="text-overline text-text-muted uppercase">
            What clients see
          </DialogTitle>
          <DialogDescription>{name}</DialogDescription>
        </DialogHeader>
        {clientSteps && clientFormats ? (
          <ListingPreviewBody
            listing={listing}
            taxonomy={taxonomy}
            services={services}
            prepSteps={clientSteps}
            formats={clientFormats}
          />
        ) : (
          <p className="text-body text-text-secondary m-0">Opening what clients see.</p>
        )}
      </DialogContent>
    </Dialog>
  );

  if (layout === "row") {
    return (
      <div className="rounded-card border-outline bg-surface grid grid-cols-[5.5rem_minmax(0,1fr)] items-start overflow-hidden border md:grid-cols-[6.5rem_minmax(0,1fr)]">
        {photo}
        <div className="flex min-w-0 flex-col gap-1 p-2 pl-3">
          <div className="grid min-w-0 items-start gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-1">
              {identity}
              {status}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              {price}
              {quote}
            </div>
          </div>
          {actions}
        </div>
        {clientDialog}
      </div>
    );
  }

  return (
    <div
      data-testid={preview ? "listing-preview" : undefined}
      className="rounded-card border-outline bg-surface flex flex-col overflow-hidden border"
    >
      {photo}
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        {identity}
        {price}
        {status}
        {quote}
        {actions}
      </div>
      {clientDialog}
    </div>
  );
}

/** Edit, Hide and View as client: underlined words with the 44px floor. */
const TEXT_ACTION = cn(
  "text-body text-text-primary inline-flex min-h-11 items-center px-1 underline underline-offset-[3px] [font-family:var(--font-bold)]",
  "decoration-1 hover:decoration-2 disabled:cursor-not-allowed disabled:text-text-muted disabled:no-underline",
);

/**
 * One status. A live listing whose edit is in review stays Live, and the
 * same line carries `CHANGES_IN_REVIEW_NOTE` — clients still see the approved
 * version. No second chip, and no new standing.
 */
function CardStatus({ standing }: { standing: BoardStanding }) {
  if (standing.kind === "live" && standing.secondary === "pending_review") {
    return (
      <p
        data-status-line
        role="status"
        className="text-caption m-0 flex flex-wrap items-baseline gap-x-1.5"
      >
        <StatusMark tone="success" label={standing.label} icon="circle-check" />
        <span className="text-text-secondary">{CHANGES_IN_REVIEW_NOTE}</span>
      </p>
    );
  }

  if (standing.kind === "live" && standing.secondary === "needs_changes") {
    return (
      <p
        data-status-line
        role="status"
        className="text-caption m-0 flex flex-wrap items-baseline gap-x-1.5"
      >
        <StatusMark tone="success" label="Live" icon="circle-check" />
        <span className="text-text-secondary">
          {standing.note ? `Needs changes. ${standing.note}` : "Needs changes."}
        </span>
      </p>
    );
  }

  return (
    <div data-status-line className="flex flex-col items-start gap-1">
      <StatusChip tone={standing.tone} label={standing.label} icon={standing.icon} />
      {standing.note ? (
        <p className="text-caption text-text-secondary m-0 line-clamp-2">{standing.note}</p>
      ) : null}
    </div>
  );
}
