/**
 * Operations review of shop listings and new product-type requests
 * (gridgoph/gridgo-supplier#97, API gridgo-api#154). Contract: gridgo-api
 * docs/SUPPLIER_CATALOG_API.md#listing-review-and-product-type-picker.
 *
 * Pure on purpose: the desk (`src/components/listing-reviews/`) renders what
 * this module decides. A listing reaches clients only once a reviewer approves
 * it, and approval is an explicit attestation that no photo carries a
 * watermark, logo or shop branding.
 */

import type { ReviewQueueStatus } from "@/lib/api/client";
import { formatPhp } from "@/lib/format";
import { hasPriceTable, minimumOrderLine } from "@/lib/listing-price-table";
import {
  fromPriceMinor,
  normalizeListing,
  priceLine,
  specs,
  type Listing,
} from "@/lib/listings";
import { layoutsLine, sameLayouts } from "@/lib/print-layout";
import type { StatusIconName, StatusTone } from "@/lib/order-state";
import {
  priceRowsFromItem,
  stockPhotoSrc,
  templateFactsOf,
  type PriceFlag,
  type TemplateFacts,
} from "@/lib/product-templates";

type ExpressPrice = { label: string; priceMinor: number; unit: "page" | "sheet" };

export type ReviewEntry = {
  listing: Listing;
  expressPrices?: ExpressPrice[];
  /** `reviewBlockers` codes: what stops an approval right now. */
  blockers: string[];
  /** `item.template` on a template product (gridgo-supplier#268); absent otherwise. */
  template?: TemplateFacts | null;
  /** A template product's full prices, rebuilt from the item. */
  prices?: { optionKey: string; priceMinor: number }[];
  /** GRIDGO's stock photo on a template product with no photo of its own. */
  stockPhoto?: string | null;
};

export type ReviewPage = { entries: ReviewEntry[]; nextCursor: string | null };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/** Express has per-paper document rates and per-type, per-size plan rates. */
function expressPriceRows(
  pricing: Listing["expressPricing"],
  comparison?: Listing["expressPricing"],
): ExpressPrice[] {
  if (!isRecord(pricing)) return [];
  const rows: ExpressPrice[] = [];
  function add(label: string, price: unknown, unit: ExpressPrice["unit"]) {
    if (typeof price === "number" && Number.isSafeInteger(price) && price > 0) {
      rows.push({ label, priceMinor: price, unit });
    }
  }

  const papers = { a4: "A4", short: "Short", long: "Long", a3: "A3" };
  for (const [paper, label] of Object.entries(papers)) {
    const rates = pricing[paper];
    if (!isRecord(rates)) continue;
    add(`${label} · B&W`, rates.bw, "page");
    // Ask for price writes the shop's one Colour answer to both tiers.
    // If either version has separate tiers, compare both versions by tier.
    const other = comparison?.[paper];
    if (rates.light === rates.full && (!isRecord(other) || other.light === other.full)) {
      add(`${label} · Colour`, rates.full, "page");
    } else {
      add(`${label} · Light colour`, rates.light, "page");
      add(`${label} · Full colour`, rates.full, "page");
    }
  }

  if (isRecord(pricing.plans)) {
    const types = {
      whiteprint: "Whiteprint",
      blue_ink: "Blue ink",
      blue_paper: "Blue paper",
    };
    for (const [type, label] of Object.entries(types)) {
      const sizes = pricing.plans[type];
      if (!isRecord(sizes)) continue;
      for (const [size, rates] of Object.entries(sizes)) {
        if (!isRecord(rates)) continue;
        const paper = size.toUpperCase().replace("X", "×");
        if (type === "whiteprint") {
          add(`${paper} · ${label} B&W`, rates.bw, "sheet");
          add(`${paper} · ${label} colour`, rates.colour, "sheet");
        } else {
          add(`${paper} · ${label}`, rates.blue, "sheet");
        }
      }
    }
  }
  return rows;
}

