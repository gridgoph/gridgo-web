import { ApiError } from "@/lib/api/client";
import { productMissing } from "@/lib/api/preview-products";
import type {
  Choices,
  Mode,
  PreviewProduct,
  ProductDraft,
  ProductGroup,
  ProductPricing,
  ProductSelection,
  ProductType,
  PaperDestination,
  PriceSummary,
} from "@/lib/api/preview-products";
import { formatPhp } from "@/lib/format";
import type { ProductionTimeChoice } from "@/lib/production-time-choice";

export const modes: Record<Mode, string> = {
  each: "Per piece",
  area: "Per square foot",
  table: "Size and material",
  pack: "Per pack",
  length: "Per metre or foot",
  job: "One price for the whole job",
  unit: "My own unit",
  ask: "Ask me for a price",
};
export const statuses = {
  draft: "Draft",
  pending: "Pending review",
  needs_revision: "Needs changes",
  approved: "Approved",
};
export const tarp = "tarpaulins_outdoor_banners";
export const wholePeso = (code?: string) =>
  [
    "custom_apparel",
    "flyers",
    "business_cards",
    "brochures",
    "id_photos",
    "stickers_packaging_labels",
  ].includes(code ?? "");
export function art(code: string) {
  const pictures: Record<string, string> = {
    apparel: "shirts",
    shirt: "shirts",
    tarpaulin: "banner",
    banner: "banner",
    business_card: "cards",
    flyer: "flyers",
    mug: "mug",
    drinkware: "mug",
    booth: "booth",
    sticker: "labels",
    label: "labels",
    poster: "poster",
    "3d": "model",
    three_d: "model",
    document: "docs",
    risograph: "docs",
    plan: "plans",
    sign: "sign",
    brochure: "brochure",
    book: "book",
    binding: "book",
    photo: "photos",
    bag: "bag",
    lanyard: "lanyard",
    giveaway: "gift",
    certificate: "cert",
    troph: "trophy",
    medal: "medal",
    box: "box",
    packaging: "box",
  };
  const key = Object.keys(pictures).find((k) => code.toLowerCase().includes(k));
  return "/illustrations/products/" + (key ? pictures[key] : "tag") + ".svg";
}
export const newOption = (name = "") => ({
  id: crypto.randomUUID(),
  name,
  active: true,
  extraMinor: 0,
});
export function newGroup(kind: ProductGroup["kind"] = "spec"): ProductGroup {
  return {
    kind,
    name: kind === "spec" ? "Style" : "",
    options: [newOption(kind === "spec" ? "Standard" : "")],
  };
}
type Axes = { size: string[]; material: string[] };
// Table labels to start from. A label is saved only once the shop prices it.
const plainAxes: Axes = { size: ["Small", "Large"], material: ["Standard", "Premium"] };
const typeAxes: Record<string, Axes> = {
  custom_apparel: { size: ["Regular", "Large"], material: ["Cotton", "Polyester"] },
  drinkware: { size: ["11 oz", "15 oz"], material: ["Ceramic", "Steel"] },
  business_store_signages: {
    size: ["1 x 2 ft", "2 x 3 ft"],
    material: ["Acrylic", "Vinyl"],
  },
  posters_standees: { size: ["A3", "A2"], material: ["Matte", "Gloss"] },
  business_cards: { size: ["Standard", "Square"], material: ["Matte", "Gloss"] },
  brochures: { size: ["A5", "A4"], material: ["Matte", "Gloss"] },
  flyers: { size: ["A5", "A4"], material: ["Matte", "Gloss"] },
  certificates_diplomas: { size: ["A4", "Letter"], material: ["Card", "Parchment"] },
  three_d_printing_scale_models: { size: ["Small", "Large"], material: ["PLA", "Resin"] },
  packaging_box_production: { size: ["Small", "Large"], material: ["Kraft", "Card"] },
  lanyards_id_accessories: { size: ["1 in", "2 in"], material: ["Polyester", "Satin"] },
};
const commonAxes: Axes = {
  size: ["A5", "A4", "A3", "A2", "A1", "A0", "13 x 19 in", "18 x 24 in"],
  material: ["Matte", "Gloss", "Card", "Photo paper", "Vinyl", "Canvas"],
};
const axesFor = (code = "") =>
  Object.hasOwn(typeAxes, code) ? typeAxes[code] : plainAxes;
