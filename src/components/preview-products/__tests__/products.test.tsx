// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import Link from "next/link";
import { describe, afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ProductsPage from "@/app/supplier/products/page";
import { DesignPreview } from "@/lib/auth/design-preview";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import type { PortalRole, ShopSummary } from "@/lib/api/types";
import type {
  PreviewProduct,
  ProductApi,
  ProductDraft,
  ProductType,
} from "@/lib/api/preview-products";
import { navigationHeld } from "@/lib/leave-guard";
import { navForRole } from "@/lib/nav";
import { ProductReviews } from "../ProductReviews";
import { createStarter } from "../recovery";

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  notFound: () => null,
  useRouter: () => ({ push }),
}));
const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/multipart", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/multipart")>()),
  sendMultipart: upload,
}));
const owner: ShopSummary = {
  id: "shop",
  role: "owner",
  status: "active",
  name: "Workshop",
};
const types = [
  { code: "flyers", categoryCode: "print", name: "Flyers", active: true },
  {
    code: "document_printing",
    categoryCode: "print",
    name: "Documents",
    active: true,
    paperDestination: "documents",
  },
  {
    code: "blueprint_cad_plotting",
    categoryCode: "print",
    name: "Plans",
    active: true,
    paperDestination: "plans",
  },
  {
    code: "scan_copy",
    categoryCode: "print",
    name: "Scan and copy",
    active: true,
    paperDestination: "scanCopy",
  },
  { code: "tote", categoryCode: "other", name: "Tote", active: true },
];
const draft: ProductDraft = {
  name: "Printed tags",
  custom: true,
  description: "Round",
  categoryCode: "print",
  supplierServiceId: "service",
  pricing: { mode: "each", tiers: [{ minQty: 1, priceMinor: 500 }] },
  photoFileIds: ["sample"],
  formatCodes: ["pdf"],
  groups: [
    {
      name: "Finish",
      kind: "spec",
      options: [
        { id: "a", active: true, name: "Blue", extraMinor: 150 },
        { id: "b", active: true, name: "Red", extraMinor: 50 },
      ],
    },
  ],
  productionTime: { mode: "days", minDays: 1, maxDays: 1 },
  prep: "Bring a design.",
};
const product: PreviewProduct = {
  paperDestination: null,
  submitAction: null,
  priceComparison: { approved: null, draft: null },
  id: "product",
  supplierId: "shop",
  version: 4,
  status: "pending",
  reason: null,
  paused: false,
  draft,
  approved: null,
  approvedVersion: null,
  photos: [{ fileId: "sample", downloadUrl: "/sample.jpg" }],
};
const request = vi.fn();
let row: PreviewProduct;
let additionalTypes: ProductType[];
const shirts: ProductType = {
  name: "Custom Apparel",
  code: "custom_apparel",
  categoryCode: "print",
  examples: ["Uniforms"],
  usable: true,
  supplierServiceIds: ["service"],
  imageUrl: null,
  paperDestination: null,
  starter: {
    name: "Shirts",
    description: "Cotton, front print",
    groups: draft.groups,
    pricing: { mode: "each", tiers: [{ minQty: 1, priceMinor: 14500 }] },
    formatCodes: ["pdf"],
    productionTime: { mode: "days", minDays: 3, maxDays: 3 },
  },
};
let dayMinutes: number | undefined;
let refuse: string;
let action: PreviewProduct["submitAction"];
let hold: ((path: string) => Promise<void>) | undefined;
let writes: {
  path: string;
  method: string;
  body: Record<string, unknown>;
  headers: Record<string, string>;
}[];
function page(shop: ShopSummary | null = owner, preview: PortalRole | null = "supplier") {
  return (
    <DesignPreview.Provider value={preview}>
      <ShopAccessProvider shop={shop} accountId="account">
        <ProductsPage />
      </ShopAccessProvider>
    </DesignPreview.Provider>
  );
}
function desk(
  role: "ops_admin" | "super_admin",
  preview: PortalRole | null = role,
  fenced = false,
) {
  history.replaceState(
    {},
    "",
    role === "ops_admin" ? "/ops/product-reviews" : "/admin/product-reviews",
  );
  return (
    <DesignPreview.Provider value={preview}>
      <TestOperationsProvider value={fenced}>
        <ProductReviews role={role} />
      </TestOperationsProvider>
    </DesignPreview.Provider>
  );
}
beforeEach(() => {
  history.replaceState({}, "", "/supplier/products");
  row = structuredClone(product);
  additionalTypes = [];
  dayMinutes = 120;
  writes = [];
  refuse = "";
  action = "review";
  hold = undefined;
  vi.stubGlobal("fetch", request);
  request.mockImplementation(async (url: string, init: RequestInit) => {
    const { pathname: path } = new URL(url);
    const method = init.method ?? "GET";
    if (method !== "GET") {
      const body = JSON.parse(String(init.body));
      writes.push({
        path,
        body,
        method,
        headers: init.headers as Record<string, string>,
      });
      await hold?.(path);
      if (path.endsWith("/preview") || path.endsWith("/price-preview")) {
        if (body.draft.pricing.mode === "length") {
          if (body.selection?.lengthMilli === 1)
            return Response.json(
              { error: "invalid_product", details: { field: "priceMinor" } },
              { status: 400 },
            );
          return Response.json({
            item: {
              ...row.draft,
              pricing: { ...body.draft.pricing, clientPriceMinor: 120 },
              photos: row.photos,
              clientFromPriceMinor: 120,
              groups: [
                {
                  kind: "spec",
                  name: "Finish",
                  options: [{ id: "a", name: "Blue", clientExtraMinor: 0 }],
                },
              ],
            },
            quote: { priceMinor: 100, clientItemSubtotalMinor: 120 },
          });
        }
        return Response.json({
          item: {
            ...draft,
            pricing: { mode: "each", tiers: [{ minQty: 1, clientPriceMinor: 721 }] },
            photos: row.photos,
            clientFromPriceMinor: 721,
            groups: [
              {
                kind: "spec",
                name: "Finish",
                options:
                  body.draft.groups[0]?.options.length === 1
                    ? [{ id: "a", name: "Blue", clientExtraMinor: 0 }]
                    : [
                        { id: "a", name: "Blue", clientExtraMinor: 132 },
                        { id: "b", name: "Red", clientExtraMinor: 0 },
                      ],
              },
            ],
          },
          quote: body.selection && {
            priceMinor: 550,
            clientItemSubtotalMinor:
              body.selection.quantity === 3
                ? 2035
                : body.selection.optionIds.includes("b")
                  ? 721
                  : 853,
            productionTime: draft.productionTime,
          },
        });
      }
      if (refuse === "temporary" && path.endsWith("/submit"))
        return Response.json({ error: "service_not_live" }, { status: 409 });
      if (refuse && path.endsWith(refuse))
        return Response.json({ error: "product_stale" }, { status: 409 });
      if (refuse === "withdraw")
        return Response.json({ error: "not_found" }, { status: 404 });
      if (refuse === "removed" && /preview-products\/product(\/|$)/.test(path))
        return Response.json({ error: "not_found" }, { status: 404 });
      // Like the API, a returned product keeps its status and reason on save.
      if (method === "PUT")
        row = {
          ...row,
          version: row.version + 1,
          draft: body.draft,
          submitAction: action,
          ...(row.status !== "needs_revision" && { status: "draft", reason: null }),
        };
      if (path.endsWith("/submit"))
        row = {
          ...row,
          status: row.submitAction === "immediate" ? "approved" : "pending",
          reason: null,
          submitAction: null,
        };
      if (path.endsWith("/visibility"))
        row = { ...row, paused: body.paused, version: row.version + 1 };
      if (path.endsWith("/copy"))
        row = {
          ...row,
          id: "copy",
          status: "draft",
          draft: { ...draft, name: body.name },
          approved: null,
        };
      if (path.endsWith("/decision")) row = { ...row, status: body.status };
      if (path === "/me/preview-products")
        row = { ...row, id: body.draft.name, status: "draft", draft: body.draft };
      return Response.json({ item: row });
    }
    if (path === "/taxonomy")
      return Response.json({
        taxonomy: {
          categories: [{ code: "print", active: true, name: "Print" }],
          subcategories: types,
        },
      });
    if (path === "/me/preview-products/options")
      return Response.json({
        productTypes: [
          ...additionalTypes,
          ...types.map((t) => ({
            ...t,
            examples: t.code === "flyers" ? ["Handouts"] : [],
            usable: t.code === "flyers",
            supplierServiceIds: t.code === "flyers" ? ["service"] : [],
          })),
        ],
        categories: [{ code: "print", name: "Print", supplierServiceIds: ["service"] }],
        services: [
          {
            id: "service",
            categoryCode: "print",
            state: "live",
            usable: true,
            dayMinutes,
          },
          {
            id: "express",
            categoryCode: "print",
            state: "live",
            usable: false,
            expressAskPriceOnly: true,
          },
        ],
      });
    if (path === "/accepted-file-formats")
      return Response.json({
        formats: [
          { code: "pdf", inputKind: "file", displayName: "PDF", uploadable: true },
          { code: "stl", inputKind: "file", displayName: "STL", uploadable: false },
          { code: "link", inputKind: "url", displayName: "Design link" },
        ],
      });
    if (path.endsWith("/preview-products")) {
      if (refuse === "withdraw")
        return Response.json({ error: "not_found" }, { status: 404 });
      if (refuse === "unconfirmed")
        return Response.json({ error: "internal" }, { status: 500 });
      return Response.json({ items: refuse === "removed" ? [] : [row] });
    }
    if (refuse === "removed" && path.endsWith("/product"))
      return Response.json({ error: "not_found" }, { status: 404 });
    return Response.json({ item: row });
  });
});
afterEach(() => {
  cleanup();
  request.mockReset();
  upload.mockReset();
  push.mockReset();
});
it("never loads products for an absent gate, another role, unconfirmed shops, team members, PIN staff or fenced operations", () => {
  render(page(owner, null));
  render(page(null));
  render(page(owner, "ops_admin"));
  render(page({ ...owner, role: "manager" }));
  render(page({ ...owner, role: "staff" }));
  render(page({ ...owner, status: "pending" }));
  render(
    page({ ...owner, worker: { name: "Worker", role: "staff", pinStaffId: "pin" } }),
  );
  render(desk("ops_admin", null));
  render(desk("ops_admin", "super_admin"));
  render(desk("ops_admin", "ops_admin", true));
  expect(request).not.toHaveBeenCalled();
  for (const membership of [{ shopStaff: true }, { shopManager: true }]) {
    const links = navForRole("supplier", { designPreview: true, ...membership }).map(
      (n) => n.href,
    );
    expect(links).toContain("/supplier/paper-prices");
    expect(links).not.toContain("/supplier/products");
  }
  for (const role of ["supplier", "ops_admin", "super_admin"] as const) {
    const nav = navForRole(role);
    expect(nav.some((i) => i.icon === "preview-products")).toBe(false);
    expect(
      navForRole(role, { designPreview: true }).filter((i) =>
        nav.some((ordinary) => ordinary.id === i.id),
      ),
    ).toEqual(nav);
    expect(
      navForRole(role, { designPreview: true }).some(
        (i) => i.icon === "preview-products",
      ),
    ).toBe(true);
  }
});
it("creates separate selections and keeps the shop header on incomplete drafts", async () => {
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Flyers"));
  await user.type(screen.getByRole("searchbox"), "Unlisted");
  await user.click(screen.getByText("Something else"));
  await user.click(screen.getByText("Set prices for 2 products"));
  expect(await screen.findByText(/1 of 2/)).toBeVisible();
  expect(writes.map((w) => w.body.draft)).toMatchObject([
    {
      name: "Flyers",
      subcategoryCode: "flyers",
      supplierServiceId: "service",
      pricing: { mode: "each", tiers: [] },
    },
    { name: "Unlisted", custom: true },
  ]);
  expect(writes[0].headers).toMatchObject({
    "X-GRIDGO-Role": "supplier",
    "X-GRIDGO-Shop-Id": "shop",
  });
});
it("fixes a returned product, uses the effective quote, and submits only the saved version", async () => {
  row = { ...row, status: "needs_revision", reason: "Describe the finish" };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(screen.getByText("Fix and send again"));
  await user.type(screen.getByLabelText("Description"), " with trim");
  await user.click(screen.getByText("Preview"));
  expect(await screen.findByText("Total ₱7.21")).toBeVisible();
  expect(writes.at(-1)?.body.selection).toEqual({ quantity: 1, optionIds: ["b"] });
  await user.click(screen.getByText(/Blue/));
  expect(await screen.findByText("Total ₱8.53")).toBeVisible();
  await user.click(screen.getByText("Save draft to check changes"));
  await waitFor(() => expect(screen.getByText("Send again")).toBeEnabled());
  await user.click(screen.getByText("Send again"));
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
  expect(writes.filter((w) => !w.path.endsWith("preview"))).toMatchObject([
    {
      method: "PUT",
      body: { expectedVersion: 4, draft: { description: "Round with trim" } },
    },
    { path: "/me/preview-products/product/submit", body: { expectedVersion: 5 } },
  ]);
});
it("does not overwrite a stale draft or retain the old board on withdrawal", async () => {
  row = { ...row, status: "draft" };
  refuse = "/product";
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.type(await screen.findByLabelText("Product name"), " 2");
  await user.click(screen.getByText("Save draft and exit"));
  await user.click(await screen.findByText("Discard edits and reload products"));
  expect(await screen.findByText(/Only the version saved elsewhere/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Discard changes" }));
  expect(writes.filter((w) => w.method === "PUT")).toHaveLength(1);
  refuse = "";
  await user.click(await screen.findByText("Printed tags"));
  await user.type(await screen.findByLabelText("Product name"), " 3");
  refuse = "withdraw";
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Products unavailable")).toBeVisible();
  expect(screen.queryByText("Printed tags")).toBeNull();
});
it("pauses and restores the approved version, copies by name, then deletes only the copy", async () => {
  row = { ...row, status: "approved", approved: draft, approvedVersion: 4 };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByRole("switch"));
  await user.click(await screen.findByText("Hide product"));
  await user.click(await screen.findByRole("switch", { name: /Show Printed/ }));
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Copy product"));
  await user.type(await screen.findByLabelText("New product name"), "Independent");
  await user.click(screen.getByText("Make a copy"));
  await user.click(await screen.findByText("Delete draft"));
  await user.click(await screen.findByText("Delete it"));
  expect(await screen.findByText("Product deleted. Open orders stay.")).toBeVisible();
  expect(writes.filter((w) => !w.path.endsWith("preview"))).toMatchObject([
    { body: { expectedVersion: 4, paused: true } },
    { body: { expectedVersion: 5, paused: false } },
    { body: { expectedVersion: 6, name: "Independent" } },
    { method: "DELETE", path: "/me/preview-products/copy" },
  ]);
});
it("uploads own catalogue photos and saves the cover first without attaching to a regular listing", async () => {
  row = { ...row, status: "draft" };
  upload.mockResolvedValue({
    status: 201,
    text: JSON.stringify({
      file: {
        state: "ready",
        ownerId: "shop",
        purpose: "catalog_item_photo",
        fileId: "new",
      },
    }),
  });
  Object.assign(URL, {
    createObjectURL: vi.fn(() => "blob:photo"),
    revokeObjectURL: vi.fn(),
  });
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Photos"));
  await user.upload(
    screen.getByLabelText("Product photo"),
    new File(["file"], "photo.jpg", { type: "image/jpeg" }),
  );
  await user.click(await screen.findByRole("button", { name: "Move photo 2 up" }));
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText("Draft saved in Products.");
  expect(upload.mock.calls[0][1].get("purpose")).toBe("catalog_item_photo");
  expect(upload.mock.calls[0][2]["X-GRIDGO-Shop-Id"]).toBe("shop");
  expect(writes.at(-1)?.body.draft).toMatchObject({ photoFileIds: ["new", "sample"] });
});
it.each(["ops_admin", "super_admin"] as const)(
  "requires a same-category mapping and loaded, checked photos for %s",
  async (role) => {
    const user = userEvent.setup();
    render(desk(role));
    await user.click((await screen.findAllByText("Review"))[0]);
    const approve = screen.getByText("Approve product");
    expect(approve).toBeDisabled();
    expect(screen.queryByText("Tote")).toBeNull();
    expect(screen.queryByText("Documents")).toBeNull();
    await user.click(screen.getByText("Flyers"));
    expect(screen.getByRole("checkbox")).toHaveAttribute("aria-disabled", "true");
    fireEvent.load(screen.getByAltText("Product photo 1"));
    await user.click(screen.getByRole("checkbox"));
    await user.click(approve);
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      path: "/ops/preview-products/product/decision",
      headers: { "X-GRIDGO-Role": role },
      body: {
        expectedVersion: 4,
        status: "approved",
        subcategoryCode: "flyers",
        photosUnbranded: true,
      },
    });
  },
);
it("sends the shop a trimmed reason without approval and blocks stale decisions", async () => {
  refuse = "/decision";
  const user = userEvent.setup();
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  const send = screen.getByText("Send back");
  expect(send).toBeDisabled();
  await user.type(screen.getByRole("textbox"), " Fix photo ");
  await user.click(send);
  expect(await screen.findByText(/Someone changed/)).toBeVisible();
  expect(send).toBeDisabled();
  expect(writes[0].body).toEqual({
    expectedVersion: 4,
    status: "needs_revision",
    reason: "Fix photo",
  });
});