export function normalizeReviewPage(body: unknown): ReviewPage {
  const raw = isRecord(body) ? body : {};
  const entries = (Array.isArray(raw.items) ? raw.items : []).flatMap((item, index) => {
    const listing = normalizeListing(item, index);
    if (!listing) return [];
    const blockers =
      isRecord(item) && Array.isArray(item.reviewBlockers)
        ? item.reviewBlockers.filter((code): code is string => typeof code === "string")
        : [];
    const template = templateFactsOf(item);
    const expressPrices = expressPriceRows(listing.expressPricing);
    return [
      {
        listing,
        blockers,
        expressPrices,
        ...(template && {
          template,
          prices: priceRowsFromItem(item),
          stockPhoto: stockPhotoSrc(item),
        }),
      },
    ];
  });
  return { entries, nextCursor: text(raw.nextCursor) };
}

/** A change to a listing clients can already see, not a new listing. */
export function isRevision(listing: Pick<Listing, "hasApprovedVersion">): boolean {
  return listing.hasApprovedVersion === true;
}

const BLOCKER_SENTENCE: Record<string, string> = {
  owning_service: "It is not under one of the shop's own service lines.",
  name: "It has no name.",
  base_price: "It has no valid price.",
  subcategory: "It has no product type.",
  printer_max_width_feet: "The printer's maximum width is not set.",
  accepted_file_formats: "It accepts no artwork formats.",
  photo: "It has no fully uploaded sample photo.",
  specs_required: "It has no spec a client picks from, with at least one variant.",
};

/** Plain words for one `reviewBlockers` code. */
export function blockerSentence(code: string, listing?: Listing): string {
  if (code.startsWith("option_group")) {
    const id = code.split(":")[1];
    const group = id ? listing?.groups.find((entry) => entry.id === id) : null;
    return group
      ? `“${group.name}” has no active choice.`
      : "A spec or add-on has no active choice.";
  }
  return BLOCKER_SENTENCE[code] ?? "Something the API checks is still missing.";
}

/**
 * The contractual photo rule, one tick per thing to look for. Every box ticked
 * is what `photosUnbranded: true` attests to; it is never sent otherwise.
 */
export const PHOTO_RULE_CHECKS = [
  {
    id: "watermark",
    label: "No watermark",
    detail: "No stamped name, URL or pattern over the print.",
  },
  {
    id: "logo",
    label: "No logo",
    detail: "No shop logo in a corner, on a sign or on packaging.",
  },
  {
    id: "branding",
    label: "No shop branding",
    detail: "No shop name, phone number, page handle, QR code or address.",
  },
] as const;

export type PhotoRuleCheck = (typeof PHOTO_RULE_CHECKS)[number]["id"];

export function photoRuleComplete(ticked: ReadonlySet<string>): boolean {
  return PHOTO_RULE_CHECKS.every((check) => ticked.has(check.id));
}

/**
 * A template product whose only change is its prices (gridgo-supplier#268):
 * the panel reads as a price check, not a listing review.
 */
export function isPriceCheck(entry: Pick<ReviewEntry, "template">): boolean {
  return Boolean(entry.template?.managed && entry.template.priceOnly);
}

/**
 * A price check on a product that shows only GRIDGO's stock photos: no shop
 * photo to check, so Approve skips the three photo checks and sends no
 * `photosUnbranded` (the API allows that for exactly this case).
 */
export function skipsPhotoChecks(entry: Pick<ReviewEntry, "template" | "listing">): boolean {
  return isPriceCheck(entry) && entry.listing.photos.length === 0;
}

/** Why Approve is not pressable yet, or null when it is. */
export function approveBlocker(
  entry: ReviewEntry,
  ticked: ReadonlySet<string>,
): string | null {
  if (entry.listing.reviewStatus !== "pending")
    return "Only a listing waiting for review can be approved.";
  if (entry.blockers.length)
    return "The shop has to finish this listing before it can be approved.";
  if (isPriceCheck(entry) && entry.template?.shopConfirmed === false)
    return "The shop has not confirmed these prices yet. GRIDGO prepared them; the shop confirms first.";
  if (skipsPhotoChecks(entry)) return null;
  if (!photoRuleComplete(ticked)) return "Tick every photo check to approve.";
  return null;
}

/**
 * The approval body. The photo attestation is sent only when a person
 * ticked the photo checks; a stock-photo price check has none to make.
 */
export function approvalDecision(
  entry: Pick<ReviewEntry, "template" | "listing">,
): { status: "approved"; photosUnbranded: true } | { status: "approved" } {
  return skipsPhotoChecks(entry) ? { status: "approved" } : { status: "approved", photosUnbranded: true };
}