/** Names to offer when adding or renaming a size or material. */
export const axisHints = (axis: keyof Axes, code?: string) => [
  ...new Set([...axesFor(code)[axis], ...commonAxes[axis]]),
];
export const newPricing = (mode: Mode, code?: string): ProductPricing => {
  if (mode === "each") return { mode, tiers: [{ minQty: 1 }] };
  if (mode === "table")
    return {
      mode,
      cells: axesFor(code).size.flatMap((size) =>
        axesFor(code).material.map((material) => ({
          id: crypto.randomUUID(),
          size,
          material,
        })),
      ),
    };
  if (mode === "length") return { mode, unit: "metre" };
  return { mode };
};
export const paperHref = (section: PaperDestination) =>
  "/supplier/paper-prices?section=" + section;

// Staff taxonomy does not carry the owner-only paperDestination.
export function governed(code?: string) {
  return [
    "document_printing",
    "blueprint_cad_plotting",
    "scan_copy",
    "scan_and_copy",
    "scanCopy",
  ].includes(code ?? "");
}
/** Names for stored codes. A missing list means it could not be read. */
export type Names = {
  categories: { code: string; name: string }[];
  types: { code: string; name: string }[];
  formats?: { code: string; displayName: string }[];
  /** Only the shop's own editor can tell its services apart. */
  service?: (id: string) => string;
};
export function shopNames(data: Choices): Names {
  return {
    categories: data.categories,
    types: data.productTypes,
    formats: data.formats,
    service: (id) => serviceName(data, id),
  };
}
/**
 * The API sends services without names. Number them within their category, not
 * within the current choices, so one service keeps its number on every screen
 * and after another one is withdrawn.
 */
export function serviceName(data: Choices, id: string) {
  const service = data.services.find((s) => s.id === id);
  if (!service) return "Unavailable service";
  const category = data.categories.find((c) => c.code === service.categoryCode)?.name;
  const peers = data.services.filter(
    (s) => s.categoryCode === service.categoryCode && !s.expressAskPriceOnly,
  );
  const number = peers.length > 1 ? peers.indexOf(service) + 1 : 0;
  return (
    (category ?? "Shop") +
    (number || !category ? " service" : "") +
    (number ? " " + number : "")
  );
}
const counted = (n: number, what: string) => n + " " + what + (n === 1 ? "" : "s");
/** Never shows a code: formats without a name are counted instead. */
export function formatNames(codes: string[], formats: Names["formats"]) {
  if (!formats && codes.length)
    return counted(codes.length, "file format") + ", names unavailable";
  const known = codes.flatMap(
    (code) => formats?.find((f) => f.code === code)?.displayName ?? [],
  );
  const lost = codes.length - known.length;
  return [...known, ...(lost ? [counted(lost, "unavailable format")] : [])].join(", ");
}
export function servicesFor(data: Choices, category?: string, type?: string) {
  const registered = data.categories.find((c) => c.code === category);
  const eligible = type
    ? data.productTypes.find(
        (t) =>
          t.code === type &&
          t.categoryCode === category &&
          t.usable &&
          !t.paperDestination,
      )
    : registered;
  return data.services.filter(
    (s) =>
      s.usable &&
      !s.expressAskPriceOnly &&
      s.state !== "withdrawn" &&
      registered?.supplierServiceIds.includes(s.id) &&
      s.categoryCode === category &&
      eligible?.supplierServiceIds.includes(s.id),
  );
}
export function start(
  data: Choices,
  type?: ProductType,
  name = "",
  category?: string,
): ProductDraft {
  const categoryCode = type?.categoryCode ?? category;
  const services = servicesFor(data, categoryCode, type?.code);
  const code = type?.code;
  const starter =
    services.length && type?.starter ? structuredClone(type.starter) : undefined;
  // If a format disappeared between the two reads, ask for a fresh selection.
  const formats = starter?.formatCodes ?? [];
  const mode = !code
    ? "ask"
    : code === tarp
      ? "area"
      : code === "id_photos" || code === "stickers_packaging_labels"
        ? "pack"
        : "each";
  return {
    name: (starter?.name ?? type?.name ?? name.trim()).slice(0, 70),
    description: starter?.description ?? "",
    prep: "",
    custom: !type,
    categoryCode,
    subcategoryCode: code,
    supplierServiceId: services.length === 1 ? services[0].id : undefined,
    pricing: starter?.pricing ?? newPricing(mode),
    photoFileIds: [],
    groups: starter?.groups ?? [newGroup()],
    formatCodes: formats.every((code) => data.formats.some((f) => f.code === code))
      ? formats
      : [],
    productionTime: starter?.productionTime ?? { mode: "days", minDays: 1, maxDays: 1 },
  };
}

