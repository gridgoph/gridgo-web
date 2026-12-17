/**
 * Shop listings — the board a client sees.
 *
 * Vocabulary matches the supplier app: listings on a board, not catalog items.
 * Caps and field names follow gridgo-api docs/SUPPLIER_CATALOG_API.md.
 *
 * Tarpaulin & Outdoor Banners (`tarpaulins_outdoor_banners`) must set
 * `printerMaxWidthFeet` (integer feet, 1–20). Other families omit or null it.
 * That cap is the printing-machine width, not `minimumWidthMilli` (smallest
 * billable size).
 */

import { formatPhp } from "@/lib/format";
import {
  lowestSheetRate,
  readColourPricing,
  readPaperSize,
  type ListingColourPricing,
} from "@/lib/colour-pricing";
import type { Taxonomy } from "@/lib/api/types";
import { readPrintLayouts, type KnownLayout } from "@/lib/print-layout";
import {
  readDayMinutes,
  readListingTime,
  readServiceLineTime,
  readSpeedTierTime,
  readStarterTime,
  timeLabel,
  timeMinutes,
  type ProductionTime,
} from "@/lib/production-time";
import {
  readProductionTimeChoice,
  readProductionTimeReview,
  type ProductionTimeChoice,
  type ProductionTimeReview,
} from "@/lib/production-time-choice";
import {
  readAcceptedFormats,
  readAddProductsExpress,
  readExpressOnlyListing,
  readHasExpressPricing,
  readListingPriceTable,
  readOptionAxes,
  type AcceptedFormatInfo,
  type AddProductsExpressKind,
  type ListingPriceTable,
  type OptionAxes,
} from "@/lib/listing-price-table";

export type PricingUnit =
  | "per_unit"
  | "per_package"
  | "per_page"
  | "per_area"
  | "per_length"
  | "whole_job";

export const PRICING_UNITS: readonly PricingUnit[] = [
  "per_unit",
  "per_package",
  "per_page",
  "per_area",
  "per_length",
  "whole_job",
] as const;

export type MeasureUnit = "mm" | "cm" | "in" | "ft" | "m";
export const MEASURE_UNITS: readonly MeasureUnit[] = ["mm", "cm", "in", "ft", "m"] as const;

export type PriceTier = { minQuantity: number; unitPriceMinor: number };
export type SpeedTier = {
  id: string;
  label: string;
  /** Hours for a same-day speed, working days for longer. */
  turnaround: ProductionTime;
  priceMinor: number | null;
  surchargeMinor: number | null;
};

export type TurnaroundMode = "inherit" | "override";
export type FileFormatMode = "inherit" | "override";
export type GroupKind = "spec" | "addon";

export const LISTING_CAPS = {
  photos: 8,
  specGroups: 6,
  optionsPerGroup: 20,
  prepSteps: 8,
  nameChars: 80,
  descriptionChars: 4000,
} as const;

/** Taxonomy code that requires a printing-machine width cap. */
export const TARPAULINS_OUTDOOR_BANNERS = "tarpaulins_outdoor_banners";

/** Integer feet the API accepts for `printerMaxWidthFeet`. */
export const PRINTER_MAX_WIDTH_FEET = { min: 1, max: 20 } as const;

export type SamplePhoto = {
  fileId: string;
  sortOrder: number;
  altText: string | null;
  downloadUrl?: string | null;
};

export type SpecOption = {
  id: string;
  label: string;
  priceModifierMinor: number;
  active: boolean;
  sortOrder: number;
  /**
   * The paper this option prints on, when it is bound to a paper field: the
   * binding's value, else the label. The binding wins, as in the API's print
   * layout and colour pricing (a "20x30 / A2" option bound to A2 is A2).
   */
  paper?: string | null;
  /** Present on Add products price-table options (`specBinding.axes`). */
  axes?: OptionAxes | null;
  /** `specBinding.value` on Add products price-table options (e.g. `"bw.a4"`). */
  optionKey?: string | null;
};

/** Spec bindings that name the paper a size option prints on. */
const PAPER_BINDING_FIELDS = new Set(["size", "paper_size", "item_size", "dimensions"]);

function optionPaper(raw: Raw, label: string): string | null {
  const binding = pick(raw, "specBinding", "spec_binding");
  if (!isRecord(binding) || !PAPER_BINDING_FIELDS.has(String(binding.fieldCode))) return null;
  const bound = str(pick(binding, "value", "valueCode"));
  return bound && readPaperSize(bound) ? bound : readPaperSize(label) ? label : null;
}

export type SpecGroup = {
  id: string;
  name: string;
  kind: GroupKind;
  required: boolean;
  helpText: string | null;
  sortOrder: number;
  options: SpecOption[];
  version: number | null;
};

export type PrepStep = {
  id: string;
  title: string;
  body: string;
  sortOrder: number;
};