it("links to paper tables and service setup without creating a draft", async () => {
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  for (const [label, section] of [
    ["Documents", "documents"],
    ["Plans", "plans"],
    ["Scan and copy", "scanCopy"],
  ]) {
    expect(screen.getByRole("link", { name: new RegExp(label) })).toHaveAttribute(
      "href",
      "/supplier/paper-prices?section=" + section,
    );
  }
  expect(screen.getByRole("link", { name: /Tote.*Set up service/ })).toHaveAttribute(
    "href",
    "/supplier/services",
  );
  await user.type(screen.getByRole("searchbox"), "Handouts");
  expect(screen.getByText("Flyers")).toBeVisible();
  expect(screen.queryByText("Plans")).toBeNull();
  expect(request.mock.calls.map(([url]) => new URL(url).pathname).sort()).toEqual([
    "/accepted-file-formats",
    "/me/preview-products",
    "/me/preview-products/options",
  ]);
  expect(writes).toEqual([]);
});

it("keeps retired paper rows out of drafts and never restores a hidden approval", async () => {
  row = {
    ...row,
    paperDestination: "plans",
    approved: draft,
    paused: true,
    status: "draft",
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  expect(
    await screen.findByRole("link", { name: "Open Paper and prices" }),
  ).toHaveAttribute("href", "/supplier/paper-prices?section=plans");
  expect(screen.queryByRole("switch")).toBeNull();
  expect(
    screen.queryByText(/Copy product|Continue draft|Show product|View as client/),
  ).toBeNull();
  expect(writes).toEqual([]);
  await user.click(screen.getByText("Delete product"));
  await user.click(await screen.findByText("Delete it"));
  expect(await screen.findByText("Product deleted. Open orders stay.")).toBeVisible();
  expect(writes).toMatchObject([
    {
      method: "DELETE",
      path: "/me/preview-products/product",
      body: { expectedVersion: 4 },
    },
  ]);
});

it("checks partial rates without a photo, timing or service and discards late sample totals", async () => {
  row = {
    ...row,
    status: "draft",
    submitAction: "incomplete",
    draft: {
      ...draft,
      supplierServiceId: undefined,
      photoFileIds: [],
      productionTime: undefined,
      pricing: { mode: "each", tiers: [] },
    },
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await waitFor(() =>
    expect(writes.at(-1)?.path).toBe("/me/preview-products/price-preview"),
  );
  expect(writes.at(-1)?.body).not.toHaveProperty("selection");
  await user.type(screen.getByLabelText("Your price 1"), "5");
  expect(await screen.findByText("Total ₱7.21")).toBeVisible();
  expect(writes.at(-1)?.body).toEqual({
    draft: { pricing: draft.pricing, groups: draft.groups },
    selection: { quantity: 1, optionIds: ["b"] },
  });
  let release!: () => void;
  hold = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "2" } });
  expect(screen.queryByText("Total ₱7.21")).toBeNull();
  await waitFor(() => expect(release).toBeDefined());
  hold = undefined;
  fireEvent.change(screen.getByLabelText("Quantity"), { target: { value: "3" } });
  expect(await screen.findByText("Total ₱20.35")).toBeVisible();
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByText("Total ₱20.35")).toBeVisible();
});

it("uses the returned action, preserves pause and retries only submit at the saved version", async () => {
  row = { ...row, approved: draft, status: "approved", paused: true };
  action = "immediate";
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Prices and options"));
  await user.type(screen.getByLabelText("Product name"), " 2");
  await user.click(screen.getByText("Ready time"));
  await user.click(screen.getByText("Save draft and preview"));
  expect(await screen.findByText("Printed tags → Printed tags 2")).toBeVisible();
  expect(await screen.findByText(/Changes apply right away/)).toBeVisible();
  refuse = "temporary";
  await waitFor(() => expect(screen.getByText("Save changes")).toBeEnabled());
  await user.click(screen.getByText("Save changes"));
  expect(await screen.findByText(/service must be live/)).toBeVisible();
  refuse = "";
  await user.click(screen.getByText("Save changes"));
  expect(await screen.findByText("Changes saved")).toBeVisible();
  expect(writes.filter((w) => w.method === "PUT")).toHaveLength(1);
  expect(writes.filter((w) => w.path.endsWith("/submit")).map((w) => w.body)).toEqual([
    { expectedVersion: 5 },
    { expectedVersion: 5 },
  ]);
});

it.each(["unavailable", "incomplete", null] as const)(
  "does not submit an ineligible saved action %s",
  async (submitAction) => {
    row = { ...row, status: "draft", submitAction };
    const user = userEvent.setup();
    render(page());
    await user.click(await screen.findByText("Printed tags"));
    await user.click(await screen.findByText("Preview"));
    expect(await screen.findByText("Total ₱7.21")).toBeVisible();
    expect(screen.queryByText(/Send for review|Save changes|Send again/)).toBeNull();
  },
);

it("aborts the old shop's batch before another draft or navigation after a switch", async () => {
  let release!: () => void;
  hold = () =>
    new Promise<void>((resolve) => {
      release = resolve;
    });
  const user = userEvent.setup();
  const { rerender } = render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Flyers"));
  await user.click(screen.getByText("Something else"));
  await user.click(screen.getByText("Set prices for 2 products"));
  await waitFor(() => expect(release).toBeDefined());
  const init = request.mock.calls.find(
    ([url, init]) => url.endsWith("/me/preview-products") && init.method === "POST",
  )![1];
  row = { ...row, supplierId: "next", draft: { ...draft, name: "Other product" } };
  rerender(page({ ...owner, id: "next" }));
  expect(await screen.findByText("Other product")).toBeVisible();
  expect(init.signal.aborted).toBe(true);
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(writes).toHaveLength(1);
  expect(writes[0].headers["X-GRIDGO-Shop-Id"]).toBe("shop");
  expect(screen.queryByText("Printed tags")).toBeNull();
  expect(screen.getByText("Other product")).toBeVisible();
});

it("recovers on Forward when another device removed a product", async () => {
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await screen.findByText("Copy product");
  history.back();
  await screen.findByText("Add a product");
  request.mockResolvedValueOnce(Response.json({ items: [] }));
  fireEvent(document, new Event("visibilitychange"));
  await screen.findByText("What do you make?");
  history.forward();
  await user.click(await screen.findByText("Back to products"));
  expect(await screen.findByText("Add a product")).toBeVisible();
  expect(writes).toEqual([]);
});

it("opens the existing draft from Added and creates a duplicate only via Copy", async () => {
  row = {
    ...row,
    status: "draft",
    submitAction: "incomplete",
    draft: { ...draft, custom: false, subcategoryCode: "flyers" },
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByRole("button", { name: /Flyers.*Added/ }));
  expect(await screen.findByText("Continue draft")).toBeVisible();
  expect(writes).toEqual([]);
  await user.click(screen.getByText("Copy product"));
  await user.type(await screen.findByLabelText("New product name"), "More tags");
  await user.click(screen.getByText("Make a copy"));
  expect(await screen.findByLabelText("Product name")).toHaveValue("More tags");
  expect(writes.filter((w) => !w.path.endsWith("preview"))).toMatchObject([
    {
      path: "/me/preview-products/product/copy",
      body: { name: "More tags", expectedVersion: 4 },
    },
  ]);
});

it("rechecks a review on tab return, preserving work only for the same version with access", async () => {
  const user = userEvent.setup();
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  await user.click(screen.getByText("Flyers"));
  await user.type(screen.getByRole("textbox"), "Replace the cover");
  const refresh = () => fireEvent(document, new Event("visibilitychange"));
  refresh();
  expect(screen.getByText("Send back")).toBeDisabled();
  await waitFor(() => expect(screen.getByText("Send back")).toBeEnabled());
  expect(screen.getByText("Flyers")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("textbox")).toHaveValue("Replace the cover");
  row = { ...row, version: 5 };
  refresh();
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue(""));
  expect(screen.getByText("Flyers")).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByText("Send back")).toBeDisabled();
  request.mockResolvedValueOnce(Response.json({ error: "forbidden" }, { status: 403 }));
  refresh();
  expect(await screen.findByText("Reviews unavailable")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(writes).toEqual([]);
});