/** Whether a search is a likely misspelling of a word: up to two letters apart. */
export function closeTo(a: string, b: string) {
  if (a.length < 3 || Math.abs(a.length - b.length) > 2) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const letter of a) {
    const next = [row[0] + 1];
    for (let i = 0; i < b.length; i++)
      next.push(
        Math.min(next[i] + 1, row[i + 1] + 1, row[i] + (letter === b[i] ? 0 : 1)),
      );
    row = next;
  }
  return row[b.length] <= (a.length >= 5 ? 2 : 1);
}

/** What the shop searched, filtered and ticked in the picker. */
export type Pick = { search: string; category: string; picked: ProductDraft[] };
export const emptyPick: Pick = { search: "", category: "", picked: [] };
/** The product a type already has. Its tile opens it instead of adding another. */
export function added(rows: PreviewProduct[], code: string) {
  return rows.find((r) => r.draft.subcategoryCode === code && !r.draft.custom);
}
/** Rebuilds a pick from freshly authorized choices. What is no longer offered drops out. */
export function repick(pick: Pick, data: Choices, rows: PreviewProduct[]): Pick {
  return {
    ...pick,
    category: data.categories.some((c) => c.code === pick.category) ? pick.category : "",
    picked: pick.picked.flatMap((d) => {
      if (d.custom) {
        const usable = data.categories.filter((c) => servicesFor(data, c.code).length);
        const category = usable.find((c) => c.code === d.categoryCode)?.code;
        return usable.length ? [start(data, undefined, d.name, category)] : [];
      }
      const type = data.productTypes.find((t) => t.code === d.subcategoryCode);
      return type &&
        servicesFor(data, type.categoryCode, type.code).length &&
        !added(rows, type.code)
        ? [start(data, type)]
        : [];
    }),
  };
}

// Blank cells are unavailable. Preserve IDs when renaming either axis.
export function canonical(d: ProductDraft): ProductDraft {
  const p = d.pricing;
  const pricing =
    p?.mode === "table"
      ? { ...p, cells: p.cells?.filter((c) => c.priceMinor != null) }
      : p?.mode === "each"
        ? { ...p, tiers: p.tiers?.filter((t) => t.priceMinor != null) }
        : p;
  return { ...d, pricing };
}
// The fields the API stores for each way to charge. It ignores the rest.
function storedPricing(p: ProductPricing) {
  const { mode, priceMinor, printerMaxWidthFeet } = p;
  if (mode === "ask") return { mode, printerMaxWidthFeet };
  if (mode === "each")
    return {
      mode,
      tiers: (p.tiers ?? []).map((t) => ({ minQty: t.minQty, priceMinor: t.priceMinor })),
    };
  if (mode === "table")
    return {
      mode,
      cells: (p.cells ?? []).map((c) => ({
        id: c.id.trim(),
        size: c.size.trim(),
        material: c.material.trim(),
        priceMinor: c.priceMinor,
      })),
    };
  if (mode === "pack") return { mode, priceMinor, packQty: p.packQty };
  if (mode === "unit") return { mode, priceMinor, unit: (p.unit ?? "").trim() };
  if (mode === "length")
    return { mode, priceMinor, unit: p.unit, minLengthMilli: p.minLengthMilli };
  if (mode === "area")
    return {
      mode,
      priceMinor,
      printerMaxWidthFeet,
      minWidthMilli: p.minWidthMilli,
      minHeightMilli: p.minHeightMilli,
    };
  return { mode, priceMinor };
}
/**
 * Whether two drafts are stored as the same product. The API trims text, fills
 * defaults and drops fields of other ways to charge. Any other difference
 * counts, so an edit is never mistaken for a saved one.
 */