export type Listing = {
  id: string;
  serviceLineId: string;
  subcategoryCode: string;
  name: string;
  description: string;
  basePriceMinor: number;
  pricingUnit: PricingUnit;
  packageQty: number | null;
  /**
   * Display unit noun on listings saved through Add products (`unitName`:
   * `page`, `sheet`, `pc`, `pack`, `box`, `set`, `shirt`, `dozen`, or a custom
   * noun). Null on listings saved any other way.
   */
  unitName?: string | null;
  /**
   * Minimum order shown in pieces on Add products listings (`minimumOrderPieces`,
   * derived by the server from `minimumOrderQuantity × packageQty` for packs).
   */
  minimumOrderPieces?: number | null;
  /**
   * Row × column layout projected by the server for Add products listings.
   * Null on older listings and on shop list reads that omit the layout.
   */
  table?: ListingPriceTable | null;
  /** Express-only classification stored on Add products Documents/Plans tables (`template.addProductsExpress`). */
  addProductsExpress?: AddProductsExpressKind | null;
  /** True when the listing is Express-only (Ask-price or Add-products Express table) and never on the public client catalogue. */
  expressOnly?: boolean;
  /** True when an Add products Documents/Plans table carries positive Express price rows (`expressPricing`, server S3). */
  hasExpressPricing?: boolean;
  /** Omitted by older live staff reads. An explicit empty table means no rates. */
  expressPricing?: Record<string, unknown> | null;
  measureUnit: MeasureUnit | null;
  minimumWidthMilli: number | null;
  /** Printing-machine cap in whole feet. Required for tarpaulin listings only. */
  printerMaxWidthFeet: number | null;
  /**
   * The print layouts the shop marked, in the canonical order (`[]` asks
   * clients nothing). `null` on an API that predates layouts.
   * Contract: gridgo-api docs/PRINT_LAYOUT_API.md.
   */
  printLayouts: KnownLayout[] | null;
  /**
   * Express, the shop's own same-day switch (`src/lib/express.ts`). Applies
   * at once and never enters review. `null` on an API that predates it.
   */
  express: boolean | null;
  /**
   * Priced per sheet by each page's strong colour, from the shop's own tier
   * table (`colourPricing`). Fixed-price listings keep it false. Contract:
   * gridgo-api docs/COLOUR_PRICING_API.md; read through `@/lib/colour-pricing`.
   */
  pricedByColour: boolean;
  /** Prints in one colour (blueprint, monochrome): clients are warned about colour files. */
  oneColour: boolean;
  /** The shop's price per sheet for each colour tier and paper size. */
  colourPricing: ListingColourPricing | null;
  /** False on an API that predates colour pricing: nothing is shown or sent. */
  colourSupported: boolean;
  /**
   * Sample First (gridgo-api#222, SAMPLE_FIRST_API.md): the shop offers one
   * paid sample before the batch, at its own `samplePriceMinor`. Both apply at
   * once, without listing review. `null` on an API that predates samples:
   * nothing is shown or sent.
   */
  sampleAvailable: boolean | null;
  /** Kept while the offer is off. */
  samplePriceMinor: number | null;
  minimumHeightMilli: number | null;
  minimumLengthMilli: number | null;
  minimumOrderQuantity: number | null;
  priceTiers: PriceTier[];
  speedTiers: SpeedTier[];
  turnaroundMode: TurnaroundMode;
  /**
   * Latest this listing takes: hours for same-day work, else working days
   * (`src/lib/production-time.ts`). Null while it follows its category line.
   */
  turnaround: ProductionTime | null;
  /** Soonest it can be ready. Null when it inherits or sets no range. */
  minimumTurnaround: ProductionTime | null;
  /** The shop's working day in minutes; a same-day time stays under it. Null when not sent. */
  productionDayMinutes: number | null;
  /**
   * The one-question answer, Same day or Days (`src/lib/production-time-choice.ts`).
   * `undefined` on an API that predates it; `null` while the listing has no time.
   */
  productionTime: ProductionTimeChoice | null | undefined;
  /** "Check your production time". Null on an API without the reminder. */
  productionTimeReview: ProductionTimeReview | null;
  fileFormatMode: FileFormatMode;
  formatCodes: string[];
  /** Server-projected accepted formats with `displayName` and `inputKind` (`file` | `url`). */
  acceptedFormats?: AcceptedFormatInfo[];
  onTheBoard: boolean;
  /**
   * Set while a Super Admin has taken this listing down. The shop reads the
   * reason; there is no second hide flag. Shown as "Taken down" on both sides.
   */
  suspendReason: string | null;
  /** When it was taken down. Absent on an API that predates the field. */
  suspendedAt: string | null;
  /**
   * Operations review of this listing (gridgo-api#154). `null` on an API that
   * predates review: nothing is waiting, so nothing is said about it.
   */
  reviewStatus: ListingReviewStatus | null;
  /** Why Operations sent it back. The shop reads it word for word. */
  reviewReason: string | null;
  reviewedAt: string | null;
  /**
   * An approved version exists, so clients keep seeing that one while a
   * change is reviewed. `null` when the API does not say.
   */
  hasApprovedVersion: boolean | null;
  /** The owning shop; only staff projections need it. */
  supplierId: string | null;
  sortOrder: number;
  photos: SamplePhoto[];
  groups: SpecGroup[];
  version: number | null;
  updatedAt: string | null;
};

/** Operations review of a listing; contract in gridgo-api docs/SUPPLIER_CATALOG_API.md. */
export type ListingReviewStatus = "pending" | "approved" | "needs_revision";

const REVIEW_STATUSES: readonly ListingReviewStatus[] = ["pending", "approved", "needs_revision"];

export function readReviewStatus(value: unknown): ListingReviewStatus | null {
  return REVIEW_STATUSES.includes(value as ListingReviewStatus)
    ? (value as ListingReviewStatus)
    : null;
}

export type ListingStarter = {
  id: string;
  name: string;
  subcategoryCode: string;
  pricingUnit: PricingUnit;
  packageQty: number | null;
  turnaround: ProductionTime | null;
  formatCodes: string[];
  specCount: number;
  addOnCount: number;
};

export type ServiceLine = {
  id: string;
  categoryCode: string;
  state: string;
  /** The line's usual production time, which inheriting listings follow. */
  turnaround: ProductionTime | null;
  productionDayMinutes: number | null;
  formatCodes: string[];
};

export type BoardPage = {
  listings: Listing[];
  nextCursor: string | null;
  total: number;
};

export type Coverage = { code: string; name: string };
export type BoardTarget = {
  service: ServiceLine;
  categoryCode: string;
  categoryName: string;
  covers: Coverage[];
};

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === "object" && value != null && !Array.isArray(value);
}