it("can repair a first zero-cent length sample and submit the full preview with the corrected length", async () => {
  row = { ...row, status: "draft", submitAction: "review" };
  row.draft.pricing = {
    mode: "length",
    priceMinor: 100,
    unit: "metre",
    minLengthMilli: 1,
  };
  row.draft.groups[0].options = [{ id: "a", name: "Blue", active: true, extraMinor: 0 }];
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  expect(await screen.findByLabelText("Length in metres")).toHaveValue("0.001");
  await screen.findByText("Try a larger measurement or quantity.");
  await user.click(screen.getByText("Preview"));
  await screen.findByText("Try a larger measurement or quantity.");
  expect(screen.getByText("Send for review")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Length in metres"), { target: { value: "1" } });
  expect(await screen.findByText("Total ₱1.20")).toBeVisible();
  expect(screen.queryByText(/Finish · Blue/)).toBeNull();
  await user.click(screen.getByText("Prices"));
  await screen.findByText("Total ₱1.20");
  expect(writes.at(-1)).toMatchObject({
    path: "/me/preview-products/price-preview",
    body: { selection: { lengthMilli: 1000 } },
  });
  await user.click(screen.getByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  expect(writes.at(-1)).toMatchObject({
    path: "/me/preview-products/preview",
    body: { selection: { lengthMilli: 1000 } },
  });
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
});

it("shows a sole paid finish included in the API rate without adding a second charge", async () => {
  row.status = "draft";
  row.draft.groups[0].options = [row.draft.groups[0].options[0]];
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Preview"));
  expect(await screen.findByText("Finish · Blue")).toBeVisible();
  expect(screen.getByText("Your +₱1.50 is included in the price.")).toBeVisible();
  expect(screen.getByText("Total ₱8.53")).toBeVisible();
  expect(writes.at(-1)?.body.selection).toMatchObject({ optionIds: ["a"] });
});

it("keeps the rush fee when shortening a working day to two hours and changing back", async () => {
  dayMinutes = 480;
  row.status = "draft";
  row.draft.rush = { productionTime: { mode: "same_day", hours: 4 }, feeMinor: 5000 };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Ready time"));
  const rush = within(screen.getByText("Offer rush").closest("section")!);
  expect(rush.getByText("4 hours")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getAllByText("2 hours")[0]);
  expect(rush.getByText("1 hour")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByLabelText("Extra per order (₱)")).toHaveValue("50");
  await user.click(screen.getByText("1 working day"));
  expect(rush.getByText("1 hour")).toHaveAttribute("aria-pressed", "true");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText("Draft saved in Products.");
  expect(writes.find((w) => w.method === "PUT")?.body).toMatchObject({
    expectedVersion: 4,
    draft: {
      productionTime: draft.productionTime,
      rush: { productionTime: { mode: "same_day", hours: 1 }, feeMinor: 5000 },
    },
  });
});

it("keeps the fee and asks for correction when no faster rush time exists", async () => {
  row.status = "draft";
  row.draft.rush = { productionTime: { mode: "same_day", hours: 1 }, feeMinor: 5025 };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Ready time"));
  await user.click(screen.getAllByText("30 minutes")[0]);
  expect(screen.getByLabelText("Extra per order (₱)")).toHaveValue("50.25");
  expect(screen.getByRole("alert")).toHaveTextContent("faster than the standard time");
  expect(screen.getByText("Preview listing")).toBeDisabled();
  await user.click(screen.getByText("1 working day"));
  expect(screen.getByLabelText("Extra per order (₱)")).toHaveValue("50.25");
  expect(screen.getByText("Save draft and preview")).toBeEnabled();
});

it.each([
  ["rate", "Your price 1", "5,50"],
  ["table", "Small Matte", "₱50"],
  ["job", "You get per job (₱)", "1,000.00"],
  ["extra", "Extra 1", "1e3"],
  ["rush", "Extra per order (₱)", "4.123"],
] as const)(
  "keeps invalid %s text visible and blocks all draft saves until corrected",
  async (kind, label, text) => {
    row.status = "draft";
    dayMinutes = 480;
    row.draft.rush = { productionTime: { mode: "same_day", hours: 4 }, feeMinor: 5000 };
    if (kind === "job") row.draft.pricing = { mode: "job", priceMinor: 500 };
    if (kind === "table")
      row.draft.pricing = {
        mode: "table",
        cells: [{ id: "c", size: "Small", material: "Matte", priceMinor: 500 }],
      };
    const user = userEvent.setup();
    render(page());
    await user.click(await screen.findByText("Printed tags"));
    await user.click(await screen.findByText("Prices"));
    if (kind === "extra") await user.click(screen.getByText("Choices and extras"));
    if (kind === "rush") await user.click(screen.getByText("Ready time"));
    const input = screen.getByLabelText(label);
    await user.clear(input);
    if (kind === "rate") await user.type(input, text);
    else await user.paste(text);
    await user.tab();
    expect(input).toHaveValue(text);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Save draft and exit")).toBeDisabled();
    if (kind !== "extra") {
      await user.click(screen.getByText("Preview"));
      expect(screen.getByText("Save draft to check changes")).toBeDisabled();
      expect(screen.getByText("Save draft and exit")).toBeDisabled();
      await user.click(screen.getByText(kind === "rush" ? "Ready time" : "Prices"));
    }
    const retained = screen.getByLabelText(label);
    expect(retained).toHaveValue(text);
    expect(writes.some((w) => w.method === "PUT")).toBe(false);
    await user.clear(retained);
    await user.type(retained, "5.50");
    await user.click(screen.getByText("Save draft and exit"));
    await screen.findByText("Draft saved in Products.");
    const saved = writes.find((w) => w.method === "PUT")?.body.draft as ProductDraft;
    expect(
      {
        extra: saved.groups[0].options[0].extraMinor,
        rush: saved.rush?.feeMinor,
        rate: saved.pricing?.tiers?.[0].priceMinor,
        table: saved.pricing?.cells?.[0].priceMinor,
        job: saved.pricing?.priceMinor,
      }[kind],
    ).toBe(550);
  },
);

it("requires an artwork link when PDF and STL are both selected", async () => {
  row.status = "draft";
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Ready time"));
  await user.click(screen.getByText("STL · via link"));
  expect(screen.getByRole("alert")).toHaveTextContent(/artwork link/i);
  expect(screen.getByText("Preview listing")).toBeDisabled();
  expect(screen.getByText("Save draft and exit")).toBeDisabled();
  await user.click(screen.getByText("Design link"));
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText("Draft saved in Products.");
  expect(writes.find((w) => w.method === "PUT")?.body.draft).toMatchObject({
    formatCodes: ["pdf", "stl", "link"],
  });
});

it("searches both names, copies only editable fields and uses the quoted client price", async () => {
  const user = userEvent.setup();
  const extra = {
    ...shirts.starter!,
    photoFileIds: ["foreign"],
    supplierServiceId: "express",
    categoryCode: "other",
    custom: true,
  };
  additionalTypes = [
    { ...shirts, starter: extra },
    {
      ...shirts,
      code: "drinkware",
      name: "Drinkware",
      supplierServiceIds: [],
      starter: { ...shirts.starter!, name: "Mugs" },
    },
  ];
  render(page());
  await user.click(await screen.findByText("Add a product"));
  const search = screen.getByRole("searchbox");
  await user.type(search, "drinkware");
  expect(screen.getByRole("link", { name: /Mugs.*Set up service/ })).toHaveAttribute(
    "href",
    "/supplier/services",
  );
  expect(screen.getByText("Set prices")).toBeDisabled();
  await user.clear(search);
  await user.type(search, "apparel");
  await user.click(screen.getByText("Shirts"));
  await user.clear(search);
  await user.type(search, "shirts");
  expect(screen.getByRole("button", { name: "Shirts" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await user.click(screen.getByText("Set prices for 1 product"));
  expect(await screen.findByText(/Edit the example prices/)).toBeVisible();
  expect(screen.getByLabelText("Your price 1")).toHaveValue("145");
  expect(await screen.findByText("Total ₱7.21")).toBeVisible();
  expect(writes[0].body.draft).toEqual({
    ...shirts.starter,
    custom: false,
    prep: "",
    photoFileIds: [],
    categoryCode: "print",
    subcategoryCode: shirts.code,
    supplierServiceId: "service",
  });
  expect(writes[1]).toMatchObject({
    path: "/me/preview-products/price-preview",
    body: { draft: { pricing: shirts.starter!.pricing } },
  });
  fireEvent.change(screen.getByLabelText("Your price 1"), { target: { value: "190" } });
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText("Draft saved in Products.");
  expect(row.draft.pricing?.tiers?.[0].priceMinor).toBe(19000);
  await user.click(screen.getByText("Shirts"));
  expect(await screen.findByLabelText("Your price 1")).toHaveValue("190");
  expect(screen.queryByText(/Edit the example prices/)).toBeNull();
});

it("never substitutes an example for a custom product even after mapping", async () => {
  additionalTypes = [shirts];
  row = {
    ...row,
    status: "draft",
    draft: { ...draft, subcategoryCode: shirts.code, photoFileIds: [] },
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Photos"));
  expect(screen.queryByText("Use example as cover")).toBeNull();
  expect(screen.getByText("Continue to ready time")).toBeDisabled();
  expect(upload).not.toHaveBeenCalled();
});

it("requires an owned ready catalogue upload before a known example can become the cover", async () => {
  additionalTypes = [shirts];
  row = {
    ...row,
    status: "draft",
    draft: { ...draft, custom: false, subcategoryCode: shirts.code, photoFileIds: [] },
  };
  const user = userEvent.setup();
  const file = {
    state: "ready",
    purpose: "catalog_item_photo",
    ownerId: "shop",
    fileId: "cover",
  };
  for (const changes of [
    { state: "processing" },
    { ownerId: "other" },
    { purpose: "artwork" },
    {},
  ]) {
    upload.mockResolvedValueOnce({
      status: 201,
      text: JSON.stringify({ file: { ...file, ...changes } }),
    });
  }
  const image = { src: "", decode: vi.fn(async () => {}) };
  const original = globalThis.Image;
  vi.stubGlobal(
    "Image",
    class {
      constructor() {
        return image;
      }
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback, type) =>
    callback(new Blob(["pixels"], { type })),
  );
  Object.assign(URL, {
    createObjectURL: vi.fn(() => "blob:example"),
    revokeObjectURL: vi.fn(),
  });
  try {
    render(page());
    await user.click(await screen.findByText("Printed tags"));
    await user.click(await screen.findByText("Photos"));
    expect(upload).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) {
      await user.click(screen.getByText("Use example as cover"));
      await screen.findByText(/Could not upload/);
      expect(screen.getByText("Continue to ready time")).toBeDisabled();
    }
    await user.click(screen.getByText("Use example as cover"));
    await screen.findByText("Cover");
    expect(image.src).toBe("/illustrations/products/shirts.svg");
    expect(upload.mock.calls[3][1].get("file")).toMatchObject({
      type: "image/png",
      name: "example.png",
    });
    await user.click(screen.getByText("Save draft and exit"));
    await screen.findByText("Draft saved in Products.");
    expect(row.draft.photoFileIds).toEqual(["cover"]);
  } finally {
    vi.restoreAllMocks();
    vi.stubGlobal("Image", original);
  }
});

const nonQuotes = () => writes.filter((w) => !w.path.endsWith("preview"));
async function returned(user: ReturnType<typeof userEvent.setup>) {
  row = { ...row, status: "needs_revision", reason: "Describe the finish" };
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(screen.getByText("Fix and send again"));
  await user.type(screen.getByLabelText("Description"), " with trim");
}

it("saves a returned product privately without claiming it was sent", async () => {
  const user = userEvent.setup();
  await returned(user);
  await user.click(screen.getByText("Save draft and exit"));
  expect(
    await screen.findByText("Draft saved in Products. Not sent to GRIDGO yet."),
  ).toBeVisible();
  expect(screen.queryByText("Sent to GRIDGO")).toBeNull();
  expect(screen.getByText("Needs changes")).toBeVisible();
  expect(screen.getByText("Describe the finish")).toBeVisible();
  expect(nonQuotes()).toMatchObject([{ method: "PUT", body: { expectedVersion: 4 } }]);
});

it("counts only the products it sent in a batch", async () => {
  const items: PreviewProduct[] = [];
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const id = path.split("/")[3];
    const known = items.findIndex((r) => r.id === id);
    if (known >= 0) row = items[known];
    const response = await base(url, init);
    if (init.method === "POST" && path === "/me/preview-products") {
      // A complete draft can be sent as soon as it is saved.
      row = { ...row, submitAction: "review", draft: { ...draft, name: row.draft.name } };
      items.push(row);
      return Response.json({ item: row });
    }
    if (known >= 0) items[known] = row;
    return response;
  });
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Flyers"));
  await user.type(screen.getByRole("searchbox"), "Unlisted");
  await user.click(screen.getByText("Something else"));
  await user.click(screen.getByText("Set prices for 2 products"));
  expect(await screen.findByText(/1 of 2/)).toBeVisible();
  await user.click(screen.getByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText(/2 of 2/)).toBeVisible();
  // The second comes back from review on another device before it is saved here.
  items[1] = { ...items[1], status: "needs_revision", reason: "Add a size" };
  await user.type(screen.getByLabelText("Description"), " tag");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("1 sent, 1 saved as a draft")).toBeVisible();
});

it("keeps edits when only this product was removed and saves them as a new draft", async () => {
  const user = userEvent.setup();
  await returned(user);
  refuse = "removed";
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText(/no longer available/)).toBeVisible();
  expect(screen.queryByText("Products unavailable")).toBeNull();
  expect(screen.getByLabelText("Description")).toHaveValue("Round with trim");
  expect(screen.queryByText("Save draft and exit")).toBeNull();
  await user.click(screen.getByText("Save as a new draft"));
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(nonQuotes()).toMatchObject([
    { method: "PUT" },
    {
      method: "POST",
      path: "/me/preview-products",
      body: { draft: { description: "Round with trim", pricing: draft.pricing } },
    },
  ]);
  expect(screen.getAllByRole("article")).toHaveLength(1);
});

it("keeps edits and allows a retry when access could not be confirmed", async () => {
  const user = userEvent.setup();
  await returned(user);
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit) =>
    init.method === "PUT"
      ? Response.json({ error: "not_found" }, { status: 404 })
      : base(url, init),
  );
  refuse = "unconfirmed";
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText(/Could not confirm the change/)).toBeVisible();
  expect(screen.queryByText("Save as a new draft")).toBeNull();
  expect(screen.getByLabelText("Description")).toHaveValue("Round with trim");
  expect(screen.getByText("Save draft and exit")).toBeEnabled();
});

it("drops a removed product from the board and keeps Products open", async () => {
  const user = userEvent.setup();
  render(page());
  await screen.findByText("Printed tags");
  refuse = "removed";
  await user.click(screen.getByText("Printed tags"));
  expect(await screen.findByText(/no longer available/)).toBeVisible();
  expect(screen.queryByText("Printed tags")).toBeNull();
  expect(screen.getByText("Add a product")).toBeVisible();
});

it("keeps the reviewer's message when the product was removed, and closes on lost access", async () => {
  const user = userEvent.setup();
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  await user.type(screen.getByRole("textbox"), "Replace the cover");
  refuse = "removed";
  await user.click(screen.getByText("Send back"));
  expect(await screen.findByText(/no longer available to review/)).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Replace the cover");
  expect(screen.getByText("Send back")).toBeDisabled();
  await user.click(screen.getByText("Reload queue"));
  await user.click(await screen.findByText("Discard message"));
  expect(await screen.findByText("No products here")).toBeVisible();
  cleanup();
  refuse = "";
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  await user.type(screen.getByRole("textbox"), "Replace the cover");
  refuse = "withdraw";
  await user.click(screen.getByText("Send back"));
  expect(await screen.findByText("Reviews unavailable")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("warns before a save drops unpriced quantity steps", async () => {
  row.status = "draft";
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("+ Add a step"));
  fireEvent.change(screen.getByLabelText("Minimum quantity 2"), {
    target: { value: "100" },
  });
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText(/Step 2 \(from 100\)/)).toBeVisible();
  await user.click(screen.getByText("Keep editing"));
  expect(screen.getByLabelText("Minimum quantity 2")).toHaveValue("100");
  expect(nonQuotes()).toEqual([]);
  await user.click(screen.getByText("Save draft and exit"));
  await user.click(await screen.findByText("Save without them"));
  await screen.findByText("Draft saved in Products.");
  expect(row.draft.pricing).toEqual(draft.pricing);
});

it("asks before a link or closing the tab drops edits", async () => {
  row.status = "draft";
  const user = userEvent.setup();
  render(
    <>
      <Link href="/supplier/jobs?view=new">Jobs</Link>
      {page()}
    </>,
  );
  const followed = vi.fn((e: Event) => e.preventDefault());
  screen.getByText("Jobs").addEventListener("click", followed);
  const close = () =>
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  await user.click(await screen.findByText("Printed tags"));
  await screen.findByLabelText("Product name");
  expect(close()).toBe(true);
  await user.click(screen.getByText("Jobs"));
  expect(followed).toHaveBeenCalledOnce();
  await user.type(screen.getByLabelText("Product name"), " 2");
  expect(close()).toBe(false);
  fireEvent.click(screen.getByText("Jobs"));
  await user.click(await screen.findByText("Keep editing"));
  expect(followed).toHaveBeenCalledOnce();
  expect(push).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  fireEvent.click(screen.getByText("Jobs"));
  await user.click(await screen.findByRole("button", { name: "Discard changes" }));
  expect(push).toHaveBeenCalledWith("/supplier/jobs?view=new");
});

it("restores the rush fee after switching to Ask me for a price and back", async () => {
  dayMinutes = 480;
  row.status = "draft";
  row.draft.rush = { productionTime: { mode: "same_day", hours: 4 }, feeMinor: 5000 };
  const rush = row.draft.rush;
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  const charge = async (name: string) => {
    await user.click(await screen.findByText("How do you charge?"));
    await user.click(screen.getByRole("button", { name }));
  };
  await charge("Ask me for a price");
  await charge("Per piece");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText("Draft saved in Products.");
  expect(row.draft).toMatchObject({ rush, pricing: draft.pricing });
});

async function charge(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(await screen.findByText("How do you charge?"));
  await user.click(screen.getByRole("button", { name }));
}
const dropped = async () =>
  within(await screen.findByRole("list", { name: "Will be removed" }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

it("names every price another way to charge would lose, and saves nothing on cancel", async () => {
  row.status = "draft";
  row.draft = {
    ...draft,
    pricing: {
      mode: "each",
      tiers: [
        { minQty: 1, priceMinor: 12000 },
        { minQty: 50, priceMinor: 9950 },
      ],
    },
  };
  const before = row.draft;
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await charge(user, "Per pack");
  await user.type(screen.getByLabelText("Pieces per pack"), "10");
  const exit = () => user.click(screen.getByText("Save draft and exit"));
  for (const cancel of [
    () => user.click(screen.getByText("Keep editing")),
    () => user.keyboard("{Escape}"),
  ]) {
    await exit();
    expect(await screen.findByText(/will use “Per pack”/)).toBeVisible();
    expect(await dropped()).toEqual(["Per piece: 1+ pieces ₱120.00, 50+ pieces ₱99.50"]);
    await cancel();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(nonQuotes()).toEqual([]);
    expect(row.draft).toBe(before);
    expect(screen.getByLabelText("Pieces per pack")).toHaveValue("10");
  }
  // Nothing was lost: the first way to charge still has both prices.
  await charge(user, "Per piece");
  expect(screen.getByLabelText("Your price 2")).toHaveValue("99.5");
  await charge(user, "Per pack");
  await exit();
  await user.dblClick(await screen.findByText("Save without them"));
  await screen.findByText("Draft saved in Products.");
  expect(nonQuotes()).toHaveLength(1);
  expect(row.draft.pricing).toEqual({ mode: "pack", packQty: 10 });
});

it("asks before Ask me for a price drops prices and the rush offer", async () => {
  dayMinutes = 480;
  row.status = "draft";
  row.draft = {
    ...draft,
    rush: { productionTime: { mode: "same_day", hours: 4 }, feeMinor: 5000 },
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await charge(user, "Ask me for a price");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await dropped()).toEqual([
    "Per piece: 1+ pieces ₱5.00",
    "Rush: 4 hours +₱50.00",
  ]);
  expect(nonQuotes()).toEqual([]);
  await user.click(screen.getByText("Save without them"));
  await screen.findByText("Draft saved in Products.");
  expect(row.draft.pricing).toEqual({ mode: "ask" });
  expect(row.draft.rush).toBeUndefined();
});

async function conflict(user: ReturnType<typeof userEvent.setup>) {
  row = { ...row, status: "draft" };
  const theirs = { ...row, version: 9, draft: { ...draft, name: "Their edit" } };
  const base = request.getMockImplementation()!;
  let changed = false;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    if (path === "/me/preview-products/product") {
      if (init.method === "PUT") {
        changed = true;
        refuse = "/product";
        const answer = await base(url, init);
        refuse = "";
        return answer;
      }
      if (changed) return Response.json({ item: theirs });
    }
    return base(url, init);
  });
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.type(await screen.findByLabelText("Product name"), " 2");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText(/Someone changed this product/);
}

it("saves a conflicting edit as a separate draft and leaves the other version", async () => {
  const user = userEvent.setup();
  await conflict(user);
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  expect(screen.queryByText("Save draft and exit")).toBeNull();
  await user.dblClick(screen.getByText("Save as a new draft"));
  expect(
    await screen.findByText(/version changed elsewhere is still in Products/),
  ).toBeVisible();
  expect(nonQuotes()).toMatchObject([
    { method: "PUT", body: { expectedVersion: 4 } },
    {
      method: "POST",
      path: "/me/preview-products",
      body: { draft: { name: "Printed tags 2", pricing: draft.pricing } },
    },
  ]);
  expect(nonQuotes()).toHaveLength(2);
  expect(await screen.findByText("Their edit")).toBeVisible();
  expect(screen.getByText("Printed tags 2")).toBeVisible();
  expect(screen.getAllByRole("article")).toHaveLength(2);
});

it("lists lost prices before a conflicting edit becomes a new draft, and keeps the work if that fails", async () => {
  const user = userEvent.setup();
  await conflict(user);
  await charge(user, "Per pack");
  await user.click(screen.getByText("Save as a new draft"));
  expect(await dropped()).toEqual(["Per piece: 1+ pieces ₱5.00"]);
  await user.click(screen.getByText("Keep editing"));
  expect(nonQuotes()).toHaveLength(1);
  refuse = "/preview-products";
  await user.click(screen.getByText("Save as a new draft"));
  await user.click(await screen.findByText("Save without them"));
  await waitFor(() => expect(nonQuotes()).toHaveLength(2));
  expect(await screen.findByText("Save as a new draft")).toBeEnabled();
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  await charge(user, "Per piece");
  expect(screen.getByLabelText("Your price 1")).toHaveValue("5");
  await user.click(screen.getByText("Discard edits and reload products"));
  await user.click(await screen.findByText("Keep editing"));
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
});

it("sends nothing and shows nothing after access ends during a save", async () => {
  row = { ...row, status: "draft" };
  const user = userEvent.setup();
  const view = render(page());
  await user.click(await screen.findByText("Printed tags"));
  await charge(user, "Per pack");
  await user.click(screen.getByText("Save draft and exit"));
  const confirm = await screen.findByText("Save without them");
  view.rerender(page(owner, null));
  fireEvent.click(confirm);
  expect(nonQuotes()).toEqual([]);
  expect(screen.queryByText("Printed tags")).toBeNull();
  expect(navigationHeld("/supplier/jobs")).toBe(false);

  view.rerender(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.type(await screen.findByLabelText("Product name"), " 2");
  let release!: () => void;
  hold = (path) =>
    path === "/me/preview-products/product"
      ? new Promise<void>((resolve) => {
          release = resolve;
        })
      : Promise.resolve();
  await user.click(screen.getByText("Save draft and exit"));
  await waitFor(() => expect(release).toBeDefined());
  view.rerender(page({ ...owner, id: "other" }));
  release();
  hold = undefined;
  await waitFor(() => expect(screen.queryByText("Working…")).toBeNull());
  expect(screen.queryByText(/Draft saved/)).toBeNull();
  expect(screen.queryByText("Printed tags 2")).toBeNull();
});

function held(href: string) {
  let asked = false;
  act(() => {
    asked = navigationHeld(href);
  });
  return asked;
}

it("asks before a notification or header search drops edits", async () => {
  row.status = "draft";
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await screen.findByLabelText("Product name");
  expect(navigationHeld("/supplier/jobs/1")).toBe(false);
  await user.type(screen.getByLabelText("Product name"), " 2");
  expect(held("/supplier/jobs/1")).toBe(true);
  await user.click(await screen.findByText("Keep editing"));
  expect(push).not.toHaveBeenCalled();
  expect(held("/supplier/jobs/1")).toBe(true);
  await user.click(await screen.findByRole("button", { name: "Discard changes" }));
  expect(push).toHaveBeenCalledExactlyOnceWith("/supplier/jobs/1");
});

it("asks before leaving a removed product that had no edits", async () => {
  row = { ...row, status: "draft", submitAction: "review" };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  refuse = "removed";
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText("Save as a new draft")).toBeEnabled();
  expect(held("/supplier/jobs")).toBe(true);
  expect(await screen.findByText(/details are only on this screen/)).toBeVisible();
});

/**
 * A board that checks versions like the API. `lose` answers the next matching
 * write with a dropped connection, after storing it unless told otherwise.
 */
function board(first: Partial<PreviewProduct> = {}) {
  row = { ...row, status: "draft", submitAction: "review", ...first };
  const items = [structuredClone(row)];
  const base = request.getMockImplementation()!;
  let lost: { method: string; stored: boolean } | undefined;
  let unread = 0;
  const answer = (error: string, status: number) => Response.json({ error }, { status });
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const path = new URL(url).pathname;
    const [, , , id, step] = path.split("/");
    const method = init.method ?? "GET";
    const own = path.startsWith("/me/preview-products");
    if (!own || ["options", "preview", "price-preview"].includes(id))
      return base(url, init);
    const at = items.findIndex((r) => r.id === id);
    if (method === "GET") {
      if (unread && unread--) throw new TypeError("Failed to fetch");
      if (!id) return Response.json({ items });
      return at < 0 ? answer("not_found", 404) : Response.json({ item: items[at] });
    }
    const body = JSON.parse(String(init.body));
    writes.push({ path, method, body, headers: {} });
    const drop = lost?.method === method ? lost : undefined;
    if (drop) lost = undefined;
    if (drop && !drop.stored) throw new TypeError("Failed to fetch");
    let item: PreviewProduct;
    if (!id) {
      item = {
        ...product,
        id: "new" + items.length,
        version: 1,
        status: "draft",
        draft: body.draft,
      };
      items.push(item);
    } else {
      if (at < 0) return answer("not_found", 404);
      if (items[at].version !== body.expectedVersion) return answer("product_stale", 409);
      item = {
        ...items[at],
        version: items[at].version + 1,
        ...(step === "submit"
          ? { status: "pending" as const, reason: null, submitAction: null }
          : {
              // Like the API: a returned product keeps its status and reason.
              ...(items[at].status === "needs_revision"
                ? {}
                : { status: "draft" as const, reason: null }),
              submitAction: "review" as const,
              draft: body.draft,
            }),
      };
      items[at] = item;
    }
    if (drop) throw new TypeError("Failed to fetch");
    return Response.json({ item });
  });
  return {
    items,
    lose: (method: string, stored = true) => {
      lost = { method, stored };
    },
    unread: (times: number) => {
      unread = times;
    },
  };
}
async function typed(user: ReturnType<typeof userEvent.setup>, text = " 2") {
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.type(await screen.findByLabelText("Product name"), text);
}
const posts = () => nonQuotes().filter((w) => w.method === "POST");

