// Run from the portal root. Requires Playwright (or PLAYWRIGHT_PATH pointing to
// its package) and Chromium. Everything, including the document, is intercepted.
// --before loads the original editor from the integrated web baseline.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const before = process.argv.includes("--before");
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_PATH || "playwright",
);
const out = "out/r12";
await mkdir(out, { recursive: true });
const mocks = {
  "next/navigation":
    "const params=new URLSearchParams(location.search), router={}; export const useParams=()=>({id:location.pathname.split('/').at(-1)}),useRouter=()=>router,usePathname=()=>location.pathname,useSearchParams=()=>params,notFound=()=>null;",
  "next/link":
    "export default function Link({children,href,...props}){return <a href={href} {...props}>{children}</a>}",
  "@clerk/nextjs": "export const useUser=()=>({}),useClerk=()=>({}),useAuth=()=>({});",
  "@/lib/auth/AuthProvider":
    'const account={user:{id:"account",name:"Account",verificationStatus:"approved"},memberships:[]};export const useAuth=()=>account;',
};
const entry = `
import {createRoot} from "react-dom/client";
import {DesignPreview} from "@/lib/auth/design-preview";
import {ShopAccessProvider} from "@/lib/auth/shop-access";
import {AppShell} from "@/components/shell/AppShell";
import {TooltipProvider} from "@/components/ui/tooltip";
import {Toaster} from "@/components/ui/toast";
import Page from "@/app/supplier/paper-prices/page";
const role="supplier";
const shop={id:"one",name:"Shop",role:"owner",status:"active"};
createRoot(document.querySelector("#root")).render(<Toaster><TooltipProvider>
 <ShopAccessProvider accountId="account" shop={shop}>
 <DesignPreview.Provider value={role}><AppShell role={role}><Page/></AppShell></DesignPreview.Provider>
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
        if (before)
          b.onLoad(
            { filter: /src\/(components\/paper-prices\/.*\.tsx|lib\/paper-prices\.ts)$/ },
            ({ path }) => ({
              contents: execFileSync(
                "git",
                [
                  "show",
                  "00a88516b846334ff562b1a05bd622def9ba4729:" +
                    relative(process.cwd(), path),
                ],
                { encoding: "utf8" },
              ),
              loader: "tsx",
            }),
          );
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

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const width of [390, 1440])
    for (const theme of ["light", "dark"]) {
      const prices = { a4: { bw: 400, light: 700, full: 900 } };
      const listing = {
        itemId: "doc",
        name: "Documents",
        productType: "documents",
        supplierServiceId: "one",
        reviewStatus: "approved",
        table: false,
        editable: true,
        expressPricing: prices,
        approvedExpressPricing: prices,
      };
      const paperPrices = {
        shopId: "one",
        version: "old",
        canEdit: true,
        twoSided: true,
        trueScale: true,
        printerWidthInches: 36,
        needsPrinterWidth: false,
        services: { documents: true, plans: true, scanCopy: true },
        sizes: {
          documents: { a4: true, short: true, long: true, a3: true },
          plans: { a1: true, a0: true },
        },
        scanners: [
          { supplierServiceId: "one", enabled: true, maxScanWidthMm: 210, scanFeesMinor: { a4: 700 } },
        ],
        minimumScanFeeMinor: 500,
        listings: [
          { ...listing, conversionPrices: { long: { bw: 300, light: 500, full: 500 } } },
          {
            ...listing,
            itemId: "other",
            name: "Special stock",
            readOnlySizes: { long: "legacy_option_price_conflict" },
          },
        ],
      };
      const writes = [];
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 960 },
        colorScheme: theme,
      });
      page.setDefaultTimeout(12000);
      page.on("pageerror", (e) => {
        console.error(e.message, e.stack?.slice(0, 400));
        process.exitCode = 1;
      });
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

        if (path === "/me/paper-prices") {
          if (request.method() === "PATCH") {
            writes.push(request.postDataJSON());
            return route.fulfill({
              json: { paperPrices: { ...paperPrices, version: "new" } },
            });
          }
          return route.fulfill({ json: { paperPrices } });
        }
        if (request.method() !== "GET") throw Error("Unexpected write");
        return route.fulfill({
          json: {
            users: [],
            orders: [],
            notifications: [],
            total: 0,
            unreadCount: 0,
            items: [],
            nextOffset: null,
          },
        });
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
          path:
            out +
            "/" +
            width +
            "-" +
            theme +
            (before ? "-before-" : "-after-") +
            title +
            ".png",
          animations: "disabled",
        });
      };
      const click = async (name) =>
        page
          .getByRole("button", { name, exact: true })
          .filter({ visible: true })
          .first()
          .click();

      await visit("supplier/paper-prices");
      await click("Scan and copy sizes and prices");
      const exact = page.getByRole("button", { name: "210 mm", exact: true });
      assert.equal(await exact.count(), before ? 0 : 1);
      if (!before) assert.equal(await exact.getAttribute("aria-pressed"), "true");
      await snap("scanner");
      await click("Back to services");
      await click("Plans sizes and prices");
      await page.getByRole("switch", { name: "A0", exact: true }).click();
      await click("24 in");
      assert.equal(await page.getByRole("button", { name: "Save", exact: true }).isDisabled(), !before);
      await snap("narrow");

      await visit("supplier/paper-prices");
      await click("Documents sizes and prices");
      const long = page.getByLabel("Documents Long Light colour");
      const locked = page.getByLabel("Special stock Long B&W");
      const save = page.getByRole("button", { name: "Save", exact: true });
      assert.equal(await long.inputValue(), before ? "" : "5");
      assert.equal(await locked.isDisabled(), !before);
      await snap("prices");
      await locked.evaluate((el) =>
        el.closest("section").scrollIntoView({ block: "center" }),
      );
      await snap("protected");
      await long.fill("8");
      await page.getByLabel("Documents A4 Full colour").fill("");
      assert.equal(await save.isDisabled(), !before);
      await long.evaluate((el) =>
        el.closest("section").scrollIntoView({ block: "center" }),
      );
      await snap("removal");
      assert.equal(writes.length, 0);
      if (!before) {
        await click("Restore A4 Full colour and go to size switch");
        const toggle = page.getByRole("switch", { name: "A4", exact: true });
        assert.ok(await toggle.evaluate((el) => el === document.activeElement));
        await page.keyboard.press("Space");
        await save.click();
        await page.getByText("Saved. Price changes go through review.").waitFor();
        assert.deepEqual(writes, [
          {
            expectedVersion: "old",
            sizes: { documents: { a4: false } },
            listings: [{ itemId: "doc", expressPricing: { long: { light: 800 } } }],
          },
        ]);
      }
      console.log("Captured", width, theme);
      await page.close();
    }
} finally {
  await browser.close();
}
