// Run from the portal root. Requires Playwright (or PLAYWRIGHT_PATH pointing to
// its package) and Chromium. Everything, including the document, is intercepted.
// Baselines mount the unchanged, non-preview catalogue and review pages.
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_PATH || "playwright",
);
const out = process.env.PRODUCT_SCREENSHOTS || "out/products";
await mkdir(out, { recursive: true });
const mocks = {
  "next/navigation":
    "const params=new URLSearchParams(), router={}; export const useRouter=()=>router,usePathname=()=>location.pathname,useSearchParams=()=>params,notFound=()=>null;",
  "next/link":
    "export default function Link({children,href,...props}){return <a href={href} {...props}>{children}</a>}",
  "@clerk/nextjs": "export const useUser=()=>({}),useClerk=()=>({}),useAuth=()=>({});",
  "@/lib/auth/AuthProvider":
    'const account={user:{name:"Account",verificationStatus:"approved"},memberships:[]};export const useAuth=()=>account;',
};
const entry = `
import {createRoot} from "react-dom/client";
import {DesignPreview} from "@/lib/auth/design-preview";
import {ShopAccessProvider} from "@/lib/auth/shop-access";
import {AppShell} from "@/components/shell/AppShell";
import {TooltipProvider} from "@/components/ui/tooltip";
import {Toaster} from "@/components/ui/toast";
import Products from "@/app/supplier/products/page";
import Paper from "@/app/supplier/paper-prices/page";
import Old from "@/app/supplier/catalogue/page";
import Staff from "@/app/ops/product-reviews/page";
import Admin from "@/app/admin/product-reviews/page";
import OldStaff from "@/app/ops/listing-reviews/page";
import OldAdmin from "@/app/admin/listing-reviews/page";
const pages={products:Products,catalogue:Old,"paper-prices":Paper};
const [,tree,slug]=location.pathname.split('/');
const role={supplier:"supplier",ops:"ops_admin",admin:"super_admin"}[tree];
const before=['catalogue','listing-reviews'].includes(slug);
const Page=pages[slug]||(tree==='ops'?(before?OldStaff:Staff):(before?OldAdmin:Admin));
createRoot(document.querySelector('#root')).render(<Toaster><TooltipProvider>
 <ShopAccessProvider accountId="owner" shop={tree==='supplier'?{id:"shop",name:"Sample workshop",role:"owner",status:"active"}:null}>
 <DesignPreview.Provider value={before?null:role}><AppShell role={role}><Page/></AppShell></DesignPreview.Provider>
 </ShopAccessProvider></TooltipProvider></Toaster>);`;
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: "tsx" },
  jsx: "automatic",
  bundle: true,
  write: false,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_API_URL": '"https://fixture.test"',
  },
  plugins: [
    {
      name: "fixtures",
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) =>
          mocks[path] ? { path, namespace: "fixture" } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: mocks[path],
          loader: "tsx",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
});
const from = resolve("src/app/globals.css");
const { css } = await postcss([tailwind()]).process(await readFile(from, "utf8"), {
  from,
});
const types = {
  flyers: "Flyers",
  business_cards: "Business cards",
  mugs: "Mugs",
  custom_apparel: "Shirts",
  tarpaulins_outdoor_banners: "Tarpaulins",
  posters: "Posters",
  stickers_packaging_labels: "Stickers",
  signs: "Signs",
  booth: "Booth panels",
  brochures: "Brochures",
  books: "Books",
  bags: "Tote bags",
  lanyards: "Lanyards",
  certificates: "Certificates",
  trophies: "Trophies",
  medals: "Medals",
  boxes: "Boxes",
};
const subcategories = Object.entries(types).map(([code, name]) => ({
  code,
  name,
  categoryCode: ["mugs", "custom_apparel", "bags"].includes(code) ? "merch" : "marketing",
  active: true,
}));
const categories = [
  { code: "marketing", name: "Marketing", active: true },
  { code: "merch", name: "Merchandise", active: true },
];
const taxonomy = { categories, subcategories, materials: [], finishes: [] };
const services = categories.map((c) => ({
  id: c.code,
  supplierId: "shop",
  usable: true,
  categoryCode: c.code,
  state: "live",
  dayMinutes: 120,
  productionDayMinutes: 120,
  turnaroundDays: 2,
  formatCodes: ["pdf"],
}));
const formats = ["PDF", "JPG", "PNG", "SVG", "PSD", "AI", "DOCX", "Design link"].map(
  (displayName) => ({
    displayName,
    code: displayName.toLowerCase(),
    inputKind: displayName.includes("link") ? "url" : "file",
    uploadable: true,
  }),
);
const items = ["mug", "cards", "flyers", "booth", "sign", "labels", "poster"].map(
  (pic, i) => {
    const code = [
      "mugs",
      "business_cards",
      "flyers",
      "booth",
      "signs",
      "stickers_packaging_labels",
      "posters",
    ][i];
    const categoryCode = subcategories.find((t) => t.code === code).categoryCode;
    const draft = {
      name: types[code],
      description: "Full colour, printed on both sides",
      custom: i === 4,
      categoryCode,
      supplierServiceId: categoryCode,
      subcategoryCode: i === 4 ? undefined : code,
      pricing:
        i === 3
          ? { mode: "ask" }
          : i === 6
            ? {
                mode: "table",
                cells: [
                  { id: "one", size: "A4", material: "Matte", priceMinor: 4500 },
                  { id: "two", size: "A4", material: "Gloss", priceMinor: 5500 },
                  { id: "three", size: "A3", material: "Matte", priceMinor: 6800 },
                ],
              }
            : {
                mode: "each",
                tiers: [
                  { minQty: 1, priceMinor: [12000, 800, 400, 0, 8500, 1500][i] },
                  { minQty: 50, priceMinor: [10000, 700, 300, 0, 8000, 1400][i] },
                ],
              },
      groups: [
        {
          kind: "spec",
          name: "Finish",
          options: [
            { id: "a", name: "Plain", active: true, extraMinor: 0 },
            { id: "b", name: "Laminated", active: true, extraMinor: 500 },
          ],
        },
      ],
      photoFileIds: [pic],
      formatCodes: ["pdf", "png"],
      productionTime: { mode: "days", minDays: 1, maxDays: 1 },
      prep: "Send your design at full size.",
    };
    const status = [
      "needs_revision",
      "approved",
      "approved",
      "approved",
      "pending",
      "approved",
      "draft",
    ][i];
    const url = "/illustrations/products/" + pic + ".svg";
    return {
      paperDestination: null,
      submitAction: status === "draft" || status === "needs_revision" ? "review" : null,
      priceComparison: { approved: null, draft: null },
      id: pic,
      supplierId: "shop",
      version: 1,
      draft,
      photos: [{ fileId: pic, downloadUrl: url, thumbUrl: url }],
      status,
      approved: status === "approved" ? draft : null,
      paused: i === 5,
      reason: i === 0 ? "Remove the shop name from the cover photo." : null,
    };
  },
);
const measured = {
  ...items.at(-1),
  draft: {
    ...items.at(-1).draft,
    name: "Poster strips",
    pricing: { mode: "length", unit: "metre", minLengthMilli: 1, priceMinor: 100 },
    groups: [
      {
        kind: "spec",
        name: "Finish",
        options: [{ id: "a", name: "Matte", active: true, extraMinor: 0 }],
      },
    ],
  },
};
const paid = {
  ...measured,
  draft: {
    ...measured.draft,
    name: "Matte posters",
    pricing: { mode: "each", tiers: [{ minQty: 1, priceMinor: 4500 }] },
    groups: [
      {
        kind: "spec",
        name: "Finish",
        options: [{ id: "a", name: "Matte", active: true, extraMinor: 500 }],
      },
    ],
  },
};
function response(path, body) {
  if (path.startsWith("/files/"))
    return { url: "/illustrations/products/" + path.split("/")[2] + ".svg" };
  if (path === "/me/paper-prices")
    return {
      paperPrices: {
        shopId: "shop",
        version: "sample",
        canEdit: true,
        services: { documents: true, plans: true, scanCopy: true },
        printerWidthInches: 36,
        needsPrinterWidth: false,
        twoSided: true,
        trueScale: true,
        sizes: {
          documents: { a4: true, short: true, long: false, a3: true },
          plans: {
            a2: true,
            a1: true,
            "20x30": true,
            "24x36": true,
            "30x40": true,
            a0: true,
            "36x42": true,
          },
        },
        listings: ["documents", "plans"].map((productType, i) => ({
          itemId: "item" + i,
          supplierServiceId: "line",
          name: i ? "Plotting" : "Office",
          productType,
          reviewStatus: "approved",
          editable: true,
          table: !!i,
          expressPricing: i
            ? { plans: { whiteprint: { a0: { colour: 12000 } } } }
            : { a4: { bw: 500, light: 750, full: 1000 } },
          approvedExpressPricing: null,
        })),
        minimumScanFeeMinor: 500,
        scanners: [
          {
            supplierServiceId: "line",
            enabled: true,
            maxScanWidthMm: 914,
            scanFeesMinor: { a4: 500, a0: 4500 },
          },
        ],
      },
    };
  if (path === "/taxonomy") return { taxonomy };
  if (path === "/accepted-file-formats") return { formats };
  if (path === "/me/preview-products/options")
    return {
      categories: categories.map((c) => ({ ...c, supplierServiceIds: [c.code] })),
      services,
      productTypes: [
        ...subcategories.map((t) => ({
          ...t,
          examples: t.code === "custom_apparel" ? ["Jerseys"] : [],
          supplierServiceIds: [t.categoryCode],
          usable: true,
          paperDestination: null,
        })),
        ...[
          ["document_printing", "Documents", "documents"],
          ["blueprint_cad_plotting", "Plans", "plans"],
          ["scan_copy", "Scan and copy", "scanCopy"],
        ].map(([code, name, paperDestination]) => ({
          code,
          name,
          paperDestination,
          examples: ["Paper"],
          usable: false,
          supplierServiceIds: [],
        })),
      ],
    };
  if (path === "/me/product-types") return { productTypes: subcategories };
  if (path === "/me/supplier-services") return { services };
  if (path === "/me/preview-products") return { items };
  if (path === "/ops/preview-products")
    return { items: items.filter((x) => x.status === "pending") };
  if (
    path === "/me/preview-products/preview" ||
    path === "/me/preview-products/price-preview"
  ) {
    const { draft, selection } = body;
    const pricing = {
      ...draft.pricing,
      cells: draft.pricing.cells?.map((c) => ({
        ...c,
        clientPriceMinor: c.priceMinor * 1.2,
      })),
      tiers: draft.pricing.tiers?.map((t) => ({
        ...t,
        clientPriceMinor: t.priceMinor * 1.2,
      })),
    };
    const priceMinor =
      selection &&
      selection.quantity *
        ((pricing.cells?.find((c) => c.id === selection.cellId)?.priceMinor ??
          pricing.tiers?.[0].priceMinor ??
          0) +
          (selection.optionIds.includes("b") ? 500 : 0));
    return {
      item: {
        ...draft,
        pricing,
        photos: items.find((r) => r.id === draft.photoFileIds?.[0])?.photos,
        groups: draft.groups.map((g) => ({
          ...g,
          options: g.options.map((o) => ({ ...o, clientExtraMinor: o.extraMinor * 1.2 })),
        })),
        clientFromPriceMinor: Math.min(
          ...(pricing.cells ?? pricing.tiers).map((r) => r.clientPriceMinor),
        ),
      },
      quote: selection && {
        priceMinor,
        clientItemSubtotalMinor: priceMinor * 1.2,
        productionTime: draft.productionTime,
      },
    };
  }
  if (path === "/me/preview-products/poster" && body?.draft) {
    const old = items.at(-1);
    const rates = (draft) => ({
      mode: "table",
      rates: draft.pricing.cells.map((c) => ({
        cellId: c.id,
        label: c.size + " · " + c.material,
        priceMinor: c.priceMinor,
      })),
      rushFeeMinor: null,
    });
    return {
      item: {
        ...old,
        version: 2,
        approved: old.draft,
        draft: body.draft,
        priceComparison: { approved: rates(old.draft), draft: rates(body.draft) },
        submitAction:
          body.draft.pricing.cells[0].priceMinor === 4500 ? "immediate" : "review",
      },
    };
  }
  if (path === "/me/preview-products/poster/submit")
    return { item: { ...items.at(-1), status: "pending", submitAction: null } };
  if (path.startsWith("/me/preview-products/"))
    return { item: items.find((r) => path.endsWith("/" + r.id)) };
  if (path === "/me/catalog-items" || path === "/ops/catalog-reviews") {
    const list = items.slice(0, 5).map((r) => ({
      ...r,
      ...r.draft,
      subcategoryCode: r.draft.subcategoryCode || "signs",
      basePriceMinor: r.draft.pricing.tiers?.[0].priceMinor ?? 2000,
      active: true,
      pricingUnit: "per_unit",
      reviewStatus: r.status,
      hasApprovedVersion: !!r.approved,
      reviewReason: r.reason,
      optionGroups: [
        {
          id: "size",
          name: "Size",
          kind: "spec",
          required: true,
          options: [{ id: "opt", label: "A4", priceModifierMinor: 0 }],
        },
      ],
    }));
    return {
      items: path.startsWith("/ops") ? list.filter((r) => r.status === "pending") : list,
      total: list.length,
    };
  }
  return {
    items: [],
    users: [],
    requests: [],
    templates: [],
    notifications: [],
    total: 0,
  };
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const width of [390, 1440])
    for (const theme of ["light", "dark"]) {
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 960 },
        colorScheme: theme,
      });
      page.setDefaultTimeout(12000);
      let sampleRow;
      let removed = false;
      page.on("pageerror", (e) => console.error(e.message, e.stack?.slice(0, 400)));
      await page.route("**/*", async (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname;
        if (request.resourceType() === "document")
          return route.fulfill({
            contentType: "text/html; charset=utf-8",
            body:
              '<!doctype html><html class="' +
              theme +
              '"><head><style>' +
              css +
              '</style></head><body class="font-sans antialiased"><div id="root"></div><script src="/app.js"></script></body></html>',
          });
        if (path === "/app.js")
          return route.fulfill({
            contentType: "application/javascript; charset=utf-8",
            body: Buffer.from(bundle.outputFiles[0].contents),
          });
        if (/^\/(fonts|illustrations)\/[a-zA-Z0-9/_.-]+$/.test(path))
          return route.fulfill({ path: "public" + path });
        if (path === "/me/preview-products" && (removed || sampleRow))
          return route.fulfill({ json: { items: removed ? [] : [sampleRow] } });
        if (sampleRow && path === "/me/preview-products/poster")
          return route.fulfill({ json: { item: sampleRow } });
        if (sampleRow && path.endsWith("preview")) {
          const { draft, selection } = request.postDataJSON();
          if (selection?.lengthMilli === 1)
            return route.fulfill({
              status: 400,
              json: { error: "invalid_product", details: { field: "priceMinor" } },
            });
          const length = draft.pricing.mode === "length";
          const clientFromPriceMinor = length ? 120 : 6000;
          return route.fulfill({
            json: {
              item: {
                ...draft,
                photos: sampleRow.photos,
                clientFromPriceMinor,
                pricing: length
                  ? { ...draft.pricing, clientPriceMinor: 120 }
                  : { mode: "each", tiers: [{ minQty: 1, clientPriceMinor: 6000 }] },
                groups: [
                  {
                    kind: "spec",
                    name: "Finish",
                    options: [{ id: "a", name: "Matte", clientExtraMinor: 0 }],
                  },
                ],
              },
              quote: selection && {
                priceMinor: length ? 100 : 5000,
                clientItemSubtotalMinor: clientFromPriceMinor,
                productionTime: draft.productionTime,
              },
            },
          });
        }
        return route.fulfill({ json: response(path, request.postDataJSON()) });
      });
      const visit = async (path) => {
        await page.goto("https://fixture.test/" + path);
        await page.locator("#main-content").waitFor();
      };
      const snap = async (title) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(350);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        if (overflow > 1) throw Error(title + " overflows by " + overflow);
        await page.screenshot({
          path: out + "/" + width + "-" + theme + "-" + title + ".png",
          animations: "disabled",
        });
      };
      const click = async (name) =>
        page
          .getByRole("button", { name, exact: true })
          .filter({ visible: true })
          .first()
          .click();
      await visit("supplier/catalogue");
      await snap("before-listings");
      await visit("supplier/products");
      await page.getByText("Add a product", { exact: true }).waitFor();
      await snap("after-products");
      await click("Add a product");
      await snap("picker");
      await page.getByRole("searchbox", { name: "Search products" }).fill("Paper");
      await snap("paper-links");
      for (const [section, title] of [
        ["documents", "Documents"],
        ["plans", "Plans"],
        ["scanCopy", "Scan and copy"],
      ]) {
        await page.getByRole("link", { name: title + " Sizes and prices" }).click();
        await page.getByRole("heading", { name: title, level: 2, exact: true }).waitFor();
        await snap("paper-" + section);
        await page.goBack();
        await page.getByRole("searchbox", { name: "Search products" }).fill("Paper");
      }
      await page.goBack();
      await page.getByText("Add a product", { exact: true }).waitFor();
      await page.goForward();
      await page.getByRole("searchbox", { name: "Search products" }).waitFor();
      await click("Back");
      await page.getByRole("button", { name: /Posters.*Draft/ }).click();
      await page.getByText("Options and prices", { exact: true }).waitFor();
      await snap("prices");
      await page
        .getByLabel("A4 Matte", { exact: true })
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await snap("matrix");
      await page.getByRole("button", { name: /Choices and extras/ }).click();
      await snap("choices");
      await page.goBack();
      await page.getByText("Try an order").waitFor();
      await page.getByLabel("Product name").fill("Unsaved edit");
      await page.goBack();
      await click("Keep editing");
      if ((await page.getByLabel("Product name").inputValue()) !== "Unsaved edit")
        throw Error("Draft lost");
      await page.getByLabel("Product name").fill("Posters");
      await page.getByText("Try an order").waitFor();
      await page.getByLabel("Quantity", { exact: true }).fill("3");
      await page.getByText("Total ₱162.00").waitFor();
      await page
        .getByText("Try an order")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await snap("sample");
      await page.getByRole("button", { name: /Choices and extras/ }).click();
      await click("Done");
      await click("Photos");
      await snap("photos");
      await click("Ready time");
      await snap("timing");
      await click("Preview");
      await page.getByText("Total ₱162.00").waitFor();
      await snap("client");
      await page
        .getByText("Total ₱162.00")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await snap("total");
      await click("Laminated +₱6.00");
      await page.getByText("Total ₱180.00").waitFor();
      await page.goBack();
      await page.getByText("Ready time and files", { exact: true }).waitFor();
      await click("Prices");
      await page.getByLabel("Product name").fill("Studio posters");
      await click("Ready time");
      await click("Save draft and preview");
      await page.getByText("Your changes apply right away.").waitFor();
      await snap("immediate");
      await click("Prices");
      await page.getByLabel("A4 Matte", { exact: true }).fill("60");
      await click("Ready time");
      await click("Save draft and preview");
      await page.getByText("What changed").waitFor();
      await snap("comparison");
      await click("Send for review");
      await page.getByText("Sent to GRIDGO", { exact: true }).waitFor();
      await page.goBack();
      await page.getByText("Add a product", { exact: true }).waitFor();
      const refresh = () =>
        page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await visit("supplier/products");
      await click("Add a product");
      await page.getByRole("button", { name: /Posters.*Added/ }).click();
      await page.getByText("Copy product").waitFor();
      await snap("added");
      await page.goBack();
      await page.getByRole("searchbox", { name: "Search products" }).waitFor();
      await page.goBack();
      await page.getByRole("button", { name: /Posters.*Draft/ }).click();
      await page.getByText("Try an order").waitFor();
      await page.goBack();
      await page.getByText("Add a product", { exact: true }).waitFor();
      removed = true;
      await refresh();
      await page.getByText("What do you make?", { exact: true }).waitFor();
      await page.goForward();
      await page.getByText("Product no longer available").waitFor();
      await snap("missing");
      await click("Back to products");
      await page.getByText("Add a product", { exact: true }).waitFor();
      removed = false;
      sampleRow = measured;
      await visit("supplier/products");
      await page.getByRole("button", { name: /Poster strips.*Draft/ }).click();
      await click("Preview");
      await page.getByText("Try a larger measurement or quantity.").waitFor();
      await snap("measurement");
      await page.getByLabel("Length in metres").fill("1");
      await page.getByText("Total ₱1.20").waitFor();
      await page
        .getByText("Total ₱1.20")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await snap("corrected");
      await click("Ready time");
      await page.getByRole("switch", { name: "Offer rush" }).click();
      const rush = page.locator("section").filter({ hasText: "Offer rush" }).last();
      await rush.getByText("1 hour", { exact: true }).waitFor();
      if (await rush.getByText("2 hours", { exact: true }).count())
        throw Error("Rush as long as a working day");
      await rush.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await snap("rush");
      sampleRow = paid;
      await visit("supplier/products");
      await page.getByRole("button", { name: /Matte posters.*Draft/ }).click();
      await click("Preview");
      await page.getByText("Total ₱60.00").waitFor();
      await page
        .getByText("Finish · Matte")
        .evaluate((el) => el.scrollIntoView({ block: "center" }));
      await snap("required");
      sampleRow = undefined;
      for (const tree of ["ops", "admin"]) {
        await visit(tree + "/listing-reviews");
        await snap("before-" + tree);
        await visit(tree + "/product-reviews");
        await page
          .getByText("Review", { exact: true })
          .filter({ visible: true })
          .first()
          .waitFor();
        await snap("queue-" + tree);
        await click("Review");
        await snap("after-" + tree);
        await page.getByRole("button", { name: "Flyers", exact: true }).click();
        await page.getByRole("checkbox").check();
        if (!(await page.getByRole("button", { name: "Approve product" }).isEnabled()))
          throw Error("Review blocked");
        const reason = page.getByLabel("What should the shop change?");
        await reason.fill("Please replace the cover photo.");
        const refreshed = page.waitForResponse(
          (r) =>
            r.url().endsWith("/ops/preview-products?status=pending") ||
            new URL(r.url()).pathname === "/ops/preview-products",
        );
        await refresh();
        await refreshed;
        await page.getByRole("button", { name: "Send back" }).waitFor();
        await reason.evaluate((el) => el.scrollIntoView({ block: "center" }));
        await snap("mapped-" + tree);
        if (
          (await reason.inputValue()) !== "Please replace the cover photo." ||
          (await page
            .getByRole("button", { name: "Flyers", exact: true })
            .getAttribute("aria-pressed")) !== "true"
        )
          throw Error("Review work lost");
        await page.goBack();
        await page
          .getByText("Review", { exact: true })
          .filter({ visible: true })
          .first()
          .waitFor();
      }
      console.log(width, theme, "passed");
      await page.close();
    }
} finally {
  await browser.close();
}