export function sameDraft(a: ProductDraft, b: ProductDraft) {
  const stored = (d: ProductDraft) =>
    JSON.stringify(
      {
        ...d,
        name: (d.name ?? "").trim(),
        description: (d.description ?? "").trim(),
        prep: (d.prep ?? "").trim(),
        custom: d.custom === true,
        photoFileIds: d.photoFileIds ?? [],
        formatCodes: d.formatCodes ?? [],
        pricing: d.pricing && storedPricing(d.pricing),
        groups: (d.groups ?? []).map((g) => ({
          name: (g.name ?? "").trim(),
          kind: g.kind,
          options: g.options.map((o) => ({
            id: o.id.trim(),
            name: (o.name ?? "").trim(),
            active: o.active !== false,
            extraMinor: o.extraMinor ?? 0,
          })),
        })),
      },
      // The database does not keep key order.
      (_key, value: unknown) =>
        value && typeof value === "object" && !Array.isArray(value)
          ? Object.fromEntries(
              Object.entries(value)
                .filter(([, v]) => v != null)
                .sort(([x], [y]) => (x < y ? -1 : 1)),
            )
          : value,
    );
  return stored(a) === stored(b);
}
// Rows canonical() drops along with something the shop entered. A blank cell
// whose size and material are priced elsewhere stays, so it is not listed.
export function unpriced({ pricing: p }: ProductDraft) {
  if (p?.mode === "each") {
    const tiers = p.tiers ?? [];
    const untouched =
      tiers.length === 1 && tiers[0].priceMinor == null && (tiers[0].minQty ?? 1) === 1;
    return untouched
      ? []
      : tiers.flatMap((t, i) =>
          t.priceMinor == null
            ? ["Step " + (i + 1) + (t.minQty ? " (from " + t.minQty + ")" : "")]
            : [],
        );
  }
  if (p?.mode !== "table") return [];
  const cells = p.cells ?? [];
  const priced = cells.filter((c) => c.priceMinor != null);
  const names = (rows: typeof cells) => rows.map((c) => c.size + "/" + c.material).join();
  // The type may have changed since the table was filled in.
  const untouched = [undefined, ...Object.keys(typeAxes)].some(
    (code) => names(cells) === names(newPricing("table", code).cells!),
  );
  if (!priced.length && untouched) return [];
  return (["size", "material"] as const).flatMap((axis) =>
    [...new Set(cells.map((c) => c[axis]))]
      .filter((name) => !priced.some((c) => c[axis] === name))
      .map((name) => (axis === "size" ? "Size " : "Material ") + name),
  );
}
// Keep invalid text with its price row across step changes, renames and
// reordering. A symbol travels with object spreads but never enters JSON.
const invalidPrice = Symbol("invalidPrice");
export function priceEdit<T extends object>(fields: T, text?: string) {
  return { ...fields, [invalidPrice]: text };
}
export function invalidText(row?: object) {
  return row && invalidPrice in row && typeof row[invalidPrice] === "string"
    ? row[invalidPrice]
    : undefined;
}

// Terms from the other ways to charge, kept while the editor is open.
export type Remembered = {
  prices: Partial<Record<Mode, ProductPricing>>;
  rush?: ProductDraft["rush"];
};
/**
 * Everything entered under another way to charge. The API stores one way per
 * product, so a save drops these. List each value, not a count, so the shop
 * can copy it first. Untouched defaults are left out.
 */
export function otherTerms(d: ProductDraft, kept: Remembered): string[] {
  const typed = (r: { priceMinor?: number }) =>
    invalidText(r) || (r.priceMinor == null ? undefined : formatPhp(r.priceMinor));
  const lines = (Object.keys(modes) as Mode[]).flatMap((mode) => {
    const p = kept.prices[mode];
    if (!p || mode === d.pricing?.mode) return [];
    const rate = typed(p);
    const terms = [
      ...(p.tiers ?? []).map(
        (t) => typed(t) && (t.minQty ?? "?") + "+ pieces " + typed(t),
      ),
      ...(p.cells ?? []).map(
        (c) => typed(c) && c.size + " " + c.material + " " + typed(c),
      ),
      ...unpriced({ ...d, pricing: p }).map((name) => name + " with no price"),
      rate && rate + " per " + unit(p),
      !rate && p.packQty != null && p.packQty + " pieces per pack",
      !rate && mode === "unit" && p.unit?.trim(),
      !rate && mode === "length" && p.unit === "foot" && "Charged per foot",
      p.minWidthMilli != null && "Smallest width " + p.minWidthMilli / 1000 + " ft",
      p.minHeightMilli != null && "Smallest height " + p.minHeightMilli / 1000 + " ft",
      p.minLengthMilli != null &&
        "Shortest length " + p.minLengthMilli / 1000 + " " + unit(p),
      p.printerMaxWidthFeet != null && "Widest print " + p.printerMaxWidthFeet + " ft",
    ].filter(Boolean);
    return terms.length ? [modes[mode] + ": " + terms.join(", ")] : [];
  });
  if (d.pricing?.mode === "ask" && !d.rush && kept.rush) {
    const fee =
      invalidText(kept.rush) || (kept.rush.feeMinor && formatPhp(kept.rush.feeMinor));
    lines.push("Rush: " + timeLabel(kept.rush.productionTime) + (fee ? " +" + fee : ""));
  }
  return lines;
}

