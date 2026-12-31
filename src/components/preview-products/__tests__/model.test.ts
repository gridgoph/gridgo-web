import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/client";
import type {
  Choices,
  PreviewProduct,
  ProductDraft,
  ProductPricing,
} from "@/lib/api/preview-products";
import {
  canonical,
  newPricing,
  otherTerms,
  priceEdit,
  unpriced,
  changes,
  defaultSelection,
  income,
  priceStepIssue,
  pricingIssue,
  standing,
  start,
  timeIssue,
  sameDraft,
  uncertain,
  formatNames,
  serviceName,
  shopNames,
  type Names,
} from "../model";

const data: Choices = {
  productTypes: [],
  services: [
    {
      id: "line",
      categoryCode: "print",
      state: "live",
      usable: true,
      expressAskPriceOnly: false,
      dayMinutes: 480,
    },
  ],
  categories: [{ code: "print", name: "Printing", supplierServiceIds: ["line"] }],
  formats: [
    { code: "link", inputKind: "url", displayName: "Link" },
    { code: "unsupported", inputKind: "file", uploadable: false, displayName: "Artwork" },
  ],
};
const base: ProductDraft = {
  ...start(data, undefined, "Tags", "print"),
  description: "Vinyl",
  groups: [
    {
      name: "Material",
      kind: "spec",
      options: [
        { name: "Off", id: "off", extraMinor: 0, active: false },
        { name: "White", id: "white", extraMinor: 100, active: true },
        { name: "Blue", id: "blue", extraMinor: 50, active: true },
      ],
    },
    {
      name: "Extras",
      kind: "addon",
      options: [{ name: "Foil", id: "foil", active: true, extraMinor: 125 }],
    },
  ],
};
const samples: ProductPricing[] = [
  {
    mode: "each",
    tiers: [
      { minQty: 100, priceMinor: 725 },
      { minQty: 500, priceMinor: 655 },
    ],
  },
  {
    mode: "table",
    cells: [
      { id: "off", size: "A3", material: "Gloss" },
      { id: "m", size: "A3", material: "Matte", priceMinor: 1150 },
    ],
  },
  { mode: "pack", packQty: 20, priceMinor: 8500 },
  {
    mode: "area",
    minWidthMilli: 1250,
    minHeightMilli: 4000,
    printerMaxWidthFeet: 4,
    priceMinor: 1750,
  },
  { mode: "length", minLengthMilli: 2001, unit: "foot", priceMinor: 350 },
  { mode: "unit", unit: "ream", priceMinor: 1000 },
  { mode: "job", priceMinor: 25000 },
  { mode: "ask" },
];
it.each(samples)("carries only applicable selection fields for $mode", (pricing) => {
  const d = canonical({ ...base, pricing });
  expect(priceStepIssue(d, data)).toBeUndefined();
  expect(d.supplierServiceId).toBe("line");
  expect(JSON.parse(JSON.stringify(defaultSelection(d)))).toEqual({
    optionIds: ["blue"],
    quantity: pricing.mode === "each" ? 100 : 1,
    ...(pricing.mode === "table" ? { cellId: "m" } : {}),
    ...(pricing.mode === "area" ? { widthMilli: 1250, heightMilli: 4000 } : {}),
    ...(pricing.mode === "length" ? { lengthMilli: 2001 } : {}),
  });
  if (pricing.mode === "table") expect(d.pricing?.cells).toHaveLength(1);
  if (pricing.mode === "each") expect(income(d)).toContain("₱7.05");
});
it("keeps drafts partial, restricts whole-peso types and tarpaulins, and rejects out-of-order tiers", () => {
  expect(pricingIssue({ ...base, pricing: { mode: "pack" } }, true)).toBeUndefined();
  expect(
    pricingIssue({ ...base, pricing: samples[0], subcategoryCode: "flyers" }),
  ).toMatch(/whole pesos/);
  expect(
    pricingIssue({
      ...base,
      pricing: samples[7],
      subcategoryCode: "tarpaulins_outdoor_banners",
    }),
  ).toMatch(/printer width/);
  expect(
    pricingIssue({ ...base, pricing: { ...samples[3], minWidthMilli: 4001 } }),
  ).toMatch(/minimum size/);
  expect(
    pricingIssue({
      ...base,
      pricing: {
        mode: "each",
        tiers: [
          { minQty: 10, priceMinor: 300 },
          { minQty: 9, priceMinor: 200 },
        ],
      },
    }),
  ).toMatch(/increasing/);
});
it("requires a link for artwork that cannot be uploaded and an explicit service for ambiguous categories", () => {
  expect(timeIssue({ ...base, formatCodes: ["unsupported"] }, data)).toMatch(/link/);
  expect(
    timeIssue({ ...base, formatCodes: ["unsupported", "link"] }, data),
  ).toBeUndefined();
  expect(
    priceStepIssue(
      { ...base, supplierServiceId: undefined },
      {
        ...data,
        categories: [{ ...data.categories[0], supplierServiceIds: ["line", "other"] }],
        services: [...data.services, { ...data.services[0], id: "other" }],
      },
    ),
  ).toMatch(/service/);
});
it("keeps approved prices visible or paused independently from new review status", () => {
  const row: PreviewProduct = {
    paperDestination: null,
    submitAction: null,
    priceComparison: { approved: null, draft: null },
    draft: base,
    approved: base,
    version: 4,
    id: "one",
    supplierId: "s",
    approvedVersion: 2,
    photos: [],
    paused: false,
    reason: null,
    status: "pending",
  };
  expect(standing(row)).toEqual(["Live", "Pending review"]);
  expect(standing({ ...row, status: "needs_revision", paused: true })).toEqual([
    "Hidden by you",
    "Needs changes",
  ]);
  // Clients see it only while its service is live and usable.
  const { services } = data;
  expect(standing(row, services)).toEqual(["Live", "Pending review"]);
  for (const change of [
    { state: "suspended" as const },
    { state: "draft" as const },
    { usable: false },
    { id: "other" },
  ])
    expect(standing(row, [{ ...services[0], ...change }])).toEqual([
      "Service not live",
      "Pending review",
    ]);
  expect(standing({ ...row, paused: true, status: "approved" }, [])).toEqual([
    "Hidden by you",
  ]);
  expect(standing({ ...row, approved: null, status: "draft" }, [])).toEqual(["Draft"]);
});