it("recognises its own save when the reply was lost, and makes no second product", async () => {
  const user = userEvent.setup();
  const server = board();
  await typed(user);
  server.lose("PUT");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText(/we’ll check what was saved/)).toBeVisible();
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(screen.queryByText(/Someone changed/)).toBeNull();
  expect(posts()).toEqual([]);
  expect(server.items).toHaveLength(1);
});

it("adds later edits to its own unconfirmed save", async () => {
  const user = userEvent.setup();
  const server = board();
  await typed(user);
  server.lose("PUT");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText(/Could not confirm/);
  await user.type(screen.getByLabelText("Product name"), "3");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(server.items).toMatchObject([
    { version: 6, draft: { name: "Printed tags 23" } },
  ]);
  expect(nonQuotes().map((w) => w.body.expectedVersion)).toEqual([4, 4, 5]);
});

it("does not call a newer version someone else's until it could read it", async () => {
  const user = userEvent.setup();
  const server = board();
  await typed(user);
  server.lose("PUT");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText(/Could not confirm/);
  server.unread(1);
  await user.click(screen.getByText("Save draft and exit"));
  await waitFor(() => expect(nonQuotes()).toHaveLength(2));
  expect(await screen.findByText(/Could not confirm/)).toBeVisible();
  expect(screen.queryByText("Save as a new draft")).toBeNull();
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(server.items).toHaveLength(1);
});

it("closes when access ended before the newer version could be read", async () => {
  const user = userEvent.setup();
  const server = board();
  await typed(user);
  server.lose("PUT");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText(/Could not confirm/);
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) =>
    (init.method ?? "GET") === "GET"
      ? Response.json({ error: "not_found" }, { status: 404 })
      : base(url, init),
  );
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Products unavailable")).toBeVisible();
  expect(posts()).toEqual([]);
});

/** Another device changes the product first, so the edit needs its own draft. */
async function separate(user: ReturnType<typeof userEvent.setup>) {
  const server = board();
  await typed(user);
  server.items[0] = {
    ...server.items[0],
    version: 5,
    draft: { ...draft, name: "Their edit" },
  };
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText(/Someone changed this product/);
  return server;
}

it("finds the new draft when the reply was lost, without a second press", async () => {
  const user = userEvent.setup();
  const server = await separate(user);
  server.lose("POST");
  await user.click(screen.getByText("Save as a new draft"));
  expect(
    await screen.findByText(/version changed elsewhere is still in Products/),
  ).toBeVisible();
  expect(posts()).toHaveLength(1);
  expect(server.items.map((r) => r.draft.name)).toEqual(["Their edit", "Printed tags 2"]);
});

it("creates nothing more until Products could be checked, then keeps later edits in the same draft", async () => {
  const user = userEvent.setup();
  const server = await separate(user);
  server.lose("POST");
  server.unread(2);
  await user.click(screen.getByText("Save as a new draft"));
  expect(await screen.findByText(/new draft may already be in Products/)).toBeVisible();
  await user.type(screen.getByLabelText("Product name"), "3");
  await user.click(screen.getByText("Check Products, then save"));
  await waitFor(() =>
    expect(screen.getByText("Check Products, then save")).toBeEnabled(),
  );
  expect(posts()).toHaveLength(1);
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 23");
  await user.click(screen.getByText("Check Products, then save"));
  expect(
    await screen.findByText(/version changed elsewhere is still in Products/),
  ).toBeVisible();
  expect(posts()).toHaveLength(1);
  expect(server.items.map((r) => r.draft.name)).toEqual([
    "Their edit",
    "Printed tags 23",
  ]);
});

it("creates the draft on the next press when the first request never arrived", async () => {
  const user = userEvent.setup();
  const server = await separate(user);
  server.lose("POST", false);
  await user.click(screen.getByText("Save as a new draft"));
  await user.click(await screen.findByText("Check Products, then save"));
  await screen.findByText(/version changed elsewhere is still in Products/);
  expect(posts()).toHaveLength(2);
  expect(server.items).toHaveLength(2);
});

it("says an unconfirmed save may be in Products before discarding, then shows it", async () => {
  const user = userEvent.setup();
  const server = board();
  await typed(user);
  server.lose("PUT");
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText(/Could not confirm/);
  act(() => history.back());
  expect(await screen.findByText(/last save could not be confirmed/)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Discard changes" }));
  expect(await screen.findByText("Printed tags 2")).toBeVisible();
  expect(screen.getByText("Add a product")).toBeVisible();
});

it("recognises its own submission when the reply was lost", async () => {
  const user = userEvent.setup();
  const server = board();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  server.lose("POST");
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText(/check whether it was sent/)).toBeVisible();
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
  expect(server.items).toMatchObject([{ version: 5, status: "pending" }]);
});

it("asks before an edit withdraws a submission whose reply was lost", async () => {
  const user = userEvent.setup();
  const server = board();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  server.lose("POST");
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  await user.click(screen.getByText("Prices"));
  await user.type(await screen.findByLabelText("Product name"), " 2");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText(/last submission went through/)).toBeVisible();
  expect(server.items).toMatchObject([{ version: 5, status: "pending" }]);
  expect(screen.queryByText("Save as a new draft")).toBeNull();
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(server.items).toMatchObject([
    { version: 6, status: "draft", draft: { name: "Printed tags 2" } },
  ]);
});

it("treats the same edit already sent from another device as saved", async () => {
  const user = userEvent.setup();
  const server = board();
  await typed(user);
  server.items[0] = {
    ...server.items[0],
    version: 6,
    status: "pending",
    submitAction: null,
    draft: { ...draft, name: "Printed tags 2" },
  };
  await user.click(screen.getByText("Save draft and exit"));
  expect(
    await screen.findByText("Saved. This product is waiting for GRIDGO."),
  ).toBeVisible();
  expect(nonQuotes()).toHaveLength(1);
  expect(server.items).toMatchObject([{ version: 6, status: "pending" }]);
});

/** Opens the picker and presses Set prices for the named tiles. */
async function pick(user: ReturnType<typeof userEvent.setup>, ...names: string[]) {
  render(page());
  await user.click(await screen.findByText("Add a product"));
  for (const name of names) await user.click(screen.getByText(name));
  await setPrices(user);
}
const setPrices = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByText(/^Set prices for/));
const names = (server: ReturnType<typeof board>) =>
  server.items.slice(1).map((r) => r.draft.name);
/** Drops the reply to the POST with this position, stored unless told otherwise. */
function dropPost(server: ReturnType<typeof board>, position: number, stored = true) {
  const base = request.getMockImplementation()!;
  let count = 0;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (init.method === "POST" && url.endsWith("/me/preview-products"))
      if (++count === position) server.lose("POST", stored);
    return base(url, init);
  });
}

it("opens the picked product when the reply was lost, without a second draft", async () => {
  const user = userEvent.setup();
  const server = board();
  server.lose("POST");
  await pick(user, "Flyers");
  expect(await screen.findByLabelText("Product name")).toHaveValue("Flyers");
  expect(posts()).toHaveLength(1);
  expect(names(server)).toEqual(["Flyers"]);
  expect(screen.queryByText(/drafts? saved/)).toBeNull();
});

it("keeps the pick and creates nothing until Products can be read", async () => {
  const user = userEvent.setup();
  const server = board();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Flyers"));
  server.lose("POST");
  server.unread(2);
  await setPrices(user);
  const alert = await screen.findByText(/Could not confirm Flyers/);
  expect(alert).toHaveTextContent(/may already be in Products/);
  expect(alert).not.toHaveTextContent(/saved/);
  await setPrices(user);
  expect(await screen.findByText(/Could not confirm Flyers/)).toBeVisible();
  expect(posts()).toHaveLength(1);
  await setPrices(user);
  expect(await screen.findByLabelText("Product name")).toHaveValue("Flyers");
  expect(posts()).toHaveLength(1);
  expect(names(server)).toEqual(["Flyers"]);
});

it("creates the pick on the next press when the first request never arrived", async () => {
  const user = userEvent.setup();
  const server = board();
  server.lose("POST", false);
  await pick(user, "Flyers");
  await screen.findByText(/Could not confirm Flyers/);
  await setPrices(user);
  expect(await screen.findByLabelText("Product name")).toHaveValue("Flyers");
  expect(posts()).toHaveLength(2);
  expect(names(server)).toEqual(["Flyers"]);
});

it("finishes a batch when a reply in the middle was lost", async () => {
  additionalTypes = [shirts];
  const user = userEvent.setup();
  const server = board();
  dropPost(server, 2);
  await pick(user, "Flyers", "Shirts", "Something else");
  expect(await screen.findByText(/1 of 3/)).toBeVisible();
  expect(posts()).toHaveLength(3);
  expect(names(server)).toEqual(["Flyers", "Shirts", ""]);
});

it("counts only confirmed drafts and resumes the batch without repeating them", async () => {
  additionalTypes = [shirts];
  const user = userEvent.setup();
  const server = board();
  dropPost(server, 2, false);
  await pick(user, "Flyers", "Shirts", "Something else");
  expect(await screen.findByText(/Could not confirm Shirts/)).toHaveTextContent(
    "1 draft saved.",
  );
  expect(names(server)).toEqual(["Flyers"]);
  await setPrices(user);
  expect(await screen.findByText(/1 of 3/)).toBeVisible();
  expect(names(server)).toEqual(["Flyers", "Shirts", ""]);
  expect(server.items.map((r) => r.version)).toEqual([4, 1, 1, 1]);
});