export function moneyIssue(d: ProductDraft) {
  const p = d.pricing;
  const hint = "Use a price like 5.50 with up to two decimal places.";
  if (p && (invalidText(p) || p.cells?.some(invalidText) || p.tiers?.some(invalidText))) {
    if (wholePeso(d.subcategoryCode) && ["each", "table", "pack"].includes(p.mode))
      return "Use whole pesos for this product.";
    return "Check your prices. " + hint;
  }
  if (d.groups.some((g) => g.options.some(invalidText)))
    return "Check Choices and extras. " + hint;
  if (invalidText(d.rush)) return "Check your rush fee. " + hint;
}

export function artworkLinkIssue(d: ProductDraft, data: Choices) {
  const chosen = data.formats.filter((f) => d.formatCodes.includes(f.code));
  if (
    chosen.some((f) => f.inputKind === "file" && f.uploadable === false) &&
    !chosen.some((f) => f.inputKind === "url")
  )
    return "Choose an artwork link for files that cannot be uploaded.";
}

export function pricingIssue(d: ProductDraft, partial = false): string | undefined {
  const p = canonical(d).pricing;
  if (!p) return partial ? undefined : "Choose how you charge.";
  const { mode, printerMaxWidthFeet: width } = p;
  if (!partial && d.subcategoryCode === tarp && !["area", "ask"].includes(mode))
    return "Choose square feet or ask for a price for tarpaulins.";
  if (
    width != null
      ? width < 1 || width > 20
      : !partial && (mode === "area" || d.subcategoryCode === tarp)
  )
    return "Enter your printer width from 1 to 20 feet.";
  if (
    mode === "area" &&
    ((!partial && (!p.minWidthMilli || !p.minHeightMilli)) ||
      (p.minWidthMilli ?? 1) < 1 ||
      (p.minHeightMilli ?? 1) < 1 ||
      (p.minWidthMilli ?? 0) > (width ?? 20) * 1000)
  )
    return "Check the minimum size against your printer width.";
  if (mode === "length" && !partial && !p.unit) return "Choose metres or feet.";
  if (mode === "length" && (p.minLengthMilli == null ? !partial : !p.minLengthMilli))
    return "Enter the shortest length you charge for.";
  if (mode === "unit" && !partial && !p.unit?.trim()) return "Name your unit.";
  if (
    mode === "pack" &&
    (p.packQty == null ? !partial : p.packQty < 2 || p.packQty > 10000)
  )
    return "Enter 2 to 10,000 pieces per pack.";
  if (mode === "ask") return;
  const rates =
    mode === "each"
      ? (p.tiers ?? [])
      : mode === "table"
        ? (p.cells ?? [])
        : [p].filter((s) => s.priceMinor != null);
  if (!partial && !rates.length) return "Enter at least one price.";
  if (rates.some((r) => !r.priceMinor)) return "Enter a price above ₱0 or clear the box.";
  if (
    wholePeso(d.subcategoryCode) &&
    ["each", "table", "pack"].includes(mode) &&
    rates.some((r) => r.priceMinor! % 100)
  )
    return "Use whole pesos for this product.";
  if (
    p.tiers?.some(
      (t, i, a) => !t.minQty || t.minQty > 100000 || t.minQty <= (a[i - 1]?.minQty ?? 0),
    )
  )
    return "Use increasing quantities from 1 to 100,000.";
}
export function priceStepIssue(d: ProductDraft, data: Choices) {
  if (!d.categoryCode || !data.categories.some((c) => c.code === d.categoryCode))
    return "Choose an active category.";
  if (
    (!d.custom || d.subcategoryCode) &&
    !data.productTypes.some(
      (t) =>
        t.code === d.subcategoryCode &&
        t.categoryCode === d.categoryCode &&
        !t.paperDestination &&
        t.usable,
    )
  )
    return "Choose an active product type.";
  if (!d.name.trim()) return "Name your product.";
  if (!d.description.trim()) return "Describe what you include.";
  const services = servicesFor(data, d.categoryCode, d.subcategoryCode);
  if (
    !services.some((s) => s.id === d.supplierServiceId) &&
    !(services.length === 1 && !d.supplierServiceId)
  )
    return "Choose a service in this category.";
  if (!d.groups.some((g) => g.kind === "spec")) return "Add a required choice.";
  const different = (names: string[]) =>
    names.every((n) => n.trim()) &&
    new Set(names.map((n) => n.trim().toLowerCase())).size === names.length;
  if (!different(d.groups.map((g) => g.name))) return "Give each group a different name.";
  for (const g of d.groups) {
    const on = g.options.filter((o) => o.active);
    if (!on.length || !different(on.map((o) => o.name)))
      return "Turn on at least one choice per group and give each a different name.";
  }
  return pricingIssue(d);
}
export function workingDay(d: ProductDraft, data: Choices) {
  const services = servicesFor(data, d.categoryCode, d.subcategoryCode);
  return (
    !d.supplierServiceId && services.length === 1
      ? services[0]
      : services.find((s) => s.id === d.supplierServiceId)
  )?.dayMinutes;
}
export function rushFaster(
  rush: ProductionTimeChoice,
  standard: ProductionTimeChoice,
  dayMinutes?: number,
) {
  if (rush.mode === "days" && standard.mode === "days")
    return rush.maxDays < standard.minDays;
  if (rush.mode === "same_day" && standard.mode === "same_day")
    return rush.hours < standard.hours;
  // Inconsistent schedules have no day length for cross-unit comparisons.
  if (dayMinutes == null) return undefined;
  const latest =
    rush.mode === "days" ? rush.maxDays * dayMinutes : Math.round(rush.hours * 60);
  const earliest =
    standard.mode === "days"
      ? standard.minDays * dayMinutes
      : Math.round(standard.hours * 60);
  return latest < earliest;
}
export function timeIssue(d: ProductDraft, data: Choices) {
  if (!d.productionTime) return "Choose a ready time.";
  if (d.rush) {
    const faster = rushFaster(
      d.rush.productionTime,
      d.productionTime,
      workingDay(d, data),
    );
    if (faster == null)
      return "Check your working hours before comparing hours and days.";
    if (!faster) return "Choose a rush time faster than the standard time.";
  }
  if (d.rush && !d.rush.feeMinor) return "Enter a rush price above ₱0.";
  const formats = data.formats.filter((f) => d.formatCodes.includes(f.code));
  if (formats.length !== d.formatCodes.length) return "Remove unavailable formats.";
  if (!formats.length) return "Choose an uploadable file type or a link.";
  return artworkLinkIssue(d, data);
}
export function defaultSelection(d: ProductDraft): ProductSelection {
  const p = d.pricing;
  const optionIds = d.groups
    .filter((g) => g.kind === "spec")
    .flatMap((g) =>
      g.options
        .filter((o) => o.active)
        .sort((a, b) => a.extraMinor - b.extraMinor)
        .slice(0, 1)
        .map((o) => o.id),
    );
  return {
    quantity: p?.tiers?.[0]?.minQty ?? 1,
    optionIds,
    cellId: p?.cells?.[0]?.id,
    widthMilli: p?.minWidthMilli,
    heightMilli: p?.minHeightMilli,
    lengthMilli: p?.minLengthMilli,
  };
}
export function unit(p: ProductPricing) {
  switch (p.mode) {
    case "area":
      return "sq ft";
    case "length":
    case "unit":
      return p.unit || "unit";
    case "pack":
      return "pack of " + (p.packQty ?? "…");
    case "job":
      return "job";
    default:
      return "piece";
  }
}
export function income(d: ProductDraft) {
  const p = d.pricing;
  if (!p) return "No price yet";
  if (p.mode === "ask") return "Ask for a price";
  const rates = (p.tiers ?? p.cells ?? [p]).flatMap((r) =>
    r.priceMinor ? [r.priceMinor] : [],
  );
  const required = d.groups
    .filter((g) => g.kind === "spec")
    .map((g) => Math.min(...g.options.filter((o) => o.active).map((o) => o.extraMinor)));
  const from = Math.min(...rates) + required.reduce((a, b) => a + b, 0);
  return Number.isFinite(from)
    ? "You get from " + formatPhp(from) + " per " + unit(p)
    : "No price yet";
}
export function timeLabel(t?: ProductionTimeChoice) {
  if (!t) return "Choose time";
  if (t.mode === "same_day")
    return t.hours === 1
      ? "1 hour"
      : Number.isInteger(t.hours)
        ? t.hours + " hours"
        : Math.round(t.hours * 60) + " minutes";
  return (
    (t.minDays === t.maxDays ? t.maxDays : t.minDays + "–" + t.maxDays) +
    (t.maxDays === 1 ? " working day" : " working days")
  );
}
export function detailLines(d: ProductDraft, names: Names) {
  const p = d.pricing;
  return [
    ["Product", d.name],
    ["Description", d.description],
    ["Pricing", p ? modes[p.mode] : ""],
    ...(p?.tiers ?? []).map((t) => [t.minQty + "+ pieces", formatPhp(t.priceMinor!)]),
    ...(p?.cells ?? []).map((c) => [
      c.size + " · " + c.material,
      formatPhp(c.priceMinor!),
    ]),
    ...(p?.priceMinor ? [["Per " + unit(p), formatPhp(p.priceMinor)]] : []),
    ...(p?.printerMaxWidthFeet ? [["Widest print", p.printerMaxWidthFeet + " ft"]] : []),
    ...(p?.minWidthMilli && p.minHeightMilli
      ? [["Minimum", p.minWidthMilli / 1000 + " × " + p.minHeightMilli / 1000 + " ft"]]
      : []),
    ...(p?.minLengthMilli
      ? [["Minimum length", p.minLengthMilli / 1000 + " " + p.unit]]
      : []),
    ...d.groups.flatMap((g) =>
      g.options.map((o) => [
        g.name + " · " + o.name,
        o.active
          ? (g.kind === "spec" ? "Required" : "Optional") + " +" + formatPhp(o.extraMinor)
          : "Off",
      ]),
    ),
    ["Ready in", timeLabel(d.productionTime)],
    [
      "Rush",
      d.rush
        ? timeLabel(d.rush.productionTime) + " +" + formatPhp(d.rush.feeMinor)
        : "Off",
    ],
    ["Artwork", formatNames(d.formatCodes, names.formats) || "None"],
    ["Preparation", d.prep || "None"],
    ["Photos", String(d.photoFileIds.length)],
  ];
}
// Each side keeps its own unit and labels. A renamed cell is the same rate,
// whereas a new quantity threshold is a removal and an addition.
export function changes(row: PreviewProduct, names: Names) {
  const before = row.approved;
  if (!before) return [];
  const after = row.draft;
  const diff: string[][] = [];
  const add = (label: string, old?: string, next?: string) => {
    if (old !== next) diff.push([label, (old || "Off") + " → " + (next || "Off")]);
  };
  // Two values can share a name, or have none. Still say that they differ.
  const swap = (
    label: string,
    old: string | undefined,
    next: string | undefined,
    name: (value: string) => string,
  ) => {
    if ((old || "") === (next || "")) return;
    const from = old ? name(old) : "Not set";
    const to = next ? name(next) : "Not set";
    diff.push([
      label,
      from === to ? "Changed to a different " + label.toLowerCase() : from + " → " + to,
    ]);
  };
  const listed = (list: Names["types"], what: string) => (code: string) =>
    list.find((x) => x.code === code)?.name ?? "Unavailable " + what;
  const compare = (
    label: string,
    old: Map<string, string>,
    next: Map<string, string>,
  ) => {
    for (const id of new Set([...old.keys(), ...next.keys()]))
      add(label, old.get(id), next.get(id));
  };
  const rates = (side: PriceSummary | null) =>
    new Map(
      side?.rates.map((r) => [
        JSON.stringify([side.mode, r.minQty ?? r.cellId]),
        r.label + " · " + formatPhp(r.priceMinor),
      ]),
    );
  const options = (d: ProductDraft) =>
    new Map(
      d.groups.flatMap((g) =>
        g.options.map(
          (o) =>
            [
              o.id,
              [
                g.name,
                o.name,
                g.kind === "spec" ? "Required" : "Optional",
                o.active ? "On" : "Off",
                formatPhp(o.extraMinor),
              ].join(" · "),
            ] as const,
        ),
      ),
    );
  const { approved: old, draft: next } = row.priceComparison;
  add("Product", before.name, after.name);
  add("Description", before.description, after.description);
  swap(
    "Category",
    before.categoryCode,
    after.categoryCode,
    listed(names.categories, "category"),
  );
  swap(
    "Type",
    before.subcategoryCode,
    after.subcategoryCode,
    listed(names.types, "type"),
  );
  add("Custom product", before.custom ? "Yes" : "No", after.custom ? "Yes" : "No");
  swap(
    "Service",
    before.supplierServiceId,
    after.supplierServiceId,
    names.service ?? (() => "Shop service"),
  );
  add(
    "How you charge",
    (old && modes[old.mode]) || undefined,
    (next && modes[next.mode]) || undefined,
  );
  compare("Shop price", rates(old), rates(next));
  compare("Choice", options(before), options(after));
  const limits = (p?: ProductPricing) => [
    p?.printerMaxWidthFeet && p.printerMaxWidthFeet + " ft",
    p?.minWidthMilli &&
      p.minHeightMilli &&
      p.minWidthMilli / 1000 + " × " + p.minHeightMilli / 1000 + " ft",
    p?.minLengthMilli && p.minLengthMilli / 1000 + " " + p.unit,
  ];
  const prior = limits(before.pricing),
    current = limits(after.pricing);
  ["Widest print", "Minimum size", "Minimum length"].forEach((key, i) =>
    add(key, prior[i] || undefined, current[i] || undefined),
  );
  add("Ready in", timeLabel(before.productionTime), timeLabel(after.productionTime));
  add(
    "Rush time",
    before.rush && timeLabel(before.rush.productionTime),
    after.rush && timeLabel(after.rush.productionTime),
  );
  add(
    "Rush fee",
    old?.rushFeeMinor == null ? undefined : formatPhp(old.rushFeeMinor),
    next?.rushFeeMinor == null ? undefined : formatPhp(next.rushFeeMinor),
  );
  // The order of the formats means nothing to a client.
  const codes = (d: ProductDraft) => JSON.stringify([...d.formatCodes].sort());
  if (codes(before) !== codes(after)) {
    const from = formatNames(before.formatCodes, names.formats) || "None";
    const to = formatNames(after.formatCodes, names.formats) || "None";
    diff.push(["Artwork", from === to ? "Changed file formats" : from + " → " + to]);
  }
  add("Preparation", before.prep, after.prep);
  if (before.photoFileIds.join() !== after.photoFileIds.join()) {
    add("Photos", String(before.photoFileIds.length), String(after.photoFileIds.length));
    diff.push([
      "Photos",
      before.photoFileIds[0] !== after.photoFileIds[0] ? "New cover" : "Updated",
    ]);
  }
  return diff;
}
export const notLive = "Service not live";
/**
 * Clients see an approved product only while its service is live and usable.
 * Services come from the shop's own choices, so reviewers leave them out.
 */