const names = { categories: [], types: [] };
it("compares both labels by stable cell or breakpoint, including pack count, mode and rush", () => {
  const compare = (priceComparison: PreviewProduct["priceComparison"]) =>
    changes({ approved: base, draft: base, priceComparison } as PreviewProduct, names);
  const a = { label: "A4 · Gloss", priceMinor: 5500, cellId: "a" };
  const b = { label: "A3 · Silk", priceMinor: 7800, cellId: "b" };
  expect(
    compare({
      approved: { mode: "table", rates: [a, b], rushFeeMinor: null },
      draft: {
        mode: "table",
        rates: [b, { ...a, label: "A4 · Matt" }],
        rushFeeMinor: 100,
      },
    }),
  ).toEqual([
    ["Shop price", "A4 · Gloss · ₱55.00 → A4 · Matt · ₱55.00"],
    ["Rush fee", "Off → ₱1.00"],
  ]);
  expect(
    compare({
      approved: {
        mode: "each",
        rates: [{ label: "2+ pieces", minQty: 2, priceMinor: 90 }],
        rushFeeMinor: null,
      },
      draft: {
        mode: "each",
        rates: [{ label: "3+ pieces", minQty: 3, priceMinor: 90 }],
        rushFeeMinor: null,
      },
    }),
  ).toEqual([
    ["Shop price", "2+ pieces · ₱0.90 → Off"],
    ["Shop price", "Off → 3+ pieces · ₱0.90"],
  ]);
  expect(
    compare({
      approved: {
        mode: "pack",
        rates: [{ label: "10 per pack", priceMinor: 2200 }],
        rushFeeMinor: null,
      },
      draft: {
        mode: "unit",
        rates: [{ label: "Per roll", priceMinor: 2200 }],
        rushFeeMinor: null,
      },
    }),
  ).toEqual([
    ["How you charge", "Per pack → My own unit"],
    ["Shop price", "10 per pack · ₱22.00 → Off"],
    ["Shop price", "Off → Per roll · ₱22.00"],
  ]);
});