/** One row of a price check: the option as the shop names it, its full price, and any unusual-price flag. */
export type PriceCheckRow = {
  optionKey: string;
  label: string;
  priceMinor: number;
  flag: PriceFlag | null;
};

/**
 * The full price table of a template product under check. Labels come from
 * the item's own options (through `template.optionKeys`), so the reviewer
 * reads what clients will read.
 */
export function priceCheckRows(entry: Pick<ReviewEntry, "listing" | "template" | "prices">): PriceCheckRow[] {
  const facts = entry.template;
  if (!facts) return [];
  const labelOf = new Map<string, string>();
  for (const group of entry.listing.groups)
    for (const option of group.options) {
      const key = facts.optionKeys[option.id];
      if (key) labelOf.set(key, option.label);
    }
  const flags = new Map((facts.priceCheck?.flags ?? []).map((f) => [f.optionKey, f]));
  return (entry.prices ?? []).map((row) => ({
    optionKey: row.optionKey,
    label: labelOf.get(row.optionKey) ?? row.optionKey,
    priceMinor: row.priceMinor,
    flag: flags.get(row.optionKey) ?? null,
  }));
}

/**
 * The listings queue order: waiting price checks first, by their Manila
 * target day (oldest target first), then everything else newest first.
 */
export function reviewQueueOrder(entries: readonly ReviewEntry[]): ReviewEntry[] {
  // A listing the shop has not finished is not work yet: it goes last, under
  // its own heading, newest first like the rest.
  const unfinished = newestFirst(entries.filter(isUnfinished));
  const ready = entries.filter((e) => !isUnfinished(e));
  const checks = ready
    .filter((e) => isPriceCheck(e) && e.listing.reviewStatus === "pending")
    .sort((a, b) => {
      const at = a.template?.priceCheck?.targetBy ?? "9999-12-31";
      const bt = b.template?.priceCheck?.targetBy ?? "9999-12-31";
      return (
        at.localeCompare(bt) ||
        String(a.template?.priceCheck?.submittedAt ?? "").localeCompare(String(b.template?.priceCheck?.submittedAt ?? ""))
      );
    });
  const rest = newestFirst(ready.filter((e) => !checks.includes(e)));
  return [...checks, ...rest, ...unfinished];
}

/**
 * Waiting, but the API still lists `reviewBlockers` (no price, no photo…):
 * nothing to decide until the shop finishes it, so it is not counted as work.
 */
export function isUnfinished(entry: Pick<ReviewEntry, "listing" | "blockers">): boolean {
  return entry.listing.reviewStatus === "pending" && entry.blockers.length > 0;
}

/** Waiting listings a reviewer can decide now: the Waiting count and the rail's. */
export function reviewableCount(
  entries: readonly Pick<ReviewEntry, "listing" | "blockers">[],
): number {
  return entries.filter((entry) => !isUnfinished(entry)).length;
}

/** The API caps a send-back reason at 2,000 characters. */
export const REVIEW_REASON_MAX = 2000;

/**
 * Ready-made reasons, written for the shop to read. A reviewer can pick one
 * and edit it; the shop sees exactly what is sent.
 */
export const SEND_BACK_REASONS = [
  "A sample photo shows a watermark, logo or shop branding. Replace it with a plain photo of the print.",
  "The photos do not show this product. Add a clear photo of the actual print.",
  "Add the specs and variants a client chooses from, like size, paper or finish.",
  "The price does not match the specs or the pricing unit. Check the price and the unit.",
  "The name or description does not say what the client is ordering. Make it specific.",
] as const;

/** Ready-made reasons for a product-type request the desk does not add. */
export const PRODUCT_TYPE_SEND_BACK_REASONS = [
  "GRIDGO already lists this product type. Pick it from the product types when you add a listing.",
  "Tell us more: what the product is, the sizes or materials, and what clients order it for.",
  "GRIDGO does not offer this kind of product yet.",
] as const;

export const REVIEW_STATUS_TABS: readonly { value: ReviewQueueStatus; label: string }[] =
  [
    { value: "pending", label: "Waiting" },
    { value: "needs_revision", label: "Sent back" },
    { value: "approved", label: "Approved" },
  ];

/**
 * The listing queue's views. "Not finished" is the API's waiting listings that
 * still carry `reviewBlockers`: they wait on the shop, not on a reviewer, so
 * they sit in their own view rather than among the work.
 */