it("remembers a lost reply after leaving the picker, and offers a refresh", async () => {
  const user = userEvent.setup();
  const server = board();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Something else"));
  server.lose("POST");
  server.unread(1);
  await setPrices(user);
  await screen.findByText(/Could not confirm the new product/);
  await act(async () => {
    history.back();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(await screen.findByText("Refresh products")).toBeVisible();
  await user.click(screen.getByText("Add a product"));
  await user.click(screen.getByText("Something else"));
  await setPrices(user);
  expect(await screen.findByLabelText("Product name")).toHaveValue("");
  expect(posts()).toHaveLength(1);
  expect(server.items).toHaveLength(2);
});

/** Loses Flyers, goes back, then loses Shirts. Neither request arrived. */
async function loseTwo(user: ReturnType<typeof userEvent.setup>) {
  additionalTypes = [shirts];
  const server = board();
  server.lose("POST", false);
  await pick(user, "Flyers");
  await screen.findByText(/Could not confirm Flyers\. It may/);
  await leave();
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Shirts"));
  server.lose("POST", false);
  await setPrices(user);
  await screen.findByText(/Could not confirm Flyers and Shirts\. They may/);
  return server;
}
const leave = () =>
  act(async () => {
    history.back();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

it("names only the product still unconfirmed once the other is saved", async () => {
  const user = userEvent.setup();
  const server = await loseTwo(user);
  await setPrices(user);
  expect(await screen.findByLabelText("Product name")).toHaveValue("Shirts");
  await leave();
  const alert = await screen.findByText(/Could not confirm/);
  expect(alert).toHaveTextContent("Could not confirm Flyers. It may");
  expect(alert).not.toHaveTextContent("Shirts");
  // Picking the other one settles it, and the warning goes.
  await user.click(screen.getByText("Add a product"));
  await user.click(screen.getByText("Flyers"));
  await setPrices(user);
  expect(await screen.findByLabelText("Product name")).toHaveValue("Flyers");
  await leave();
  expect(await screen.findByText("Add a product")).toBeVisible();
  expect(screen.queryByText(/Could not confirm/)).toBeNull();
  expect(names(server)).toEqual(["Shirts", "Flyers"]);
});

it("names every product still unconfirmed after leaving the picker", async () => {
  const user = userEvent.setup();
  await loseTwo(user);
  await leave();
  expect(await screen.findByText("Refresh products")).toBeVisible();
  expect(screen.getByText(/Could not confirm Flyers and Shirts\. They/)).toBeVisible();
});

it("keeps the right name when the next product is refused outright", async () => {
  const user = userEvent.setup();
  await loseTwo(user);
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) =>
    init.method === "POST" && url.endsWith("/me/preview-products")
      ? Response.json({ error: "invalid_product" }, { status: 400 })
      : base(url, init),
  );
  await setPrices(user);
  expect(await screen.findByText("Add a product")).toBeVisible();
  expect(screen.getByText(/Could not confirm/)).toHaveTextContent("Flyers and Shirts");
});

describe("an identical draft from another tab", () => {
  const theirs = { ...product, id: "theirs", version: 1, status: "draft" as const };
  function lostHere(list: PreviewProduct[]) {
    const create = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    create.mockResolvedValue({ ...theirs, id: "mine" });
    const save = vi.fn();
    const api = {
      signal: new AbortController().signal,
      create,
      save,
      list: async () => list,
    } as unknown as ProductApi;
    return { api, create, save, starter: createStarter() };
  }

  it("is opened as stored, with nothing written to it", async () => {
    const { api, create, save, starter } = lostHere([theirs]);
    expect(await starter.start(api, draft, [], () => {})).toBe(theirs);
    expect(create).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });

  it("is left alone once it was edited there", async () => {
    const edited = { ...theirs, version: 2, draft: { ...draft, name: "Edited there" } };
    const { api, save, starter } = lostHere([edited]);
    await expect(starter.start(api, draft, [], () => {})).rejects.toThrow();
    expect(await starter.start(api, draft, [], () => {})).toHaveProperty("id", "mine");
    expect(save).not.toHaveBeenCalled();
  });

  it("is never claimed twice", async () => {
    const both = [theirs, { ...theirs, id: "mine" }];
    const { api, create, starter } = lostHere(both);
    expect(await starter.start(api, draft, [], () => {})).toHaveProperty("id", "theirs");
    create.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const again = structuredClone(draft);
    expect(await starter.start(api, again, [], () => {})).toHaveProperty("id", "mine");
  });
});

it("does not take an identical older draft for the lost one", async () => {
  const older = { ...product, status: "draft" as const };
  const create = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
  const api = {
    signal: new AbortController().signal,
    create,
    list: async () => [older],
  } as unknown as ProductApi;
  const starter = createStarter();
  await expect(starter.start(api, draft, [older], () => {})).rejects.toThrow();
  expect(starter.unconfirmed()).toHaveLength(1);
  create.mockResolvedValue({ ...older, id: "second" });
  expect(await starter.start(api, draft, [older], () => {})).toHaveProperty(
    "id",
    "second",
  );
  expect(starter.unconfirmed()).toEqual([]);
});

it("still ends the batch on the board after a definite refusal", async () => {
  additionalTypes = [shirts];
  const user = userEvent.setup();
  const server = board();
  const base = request.getMockImplementation()!;
  let count = 0;
  request.mockImplementation(async (url: string, init: RequestInit = {}) =>
    init.method === "POST" && url.endsWith("/me/preview-products") && ++count === 2
      ? Response.json({ error: "invalid_product" }, { status: 400 })
      : base(url, init),
  );
  await pick(user, "Flyers", "Shirts");
  expect(await screen.findByText(/^1 draft saved\. Refresh before/)).toBeVisible();
  expect(await screen.findByText("Add a product")).toBeVisible();
  expect(names(server)).toEqual(["Flyers"]);
});

it.each([401, 403, 404])(
  "closes when the check after a lost reply answers %s",
  async (status) => {
    const user = userEvent.setup();
    const server = board();
    render(page());
    await user.click(await screen.findByText("Add a product"));
    await user.click(screen.getByText("Flyers"));
    server.lose("POST");
    const base = request.getMockImplementation()!;
    request.mockImplementation(async (url: string, init: RequestInit = {}) =>
      (init.method ?? "GET") === "GET"
        ? Response.json({ error: "not_found" }, { status })
        : base(url, init),
    );
    await setPrices(user);
    expect(await screen.findByText("Products unavailable")).toBeVisible();
    expect(posts()).toHaveLength(1);
  },
);

it("forgets an unconfirmed pick after switching shops and adds nothing there", async () => {
  const user = userEvent.setup();
  const server = board();
  const { rerender } = render(page());
  await user.click(await screen.findByText("Add a product"));
  await user.click(screen.getByText("Flyers"));
  server.lose("POST");
  server.unread(1);
  await setPrices(user);
  await screen.findByText(/Could not confirm Flyers/);
  server.items.splice(0, 9, { ...product, id: "theirs", supplierId: "next" });
  rerender(page({ ...owner, id: "next" }));
  expect(await screen.findByText("Add a product")).toBeVisible();
  expect(screen.queryByText(/Could not confirm/)).toBeNull();
  expect(posts()).toHaveLength(1);
});

const forward = () =>
  act(async () => {
    history.forward();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
async function saveOnce(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText("Product name"), " 2");
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  await screen.findByText("Add a product");
}

it("saves and exits again after Forward from a saved draft", async () => {
  const user = userEvent.setup();
  board();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await saveOnce(user);
  await forward();
  expect(screen.getByText("Add a product")).toBeVisible();
  await user.click(screen.getByText("Printed tags 2"));
  await saveOnce(user);
  expect(screen.getByText("Printed tags 2 2")).toBeVisible();
  expect(screen.queryByText("Working…")).toBeNull();
  expect(nonQuotes().map((w) => w.method)).toEqual(["PUT", "PUT"]);
});

it("shows the receipt once after Forward from a saved draft, and not again on Forward", async () => {
  const user = userEvent.setup();
  board();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await saveOnce(user);
  await forward();
  await user.click(screen.getByText("Printed tags 2"));
  await user.click(await screen.findByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
  await user.click(screen.getByText("See all products"));
  expect(await screen.findByText("Add a product")).toBeVisible();
  await forward();
  expect(screen.getByText("Add a product")).toBeVisible();
  expect(screen.queryByText("Sent to GRIDGO")).toBeNull();
  expect(nonQuotes().map((w) => w.path)).toEqual([
    "/me/preview-products/product",
    "/me/preview-products/product/submit",
  ]);
});

/** Answers the next review list read with this, then as before. */
function answerQueue(reply: () => Promise<Response>) {
  const base = request.getMockImplementation()!;
  let used = false;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (used || !new URL(url).pathname.endsWith("/ops/preview-products"))
      return base(url, init);
    used = true;
    return reply();
  });
}
const status =
  (code: number, error = "x") =>
  async () =>
    Response.json({ error }, { status: code });
const comeBack = () => fireEvent(document, new Event("visibilitychange"));
async function reviewing(user: ReturnType<typeof userEvent.setup>) {
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  await user.click(screen.getByText("Flyers"));
  fireEvent.load(screen.getByAltText("Product photo 1"));
  await user.click(screen.getByRole("checkbox"));
  await user.type(screen.getByRole("textbox"), "Replace the cover");
}

it.each([
  ["a 503", status(503)],
  ["a 429", status(429)],
  ["no answer", () => Promise.reject(new TypeError("Failed to fetch"))],
])("keeps the review but decides nothing after %s, until refreshed", async (_, reply) => {
  const user = userEvent.setup();
  await reviewing(user);
  answerQueue(reply);
  comeBack();
  expect(await screen.findByText("Could not refresh this review")).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Replace the cover");
  expect(screen.getByText("Approve product")).toBeDisabled();
  expect(screen.getByText("Send back")).toBeDisabled();
  fireEvent.click(screen.getByText("Approve product"));
  fireEvent.click(screen.getByText("Send back"));
  // The message can still be finished while waiting.
  await user.type(screen.getByRole("textbox"), " photo");
  expect(writes).toEqual([]);
  await user.click(screen.getByText("Try again"));
  await waitFor(() => expect(screen.getByText("Send back")).toBeEnabled());
  expect(screen.queryByText("Could not refresh this review")).toBeNull();
  expect(screen.getByRole("textbox")).toHaveValue("Replace the cover photo");
  expect(screen.getByText("Approve product")).toBeEnabled();
  await user.click(screen.getByText("Send back"));
  await waitFor(() => expect(writes).toHaveLength(1));
  expect(writes[0].body).toEqual({
    expectedVersion: 4,
    status: "needs_revision",
    reason: "Replace the cover photo",
  });
});

it("checks again on the next tab return after a failed refresh", async () => {
  const user = userEvent.setup();
  await reviewing(user);
  answerQueue(status(503));
  comeBack();
  await screen.findByText("Could not refresh this review");
  comeBack();
  await waitFor(() => expect(screen.getByText("Send back")).toBeEnabled());
  expect(screen.getByRole("textbox")).toHaveValue("Replace the cover");
});

it.each([401, 403, 404])(
  "removes the review in the same frame when access ended (%i), also on retry",
  async (code) => {
    const user = userEvent.setup();
    await reviewing(user);
    answerQueue(status(503));
    comeBack();
    await screen.findByText("Could not refresh this review");
    // Every rendered frame that says access ended must already be empty.
    let leaked = false;
    const watch = new MutationObserver(() => {
      leaked ||=
        !!screen.queryByText("Reviews unavailable") && !!screen.queryByRole("textbox");
    });
    watch.observe(document.body, { childList: true, subtree: true });
    answerQueue(status(code, "not_found"));
    await user.click(screen.getByText("Try again"));
    expect(await screen.findByText("Reviews unavailable")).toBeVisible();
    watch.disconnect();
    expect(leaked).toBe(false);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("Printed tags")).toBeNull();
    comeBack();
    expect(screen.getByText("Reviews unavailable")).toBeVisible();
    expect(writes).toEqual([]);
  },
);

it("drops the review when the refresh is refused for another reason", async () => {
  const user = userEvent.setup();
  await reviewing(user);
  answerQueue(status(400));
  comeBack();
  expect(await screen.findByText("Could not load the reviews.")).toBeVisible();
  expect(screen.queryByRole("textbox")).toBeNull();
});

it("does not carry a message to a newer version found by the retry", async () => {
  const user = userEvent.setup();
  await reviewing(user);
  answerQueue(status(503));
  comeBack();
  await screen.findByText("Could not refresh this review");
  row = { ...row, version: 5 };
  await user.click(screen.getByText("Try again"));
  await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue(""));
  expect(screen.getByText("Send back")).toBeDisabled();
});

it("offers to check from the picker only when an unconfirmed product is selected", async () => {
  const user = userEvent.setup();
  await loseTwo(user);
  const again = /Set prices again and we’ll check Products first/;
  const refresh = /Go back and refresh Products to check/;
  expect(screen.getByText(again)).toBeVisible();
  await leave();
  await user.click(await screen.findByText("Add a product"));
  expect(screen.getByText(refresh)).toBeVisible();
  expect(screen.queryByText(again)).toBeNull();
  await user.click(screen.getByText("Something else"));
  expect(screen.getByText(refresh)).toBeVisible();
  await user.click(screen.getByText("Flyers"));
  expect(screen.getByText(again)).toBeVisible();
  expect(screen.queryByText(refresh)).toBeNull();
});

it("tells services in one category apart without showing their IDs", async () => {
  const user = userEvent.setup();
  board();
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const reply: Response = await base(url, init);
    if (!url.endsWith("/options")) return reply;
    const body = await reply.json();
    body.services.push({ ...body.services[0], id: "svc_77f", state: "pending_ops" });
    body.categories[0].supplierServiceIds.push("svc_77f");
    return Response.json(body);
  });
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  expect(await screen.findByText("Print service 1 · Live")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(document.body).not.toHaveTextContent("svc_77f");
  await user.click(screen.getByText("Print service 2 · Awaiting activation"));
  await user.click(screen.getByText("Choices and extras"));
  expect(
    await screen.findByText(/Extra cost per piece\. Leave it blank or enter 0/),
  ).toBeVisible();
  await user.click(screen.getByText("Save draft and exit"));
  await screen.findByText("Draft saved in Products.");
  expect(nonQuotes()[0].body).toMatchObject({ draft: { supplierServiceId: "svc_77f" } });
});

async function loseSubmit(user: ReturnType<typeof userEvent.setup>) {
  const server = board();
  await previewing(user);
  server.lose("POST");
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  return server;
}
async function previewing(user: ReturnType<typeof userEvent.setup>) {
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
}

it.each([
  [
    "the back arrow",
    (user: ReturnType<typeof userEvent.setup>) =>
      user.click(screen.getByRole("button", { name: "Back" })),
  ],
  ["browser Back", async () => act(() => history.back())],
])("reads the board after %s from a submission whose reply was lost", async (_, back) => {
  const user = userEvent.setup();
  const server = await loseSubmit(user);
  await back(user);
  // One step back is the first editor step. The next one is the board.
  await screen.findByLabelText("Product name");
  await back(user);
  await screen.findByText("Add a product");
  const card = screen.getByText("Printed tags").closest("article")!;
  await waitFor(() => expect(card).toHaveTextContent("Pending review"));
  expect(screen.queryByText("Discard changes?")).toBeNull();
  expect(server.items).toMatchObject([{ version: 5, status: "pending" }]);
});

it("recognises its own submission after leaving to details, even when that read failed", async () => {
  const user = userEvent.setup();
  const server = board({ approved: draft, approvedVersion: 3 });
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Review changes"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  server.lose("POST");
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  server.unread(1);
  await user.click(screen.getByRole("button", { name: "Back" }));
  expect(await screen.findByText("Refresh failed. Try again.")).toBeVisible();
  await user.click(screen.getByText("Review changes"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  await user.click(screen.getByText("Send for review"));
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
  expect(screen.queryByText(/Someone changed/)).toBeNull();
  expect(server.items).toMatchObject([{ version: 5, status: "pending" }]);
});

/** Adds copy and delete to `board`, with the API's unique names and versions. */
function shelf(first: Partial<PreviewProduct> = {}) {
  const server = board(first);
  const base = request.getMockImplementation()!;
  let lost: { stored: boolean } | undefined;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const [, , , id, step] = new URL(url).pathname.split("/");
    const method = init.method ?? "GET";
    if (!(step === "copy" || method === "DELETE")) return base(url, init);
    const body = JSON.parse(String(init.body));
    writes.push({ path: url, method, body, headers: {} });
    const drop = lost;
    lost = undefined;
    if (drop && !drop.stored) throw new TypeError("Failed to fetch");
    const at = server.items.findIndex((r) => r.id === id);
    if (at < 0) return Response.json({ error: "not_found" }, { status: 404 });
    if (server.items[at].version !== body.expectedVersion)
      return Response.json({ error: "product_stale" }, { status: 409 });
    let answer: object = { ok: true };
    if (method === "DELETE") server.items.splice(at, 1);
    else {
      if (server.items.some((r) => r.draft.name === body.name))
        return Response.json({ error: "product_name_taken" }, { status: 409 });
      const item: PreviewProduct = {
        ...product,
        id: "copy" + server.items.length,
        version: 1,
        status: "draft",
        draft: { ...draft, name: body.name },
      };
      server.items.push(item);
      answer = { item };
    }
    if (drop) throw new TypeError("Failed to fetch");
    return Response.json(answer);
  });
  return {
    ...server,
    drop: (stored = true) => {
      lost = { stored };
    },
  };
}
async function copying(user: ReturnType<typeof userEvent.setup>) {
  const server = shelf({
    status: "approved",
    approved: draft,
    approvedVersion: 4,
    submitAction: null,
  });
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Copy product"));
  await user.type(await screen.findByLabelText("New product name"), "Second");
  return server;
}