function str(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function pick(raw: Raw, ...keys: string[]): unknown {
  for (const key of keys) {
    if (raw[key] != null) return raw[key];
  }
  return undefined;
}

function asArray(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter((entry): entry is Raw => isRecord(entry)) : [];
}

function collection(body: unknown, ...keys: string[]): Raw[] {
  if (Array.isArray(body)) return asArray(body);
  if (!isRecord(body)) return [];
  for (const key of keys) {
    if (Array.isArray(body[key])) return asArray(body[key]);
  }
  return [];
}

function single(body: unknown, ...keys: string[]): Raw | null {
  if (!isRecord(body)) return null;
  for (const key of keys) {
    const value = body[key];
    if (isRecord(value)) return value;
  }
  return str(pick(body, "id")) ? body : null;
}

function readFormatCodes(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const codes: string[] = [];
  for (const entry of value) {
    const code =
      typeof entry === "string"
        ? str(entry)
        : isRecord(entry)
          ? str(pick(entry, "code", "formatCode"))
          : null;
    if (code && !codes.includes(code)) codes.push(code);
  }
  return codes;
}

function readPhoto(raw: Raw, index: number): SamplePhoto | null {
  const fileId = str(pick(raw, "fileId", "file_id"));
  if (!fileId) return null;
  return {
    fileId,
    sortOrder: num(pick(raw, "sortOrder", "sort_order")) ?? index,
    altText: str(pick(raw, "altText", "alt_text")),
    downloadUrl: str(pick(raw, "downloadUrl", "download_url")),
  };
}

function readPhotos(value: unknown): SamplePhoto[] {
  if (Array.isArray(value) && value.every((entry) => typeof entry === "string")) {
    return (value as string[]).map((fileId, index) => ({
      fileId,
      sortOrder: index,
      altText: null,
    }));
  }
  return asArray(value)
    .map(readPhoto)
    .filter((photo): photo is SamplePhoto => photo != null)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function readOption(raw: Raw, index: number): SpecOption | null {
  const id = str(pick(raw, "id", "optionId"));
  const label = str(pick(raw, "label", "name"));
  if (!id || !label) return null;
  const binding = readOptionAxes(pick(raw, "specBinding", "spec_binding"));
  return {
    id,
    label,
    priceModifierMinor: num(pick(raw, "priceModifierMinor", "price_modifier_minor")) ?? 0,
    active: pick(raw, "active") !== false,
    sortOrder: num(pick(raw, "sortOrder", "sort_order")) ?? index,
    paper: optionPaper(raw, label),
    ...(binding.axes ? { axes: binding.axes } : {}),
    ...(binding.optionKey ? { optionKey: binding.optionKey } : {}),
  };
}

function readGroup(raw: Raw, index: number): SpecGroup | null {
  const id = str(pick(raw, "id", "groupId", "optionGroupId"));
  const name = str(pick(raw, "name", "label"));
  if (!id || !name) return null;
  const kind = str(pick(raw, "kind")) === "addon" ? "addon" : "spec";
  return {
    id,
    name,
    kind,
    required: kind === "addon" ? false : pick(raw, "required") !== false,
    helpText: str(pick(raw, "helpText", "help_text")),
    sortOrder: num(pick(raw, "sortOrder", "sort_order")) ?? index,
    version: num(pick(raw, "version")),
    options: asArray(pick(raw, "options"))
      .map(readOption)
      .filter((option): option is SpecOption => option != null)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  };
}

function readPriceTiers(value: unknown): PriceTier[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row) => {
      if (!isRecord(row)) return null;
      const minQuantity = num(pick(row, "minQuantity", "min_quantity"));
      const unitPriceMinor = num(pick(row, "unitPriceMinor", "unit_price_minor"));
      if (!minQuantity || minQuantity < 1 || unitPriceMinor == null || unitPriceMinor < 0) {
        return null;
      }
      return { minQuantity, unitPriceMinor };
    })
    .filter((row): row is PriceTier => row !== null)
    .sort((left, right) => left.minQuantity - right.minQuantity);
}

function readSpeedTiers(value: unknown): SpeedTier[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row, index) => {
      if (!isRecord(row)) return null;
      const turnaround = readSpeedTierTime(row);
      if (!turnaround) return null;
      return {
        id: str(pick(row, "id")) ?? `speed_${index}`,
        label: str(pick(row, "label")) ?? timeLabel(turnaround),
        turnaround,
        priceMinor: num(pick(row, "priceMinor", "price_minor")),
        surchargeMinor: num(pick(row, "surchargeMinor", "surcharge_minor")),
      };
    })
    .filter((row): row is SpeedTier => row !== null)
    .sort((left, right) => timeMinutes(left.turnaround) - timeMinutes(right.turnaround));
}