export type ListingQueueView = ReviewQueueStatus | "unfinished";

export const LISTING_QUEUE_TABS: readonly { value: ListingQueueView; label: string }[] = [
  { value: "pending", label: "Waiting" },
  { value: "unfinished", label: "Not finished" },
  { value: "needs_revision", label: "Sent back" },
  { value: "approved", label: "Approved" },
];

/** Which API status a queue view reads: "Not finished" is part of waiting. */
export function apiStatusOf(view: ListingQueueView): ReviewQueueStatus {
  return view === "unfinished" ? "pending" : view;
}

/** The waiting listings a view shows, in queue order. */
export function waitingEntriesFor(
  view: "pending" | "unfinished",
  entries: readonly ReviewEntry[],
): ReviewEntry[] {
  return reviewQueueOrder(entries).filter((entry) =>
    view === "unfinished" ? isUnfinished(entry) : !isUnfinished(entry),
  );
}

/**
 * A queue row's price. A listing that works out to ₱0.00 (no base price and no
 * priced required option) says so in words instead of "From ₱0.00", so a
 * reviewer sees a missing price rather than a free product.
 */
export function queuePriceLine(listing: Listing): string {
  if (!listing.pricedByColour && fromPriceMinor(listing) === 0) {
    return "No price yet: it works out to ₱0.00";
  }
  return priceLine(listing);
}

export type ReviewKind = "all" | "new" | "revision";

export const REVIEW_KIND_OPTIONS: readonly { value: ReviewKind; label: string }[] = [
  { value: "all", label: "New and changes" },
  { value: "new", label: "New listings" },
  { value: "revision", label: "Changes to live listings" },
];

export type ReviewFilters = {
  q: string;
  kind: ReviewKind;
  supplierId: string;
  subcategoryCode: string;
};

export const DEFAULT_REVIEW_FILTERS: ReviewFilters = {
  q: "",
  kind: "all",
  supplierId: "",
  subcategoryCode: "",
};

export function reviewFiltersSet(filters: ReviewFilters): boolean {
  return Boolean(
    filters.q.trim() ||
    filters.kind !== "all" ||
    filters.supplierId ||
    filters.subcategoryCode,
  );
}

/**
 * The queue endpoint has no search or shop filter, so the desk reads every
 * page of a state and narrows it here. `shopName` resolves supplier ids.
 */
export function filterReviewEntries(
  entries: readonly ReviewEntry[],
  filters: ReviewFilters,
  shopName: (supplierId: string | null) => string,
  typeName: (code: string) => string,
): ReviewEntry[] {
  const q = filters.q.trim().toLowerCase();
  return entries.filter(({ listing }) => {
    if (filters.kind === "new" && isRevision(listing)) return false;
    if (filters.kind === "revision" && !isRevision(listing)) return false;
    if (filters.supplierId && listing.supplierId !== filters.supplierId) return false;
    if (filters.subcategoryCode && listing.subcategoryCode !== filters.subcategoryCode) {
      return false;
    }
    if (!q) return true;
    return [listing.name, shopName(listing.supplierId), typeName(listing.subcategoryCode)]
      .join(" ")
      .toLowerCase()
      .includes(q);
  });
}

/**
 * Newest first: a listing just sent in, or just changed, leads the queue
 * (issue report 5B001D9C). `updatedAt` moves on every submission and change.
 */
export function newestFirst(entries: readonly ReviewEntry[]): ReviewEntry[] {
  return [...entries].sort((a, b) =>
    String(b.listing.updatedAt ?? "").localeCompare(String(a.listing.updatedAt ?? "")),
  );
}

export type ReviewChip = { label: string; tone: StatusTone; icon: StatusIconName };

export function reviewChip(entry: ReviewEntry): ReviewChip {
  const { listing } = entry;
  if (listing.reviewStatus === "needs_revision") {
    return { label: "Sent back", tone: "warning", icon: "square-pen" };
  }
  if (listing.reviewStatus === "approved") {
    return { label: "Approved", tone: "success", icon: "circle-check" };
  }
  if (entry.blockers.length) {
    return { label: "Not finished", tone: "neutral", icon: "circle-dashed" };
  }
  if (isPriceCheck(entry)) {
    return entry.template?.shopConfirmed === false
      ? { label: "Price check, shop to confirm", tone: "neutral", icon: "clock" }
      : { label: "Price check", tone: "info", icon: "clock" };
  }
  return { label: "Ready to review", tone: "info", icon: "clock" };
}