export function serviceLive(row: PreviewProduct, services?: Choices["services"]) {
  const id = row.approved?.supplierServiceId;
  return (
    !services ||
    !id ||
    services.some((s) => s.id === id && s.usable && s.state === "live")
  );
}
export function standing(row: PreviewProduct, services?: Choices["services"]) {
  const labels: string[] = [];
  if (row.paperDestination) return ["Paper and prices"];
  if (row.approved)
    labels.push(
      row.paused ? "Hidden by you" : serviceLive(row, services) ? "Live" : notLive,
    );
  if (row.status !== "approved") labels.push(statuses[row.status]);
  return labels;
}
export function missing(e: unknown) {
  return e instanceof ApiError && e.code === productMissing;
}
export function denied(e: unknown) {
  return e instanceof ApiError && [401, 403, 404].includes(e.status) && !missing(e);
}
/** The request may still have been carried out: no answer, or a server fault. */
export function uncertain(e: unknown) {
  return !(e instanceof ApiError) || e.status >= 500 || e.status === 408;
}
export function nameTaken(e: unknown) {
  return e instanceof ApiError && e.code === "product_name_taken";
}
export function outdated(e: unknown) {
  return e instanceof ApiError && e.code === "product_stale";
}
const unconfirmed =
  "Could not confirm the change. Check your connection and refresh before retrying.";