it("opens the copy whose reply was lost, without a second one", async () => {
  const user = userEvent.setup();
  const server = await copying(user);
  server.drop();
  await user.click(screen.getByText("Make a copy"));
  expect(await screen.findByLabelText("Product name")).toHaveValue("Second");
  expect(posts()).toHaveLength(1);
  expect(server.items).toHaveLength(2);
});

it("keeps the copy's name and checks Products before asking again", async () => {
  const user = userEvent.setup();
  const server = await copying(user);
  server.drop();
  server.unread(2);
  await user.click(screen.getByText("Make a copy"));
  expect(await screen.findByText(/Could not confirm the copy/)).toBeVisible();
  expect(screen.queryByLabelText("New product name")).toBeNull();
  await user.click(screen.getByText("Check Products, then copy"));
  await waitFor(() =>
    expect(screen.getByText("Check Products, then copy")).toBeEnabled(),
  );
  expect(posts()).toHaveLength(1);
  await user.click(screen.getByText("Check Products, then copy"));
  expect(await screen.findByLabelText("Product name")).toHaveValue("Second");
  expect(posts()).toHaveLength(1);
  expect(server.items).toHaveLength(2);
});

it("copies on the next press when the first request never arrived", async () => {
  const user = userEvent.setup();
  const server = await copying(user);
  server.drop(false);
  await user.click(screen.getByText("Make a copy"));
  await user.click(await screen.findByText("Check Products, then copy"));
  expect(await screen.findByLabelText("Product name")).toHaveValue("Second");
  expect(posts()).toHaveLength(2);
  expect(server.items).toHaveLength(2);
});

it("shows an unconfirmed copy on the board after cancelling", async () => {
  const user = userEvent.setup();
  const server = await copying(user);
  server.drop();
  server.unread(1);
  await user.click(screen.getByText("Make a copy"));
  await screen.findByText(/Could not confirm the copy/);
  await user.click(screen.getByText("Cancel"));
  await waitFor(() => expect(screen.queryByText(/Could not confirm/)).toBeNull());
  await user.click(await screen.findByRole("button", { name: "Back" }));
  expect(await screen.findByText("Second")).toBeVisible();
});

it("lets the shop choose another name when the copy is refused", async () => {
  const user = userEvent.setup();
  const server = await copying(user);
  server.items.push({ ...product, id: "theirs", draft: { ...draft, name: "Second" } });
  await user.click(screen.getByText("Make a copy"));
  expect(await screen.findByText("Give the copy a different name.")).toBeVisible();
  expect(screen.getByLabelText("New product name")).toHaveValue("Second");
  expect(server.items).toHaveLength(2);
});

async function deleting(user: ReturnType<typeof userEvent.setup>) {
  const server = shelf();
  await typed(user);
  await user.click(screen.getByText("Delete draft"));
  return server;
}

it("keeps edits when the draft to delete changed elsewhere", async () => {
  const user = userEvent.setup();
  const server = await deleting(user);
  server.items[0] = {
    ...server.items[0],
    version: 5,
    draft: { ...draft, name: "Their edit" },
  };
  await user.click(await screen.findByText("Delete it"));
  await screen.findByText(/Someone changed this product/);
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  expect(screen.getByLabelText("Product name")).toBeEnabled();
  expect(screen.queryByText("Delete draft")).toBeNull();
  await user.click(screen.getByText("Save as a new draft"));
  await screen.findByText(/version changed elsewhere is still in Products/);
  expect(server.items.map((r) => r.draft.name)).toEqual(["Their edit", "Printed tags 2"]);
});

it("finishes a delete whose reply was lost, and only closes its dialog on Back", async () => {
  const user = userEvent.setup();
  const server = await deleting(user);
  act(() => history.back());
  await waitFor(() => expect(screen.queryByText("Delete it")).toBeNull());
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  server.drop();
  await user.click(screen.getByText("Delete draft"));
  await user.click(await screen.findByText("Delete it"));
  await screen.findByText(/Could not confirm that the draft was deleted/);
  expect(screen.getByLabelText("Product name")).toHaveValue("Printed tags 2");
  await user.click(screen.getByText("Delete draft"));
  await user.click(await screen.findByText("Delete it"));
  expect(await screen.findByText("Product deleted. Open orders stay.")).toBeVisible();
  expect(server.items).toEqual([]);
});

it("disables Delete draft while a save is running", async () => {
  const user = userEvent.setup();
  shelf();
  await typed(user);
  const base = request.getMockImplementation()!;
  let release = () => {};
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (init.method === "PUT") await new Promise<void>((done) => (release = done));
    return base(url, init);
  });
  await user.click(screen.getByText("Save draft and exit"));
  expect(screen.getByText("Delete draft")).toBeDisabled();
  await act(async () => release());
  await screen.findByText("Draft saved in Products.");
});

it("says an approved product is unavailable instead of opening fields that save nothing", async () => {
  row = {
    ...row,
    status: "approved",
    draft: { ...draft, formatCodes: ["pdf", "retired_fmt"] },
    approved: { ...draft, formatCodes: ["pdf", "retired_fmt"] },
    approvedVersion: 4,
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("View as client"));
  expect(await screen.findByText(/not available to clients right now/)).toBeVisible();
  expect(screen.queryByText(/^Finish/)).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(document.body).not.toHaveTextContent("retired_fmt");
  await user.click(screen.getByText("Go back"));
  await user.click(await screen.findByText("Ready time and files"));
  expect(await screen.findByText("Remove unavailable format")).toBeVisible();
});

it("shows both sides of a service change by the name used in the editor", async () => {
  row = {
    ...row,
    status: "draft",
    submitAction: "review",
    approved: draft,
    approvedVersion: 3,
    draft: { ...draft, supplierServiceId: "svc_77f" },
  };
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const reply: Response = await base(url, init);
    if (!url.endsWith("/options")) return reply;
    const body = await reply.json();
    body.services.push({ ...body.services[0], id: "svc_77f" });
    body.categories[0].supplierServiceIds.push("svc_77f");
    return Response.json(body);
  });
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Review changes"));
  expect(await screen.findByText("Print service 1 → Print service 2")).toBeVisible();
  expect(document.body).not.toHaveTextContent("svc_77f");
});

it("shows reviewers names instead of codes, also when the formats cannot be read", async () => {
  row = {
    ...row,
    approved: { ...draft, custom: false, subcategoryCode: "flyers" },
    approvedVersion: 3,
    draft: {
      ...draft,
      custom: false,
      subcategoryCode: "scan_copy",
      supplierServiceId: "svc_77f",
      formatCodes: ["pdf", "link"],
    },
  };
  const user = userEvent.setup();
  render(desk("ops_admin"));
  expect((await screen.findAllByText("Scan and copy"))[0]).toBeVisible();
  expect(screen.getAllByText("Changes an approved product")[0]).toBeVisible();
  await user.click(screen.getAllByText("Review")[0]);
  expect(await screen.findByText("Flyers → Scan and copy")).toBeVisible();
  expect(screen.getByText("Changed to a different service")).toBeVisible();
  expect(screen.getByText("PDF → PDF, Design link")).toBeVisible();
  expect(document.body).not.toHaveTextContent(/svc_77f|scan_copy/);
  cleanup();
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) =>
    url.endsWith("/accepted-file-formats")
      ? Response.json({ error: "internal" }, { status: 500 })
      : base(url, init),
  );
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  expect(await screen.findByText("2 file formats, names unavailable")).toBeVisible();
});

it("asks before leaving drops a reviewer's message, by every way out", async () => {
  const user = userEvent.setup();
  await reviewing(user);
  const box = () => screen.getByRole("textbox");
  for (const go of [
    () => user.click(screen.getByRole("button", { name: "Back" })),
    () => user.click(screen.getByText("Reload queue")),
    async () => act(() => history.back()),
    async () => void act(() => void navigationHeld("/ops/jobs")),
  ]) {
    await go();
    await user.click(await screen.findByText("Keep writing"));
    await waitFor(() => expect(screen.queryByText("Keep writing")).toBeNull());
    expect(box()).toHaveValue("Replace the cover");
  }
  expect(push).not.toHaveBeenCalledWith("/ops/jobs");
  act(() => history.back());
  await user.click(await screen.findByText("Discard message"));
  expect((await screen.findAllByText("Review"))[0]).toBeVisible();
  expect(writes).toEqual([]);
  // Without a message there is nothing to ask.
  await user.click(screen.getAllByText("Review")[0]);
  await screen.findByRole("textbox");
  await user.type(box(), "  ");
  await user.click(screen.getByRole("button", { name: "Back" }));
  expect((await screen.findAllByText("Review"))[0]).toBeVisible();
  expect(screen.queryByText("Leave without sending?")).toBeNull();
});

const exit = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByText("Save draft and exit"));

it.each([
  ["a new product", {}],
  ["a returned product", { status: "needs_revision", reason: "Fix it" } as const],
])("exits as sent after a lost submission of %s", async (_, first) => {
  const user = userEvent.setup();
  const server = shelf(first);
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  if ("status" in first) await user.click(await screen.findByText("Fix and send again"));
  await user.click(await screen.findByText("Preview"));
  const send = /^Send (for review|again)$/;
  await waitFor(() => expect(screen.getByText(send)).toBeEnabled());
  server.lose("POST");
  await user.click(screen.getByText(send));
  await screen.findByText(/check whether it was sent/);
  // A failed check claims nothing and keeps the editor.
  server.unread(1);
  await exit(user);
  expect(
    await screen.findByText(/Could not check whether your last change/),
  ).toBeVisible();
  expect(screen.queryByText(/Draft saved/)).toBeNull();
  await exit(user);
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
  expect(screen.queryByText(/Draft saved|Not sent/)).toBeNull();
  expect(posts()).toHaveLength(1);
});

it("exits as a draft when the lost submission never arrived", async () => {
  const user = userEvent.setup();
  const server = board();
  await previewing(user);
  server.lose("POST", false);
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  await exit(user);
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(server.items).toMatchObject([{ version: 4, status: "draft" }]);
});

it("does not call a submission returned in the meantime unsent", async () => {
  const user = userEvent.setup();
  const server = await loseSubmit(user);
  server.items[0] = {
    ...server.items[0],
    version: 6,
    status: "needs_revision",
    reason: "Replace the cover",
  };
  await exit(user);
  expect(await screen.findByText(/changed after you opened it/)).toBeVisible();
  expect(screen.getByText("Replace the cover")).toBeVisible();
  expect(screen.queryByText(/Not sent to GRIDGO/)).toBeNull();
});

it("checks on exit also after the product was closed and opened again", async () => {
  const user = userEvent.setup();
  const server = board({ approved: draft, approvedVersion: 3 });
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Review changes"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  server.lose("POST");
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  server.unread(1);
  await user.click(screen.getByRole("button", { name: "Back" }));
  await screen.findByText("Refresh failed. Try again.");
  await user.click(screen.getByText("Review changes"));
  await exit(user);
  expect(await screen.findByText("Sent to GRIDGO")).toBeVisible();
  expect(screen.queryByText(/Draft saved/)).toBeNull();
});

/** Two new finished drafts. The first one's submission lost its reply. */
async function loseBatchSubmit(user: ReturnType<typeof userEvent.setup>, stored = true) {
  additionalTypes = [shirts];
  const server = board();
  const base = request.getMockImplementation()!;
  // New drafts arrive finished, so the first one can be sent straight away.
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const reply = await base(url, init);
    if (init.method !== "POST" || !url.endsWith("/me/preview-products")) return reply;
    const item = server.items.at(-1)!;
    item.draft = { ...draft, name: item.draft.name };
    item.submitAction = "review";
    return Response.json({ item });
  });
  await pick(user, "Shirts", "Flyers");
  await user.click(await screen.findByText("Preview"));
  await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  server.lose("POST", stored);
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  return server;
}
/** The form counts as changed although its content is the same again. */
async function editAndUndo(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText("Prices"));
  const name = await screen.findByLabelText("Product name");
  await user.type(name, "x");
  await user.type(name, "{Backspace}");
}

it.each([
  ["", false],
  [" after an edit was undone", true],
])(
  "counts a lost submission on the batch receipt%s, and still exits",
  async (_, edited) => {
    const user = userEvent.setup();
    const server = await loseBatchSubmit(user);
    if (edited) await editAndUndo(user);
    await exit(user);
    expect(await screen.findByText("1 sent, 1 saved as a draft")).toBeVisible();
    expect(screen.queryByText(/Finish and send your drafts/)).toBeNull();
    expect(server.items.map((r) => r.status)).toEqual(["draft", "pending", "draft"]);
  },
);

it.each([
  ["approved", "approved", null],
  ["returned", "needs_revision", "Replace the cover"],
] as const)(
  "counts a lost batch submission GRIDGO already %s",
  async (_, status, reason) => {
    const user = userEvent.setup();
    const server = await loseBatchSubmit(user);
    server.items[1] = { ...server.items[1], version: 3, status, reason };
    await editAndUndo(user);
    await exit(user);
    expect(await screen.findByText("1 sent, 1 saved as a draft")).toBeVisible();
    expect(screen.queryByText(/Not sent to GRIDGO/)).toBeNull();
  },
);

it.each([
  ["nothing was edited", false],
  ["checking changes already loaded it", true],
])("counts a returned batch submission when %s", async (_, checked) => {
  const user = userEvent.setup();
  const server = await loseBatchSubmit(user);
  server.items[1] = {
    ...server.items[1],
    version: 3,
    status: "needs_revision",
    submitAction: "review",
    reason: "Replace the cover",
  };
  if (checked) {
    await editAndUndo(user);
    await user.click(screen.getByText("Preview"));
    await user.click(await screen.findByText("Save draft to check changes"));
    expect(await screen.findByText(/Replace the cover/)).toBeVisible();
    await waitFor(() => expect(screen.getByText("Send for review")).toBeEnabled());
  }
  await exit(user);
  expect(await screen.findByText("1 sent, 1 saved as a draft")).toBeVisible();
});

it.each([
  ["never arrived", false],
  ["was withdrawn by a real edit", true],
])("does not count a batch submission that %s", async (_, stored) => {
  const user = userEvent.setup();
  const server = await loseBatchSubmit(user, stored);
  if (stored) {
    await user.click(screen.getByText("Prices"));
    await user.type(await screen.findByLabelText("Product name"), " 2");
    await exit(user);
    await screen.findByText(/last submission went through/);
  } else await editAndUndo(user);
  await exit(user);
  expect(await screen.findByText("0 sent, 2 saved as drafts")).toBeVisible();
  expect(server.items.map((r) => r.status)).toEqual(["draft", "draft", "draft"]);
});