/** "Change to a live listing" or "New listing". */
export function reviewKindLabel(listing: Pick<Listing, "hasApprovedVersion">): string {
  return isRevision(listing) ? "Change to a live listing" : "New listing";
}

export function reviewCountLine(shown: number, total: number, filtered: boolean): string {
  const noun = total === 1 ? "listing" : "listings";
  if (filtered) return `${shown} of ${total} ${noun}`;
  return `${total} ${noun}`;
}

export type ListingChange = { label: string; before: string; after: string };

function expressRates(listing: Listing, other: Listing) {
  const rows = expressPriceRows(listing.expressPricing, other.expressPricing);
  return new Map(rows.map((row) => [row.label, row]));
}

function rateLine(rate: ExpressPrice) {
  return `${formatPhp(rate.priceMinor)} per ${rate.unit}`;
}

function specLines(listing: Listing): Map<string, string> {
  return new Map(
    specs(listing).map((group) => [
      group.name,
      group.options
        .filter((option) => option.active)
        .map((option) =>
          option.priceModifierMinor
            ? `${option.label} (${option.priceModifierMinor > 0 ? "+" : "−"}${formatPhp(Math.abs(option.priceModifierMinor))})`
            : option.label,
        )
        .join(", ") || "No choices",
    ]),
  );
}

/**
 * What a pending change does to the version clients see now. Only the
 * review-sensitive parts (price, product type, specs, print layouts, formats,
 * photos) and the name; text edits apply without review.
 */
export function listingChanges(
  live: Listing,
  draft: Listing,
  typeName: (code: string) => string = (code) => code,
): ListingChange[] {
  const out: ListingChange[] = [];
  if (live.name !== draft.name)
    out.push({ label: "Name", before: live.name, after: draft.name });
  const beforePrice = priceLine(live);
  const afterPrice = priceLine(draft);
  if (beforePrice !== afterPrice)
    out.push({ label: "Price", before: beforePrice, after: afterPrice });
  // Older staff reads omit the approved rates. The panel explains that gap.
  if (live.expressPricing !== undefined) {
    const previous = expressRates(live, draft);
    const proposed = expressRates(draft, live);
    for (const label of new Set([...previous.keys(), ...proposed.keys()])) {
      const before = previous.get(label);
      const after = proposed.get(label);
      if (before?.priceMinor === after?.priceMinor) continue;
      out.push({
        label,
        before: before ? rateLine(before) : "Not offered",
        after: after ? rateLine(after) : "Removed",
      });
    }
  }
  if (
    (hasPriceTable(live) || hasPriceTable(draft)) &&
    (live.minimumOrderPieces ?? null) !== (draft.minimumOrderPieces ?? null)
  ) {
    out.push({
      label: "Minimum order",
      before: minimumOrderLine(live),
      after: minimumOrderLine(draft),
    });
  }
  if (live.subcategoryCode !== draft.subcategoryCode) {
    out.push({
      label: "Product type",
      before: typeName(live.subcategoryCode),
      after: typeName(draft.subcategoryCode),
    });
  }
  const beforeSpecs = specLines(live);
  const afterSpecs = specLines(draft);
  for (const name of new Set([...beforeSpecs.keys(), ...afterSpecs.keys()])) {
    const before = beforeSpecs.get(name) ?? "Not offered";
    const after = afterSpecs.get(name) ?? "Removed";
    if (before !== after) out.push({ label: name, before, after });
  }
  // Which layouts clients must choose from. An API without layouts sends
  // none on either side, so nothing is compared.
  if (draft.printLayouts !== null && !sameLayouts(live.printLayouts, draft.printLayouts)) {
    out.push({
      label: "Print layouts",
      before: layoutsLine(live.printLayouts),
      after: layoutsLine(draft.printLayouts),
    });
  }
  const livePhotos = new Set(live.photos.map((photo) => photo.fileId));
  const added = draft.photos.filter((photo) => !livePhotos.has(photo.fileId)).length;
  const removed = live.photos.filter(
    (photo) => !draft.photos.some((next) => next.fileId === photo.fileId),
  ).length;
  if (added || removed) {
    out.push({
      label: "Photos",
      before: `${live.photos.length} photo${live.photos.length === 1 ? "" : "s"}`,
      after: [added ? `${added} new` : "", removed ? `${removed} removed` : ""]
        .filter(Boolean)
        .join(", "),
    });
  }
  return out;
}