/** `fallback` replaces the unconfirmed change for a request that saves nothing. */
export function explain(e: unknown, measuredSample = false, fallback = unconfirmed) {
  if (e instanceof ApiError) {
    if (e.code === "paper_prices_required")
      return "Manage this service in Paper and prices.";
    if (e.code === "product_stale")
      return "Someone changed this product. Reload the latest version before trying again.";
    if (missing(e))
      return "This product is no longer available. It may have been removed on another device.";
    if (nameTaken(e)) return "Give the copy a different name.";
    if (e.code === "production_day_length_unavailable")
      return "Set the same number of working hours for each day in your shop schedule.";
    if (e.code === "service_not_live")
      return "This service must be live before approval.";
    if (e.code === "file_not_ready")
      return "A photo is unavailable. Remove it and upload it again.";
    const fields: Record<string, string> = {
      formatCodes: "Choose a supported upload or artwork link.",
      rush: "Choose a rush time faster than the standard time.",
      supplierServiceId: "Check the shop service for this category.",
      printerMaxWidthFeet: "Tarpaulins need a printer width from 1 to 20 feet.",
      priceMinor: "Check the price and quantity. This type may need whole pesos.",
      subcategoryCode: "Choose an active type in this category.",
      quantity: "Check the minimum quantity.",
    };
    const field = String(
      e.details.field ?? (e.details.details as { field?: string })?.field,
    );
    if (field === "priceMinor" && measuredSample)
      return "Try a larger measurement or quantity.";
    if (fields[field]) return fields[field];
    if (e.kind === "validation") return "Check the product details, choices and prices.";
  }
  return fallback;
}