it("compares the latest rush time with the earliest standard time using the selected working day", () => {
  const choices = {
    ...data,
    services: [
      { ...data.services[0], id: "other" },
      { ...data.services[0], dayMinutes: 120 },
    ],
    categories: [{ ...data.categories[0], supplierServiceIds: ["other", "line"] }],
  };
  const short = { ...base, formatCodes: ["link"], supplierServiceId: "line" };
  const day = { mode: "days" as const, minDays: 1, maxDays: 1 };
  const hours = (hours: number) => ({ mode: "same_day" as const, hours });
  const rush = (productionTime: NonNullable<ProductDraft["productionTime"]>) => ({
    productionTime,
    feeMinor: 100,
  });
  expect(
    timeIssue({ ...short, productionTime: day, rush: rush(hours(2)) }, choices),
  ).toMatch(/faster/);
  expect(
    timeIssue({ ...short, productionTime: day, rush: rush(hours(1)) }, choices),
  ).toBeUndefined();
  expect(
    timeIssue({ ...short, productionTime: hours(4), rush: rush(day) }, choices),
  ).toBeUndefined();
  expect(
    timeIssue(
      { ...short, productionTime: hours(4), rush: rush({ ...day, maxDays: 2 }) },
      choices,
    ),
  ).toMatch(/faster/);
  expect(
    timeIssue(
      { ...short, productionTime: { ...day, maxDays: 2 }, rush: rush(hours(2)) },
      choices,
    ),
  ).toMatch(/faster/);
  const inconsistent = {
    ...data,
    services: [{ ...data.services[0], dayMinutes: undefined }],
  };
  expect(
    timeIssue({ ...short, productionTime: day, rush: rush(hours(1)) }, inconsistent),
  ).toMatch(/working hours/);
  expect(
    timeIssue({ ...short, productionTime: hours(2), rush: rush(hours(1)) }, inconsistent),
  ).toBeUndefined();
  expect(
    timeIssue(
      {
        ...short,
        productionTime: { mode: "days", minDays: 2, maxDays: 3 },
        rush: rush(day),
      },
      inconsistent,
    ),
  ).toBeUndefined();
});

it("keeps starter choices independent and asks for a service and current formats", () => {
  const supplierServiceIds = ["line", "other"];
  const type = {
    code: "custom_apparel",
    categoryCode: "print",
    name: "Custom Apparel",
    imageUrl: null,
    examples: [],
    paperDestination: null,
    usable: true,
    supplierServiceIds,
    starter: {
      name: "Shirts",
      description: "Cotton, front print",
      pricing: { mode: "each", tiers: [{ minQty: 1, priceMinor: 14500 }] },
      groups: [
        {
          name: "Size",
          kind: "spec",
          options: [
            { id: "s", active: true, name: "S", extraMinor: 0 },
            { id: "xxl", active: true, name: "2XL", extraMinor: 2000 },
          ],
        },
        {
          name: "Colour",
          kind: "spec",
          options: [{ id: "white", active: true, name: "White", extraMinor: 0 }],
        },
        {
          name: "Placement",
          kind: "addon",
          options: [{ id: "back", active: true, name: "Back print", extraMinor: 5000 }],
        },
      ],
      formatCodes: ["link", "retired"],
      productionTime: { mode: "days", minDays: 1, maxDays: 1 },
    },
  } satisfies Choices["productTypes"][number];
  const choices = {
    ...data,
    categories: [{ ...data.categories[0], supplierServiceIds }],
    services: [...data.services, { ...data.services[0], id: "other" }],
    productTypes: [type],
  };
  const d = start(choices, type);
  expect(d.supplierServiceId).toBeUndefined();
  expect(priceStepIssue(d, choices)).toMatch(/service/);
  expect(d.formatCodes).toEqual([]);
  expect(timeIssue(d, choices)).toMatch(/file type/);
  expect(defaultSelection(d)).toEqual({ quantity: 1, optionIds: ["s", "white"] });
  expect(d.groups).toEqual(type.starter.groups);
  d.groups[0].options[1].extraMinor = 0;
  d.pricing!.tiers![0].priceMinor = 18000;
  const next = start(choices, type);
  expect(next.groups[0].options[1].extraMinor).toBe(2000);
  expect(next.pricing?.tiers?.[0].priceMinor).toBe(14500);
});