export function normalizeListing(body: unknown, index = 0): Listing | null {
  const raw = single(body, "item", "catalogItem", "listing") ?? (isRecord(body) ? body : null);
  if (!raw) return null;
  const id = str(pick(raw, "id", "itemId", "catalogItemId"));
  if (!id) return null;
  const declaredUnit = str(pick(raw, "pricingUnit", "pricing_unit"));
  const pricingUnit: PricingUnit = PRICING_UNITS.includes(declaredUnit as PricingUnit)
    ? (declaredUnit as PricingUnit)
    : "per_unit";
  const time = readListingTime(raw);
  const declaredMeasure = str(pick(raw, "measureUnit", "measure_unit"));
  const measureUnit: MeasureUnit | null = MEASURE_UNITS.includes(declaredMeasure as MeasureUnit)
    ? (declaredMeasure as MeasureUnit)
    : null;
  const addProductsExpress = readAddProductsExpress(raw);
  return {
    id,
    serviceLineId:
      str(pick(raw, "supplierServiceId", "supplier_service_id", "serviceId")) ?? "",
    subcategoryCode: str(pick(raw, "subcategoryCode", "subcategory_code")) ?? "",
    name: str(pick(raw, "name")) ?? "",
    description: typeof raw.description === "string" ? raw.description : "",
    basePriceMinor: num(pick(raw, "basePriceMinor", "base_price_minor")) ?? 0,
    pricingUnit,
    packageQty: num(pick(raw, "packageQty", "package_qty")),
    unitName: str(pick(raw, "unitName", "unit_name")),
    minimumOrderPieces: num(pick(raw, "minimumOrderPieces", "minimum_order_pieces")),
    table: readListingPriceTable(pick(raw, "table")),
    addProductsExpress,
    expressOnly: readExpressOnlyListing(raw),
    hasExpressPricing: readHasExpressPricing(raw, addProductsExpress),
    expressPricing:
      raw.expressPricing === null || isRecord(raw.expressPricing)
        ? raw.expressPricing
        : undefined,
    measureUnit,
    minimumWidthMilli: num(pick(raw, "minimumWidthMilli", "minimum_width_milli")),
    printerMaxWidthFeet: parsePrinterMaxWidthFeet(
      pick(raw, "printerMaxWidthFeet", "printer_max_width_feet"),
    ),
    printLayouts: readPrintLayouts(pick(raw, "printLayouts", "print_layouts")),
    express: typeof pick(raw, "express") === "boolean" ? (pick(raw, "express") as boolean) : null,
    pricedByColour: pick(raw, "pricedByColour", "priced_by_colour") === true,
    oneColour: pick(raw, "oneColour", "one_colour") === true,
    colourPricing: readColourPricing(pick(raw, "colourPricing", "colour_pricing")),
    colourSupported: typeof pick(raw, "pricedByColour", "priced_by_colour") === "boolean",
    sampleAvailable:
      typeof pick(raw, "sampleAvailable", "sample_available") === "boolean"
        ? (pick(raw, "sampleAvailable", "sample_available") as boolean)
        : null,
    samplePriceMinor: num(pick(raw, "samplePriceMinor", "sample_price_minor")),
    minimumHeightMilli: num(pick(raw, "minimumHeightMilli", "minimum_height_milli")),
    minimumLengthMilli: num(pick(raw, "minimumLengthMilli", "minimum_length_milli")),
    minimumOrderQuantity: num(pick(raw, "minimumOrderQuantity", "minimum_order_quantity")),
    priceTiers: readPriceTiers(pick(raw, "priceTiers", "price_tiers")),
    speedTiers: readSpeedTiers(pick(raw, "speedTiers", "speed_tiers")),
    turnaroundMode:
      str(pick(raw, "turnaroundMode", "turnaround_mode")) === "override" ? "override" : "inherit",
    turnaround: time.max,
    minimumTurnaround: time.min,
    productionDayMinutes: readDayMinutes(raw),
    productionTime: readProductionTimeChoice(raw),
    productionTimeReview: readProductionTimeReview(raw),
    fileFormatMode:
      str(pick(raw, "fileFormatMode", "file_format_mode")) === "override" ? "override" : "inherit",
    formatCodes: readFormatCodes(
      pick(raw, "formatCodes", "format_codes", "fileFormats", "acceptedFormats"),
    ),
    acceptedFormats: readAcceptedFormats(
      pick(raw, "acceptedFormats", "accepted_formats", "fileFormats", "formatCodes", "format_codes"),
    ),
    onTheBoard: pick(raw, "active") !== false,
    suspendReason: str(pick(raw, "suspendReason", "suspend_reason")),
    suspendedAt: str(pick(raw, "suspendedAt", "suspended_at")),
    reviewStatus: readReviewStatus(pick(raw, "reviewStatus", "review_status")),
    reviewReason: str(pick(raw, "reviewReason", "review_reason")),
    reviewedAt: str(pick(raw, "reviewedAt", "reviewed_at")),
    hasApprovedVersion:
      typeof pick(raw, "hasApprovedVersion") === "boolean"
        ? (pick(raw, "hasApprovedVersion") as boolean)
        : null,
    supplierId: str(pick(raw, "supplierId", "supplier_id")),
    sortOrder: num(pick(raw, "sortOrder", "sort_order")) ?? index,
    photos: readPhotos(pick(raw, "photos", "samplePhotos")),
    groups: asArray(pick(raw, "optionGroups", "option_groups", "groups"))
      .map(readGroup)
      .filter((group): group is SpecGroup => group != null)
      .sort((a, b) => a.sortOrder - b.sortOrder),
    version: num(pick(raw, "version", "expectedVersion")),
    updatedAt: str(pick(raw, "updatedAt", "updated_at")),
  };
}

export function normalizeBoardPage(body: unknown): BoardPage {
  const listings = collection(body, "items", "catalogItems", "listings")
    .map((raw, index) => normalizeListing(raw, index))
    .filter((listing): listing is Listing => listing != null);
  const raw = isRecord(body) ? body : {};
  return {
    listings,
    nextCursor: str(pick(raw, "nextCursor", "next_cursor")),
    total: num(pick(raw, "total")) ?? listings.length,
  };
}

export function normalizeStarters(body: unknown): ListingStarter[] {
  return collection(body, "starters", "listingStarters", "items")
    .map((raw): ListingStarter | null => {
      const id = str(pick(raw, "id", "starterId"));
      const name = str(pick(raw, "name"));
      if (!id || !name) return null;
      const groups = asArray(pick(raw, "groups", "optionGroups", "starterGroups"));
      const unit = str(pick(raw, "defaultPricingUnit", "default_pricing_unit", "pricingUnit"));
      return {
        id,
        name,
        subcategoryCode: str(pick(raw, "subcategoryCode", "subcategory_code")) ?? "",
        pricingUnit: PRICING_UNITS.includes(unit as PricingUnit)
          ? (unit as PricingUnit)
          : "per_unit",
        packageQty: num(pick(raw, "defaultPackageQty", "default_package_qty", "packageQty")),
        turnaround: readStarterTime(raw),
        formatCodes: readFormatCodes(
          pick(raw, "defaultFormatCodes", "default_format_codes", "formatCodes"),
        ),
        specCount: groups.filter((group) => str(pick(group, "kind")) !== "addon").length,
        addOnCount: groups.filter((group) => str(pick(group, "kind")) === "addon").length,
      };
    })
    .filter((starter): starter is ListingStarter => starter != null);
}