/** GRIDGO returned the lost submission, and the editor has loaded that version. */
async function loadReturned(
  user: ReturnType<typeof userEvent.setup>,
  server: ReturnType<typeof board>,
  at: number,
) {
  server.items[at] = {
    ...server.items[at],
    version: server.items[at].version + 1,
    status: "needs_revision",
    submitAction: "review",
    reason: "Replace the cover",
  };
  await editAndUndo(user);
  await check(user);
  expect(await screen.findByText(/Replace the cover/)).toBeVisible();
}
async function check(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByText("Preview"));
  await user.click(await screen.findByText("Save draft to check changes"));
  await waitFor(() =>
    expect(screen.getByText(/^Send (for review|again)$/)).toBeEnabled(),
  );
}
async function correct(user: ReturnType<typeof userEvent.setup>, text = " 2") {
  await user.click(screen.getByText("Prices"));
  await user.type(await screen.findByLabelText("Product name"), text);
}
type Step = (
  user: ReturnType<typeof userEvent.setup>,
  server: ReturnType<typeof board>,
) => Promise<unknown>;
const undone: Step = (user) => editAndUndo(user);
const checked: Step = (user) => check(user);
const corrected: Step = (user) => correct(user);
const takenBack: Step = (user) => correct(user, "{Backspace}{Backspace}");
const loseSave: Step = (user, server) => dropSave(user, server, true);
const loseSaveUnstored: Step = (user, server) => dropSave(user, server, false);
async function dropSave(
  user: ReturnType<typeof userEvent.setup>,
  server: ReturnType<typeof board>,
  stored: boolean,
) {
  server.lose("PUT", stored);
  await user.click(screen.getByText("Preview"));
  await user.click(await screen.findByText("Save draft to check changes"));
  await screen.findByText(/we’ll check what was saved/);
}
const loseResend =
  (stored: boolean): Step =>
  async (user, server) => {
    server.lose("POST", stored);
    await user.click(screen.getByText(/^Send (for review|again)$/));
    await screen.findByText(/check whether it was sent/);
  };
const returnAgain =
  (reason: string): Step =>
  async (_, server) => {
    server.items[1] = {
      ...server.items[1],
      version: server.items[1].version + 1,
      status: "needs_revision",
      submitAction: "review",
      reason,
    };
  };

it.each<[string, number, Step[]]>([
  ["a correction saved on exit", 0, [corrected]],
  ["a correction saved while checking", 0, [corrected, checked]],
  ["a saved correction, then an undone edit", 0, [corrected, checked, undone]],
  ["a correction whose save lost its reply", 0, [corrected, loseSave, checked]],
  ["a saved correction that was taken back", 0, [corrected, checked, takenBack, checked]],
  [
    "a correction whose submission never arrived",
    0,
    [corrected, checked, loseResend(false)],
  ],
  [
    "a correction whose submission never arrived, then an undone edit",
    0,
    [corrected, checked, loseResend(false), undone],
  ],
  ["an undone edit", 1, [undone]],
  ["an undone edit saved while checking", 1, [undone, checked]],
  [
    "a correction returned again for the same reason",
    1,
    [corrected, checked, loseResend(true), returnAgain("Replace the cover")],
  ],
  [
    "a correction returned again for another reason",
    1,
    [corrected, checked, loseResend(true), returnAgain("Fix the price"), undone, checked],
  ],
  ["a correction waiting for review", 1, [corrected, checked, loseResend(true), undone]],

  // Sending the returned version again, without a correction.
  ["a resend that never arrived", 1, [loseResend(false)]],
  ["two resends that never arrived", 1, [loseResend(false), loseResend(false)]],
  ["a resend that never arrived, then an undone edit", 1, [loseResend(false), undone]],
  [
    "a resend that never arrived, then an undone edit saved while checking",
    1,
    [loseResend(false), undone, checked],
  ],
  [
    "an undone edit saved while checking, then a resend that never arrived",
    1,
    [undone, checked, loseResend(false)],
  ],
  ["a resend that never arrived, then a correction", 0, [loseResend(false), corrected]],
  [
    "a resend that never arrived, a saved correction and another failed resend",
    0,
    [loseResend(false), corrected, checked, loseResend(false)],
  ],
  ["a resend waiting for review", 1, [loseResend(true)]],
  [
    "a resend returned for the same reason",
    1,
    [loseResend(true), returnAgain("Replace the cover")],
  ],
  [
    "a resend returned for the same reason, then a correction",
    0,
    [loseResend(true), returnAgain("Replace the cover"), undone, checked, corrected],
  ],

  // A correction sent again and returned with exactly the same reason.
  [
    "a correction returned again for the same reason, then an undone edit",
    1,
    [corrected, checked, loseResend(true), returnAgain("Replace the cover"), undone],
  ],
  [
    "a correction returned again for the same reason, then an undone edit saved while checking",
    1,
    [
      corrected,
      checked,
      loseResend(true),
      returnAgain("Replace the cover"),
      undone,
      checked,
    ],
  ],
  [
    "a correction returned again for the same reason, then an undone edit whose save failed",
    1,
    [
      corrected,
      checked,
      loseResend(true),
      returnAgain("Replace the cover"),
      undone,
      loseSaveUnstored,
    ],
  ],
  [
    "a correction returned again for the same reason, then a failed resend",
    1,
    [
      corrected,
      checked,
      loseResend(true),
      returnAgain("Replace the cover"),
      undone,
      checked,
      loseResend(false),
    ],
  ],
  [
    "a correction returned again for the same reason, then corrected again",
    0,
    [
      corrected,
      checked,
      loseResend(true),
      returnAgain("Replace the cover"),
      undone,
      checked,
      corrected,
      checked,
    ],
  ],

  // Our own saves add versions too. They are never taken for a return.
  [
    "a correction whose submission never arrived, then edits undone and saved twice",
    0,
    [corrected, checked, loseResend(false), undone, checked, undone, checked],
  ],
  [
    "a correction whose submission never arrived, then a lost save taken back",
    0,
    [corrected, checked, loseResend(false), corrected, loseSave, takenBack],
  ],
  ["an undone edit whose save lost its reply", 1, [undone, loseSave]],
  [
    "a correction whose save lost its reply, then taken back",
    0,
    [corrected, loseSave, takenBack],
  ],
  [
    "a correction whose save never arrived, then taken back",
    1,
    [corrected, loseSaveUnstored, takenBack],
  ],
])("counts a returned batch product after %s: %i sent", async (_, sent, steps) => {
  const user = userEvent.setup();
  const server = await loseBatchSubmit(user);
  await loadReturned(user, server, 1);
  for (const step of steps) await step(user, server);
  await exit(user);
  expect(
    await screen.findByText(
      sent + " sent, " + (sent ? "1 saved as a draft" : "2 saved as drafts"),
    ),
  ).toBeVisible();
});

it.each([
  ["on exit", false],
  ["while checking changes", true],
])(
  "says a returned single product still needs sending, corrected %s",
  async (_, first) => {
    const user = userEvent.setup();
    const server = await loseSubmit(user);
    await loadReturned(user, server, 0);
    await correct(user);
    if (first) await check(user);
    await exit(user);
    expect(
      await screen.findByText("Draft saved in Products. Not sent to GRIDGO yet."),
    ).toBeVisible();
    expect(screen.queryByText(/changed after you opened it/)).toBeNull();
    expect(server.items[0]).toMatchObject({
      status: "needs_revision",
      reason: "Replace the cover",
      draft: { name: "Printed tags 2" },
    });
  },
);

it("does not call a returned single product unsent after an edit was undone", async () => {
  const user = userEvent.setup();
  const server = await loseSubmit(user);
  server.items[0] = {
    ...server.items[0],
    version: 6,
    status: "needs_revision",
    reason: "Replace the cover",
  };
  await editAndUndo(user);
  await exit(user);
  expect(await screen.findByText(/changed after you opened it/)).toBeVisible();
  expect(screen.queryByText(/Not sent to GRIDGO/)).toBeNull();
});

it.each([
  ["", []],
  [" and an edit was undone", [undone]],
])(
  "says a returned single product still needs sending after its resend never arrived%s",
  async (_, steps: Step[]) => {
    const user = userEvent.setup();
    const server = await loseSubmit(user);
    await loadReturned(user, server, 0);
    for (const step of [loseResend(false), ...steps]) await step(user, server);
    await exit(user);
    expect(
      await screen.findByText("Draft saved in Products. Not sent to GRIDGO yet."),
    ).toBeVisible();
    expect(screen.queryByText(/changed after you opened it/)).toBeNull();
    expect(server.items[0].status).toBe("needs_revision");
  },
);

it("does not call a single product unsent when its resend was returned again", async () => {
  const user = userEvent.setup();
  const server = await loseSubmit(user);
  await loadReturned(user, server, 0);
  await loseResend(true)(user, server);
  server.items[0] = {
    ...server.items[0],
    version: server.items[0].version + 1,
    status: "needs_revision",
    submitAction: "review",
    reason: "Replace the cover",
  };
  await exit(user);
  expect(await screen.findByText(/changed after you opened it/)).toBeVisible();
  expect(screen.queryByText(/Not sent to GRIDGO/)).toBeNull();
});

it("keeps the waiting message for a single product after an edit was undone", async () => {
  const user = userEvent.setup();
  await loseSubmit(user);
  await editAndUndo(user);
  await exit(user);
  expect(
    await screen.findByText("Saved. This product is waiting for GRIDGO."),
  ).toBeVisible();
});

it.each([
  ["removed", "Product deleted. Open orders stay."],
  ["kept", "Draft saved in Products."],
])(
  "exits truthfully after a lost delete that left the draft %s",
  async (state, message) => {
    const user = userEvent.setup();
    const server = shelf();
    render(page());
    await user.click(await screen.findByText("Printed tags"));
    server.drop(state === "removed");
    await user.click(await screen.findByText("Delete draft"));
    await user.click(await screen.findByText("Delete it"));
    await screen.findByText(/Could not confirm that the draft was deleted/);
    server.unread(1);
    await exit(user);
    expect(
      await screen.findByText(/Could not check whether your last change/),
    ).toBeVisible();
    expect(screen.queryByText(message)).toBeNull();
    await exit(user);
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryAllByText("Printed tags")).toHaveLength(server.items.length);
  },
);

it("closes on exit when access ended after a lost submission", async () => {
  const user = userEvent.setup();
  await loseSubmit(user);
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) =>
    (init.method ?? "GET") === "GET"
      ? Response.json({ error: "not_found" }, { status: 404 })
      : base(url, init),
  );
  await exit(user);
  expect(await screen.findByText("Products unavailable")).toBeVisible();
  expect(screen.queryByText(/deleted|saved/)).toBeNull();
});

it("keeps the details when someone else removed the product after a lost submission", async () => {
  const user = userEvent.setup();
  const server = await loseSubmit(user);
  server.items.length = 0;
  await exit(user);
  expect(await screen.findByText(/no longer available/)).toBeVisible();
  expect(screen.getByText("Save as a new draft")).toBeEnabled();
  expect(screen.queryByText(/Product deleted/)).toBeNull();
});

it("deletes over its own lost save instead of blaming someone else", async () => {
  const user = userEvent.setup();
  const server = shelf();
  await typed(user);
  server.lose("PUT");
  await exit(user);
  await screen.findByText(/we’ll check what was saved/);
  await user.click(screen.getByText("Delete draft"));
  await user.click(await screen.findByText("Delete it"));
  expect(await screen.findByText("Product deleted. Open orders stay.")).toBeVisible();
  expect(server.items).toEqual([]);
  expect(posts()).toEqual([]);
});

it("does not delete a product whose lost submission went through", async () => {
  const user = userEvent.setup();
  const server = shelf();
  await previewing(user);
  server.lose("POST");
  await user.click(screen.getByText("Send for review"));
  await screen.findByText(/check whether it was sent/);
  await user.click(screen.getByText("Delete draft"));
  await user.click(await screen.findByText("Delete it"));
  expect(
    await screen.findByText(/submission went through, so this product/),
  ).toBeVisible();
  expect(screen.queryByText("Delete draft")).toBeNull();
  expect(screen.queryByText(/withdraws the pending review/)).toBeNull();
  expect(server.items).toMatchObject([{ version: 5, status: "pending" }]);
});

/** A live product whose hide or show replies can be lost. */
function sign() {
  const server = board({
    status: "approved",
    submitAction: null,
    approved: draft,
    approvedVersion: 4,
  });
  const base = request.getMockImplementation()!;
  let lose = 0;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (!url.endsWith("/visibility")) return base(url, init);
    const body = JSON.parse(String(init.body));
    if (server.items[0].version !== body.expectedVersion)
      return Response.json({ error: "product_stale" }, { status: 409 });
    const { version } = server.items[0];
    server.items[0] = { ...server.items[0], version: version + 1, paused: body.paused };
    if (lose && lose--) throw new TypeError("Failed to fetch");
    return Response.json({ item: server.items[0] });
  });
  return { ...server, drop: () => (lose = 1) };
}
const pause = async (user: ReturnType<typeof userEvent.setup>) => {
  render(page());
  await user.click(await screen.findByRole("switch"));
  await user.click(await screen.findByText("Hide product"));
};

it("recognises its own hide after a lost reply, at once or on retry", async () => {
  const user = userEvent.setup();
  let server = sign();
  server.drop();
  await pause(user);
  expect(await screen.findByText("Hidden. Your prices are saved.")).toBeVisible();
  cleanup();
  server = sign();
  server.drop();
  render(page());
  await screen.findByText("Printed tags");
  server.unread(1);
  await user.click(screen.getByRole("switch"));
  await user.click(await screen.findByText("Hide product"));
  expect(await screen.findByText(/Could not confirm the change/)).toBeVisible();
  expect(screen.queryByText(/^Hidden\. /)).toBeNull();
  await user.click(screen.getByText("Hide product"));
  expect(await screen.findByText("Hidden. Your prices are saved.")).toBeVisible();
  expect(server.items).toMatchObject([{ version: 5, paused: true }]);
});

it("still reports another device's change after a lost hide", async () => {
  const user = userEvent.setup();
  const server = sign();
  render(page());
  await screen.findByText("Printed tags");
  server.drop();
  server.unread(1);
  await user.click(screen.getByRole("switch"));
  await user.click(await screen.findByText("Hide product"));
  await screen.findByText(/Could not confirm the change/);
  server.items[0] = { ...server.items[0], version: 6 };
  await user.click(screen.getByText("Hide product"));
  expect(await screen.findByText(/Someone changed this product/)).toBeVisible();
});

/** A review queue that records decisions like the API and can lose a reply. */
function queue() {
  const base = request.getMockImplementation()!;
  let lost: { stored: boolean } | undefined;
  let unread: (() => Promise<Response>) | undefined;
  const state = { item: structuredClone(row), decisions: 0 };
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const { pathname, searchParams } = new URL(url);
    if (!pathname.startsWith("/ops/preview-products")) return base(url, init);
    if (init.method !== "POST") {
      if (unread) {
        const reply = unread;
        unread = undefined;
        return reply();
      }
      const wanted = searchParams.get("status");
      return Response.json({ items: state.item.status === wanted ? [state.item] : [] });
    }
    const drop = lost;
    lost = undefined;
    if (drop && !drop.stored) throw new TypeError("Failed to fetch");
    const body = JSON.parse(String(init.body));
    if (state.item.version !== body.expectedVersion)
      return Response.json({ error: "product_stale" }, { status: 409 });
    state.decisions++;
    state.item = {
      ...state.item,
      version: state.item.version + 1,
      status: body.status,
      reason: body.reason ?? null,
      draft: {
        ...state.item.draft,
        ...(body.subcategoryCode && { subcategoryCode: body.subcategoryCode }),
      },
    };
    if (drop) throw new TypeError("Failed to fetch");
    return Response.json({ item: state.item });
  });
  return Object.assign(state, {
    lose: (stored = true) => {
      lost = { stored };
    },
    unread: (reply: () => Promise<Response>) => {
      unread = reply;
    },
  });
}

it.each([
  ["Send back", "Sent back to the shop."],
  ["Approve product", "Product approved."],
])("confirms %s from the review list when its reply was lost", async (button, notice) => {
  const user = userEvent.setup();
  const server = queue();
  await reviewing(user);
  server.lose();
  await user.click(screen.getByText(button));
  expect(await screen.findByText(notice)).toBeVisible();
  expect(server.decisions).toBe(1);
});