it("lists only the sizes, materials and steps that a save would lose", () => {
  const left = (pricing: ProductPricing) => unpriced({ ...base, pricing });
  const cell = (size: string, material: string, priceMinor?: number) => ({
    id: size + material,
    size,
    material,
    priceMinor,
  });
  expect(left(newPricing("table"))).toEqual([]);
  for (const code of ["drinkware", "flyers", "unknown_type", "constructor"]) {
    const { cells } = newPricing("table", code);
    expect(cells).toHaveLength(4);
    expect(cells!.every((c) => c.priceMinor === undefined)).toBe(true);
    expect(left({ mode: "table", cells })).toEqual([]);
  }
  expect(left(newPricing("each"))).toEqual([]);
  expect(
    left({
      mode: "table",
      cells: [cell("A4", "Matte", 100), cell("A4", "Foil"), cell("A3", "Matte")],
    }),
  ).toEqual(["Size A3", "Material Foil"]);
  // Both names survive on other priced cells.
  expect(
    left({
      mode: "table",
      cells: [
        cell("A4", "Matte", 100),
        cell("A4", "Foil", 200),
        cell("A3", "Matte", 300),
        cell("A3", "Foil"),
      ],
    }),
  ).toEqual([]);
  expect(left({ mode: "table", cells: [cell("Mug", "Clay")] })).toEqual([
    "Size Mug",
    "Material Clay",
  ]);
  expect(left({ mode: "each", tiers: [{ minQty: 50 }] })).toEqual(["Step 1 (from 50)"]);
});

it("lists every value another way to charge would lose, and no untouched default", () => {
  const now = (mode: ProductPricing["mode"]): ProductDraft => ({
    ...base,
    rush: undefined,
    pricing: { mode },
  });
  const untouched = Object.fromEntries(
    (["each", "table", "pack", "area", "length", "job", "unit", "ask"] as const).map(
      (m) => [m, newPricing(m)],
    ),
  );
  expect(otherTerms(now("job"), { prices: untouched })).toEqual([]);
  expect(
    otherTerms(now("job"), {
      prices: {
        job: { mode: "job", priceMinor: 100 },
        each: {
          mode: "each",
          tiers: [{ minQty: 1, priceMinor: 12000 }, { minQty: 100 }],
        },
        table: {
          mode: "table",
          cells: [
            { id: "a", size: "A4", material: "Matte", priceMinor: 500 },
            priceEdit({ id: "b", size: "A5", material: "Matte" }, "5,50"),
          ],
        },
        area: {
          mode: "area",
          printerMaxWidthFeet: 5,
          minWidthMilli: 1000,
          minHeightMilli: 2500,
        },
        pack: { mode: "pack", packQty: 50, priceMinor: 2500 },
        length: { mode: "length", unit: "foot", minLengthMilli: 500 },
        unit: { mode: "unit", unit: "ream" },
        ask: { mode: "ask", printerMaxWidthFeet: 6 },
      },
      // Only Ask me for a price turns rush off.
      rush: { productionTime: { mode: "same_day", hours: 1 }, feeMinor: 100 },
    }),
  ).toEqual([
    "Per piece: 1+ pieces ₱120.00, Step 2 (from 100) with no price",
    "Per square foot: Smallest width 1 ft, Smallest height 2.5 ft, Widest print 5 ft",
    "Size and material: A4 Matte ₱5.00, A5 Matte 5,50, Size A5 with no price",
    "Per pack: ₱25.00 per pack of 50",
    "Per metre or foot: Charged per foot, Shortest length 0.5 foot",
    "My own unit: ream",
    "Ask me for a price: Widest print 6 ft",
  ]);
});

it("matches a saved draft through the API's own tidying, and nothing else", () => {
  const sent = {
    name: " Tags ",
    description: "Round",
    prep: "",
    custom: true,
    subcategoryCode: undefined,
    photoFileIds: ["a", "b"],
    formatCodes: ["pdf"],
    pricing: { mode: "pack", priceMinor: 5000, packQty: 50, tiers: [{ minQty: 1 }] },
    groups: [
      {
        name: "Finish",
        kind: "spec",
        options: [{ id: "x", name: "Matte ", active: true, extraMinor: 0 }],
      },
    ],
    productionTime: { mode: "days", minDays: 1, maxDays: 2 },
  } as ProductDraft;
  const stored = {
    groups: [
      {
        kind: "spec",
        name: "Finish",
        options: [{ extraMinor: 0, active: true, name: "Matte", id: "x" }],
      },
    ],
    pricing: { packQty: 50, priceMinor: 5000, mode: "pack" },
    productionTime: { maxDays: 2, minDays: 1, mode: "days" },
    formatCodes: ["pdf"],
    photoFileIds: ["a", "b"],
    custom: true,
    prep: "",
    description: "Round",
    name: "Tags",
  } as ProductDraft;
  expect(sameDraft(sent, stored)).toBe(true);
  const edits: Partial<ProductDraft>[] = [
    { name: "tags" },
    { prep: "Bleed" },
    { photoFileIds: ["b", "a"] },
    { supplierServiceId: "service" },
    { pricing: { mode: "pack", priceMinor: 5001, packQty: 50 } },
    { pricing: { mode: "job", priceMinor: 5000 } },
    { rush: { productionTime: { mode: "same_day", hours: 2 }, feeMinor: 100 } },
    {
      groups: [
        {
          ...stored.groups[0],
          options: [{ ...stored.groups[0].options[0], active: false }],
        },
      ],
    },
  ];
  for (const edit of edits) expect(sameDraft(sent, { ...stored, ...edit })).toBe(false);
});