export function normalizeServiceLines(body: unknown): ServiceLine[] {
  return collection(body, "services", "supplierServices")
    .map((raw): ServiceLine | null => {
      const id = str(pick(raw, "id", "serviceId"));
      const categoryCode = str(pick(raw, "categoryCode", "category_code"));
      if (!id || !categoryCode) return null;
      return {
        id,
        categoryCode,
        state: str(pick(raw, "state")) ?? "draft",
        turnaround: readServiceLineTime(raw),
        productionDayMinutes: readDayMinutes(raw),
        formatCodes: readFormatCodes(
          pick(raw, "acceptedFormats", "formatCodes", "accepted_formats", "fileFormats"),
        ),
      };
    })
    .filter((line): line is ServiceLine => line != null);
}

export function normalizePrepSteps(body: unknown): PrepStep[] {
  return collection(body, "prepSteps", "steps", "items")
    .map((raw, index): PrepStep | null => {
      const id = str(pick(raw, "id", "stepId", "prepStepId"));
      const title = str(pick(raw, "title", "name"));
      if (!id || !title) return null;
      return {
        id,
        title,
        body: typeof raw.body === "string" ? raw.body : (str(pick(raw, "detail", "text")) ?? ""),
        sortOrder: num(pick(raw, "sortOrder", "sort_order")) ?? index,
      };
    })
    .filter((step): step is PrepStep => step != null)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function nextFreeSlot(taken: readonly number[], cap: number): number {
  const used = new Set(taken);
  for (let slot = 0; slot < cap; slot += 1) if (!used.has(slot)) return slot;
  return cap - 1;
}

export function measurementKind(unit: PricingUnit): "none" | "area" | "length" | "pages" {
  if (unit === "per_area") return "area";
  if (unit === "per_length") return "length";
  if (unit === "per_page") return "pages";
  return "none";
}

export function needsPrinterMaxWidth(subcategoryCode: string): boolean {
  return subcategoryCode === TARPAULINS_OUTDOOR_BANNERS;
}

/** Accepts the API's integer feet (1–20). Anything else is treated as unset. */
export function parsePrinterMaxWidthFeet(value: unknown): number | null {
  const n =
    typeof value === "number" && Number.isFinite(value)
      ? value
      : typeof value === "string" && value.trim() && Number.isFinite(Number(value))
        ? Number(value)
        : null;
  if (n == null || !Number.isInteger(n)) return null;
  if (n < PRINTER_MAX_WIDTH_FEET.min || n > PRINTER_MAX_WIDTH_FEET.max) return null;
  return n;
}

/**
 * What create/PATCH send for the printer cap.
 *
 * Tarpaulin: the integer feet, or null when the shop has not set it yet.
 * Other families: omit on create; send null on update so a leftover tarp
 * number cannot linger after the listing is recategorised.
 */
export function printerMaxWidthFeetWrite(
  subcategoryCode: string,
  feet: unknown,
  mode: "create" | "update" = "update",
): { printerMaxWidthFeet: number | null } | Record<string, never> {
  if (needsPrinterMaxWidth(subcategoryCode)) {
    return { printerMaxWidthFeet: parsePrinterMaxWidthFeet(feet) };
  }
  if (mode === "create") return {};
  return { printerMaxWidthFeet: null };
}

export function printerCapLine(feet: number | null | undefined): string | null {
  const parsed = parsePrinterMaxWidthFeet(feet);
  if (parsed == null) return null;
  return `Max printer width ${parsed} feet`;
}

export function asksQuantity(unit: PricingUnit): boolean {
  return unit !== "whole_job";
}

export function specs(listing: Listing): SpecGroup[] {
  return listing.groups.filter((group) => group.kind === "spec");
}

export function addOns(listing: Listing): SpecGroup[] {
  return listing.groups.filter((group) => group.kind === "addon");
}

export function pickLine(group: SpecGroup): string {
  return group.required ? "Pick 1" : "Can skip";
}

export function unitLine(
  listing: Pick<Listing, "pricingUnit" | "packageQty" | "measureUnit" | "unitName">,
): string {
  const noun = listing.unitName?.trim();
  if (noun) {
    if (listing.pricingUnit === "per_package" && listing.packageQty != null) {
      return noun.toLowerCase() === "dozen" && listing.packageQty === 12
        ? "per dozen"
        : `per ${noun} of ${listing.packageQty}`;
    }
    return noun.toLowerCase() === "pc" ? "per piece" : `per ${noun}`;
  }
  switch (listing.pricingUnit) {
    case "per_package":
      return listing.packageQty ? `per pack of ${listing.packageQty}` : "per pack";
    case "per_page":
      return "per page";
    case "per_area":
      return listing.measureUnit ? `per sq.${listing.measureUnit}` : "per square unit";
    case "per_length":
      return listing.measureUnit ? `per ${listing.measureUnit}` : "per unit of length";
    case "whole_job":
      return "for the whole job";
    default:
      return "per piece";
  }
}

export function unitChoiceLabel(unit: PricingUnit): string {
  switch (unit) {
    case "per_package":
      return "Per pack";
    case "per_page":
      return "Per page";
    case "per_area":
      return "Per area";
    case "per_length":
      return "Per length";
    case "whole_job":
      return "Whole job";
    default:
      return "Per piece";
  }
}

/** Short unit that sits inside the price field: "per piece", "per sq.ft". */
export function priceSuffix(
  listing: Pick<Listing, "pricingUnit" | "measureUnit">,
): string {
  switch (listing.pricingUnit) {
    case "per_package":
      return "per pack";
    case "per_page":
      return "per page";
    case "per_area":
      return listing.measureUnit ? `per sq.${listing.measureUnit}` : "per area";
    case "per_length":
      return listing.measureUnit ? `per ${listing.measureUnit}` : "per length";
    case "whole_job":
      return "whole job";
    default:
      return "per piece";
  }
}

export function fromPriceMinor(listing: Listing): number {
  if (listing.pricedByColour) return lowestSheetRate(listing.colourPricing) ?? 0;
  const required = specs(listing).filter((group) => group.required);
  const additions = required.reduce((total, group) => {
    const active = group.options.filter((option) => option.active);
    if (!active.length) return total;
    return total + Math.min(...active.map((option) => option.priceModifierMinor));
  }, 0);
  return Math.max(0, listing.basePriceMinor + additions);
}

export function hasPriceRange(listing: Listing): boolean {
  return specs(listing).some(
    (group) => group.required && group.options.filter((option) => option.active).length > 1,
  );
}

export function priceLine(listing: Listing): string {
  if (listing.pricedByColour) {
    const lowest = lowestSheetRate(listing.colourPricing);
    return lowest == null
      ? "Priced by colour, no sheet prices yet"
      : `From ${formatPhp(lowest)} per sheet, priced by colour`;
  }
  const money = formatPhp(fromPriceMinor(listing));
  return hasPriceRange(listing)
    ? `From ${money} ${unitLine(listing)}`
    : `${money} ${unitLine(listing)}`;
}

/** What the listing takes: its own time, or its category line's usual time. */
export function effectiveTurnaround(
  listing: Pick<Listing, "turnaroundMode" | "turnaround">,
  inherited: ProductionTime | null,
): ProductionTime | null {
  return listing.turnaroundMode === "override" ? listing.turnaround : inherited;
}

/** The soonest beside it, only while the listing sets its own window. */
export function effectiveMinimumTurnaround(
  listing: Pick<Listing, "turnaroundMode" | "minimumTurnaround">,
): ProductionTime | null {
  return listing.turnaroundMode === "override" ? listing.minimumTurnaround : null;
}

/**
 * A server-owned production time in words: "3 working days", "1½ hours".
 * Never reinterprets hours as calendar days.
 */
export function productionTimeLine(time: ProductionTime | null | undefined): string {
  return time ? timeLabel(time) : "Production time unavailable";
}

export function effectiveFormatCodes(listing: Listing, inheritedCodes: string[]): string[] {
  return listing.fileFormatMode === "override" ? listing.formatCodes : inheritedCodes;
}

export type BoardContext = {
  inheritedTurnaround: ProductionTime | null;
  inheritedFormatCodes: string[];
};

/** Where a board requirement is fixed; the editor maps each one to a field. */
export type BoardField =
  | "photos"
  | "name"
  | "description"
  | "price"
  | "packageQty"
  | "measureUnit"
  | "billableSize"
  | "printerMaxWidth"
  | "turnaround"
  | "groups"
  | "specs"
  | "formats";

export type BoardRequirement = {
  key: BoardField;
  /** Short name of the requirement, shown once it is met. */
  label: string;
  /** What is still missing — the sentence `boardBlockers` reports. */
  sentence: string;
  done: boolean;
};

/**
 * Every requirement the board checks, in fill order, each marked done or not.
 * Conditional requirements (pack size, measure unit, printer cap, choices under
 * a step) only appear when the listing's shape makes them apply.
 */
export function boardChecklist(listing: Listing, context: BoardContext): BoardRequirement[] {
  const out: BoardRequirement[] = [];
  out.push({
    key: "photos",
    label: "A sample photo",
    sentence: "Add at least one sample photo before it can go on the board.",
    done: listing.photos.length > 0,
  });
  out.push({
    key: "name",
    label: "A name",
    sentence: "Give this listing a name a client would recognise.",
    done: Boolean(listing.name.trim()),
  });
  out.push({
    key: "description",
    label: "A description",
    sentence: "Say what this is, so a client knows what they are ordering.",
    done: Boolean(listing.description.trim()),
  });
  if (needsPrinterMaxWidth(listing.subcategoryCode)) {
    out.push({
      key: "printerMaxWidth",
      label: "Max printer width",
      sentence:
        listing.printerMaxWidthFeet == null
          ? "Set the max printer width in feet before it can go on the board."
          : "Max printer width must be a whole number of feet from 1 to 20.",
      done: parsePrinterMaxWidthFeet(listing.printerMaxWidthFeet) != null,
    });
  }
  if (listing.pricedByColour) {
    out.push({
      key: "price",
      label: "Colour prices",
      sentence: "Price at least one colour tier on one paper size before it can go on the board.",
      done: lowestSheetRate(listing.colourPricing) != null,
    });
  } else {
    out.push({
      key: "price",
      label: "Your price",
      sentence: "Set your price before it can go on the board.",
      done: listing.basePriceMinor > 0,
    });
  }
  if (listing.pricingUnit === "per_package") {
    out.push({
      key: "packageQty",
      label: "Pieces in a pack",
      sentence: "Say how many pieces are in a pack.",
      done: (listing.packageQty ?? 0) >= 2,
    });
  }
  if (
    measurementKind(listing.pricingUnit) === "area" ||
    measurementKind(listing.pricingUnit) === "length"
  ) {
    out.push({
      key: "measureUnit",
      label: "What you measure in",
      sentence:
        "Say what you measure in — feet, inches, metres — so a client can be asked for a size.",
      done: Boolean(listing.measureUnit),
    });
  }
  if (listing.minimumWidthMilli != null || listing.minimumHeightMilli != null) {
    out.push({
      key: "billableSize",
      label: "Smallest billable size",
      sentence: "A smallest billable size needs both a width and a height.",
      done: (listing.minimumWidthMilli == null) === (listing.minimumHeightMilli == null),
    });
  }
  const overrideWithoutTime = listing.turnaroundMode === "override" && listing.turnaround == null;
  out.push({
    key: "turnaround",
    label: "Ready-in time",
    sentence: overrideWithoutTime
      ? "Set how long this takes, or use your shop's usual time."
      : "Your shop has no usual production time yet. Set one for this listing.",
    done:
      !overrideWithoutTime && effectiveTurnaround(listing, context.inheritedTurnaround) != null,
  });
  out.push({
    key: "formats",
    label: "Artwork you accept",
    sentence: "Say which artwork files you accept for this listing.",
    done: effectiveFormatCodes(listing, context.inheritedFormatCodes).length > 0,
  });
  const specGroups = listing.groups.filter((group) => group.kind === "spec");
  out.push({
    key: "specs",
    label: "A spec a client picks from",
    sentence:
      "Add a spec a client picks from, like size or paper, with at least one variant.",
    done: specGroups.some(
      (group) =>
        group.required &&
        group.options.some((option) => option.active && option.label.trim()),
    ),
  });
  const emptyGroup = listing.groups.find(
    (group) => !group.options.filter((option) => option.active).length,
  );
  if (listing.groups.length) {
    out.push({
      key: "groups",
      label: "A choice under every step and add-on",
      sentence: emptyGroup
        ? emptyGroup.kind === "addon"
          ? `Add at least one choice under the add-on “${emptyGroup.name}”, or remove it.`
          : `Add at least one option under “${emptyGroup.name}”, or remove that step.`
        : "",
      done: !emptyGroup,
    });
  }
  return out;
}

export function boardBlockers(listing: Listing, context: BoardContext): string[] {
  return boardChecklist(listing, context)
    .filter((requirement) => !requirement.done)
    .map((requirement) => requirement.sentence);
}

/**
 * The six standings a listing can have, in the supplier app's words
 * (gridgo-web#111). One set of names on every shop surface; Live means a
 * client can see and match it right now.
 */
export const LISTING_STANDING_LABEL = {
  live: "Live",
  pending_review: "Pending review",
  needs_changes: "Needs changes",
  hidden: "Hidden by you",
  taken_down: "Taken down by GRIDGO",
  not_ready: "Not ready yet",
} as const;

export type ListingStandingKind = keyof typeof LISTING_STANDING_LABEL;

/** Filter and count order on the Catalogues page. */
export const LISTING_STANDING_ORDER: readonly ListingStandingKind[] = [
  "live",
  "pending_review",
  "needs_changes",
  "hidden",
  "taken_down",
  "not_ready",
];

export type BoardStanding = {
  kind: ListingStandingKind;
  label: (typeof LISTING_STANDING_LABEL)[ListingStandingKind];
  tone: "success" | "warning" | "neutral" | "info" | "error";
  icon: "circle-check" | "triangle-alert" | "square-pen" | "clock" | "circle-dashed" | "ban";
  /** The one sentence under the chip: the reason, or the next step. */
  note: string | null;
  /** Every missing step, when the listing is Not ready yet. */
  steps: string[];
  /**
   * The review state of an edit to a Live listing: clients still see the
   * approved version, and the edit is waiting or was sent back. Counted under
   * that filter too. The catalogue card folds it into the one Live line.
   */
  secondary: Extract<ListingStandingKind, "pending_review" | "needs_changes"> | null;
};

/** The shop's word for a Super Admin take-down; Super Admin reads "Taken down". */
export const TAKEN_DOWN_BY_GRIDGO = LISTING_STANDING_LABEL.taken_down;

/** One `missing[]` entry from `GET /me/supplier-readiness` (gridgo-api#136). */
export type ReadinessStep = { code: string; message: string; action: string | null };

/** `operational.listings[]` for one listing: whether matching can use it, and why not. */
export type ListingReadiness = { ready: boolean; missing: ReadinessStep[] };

/**
 * Codes that are the whole shop's, not this listing's. A listing's own fix is
 * the more useful first step, so these sort after it.
 */
const SHOP_READINESS_CODES = new Set([
  "account_inactive",
  "supplier_profile",
  "shop_name",
  "contact_name",
  "shop_location",
  "shop_closed",
  "supplier_membership",
  "supplier_not_approved",
  "no_matchable_listing",
]);

/** Already said by the chip itself (Hidden by you, Pending review). */
const STANDING_READINESS_CODES = new Set(["item_inactive", "listing_not_approved"]);

const SHOP_NOT_APPROVED =
  "Your shop needs the GRIDGO team's approval before clients can match with it.";

/** Readiness steps worth listing under Not ready yet: the listing's own first. */
export function readinessSteps(readiness: ListingReadiness | null | undefined): string[] {
  if (!readiness) return [];
  const steps = readiness.missing.filter((step) => !STANDING_READINESS_CODES.has(step.code));
  const own = steps.filter((step) => !SHOP_READINESS_CODES.has(step.code));
  const shop = steps.filter((step) => SHOP_READINESS_CODES.has(step.code));
  return [...new Set([...own, ...shop].map((step) => step.message))];
}

function standing(
  kind: ListingStandingKind,
  note: string | null,
  extra: Partial<Pick<BoardStanding, "steps" | "secondary">> = {},
): BoardStanding {
  const look: Record<ListingStandingKind, Pick<BoardStanding, "tone" | "icon">> = {
    live: { tone: "success", icon: "circle-check" },
    pending_review: { tone: "info", icon: "clock" },
    needs_changes: { tone: "warning", icon: "square-pen" },
    hidden: { tone: "neutral", icon: "circle-dashed" },
    taken_down: { tone: "error", icon: "ban" },
    not_ready: { tone: "warning", icon: "triangle-alert" },
  };
  return {
    kind,
    label: LISTING_STANDING_LABEL[kind],
    ...look[kind],
    note,
    steps: extra.steps ?? [],
    secondary: extra.secondary ?? null,
  };
}

export const CHANGES_IN_REVIEW_NOTE =
  "Your latest changes are waiting for the GRIDGO team. Clients see the approved version until then.";

/**
 * The listing's standing, as the supplier app shows it.
 *
 * `readiness` is this listing's `operational.listings[]` entry from
 * `GET /me/supplier-readiness`: what matching actually uses, so a listing it
 * calls ready reads Live. Without it (an older API, or the read failed) the
 * standing falls back to the board's own checklist and the review fields.
 * Precedence: a take-down, then Live (with any edit under review or sent back
 * as a second state), then a send-back, then review, then what is missing,
 * then the shop's own switch.
 */
export function boardStanding(
  listing: Listing,
  context: BoardContext,
  shopApproved: boolean,
  readiness?: ListingReadiness | null,
): BoardStanding {
  if (listing.suspendReason) {
    return standing("taken_down", listing.suspendReason);
  }
  const pending = listing.reviewStatus === "pending";
  const sentBack = listing.reviewStatus === "needs_revision";
  const reason =
    listing.reviewReason ?? "The GRIDGO team sent this back. Open it to see what to change.";
  if (readiness?.ready) {
    if (sentBack) return standing("live", reason, { secondary: "needs_changes" });
    return standing("live", pending ? CHANGES_IN_REVIEW_NOTE : null, {
      secondary: pending ? "pending_review" : null,
    });
  }
  if (sentBack) return standing("needs_changes", reason);
  const blockers = boardBlockers(listing, context);
  // The API accepted this listing for review, so it sits in Operations' queue
  // whatever the board's own checklist (which asks for more, such as a
  // description) still lists. Those gaps stay as steps, never the chip.
  if (pending) {
    return standing(
      "pending_review",
      listing.hasApprovedVersion
        ? CHANGES_IN_REVIEW_NOTE
        : "The GRIDGO team checks every new product before clients see it.",
      { steps: blockers },
    );
  }
  if (blockers.length) {
    return standing("not_ready", blockers[0], { steps: blockers });
  }
  if (!listing.onTheBoard) {
    return standing("hidden", "Ready to go up. Clients cannot see it while it is hidden.");
  }
  if (readiness) {
    const steps = readinessSteps(readiness);
    return standing(
      "not_ready",
      steps[0] ?? "GRIDGO cannot offer this listing to clients yet.",
      { steps },
    );
  }
  if (!shopApproved) {
    return standing("not_ready", SHOP_NOT_APPROVED, { steps: [SHOP_NOT_APPROVED] });
  }
  return standing("live", null);
}

/** Read `GET /me/supplier-readiness` into one entry per listing id. */
export function normalizeListingReadiness(body: unknown): Map<string, ListingReadiness> {
  const out = new Map<string, ListingReadiness>();
  if (!isRecord(body) || !isRecord(body.operational)) return out;
  for (const raw of asArray(body.operational.listings)) {
    if (!isRecord(raw)) continue;
    const id = str(pick(raw, "catalogItemId", "itemId"));
    if (!id) continue;
    const missing = (Array.isArray(raw.missing) ? raw.missing : []).flatMap((entry): ReadinessStep[] => {
      if (typeof entry === "string") return [{ code: entry, message: entry, action: null }];
      if (!isRecord(entry)) return [];
      const code = str(entry.code);
      const message = str(entry.message);
      if (!code || !message) return [];
      return [{ code, message, action: str(entry.action) }];
    });
    out.set(id, { ready: raw.ready === true, missing });
  }
  return out;
}

export const EMPTY_BOARD_TITLE = "Nothing on the board yet";
export const EMPTY_BOARD_BODY = "Add a listing so clients can see what you print.";

export function boardCountLine(count: number): string {
  if (count === 0) return "No listings yet";
  return count === 1 ? "1 listing" : `${count} listings`;
}

export function isActiveLine(service: Pick<ServiceLine, "state">): boolean {
  return service.state !== "withdrawn";
}

export function serviceLineFor(
  listing: Pick<Listing, "serviceLineId">,
  services: ServiceLine[],
): ServiceLine | null {
  return services.find((service) => service.id === listing.serviceLineId) ?? null;
}

export function boardContextFor(
  listing: Pick<Listing, "serviceLineId">,
  services: ServiceLine[],
): BoardContext {
  const line = serviceLineFor(listing, services);
  return {
    inheritedTurnaround: line?.turnaround ?? null,
    inheritedFormatCodes: line?.formatCodes ?? [],
  };
}

export function subcategoryName(taxonomy: Taxonomy | null | undefined, code: string): string {
  const hit = taxonomy?.subcategories?.find((entry) => entry.code === code);
  return hit?.name ?? code.replace(/_/g, " ");
}

export function categoryName(taxonomy: Taxonomy | null | undefined, code: string): string {
  const hit = taxonomy?.categories.find((entry) => entry.code === code);
  return hit?.name ?? code.replace(/_/g, " ");
}

export function coversFor(taxonomy: Taxonomy | null | undefined, categoryCode: string): Coverage[] {
  return (taxonomy?.subcategories ?? [])
    .filter((entry) => entry.active !== false && entry.categoryCode === categoryCode)
    .map((entry) => ({ code: entry.code, name: entry.name }));
}

export function boardTargets(taxonomy: Taxonomy | null, services: ServiceLine[]): BoardTarget[] {
  if (!taxonomy) return [];
  const out: BoardTarget[] = [];
  for (const service of services) {
    if (!isActiveLine(service)) continue;
    const covers = coversFor(taxonomy, service.categoryCode);
    if (!covers.length) continue;
    if (out.some((target) => target.categoryCode === service.categoryCode)) continue;
    out.push({
      service,
      categoryCode: service.categoryCode,
      categoryName: categoryName(taxonomy, service.categoryCode),
      covers,
    });
  }
  return out;
}
