import { formatDateTime, formatPhp } from "@/lib/format";
import type { Taxonomy } from "@/lib/api/types";
import { addOns, type Listing } from "@/lib/listings";
import {
  hasPriceTable,
  minimumOrderLine,
  splitAcceptedFormats,
  unitDisplayName,
} from "@/lib/listing-price-table";
import { ListingPriceTable } from "@/components/supplier-products/ListingPriceTable";
import { StatusChip } from "@/components/ui/StatusChip";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { expressFactLine } from "@/lib/express";
import {
  PRODUCTION_TIME_REVIEW_TITLE,
  choiceLine,
  reviewReasonStaffLine,
} from "@/lib/production-time-choice";
import {
  listingBoardState,
  listingReviewState,
  listingPriceLine,
  shopLabel,
  specSummary,
  type StaffShop,
} from "@/lib/supplier-products";

export function productTypeName(taxonomy: Taxonomy | null, code: string): string {
  const name = taxonomy?.subcategories?.find((job) => job.code === code)?.name;
  return name || code || "Unknown product type";
}

/** The listing as Super Admin reads it on the detail page: shop first, then what clients see. */
export function SupplierProductFacts({
  shop,
  listing,
  taxonomy,
}: {
  shop: StaffShop;
  listing: Listing;
  taxonomy: Taxonomy | null;
}) {
  const board = listingBoardState(listing);
  const review = listingReviewState(listing);
  const isTable = hasPriceTable(listing);
  const accepted = isTable ? splitAcceptedFormats(listing) : null;
  const extras = isTable ? addOns(listing) : [];
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="text-body text-text-secondary m-0" data-testid="listing-shop">
          {shopLabel(shop)}
        </p>
        <h1 className="text-h2 text-text-primary m-0">
          {listing.name || "Untitled listing"}
        </h1>
        <div className="flex flex-wrap items-center gap-3">
          <StatusChip tone={board.tone} icon={board.icon} label={board.label} />
          {review ? (
            <StatusChip tone={review.tone} icon={review.icon} label={review.label} />
          ) : null}
          {listing.express ? (
            <ExpressChip />
          ) : listing.addProductsExpress ? (
            <StatusChip tone="neutral" icon="zap" label="Express only" />
          ) : null}
          {listing.productionTimeReview?.required ? (
            <StatusChip tone="warning" icon="triangle-alert" label={PRODUCTION_TIME_REVIEW_TITLE} />
          ) : null}
          <span className="text-caption text-text-muted">
            Last change {formatDateTime(listing.updatedAt)}
          </span>
        </div>
      </div>
      <dl className="m-0 grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
        <dt className="text-caption text-text-muted">Product type</dt>
        <dd className="text-body text-text-primary m-0">
          {productTypeName(taxonomy, listing.subcategoryCode)}
        </dd>
        <dt className="text-caption text-text-muted">Price</dt>
        <dd className="text-body text-text-primary m-0 tabular-nums">
          {listingPriceLine(listing)}
        </dd>
        {isTable ? (
          <>
            <dt className="text-caption text-text-muted">Unit</dt>
            <dd className="text-body text-text-primary m-0">{unitDisplayName(listing)}</dd>
            <dt className="text-caption text-text-muted">Minimum order</dt>
            <dd className="text-body text-text-primary m-0 tabular-nums">
              {minimumOrderLine(listing)}
            </dd>
          </>
        ) : null}
        {listing.productionTime !== undefined ? (
          <>
            <dt className="text-caption text-text-muted">Production time</dt>
            <dd className="text-body text-text-primary m-0">
              {choiceLine(listing.productionTime)}
              {listing.productionTimeReview?.reasons.length ? (
                <span className="text-caption text-text-secondary block">
                  Shop asked to check:{" "}
                  {listing.productionTimeReview.reasons.map(reviewReasonStaffLine).join(", ")}
                </span>
              ) : null}
            </dd>
          </>
        ) : null}
        {!isTable ? (
          <>
            <dt className="text-caption text-text-muted">Specs</dt>
            <dd className="text-body text-text-primary m-0">{specSummary(listing)}</dd>
          </>
        ) : null}
        {listing.express != null || listing.addProductsExpress ? (
          <>
            <dt className="text-caption text-text-muted">Express</dt>
            <dd className="text-body text-text-primary m-0">
              {!listing.express && listing.addProductsExpress
                ? "Express only (not sold as a regular order)"
                : expressFactLine(Boolean(listing.express))}
            </dd>
          </>
        ) : null}
        {accepted ? (
          <>
            <dt className="text-caption text-text-muted">Accepted files</dt>
            <dd className="text-body text-text-primary m-0">
              {accepted.files.length ? accepted.files.join(", ") : "None"}
            </dd>
            <dt className="text-caption text-text-muted">Accepted links</dt>
            <dd className="text-body text-text-primary m-0">
              {accepted.links.length ? accepted.links.join(", ") : "None"}
            </dd>
          </>
        ) : null}
      </dl>
      {isTable ? <ListingPriceTable listing={listing} /> : null}
      {extras.length ? (
        <div className="flex flex-col gap-2">
          <h2
            className="text-body text-text-primary m-0"
            style={{ fontFamily: "var(--font-medium)" }}
          >
            Add-ons
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {extras.map((group) => {
              const options = group.options.filter((option) => option.active);
              return (
                <li
                  key={group.id}
                  className="border-outline flex flex-col gap-1 rounded-[var(--radius-field)] border p-3"
                >
                  <p className="text-body text-text-primary m-0" style={{ fontFamily: "var(--font-medium)" }}>
                    {group.name}
                  </p>
                  {options.length ? (
                    <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
                      {options.map((option) => (
                        <li
                          key={option.id}
                          className="text-caption text-text-primary bg-muted rounded-full px-2.5 py-1 tabular-nums"
                        >
                          {option.label}
                          {option.priceModifierMinor
                            ? ` ${option.priceModifierMinor > 0 ? "+" : "−"}${formatPhp(Math.abs(option.priceModifierMinor))}`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-caption text-text-muted m-0">No active choice</p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      {!isTable || listing.photos.length > 0 ? <PhotoStrip listing={listing} /> : null}
    </div>
  );
}

function PhotoStrip({ listing }: { listing: Listing }) {
  if (!listing.photos.length) {
    return <p className="text-caption text-text-muted m-0">No sample photos</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Sample photos">
      {listing.photos.map((photo) => (
        <li key={photo.fileId}>
          {photo.downloadUrl ? (
            // Signed, short-lived file URLs: next/image would proxy and cache them.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo.downloadUrl}
              alt={photo.altText || listing.name}
              className="border-outline size-24 rounded-md border object-cover"
            />
          ) : (
            <span className="border-outline text-text-muted inline-flex size-24 items-center justify-center rounded-md border text-caption">
              Photo not available
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