// ---- Product-type requests ------------------------------------------------

export type ProductTypeRequest = {
  id: string;
  supplierId: string;
  categoryCode: string;
  name: string;
  description: string;
  status: ReviewQueueStatus;
  reason: string | null;
  productTypeCode: string | null;
  version: number;
  createdAt: string | null;
  reviewedAt: string | null;
};

export function normalizeProductTypeRequests(body: unknown): {
  requests: ProductTypeRequest[];
  nextCursor: string | null;
} {
  const raw = isRecord(body) ? body : {};
  const requests = (Array.isArray(raw.requests) ? raw.requests : []).flatMap(
    (entry): ProductTypeRequest[] => {
      if (!isRecord(entry)) return [];
      const id = text(entry.id);
      const name = text(entry.name);
      const status = entry.status;
      if (!id || !name) return [];
      if (status !== "pending" && status !== "approved" && status !== "needs_revision")
        return [];
      return [
        {
          id,
          supplierId: text(entry.supplierId) ?? "",
          categoryCode: text(entry.categoryCode) ?? "",
          name,
          description: typeof entry.description === "string" ? entry.description : "",
          status,
          reason: text(entry.reason),
          productTypeCode: text(entry.productTypeCode),
          version: typeof entry.version === "number" ? entry.version : 1,
          createdAt: text(entry.createdAt),
          reviewedAt: text(entry.reviewedAt),
        },
      ];
    },
  );
  return { requests, nextCursor: text(raw.nextCursor) };
}

/** The API's rule for a new product-type code. */
export const PRODUCT_TYPE_CODE_PATTERN = /^[a-z][a-z0-9_]*$/;
export const PRODUCT_TYPE_CODE_MAX = 100;

/** "Vinyl Stickers (die-cut)" → "vinyl_stickers_die_cut". */
export function suggestProductTypeCode(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^[0-9_]+/, "");
  return slug.slice(0, PRODUCT_TYPE_CODE_MAX).replace(/_+$/, "");
}

export function productTypeCodeError(
  code: string,
  existing: ReadonlySet<string>,
): string | null {
  const value = code.trim();
  if (!value) return "Enter a code for the new product type.";
  if (value.length > PRODUCT_TYPE_CODE_MAX) return "Keep the code to 100 characters.";
  if (!PRODUCT_TYPE_CODE_PATTERN.test(value)) {
    return "Use lowercase letters, numbers and underscores, starting with a letter.";
  }
  if (existing.has(value)) return "A product type already uses that code.";
  return null;
}

export function requestChip(request: ProductTypeRequest): ReviewChip {
  if (request.status === "approved")
    return { label: "Added", tone: "success", icon: "circle-check" };
  if (request.status === "needs_revision")
    return { label: "Sent back", tone: "warning", icon: "square-pen" };
  return { label: "Waiting", tone: "info", icon: "clock" };
}

/** Errors the desk explains in its own words; everything else falls through. */
export function reviewErrorMessage(err: unknown): string | null {
  const code = isRecord(err) && typeof err.code === "string" ? err.code : null;
  switch (code) {
    case "catalog_item_stale":
      return "The shop changed this listing while you were reviewing. It has been reloaded; check it again.";
    case "listing_not_pending":
      return "Someone already decided this listing. The queue has been refreshed.";
    case "listing_incomplete":
      return "The shop has not finished this listing yet, so it cannot be approved. Send it back with what is missing.";
    case "photo_review_required":
      return "Tick every photo check to approve.";
    case "reason_required":
      return "Write the reason the shop will read.";
    case "product_type_request_stale":
    case "product_type_request_not_pending":
      return "Someone already decided this request. The list has been refreshed.";
    case "product_type_exists":
      return "A product type already uses that code. Choose another.";
    case "invalid_subcategory_code":
      return "Use lowercase letters, numbers and underscores, starting with a letter.";
    case "category_inactive":
      return "That category is hidden. Turn it back on in Catalogue & taxonomy first.";
    default:
      return null;
  }
}