it("never says a possibly delivered message was not sent, and confirms it on retry", async () => {
  const user = userEvent.setup();
  const server = queue();
  await reviewing(user);
  server.lose();
  server.unread(status(503));
  await user.click(screen.getByText("Send back"));
  expect(await screen.findByText(/Could not confirm your decision/)).toBeVisible();
  expect(screen.queryByText("Sent back to the shop.")).toBeNull();
  await user.click(screen.getByText("Reload queue"));
  expect(await screen.findByText(/may have reached the shop/)).toBeVisible();
  expect(screen.queryByText(/not been sent/)).toBeNull();
  await user.click(screen.getByText("Keep writing"));
  // The retry is refused as stale. A failed read must still claim nothing.
  server.unread(status(503));
  await user.click(screen.getByText("Send back"));
  await waitFor(() => expect(screen.getByText("Send back")).toBeEnabled());
  expect(screen.getByText(/Could not confirm your decision/)).toBeVisible();
  expect(screen.queryByText(/Someone changed/)).toBeNull();
  await user.click(screen.getByText("Send back"));
  expect(await screen.findByText("Sent back to the shop.")).toBeVisible();
  expect(server.decisions).toBe(1);
});

it("keeps a newer message when the earlier one was the one recorded", async () => {
  const user = userEvent.setup();
  const server = queue();
  await reviewing(user);
  server.lose();
  server.unread(status(503));
  await user.click(screen.getByText("Send back"));
  await screen.findByText(/Could not confirm your decision/);
  await user.type(screen.getByRole("textbox"), " and logo");
  await user.click(screen.getByText("Send back"));
  expect(
    await screen.findByText(/earlier message reached the shop\. Your latest choice/),
  ).toBeVisible();
  expect(screen.getByRole("textbox")).toHaveValue("Replace the cover and logo");
  expect(screen.getByText("Send back")).toBeDisabled();
  await user.click(screen.getByText("Reload queue"));
  expect(await screen.findByText(/latest message has not been sent/)).toBeVisible();
  expect(server.item.reason).toBe("Replace the cover");
});

it("sends again when the first decision never arrived, and closes on lost access", async () => {
  const user = userEvent.setup();
  const server = queue();
  await reviewing(user);
  server.lose(false);
  await user.click(screen.getByText("Send back"));
  await screen.findByText(/Could not confirm your decision/);
  await user.click(screen.getByText("Send back"));
  expect(await screen.findByText("Sent back to the shop.")).toBeVisible();
  expect(server.decisions).toBe(1);
  cleanup();
  server.item = structuredClone(product);
  await reviewing(user);
  server.lose();
  server.unread(status(403));
  await user.click(screen.getByText("Send back"));
  expect(await screen.findByText("Reviews unavailable")).toBeVisible();
});

it("holds Back while a decision is on its way, so its failure is seen", async () => {
  const user = userEvent.setup();
  queue();
  render(desk("ops_admin"));
  await user.click((await screen.findAllByText("Review"))[0]);
  await user.click(screen.getByText("Flyers"));
  fireEvent.load(screen.getByAltText("Product photo 1"));
  await user.click(screen.getByRole("checkbox"));
  const base = request.getMockImplementation()!;
  let answer = () => {};
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (init.method !== "POST") return base(url, init);
    await new Promise<void>((done) => (answer = done));
    return Response.json({ error: "service_not_live" }, { status: 409 });
  });
  await user.click(screen.getByText("Approve product"));
  act(() => history.back());
  await act(() => new Promise((done) => setTimeout(done, 100)));
  expect(navigationHeld("/ops/jobs")).toBe(true);
  await act(async () => answer());
  expect(
    await screen.findByText("This service must be live before approval."),
  ).toBeVisible();
  // Afterwards Back works again.
  act(() => history.back());
  expect((await screen.findAllByText("Review"))[0]).toBeVisible();
});

it("confirms hiding and pausing with the words that opened the question", async () => {
  row = { ...row, status: "approved", approved: draft, approvedVersion: 4 };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByRole("switch"));
  let dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Hide this product?")).toBeVisible();
  expect(dialog.getByText("Hide product")).toBeVisible();
  await user.click(dialog.getByText("Cancel"));
  await user.click(screen.getByText("Printed tags"));
  await user.click(await screen.findByText("Pause, out of stock"));
  dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getByText("Out of stock?")).toBeVisible();
  await user.click(dialog.getByText("Pause product"));
  expect(await screen.findByText("Hidden. Your prices are saved.")).toBeVisible();
  expect(writes).toMatchObject([{ body: { expectedVersion: 4, paused: true } }]);
});

it("calls a total exact only while it shows one", async () => {
  row = { ...row, status: "draft" };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  expect(await screen.findByText("Total ₱7.21")).toBeVisible();
  expect(screen.getByText(/exact total for your order/)).toBeVisible();
  const base = request.getMockImplementation()!;
  request.mockImplementation(async (url: string, init: RequestInit = {}) =>
    String(init.body).includes('"quantity":0')
      ? Response.json({ error: "invalid_product" }, { status: 400 })
      : base(url, init),
  );
  await user.clear(screen.getByLabelText("Quantity"));
  expect(screen.getByText("Checking…")).toBeVisible();
  expect(screen.queryByText(/exact total for your order/)).toBeNull();
  expect(await screen.findByText("Check your choices")).toBeVisible();
  expect(screen.queryByText(/exact total for your order/)).toBeNull();
  expect(screen.getByText("Prices for 1 are estimates.")).toBeVisible();
  await user.type(screen.getByLabelText("Quantity"), "3");
  expect(await screen.findByText("Total ₱20.35")).toBeVisible();
  expect(screen.getByText(/exact total for your order/)).toBeVisible();
});

it("does not call a failed price check or product open a failed change", async () => {
  row = { ...row, status: "draft" };
  const user = userEvent.setup();
  render(page());
  await screen.findByText("Printed tags");
  const base = request.getMockImplementation()!;
  let offline = true;
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    if (offline) throw new TypeError("Failed to fetch");
    return base(url, init);
  });
  await user.click(screen.getByText("Printed tags"));
  expect(await screen.findByText(/Could not open this product/)).toBeVisible();
  expect(screen.queryByText(/confirm the change|refresh/)).toBeNull();
  offline = false;
  await user.click(screen.getByText("Printed tags"));
  await screen.findByText("Total ₱7.21");
  offline = true;
  fireEvent.change(screen.getByLabelText("Your price 1"), { target: { value: "6" } });
  expect(await screen.findByText(/Could not check the price/)).toBeVisible();
  expect(screen.queryByText(/confirm the change|refresh/)).toBeNull();
  // A failed save still warns that it may have gone through.
  await user.click(screen.getByText("Save draft and exit"));
  expect(await screen.findByText(/Could not confirm the change/)).toBeVisible();
  offline = false;
  await user.click(screen.getByText("Reset preview and retry"));
  expect(await screen.findByText("Total ₱7.21")).toBeVisible();
  expect(screen.getByLabelText("Your price 1")).toHaveValue("6");
});

it("locks its switches while a save is running", async () => {
  row = { ...row, status: "draft" };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("Choices and extras"));
  await user.type(screen.getByLabelText("Choice 1"), "!");
  const offered = () => screen.getByRole("switch", { name: "Offer Blue!" });
  expect(offered()).not.toHaveAttribute("aria-disabled", "true");
  let release = () => {};
  hold = (path) =>
    path === "/me/preview-products/product"
      ? new Promise<void>((done) => (release = done))
      : Promise.resolve();
  await user.click(screen.getByText("Save draft and exit"));
  expect(offered()).toHaveAttribute("aria-disabled", "true");
  expect(offered()).toHaveAttribute("tabindex", "-1");
  fireEvent.click(offered());
  fireEvent.keyDown(offered(), { key: " " });
  fireEvent.keyUp(offered(), { key: " " });
  expect(offered()).toBeChecked();
  await act(async () => release());
  expect(await screen.findByText("Draft saved in Products.")).toBeVisible();
  expect(row.draft.groups[0].options[0]).toMatchObject({ name: "Blue!", active: true });
});

it("discards once after a long Back jump, also to the page before the editor", async () => {
  row = { ...row, status: "needs_revision", reason: "Fix it" };
  const user = userEvent.setup();
  const jump = async (delta: number) => {
    await act(async () => {
      history.go(delta);
      await new Promise((resolve) => setTimeout(resolve, 60));
    });
  };
  // Board, details, prices, photos, ready time.
  for (const [delta, landed] of [
    [-4, "Add a product"],
    [-3, "Fix and send again"],
  ] as const) {
    render(page());
    await user.click(await screen.findByText("Printed tags"));
    await user.click(await screen.findByText("Prices and options"));
    await user.type(await screen.findByLabelText("Product name"), " 2");
    await user.click(screen.getByText("Photos"));
    await user.click(screen.getByText("Ready time"));
    await jump(delta);
    await user.click(await screen.findByText("Keep editing"));
    expect(screen.getByText("Files accepted")).toBeVisible();
    await jump(delta);
    await user.click(await screen.findByText("Discard changes"));
    expect(await screen.findByText(landed)).toBeVisible();
    expect(screen.queryByText("Discard changes?")).toBeNull();
    cleanup();
    history.replaceState({}, "", "/supplier/products");
  }
  expect(nonQuotes()).toEqual([]);
});

it("does not call a product live while its service is not, and follows it on tab return", async () => {
  row = { ...row, status: "approved", approved: draft, approvedVersion: 4 };
  const base = request.getMockImplementation()!;
  let state = "suspended";
  request.mockImplementation(async (url: string, init: RequestInit = {}) => {
    const response: Response = await base(url, init);
    if (!url.endsWith("/options")) return response;
    const options = await response.json();
    options.services[0].state = state;
    return Response.json(options);
  });
  render(page());
  const card = within(
    (await screen.findByText("Printed tags")).closest<HTMLElement>("article")!,
  );
  expect(card.getByText("Service not live")).toBeVisible();
  expect(card.getByText(/until its shop service is live/)).toBeVisible();
  expect(card.queryByText("Live")).toBeNull();
  expect(card.getByRole("switch", { name: "Hide Printed tags" })).toBeChecked();
  expect(screen.getByRole("button", { name: "Live 0" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Service not live 1" })).toBeVisible();
  state = "live";
  fireEvent(document, new Event("visibilitychange"));
  expect(await card.findByText("Live")).toBeVisible();
  expect(screen.queryByText(/Service not live/)).toBeNull();
  expect(writes).toEqual([]);
});

describe("a pick in Add a product", () => {
  const drinkware: ProductType = {
    ...shirts,
    code: "drinkware",
    name: "Drinkware",
    starter: { ...shirts.starter!, name: "Mugs" },
  };
  const tile = (name: string) => screen.getByRole("button", { name });
  beforeEach(() => {
    row = {
      ...row,
      status: "draft",
      draft: { ...draft, custom: false, subcategoryCode: "flyers" },
    };
    additionalTypes = [shirts, drinkware];
  });
  async function choose(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByText("Add a product"));
    await user.click(tile("Shirts"));
    await user.click(tile("Mugs"));
  }
  const settle = () => act(() => new Promise<void>((done) => setTimeout(done, 60)));

  it("survives opening an Added product, and starts empty the next time", async () => {
    const user = userEvent.setup();
    render(page());
    await choose(user);
    await user.click(tile("Flyers Added"));
    await screen.findByText("Continue draft");
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByText("Set prices for 2 products")).toBeEnabled();
    expect(tile("Shirts")).toHaveAttribute("aria-pressed", "true");
    expect(writes).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(await screen.findByText("Add a product"));
    expect(screen.getByText("Set prices")).toBeDisabled();
  });

  it("survives service setup, using only what is still offered", async () => {
    const user = userEvent.setup();
    let view = render(page());
    await choose(user);
    await user.type(screen.getByRole("searchbox"), "Key rings");
    await user.click(tile("Something else"));
    await user.clear(screen.getByRole("searchbox"));
    fireEvent.click(screen.getByRole("link", { name: /Tote/ }));
    view.unmount();
    additionalTypes = [shirts, { ...drinkware, usable: false, supplierServiceIds: [] }];
    view = render(page());
    expect(await screen.findByText("Set prices for 2 products")).toBeEnabled();
    expect(screen.getByText("Shirts, Key rings")).toBeVisible();
    expect(writes).toEqual([]);
    view.unmount();
    // The same shop opened by someone else never sees it.
    render(
      <DesignPreview.Provider value="supplier">
        <ShopAccessProvider shop={owner} accountId="someone-else">
          <ProductsPage />
        </ShopAccessProvider>
      </DesignPreview.Provider>,
    );
    expect(await screen.findByText("Set prices")).toBeDisabled();
  });

  it("is not brought back once its drafts may exist", async () => {
    const user = userEvent.setup();
    const view = render(page());
    await choose(user);
    const base = request.getMockImplementation()!;
    let lose = true;
    request.mockImplementation(async (url: string, init: RequestInit = {}) => {
      if (lose && init.method === "POST") throw new TypeError("Failed to fetch");
      return base(url, init);
    });
    await user.click(screen.getByText("Set prices for 2 products"));
    await screen.findByText(/Could not confirm Shirts/);
    fireEvent.click(screen.getByRole("link", { name: /Tote/ }));
    view.unmount();
    lose = false;
    render(page());
    expect(await screen.findByText("Set prices")).toBeDisabled();
    await settle();
    expect(writes).toEqual([]);
  });
});

it("suggests products for a misspelled search without picking any", async () => {
  additionalTypes = [shirts];
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Add a product"));
  const search = screen.getByRole("searchbox");
  await user.type(search, "shrits");
  expect(screen.getByText("Did you mean one of these?")).toBeVisible();
  expect(screen.getByRole("button", { name: "Shirts" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(screen.queryByText("Flyers")).toBeNull();
  expect(screen.getByRole("button", { name: "Something else" })).toBeVisible();
  expect(screen.getByText("Set prices")).toBeDisabled();
  // An example word counts, and paper stays a link.
  await user.clear(search);
  await user.type(search, "handuots");
  expect(screen.getByText("Flyers")).toBeVisible();
  await user.clear(search);
  await user.type(search, "documnets");
  expect(screen.getByRole("link", { name: /Documents/ })).toBeVisible();
  // A real match needs no suggestion, and an unrelated word gets none.
  for (const [text, hint] of [
    ["shirts", false],
    ["zzzzzz", true],
  ] as const) {
    await user.clear(search);
    await user.type(search, text);
    expect(screen.queryByText("Did you mean one of these?")).toBeNull();
    expect(!!screen.queryByText(/No match here/)).toBe(hint);
  }
  expect(writes).toEqual([]);
});

it("suggests sizes and materials for the type, and saves only what the shop priced", async () => {
  row = {
    ...row,
    status: "draft",
    draft: { ...draft, custom: false, subcategoryCode: "flyers" },
  };
  const user = userEvent.setup();
  render(page());
  await user.click(await screen.findByText("Printed tags"));
  await user.click(await screen.findByText("How do you charge?"));
  await user.click(screen.getByText("Size and material"));
  for (const label of ["A5 Matte", "A5 Gloss", "A4 Matte", "A4 Gloss"])
    expect(screen.getByLabelText(label)).toHaveValue("");
  await user.click(screen.getByText("+ Material"));
  const hints = within(screen.getByRole("group", { name: "Suggested materials" }));
  expect(hints.queryByText("Matte")).toBeNull();
  expect(screen.getByText("Save")).toBeDisabled();
  await user.click(hints.getByText("Photo paper"));
  expect(screen.getByLabelText("Your own material")).toHaveValue("Photo paper");
  // Nothing joins the table until Save.
  expect(screen.queryByLabelText("A5 Photo paper")).toBeNull();
  await user.click(screen.getByText("Save"));
  const cell = await screen.findByLabelText("A5 Photo paper");
  expect(cell).toHaveValue("");
  fireEvent.change(cell, { target: { value: "12" } });
  await user.click(screen.getByText("Save draft and exit"));
  await user.click(await screen.findByText("Save without them"));
  await screen.findByText("Draft saved in Products.");
  expect(row.draft.pricing).toMatchObject({
    mode: "table",
    cells: [{ size: "A5", material: "Photo paper", priceMinor: 1200 }],
  });
  expect(row.draft.pricing?.cells).toHaveLength(1);
});