it("treats only a missing answer or a server fault as unconfirmed", () => {
  expect(
    [
      new TypeError("Failed to fetch"),
      new ApiError(502, null),
      new ApiError(408, null),
    ].every(uncertain),
  ).toBe(true);
  expect(
    [400, 404, 409, 429].some((status) => uncertain(new ApiError(status, null))),
  ).toBe(false);
});

describe("names instead of codes", () => {
  const service = { categoryCode: "print", state: "live", usable: true } as const;
  const data = {
    categories: [{ code: "print", name: "Print", supplierServiceIds: [] }],
    productTypes: [{ code: "flyers", name: "Flyers" }],
    services: [
      { ...service, id: "svc_a" },
      { ...service, id: "svc_x", usable: false, expressAskPriceOnly: true },
      { ...service, id: "svc_b", usable: false },
      { ...service, id: "svc_c" },
      { ...service, id: "svc_only", categoryCode: "retired_cat" },
    ],
    formats: [
      { code: "pdf", displayName: "PDF", inputKind: "file" },
      { code: "link_url", displayName: "Design link", inputKind: "url" },
    ],
  } as unknown as Choices;
  const price = { approved: null, draft: null };
  const compare = (
    before: Partial<ProductDraft>,
    after: Partial<ProductDraft>,
    known: Names = shopNames(data),
  ) =>
    changes(
      {
        approved: { ...base, ...before },
        draft: { ...base, ...after },
        priceComparison: price,
      } as PreviewProduct,
      known,
    );

  it("keeps a service's number when another in its category is withdrawn", () => {
    expect(["svc_a", "svc_b", "svc_c"].map((id) => serviceName(data, id))).toEqual([
      "Print service 1",
      "Print service 2",
      "Print service 3",
    ]);
    expect(serviceName(data, "svc_x")).toBe("Print");
    expect(serviceName(data, "svc_only")).toBe("Shop service");
    expect(serviceName(data, "svc_gone")).toBe("Unavailable service");
    expect(
      compare({ supplierServiceId: "svc_a" }, { supplierServiceId: "svc_c" }),
    ).toEqual([["Service", "Print service 1 → Print service 3"]]);
  });

  it("names categories, types and formats, and still reports a change without names", () => {
    expect(
      compare(
        { categoryCode: "old_a", subcategoryCode: undefined, formatCodes: ["pdf"] },
        {
          categoryCode: "print",
          subcategoryCode: "flyers",
          formatCodes: ["pdf", "link_url", "old_fmt"],
        },
      ),
    ).toEqual([
      ["Category", "Unavailable category → Print"],
      ["Type", "Not set → Flyers"],
      ["Artwork", "PDF → PDF, Design link, 1 unavailable format"],
    ]);
    expect(
      compare(
        { categoryCode: "old_a", supplierServiceId: "svc_a", formatCodes: ["old_a"] },
        { categoryCode: "old_b", supplierServiceId: "svc_c", formatCodes: ["old_b"] },
        { categories: [], types: [] },
      ),
    ).toEqual([
      ["Category", "Changed to a different category"],
      ["Service", "Changed to a different service"],
      ["Artwork", "Changed file formats"],
    ]);
    expect(compare({ formatCodes: ["pdf", "x"] }, { formatCodes: ["x", "pdf"] })).toEqual(
      [],
    );
  });

  it("counts formats whose names could not be read", () => {
    expect(formatNames(["pdf", "raw_code"], undefined)).toBe(
      "2 file formats, names unavailable",
    );
    expect(formatNames([], undefined)).toBe("");
    expect(formatNames(["a_b", "c_d"], data.formats)).toBe("2 unavailable formats");
  });
});
