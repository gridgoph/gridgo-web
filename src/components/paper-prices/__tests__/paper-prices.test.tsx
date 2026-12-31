// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DesignPreview } from "@/lib/auth/design-preview";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import { onForbidden, setTokenProvider } from "@/lib/api/client";
import type { PaperPrices, PortalRole, ShopSummary } from "@/lib/api/types";
import { navForRole, shopStaffAllowsPath } from "@/lib/nav";
import { PaperPricesPage } from "../PaperPricesPage";

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  notFound: () => null,
  useRouter: () => ({ replace }),
}));

const request = vi.fn();
const shop: ShopSummary = {
  id: "one",
  name: "Test shop",
  role: "owner",
  status: "active",
};
const services = { documents: true, plans: true, scanCopy: true };
const doc = {
  itemId: "doc",
  supplierServiceId: "a",
  name: "Office",
  productType: "documents",
  reviewStatus: "pending",
  editable: true,
  table: false,
  expressPricing: { a4: { bw: 505, light: 750, full: 1000 } },
  approvedExpressPricing: { a4: { bw: 505, light: 750, full: 900 } },
} as const;
const saved: PaperPrices = {
  shopId: "one",
  version: "old",
  canEdit: true,
  services,
  printerWidthInches: 36,
  needsPrinterWidth: false,
  twoSided: true,
  trueScale: true,
  sizes: {
    documents: { a4: true, short: true, long: false, a3: true },
    plans: {
      a2: true,
      "20x30": true,
      a1: true,
      "24x36": true,
      "30x40": true,
      a0: true,
      "36x42": true,
    },
  },
  listings: [
    doc,
    { ...doc, name: "Protected", itemId: "locked", editable: false },
    {
      ...doc,
      name: "Plans",
      itemId: "plan",
      productType: "plans",
      table: true,
      expressPricing: {
        plans: { whiteprint: { a0: { colour: 12000 }, "36x42": { colour: 12000 } } },
      },
      approvedExpressPricing: null,
    },
  ],
  minimumScanFeeMinor: 500,
  scanners: [
    {
      supplierServiceId: "a",
      enabled: true,
      maxScanWidthMm: 914,
      scanFeesMinor: { a4: 505, a0: 4500 },
    },
    { supplierServiceId: "b", enabled: false, maxScanWidthMm: null, scanFeesMinor: {} },
  ],
};

const reply = (data: PaperPrices) => Response.json({ paperPrices: data });
const reject = (status: number, error: string) => Response.json({ error }, { status });
const body = () => JSON.parse(request.mock.calls.at(-1)![1].body);
const button = (name: string) => screen.getByRole("button", { name });
const save = () => button("Save");
const toggle = (name: string) => screen.getByRole("switch", { name });
const input = (name: string) => screen.getByRole("textbox", { name });
const fill = (name: string, value: string) =>
  fireEvent.change(input(name), { target: { value } });
function page(
  member: ShopSummary | null = shop,
  role: PortalRole = "supplier",
  preview: PortalRole | null = role,
  fenced = false,
) {
  return (
    <DesignPreview.Provider value={preview}>
      <TestOperationsProvider value={fenced}>
        <ShopAccessProvider shop={member}>
          <PaperPricesPage role={role} />
        </ShopAccessProvider>
      </TestOperationsProvider>
    </DesignPreview.Provider>
  );
}
beforeEach(() => {
  history.replaceState({}, "", "/supplier/paper-prices");
  vi.stubGlobal("fetch", request);
  setTokenProvider(() => null);
});
afterEach(() => {
  cleanup();
  request.mockReset();
  replace.mockReset();
  setTokenProvider(() => null);
});

it("keeps ordinary navigation and direct links closed, including PIN and fenced logins", () => {
  for (const role of ["supplier", "ops_admin", "super_admin"] as const) {
    expect(navForRole(role).some((n) => n.href.endsWith("/paper-prices"))).toBe(false);
    expect(
      navForRole(role, { designPreview: true }).some((n) =>
        n.href.endsWith("/paper-prices"),
      ),
    ).toBe(true);
    render(page(shop, role, null));
  }
  for (const manager of [false, true]) {
    expect(shopStaffAllowsPath("/supplier/paper-prices", manager)).toBe(false);
    expect(shopStaffAllowsPath("/supplier/paper-prices", manager, true)).toBe(true);
    const team = navForRole("supplier", {
      designPreview: true,
      shopStaff: true,
      shopManager: manager,
    });
    expect(team.some((n) => n.href === "/supplier/paper-prices")).toBe(true);
    expect(team.some((n) => n.href === "/supplier/my-shop-qr")).toBe(false);
  }
  render(page(null));
  render(page({ ...shop, status: "pending" }));
  render(
    page({ ...shop, worker: { pinStaffId: "pin", name: "Worker", role: "manager" } }),
  );
  render(page(shop, "ops_admin", "super_admin"));
  render(page(shop, "ops_admin", "ops_admin", true));
  expect(request).not.toHaveBeenCalled();
});

it("staff only see and send the service switches and cannot reuse an owner response", async () => {
  history.replaceState({}, "", "/supplier/paper-prices?section=plans");
  const user = userEvent.setup();
  const staff = { ...shop, role: "staff" } as const;
  const limited = {
    shopId: "one",
    version: "staff",
    canEdit: false,
    services: { documents: true, plans: false, scanCopy: false },
  } as const;
  request
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(reply(limited))
    .mockResolvedValueOnce(
      reply({
        ...limited,
        version: "next",
        services: { ...limited.services, documents: false },
      }),
    );
  const view = render(page());
  await screen.findByRole("heading", { name: "Plans", level: 2 });
  view.rerender(page(staff));
  expect(screen.queryByText("Sizes and prices")).toBeNull();
  await user.click(await screen.findByText("Try again"));
  await screen.findByRole("switch", { name: "Documents" });
  expect(screen.queryAllByRole("switch")).toHaveLength(3);
  expect(screen.queryByText("Sizes and prices")).toBeNull();
  await user.click(toggle("Documents"));
  expect(screen.getByText(/All services are off/)).toBeVisible();
  await user.click(save());
  await screen.findByText("Changes saved.");
  expect(body()).toEqual({ expectedVersion: "staff", services: { documents: false } });
  expect(request.mock.calls.at(-1)![1].headers["X-GRIDGO-Shop-Id"]).toBe("one");
});

it("saves the prompted width by itself, then hides wider choices until widened again", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(
      reply({ ...saved, printerWidthInches: null, needsPrinterWidth: true }),
    )
    .mockResolvedValueOnce(reply({ ...saved, version: "next", printerWidthInches: 24 }))
    .mockResolvedValueOnce(reply({ ...saved, version: "last" }));
  render(page());
  await screen.findByRole("dialog");
  expect(button("Save width")).toBeDisabled();
  await user.click(button("24 in"));
  await user.click(button("Save width"));
  await screen.findByText("Printer width saved.");
  expect(body()).toEqual({ expectedVersion: "old", printerWidthInches: 24 });
  expect(screen.queryByRole("dialog")).toBeNull();
  await user.click(button("Plans sizes and prices"));
  expect(screen.queryByRole("switch", { name: "A0" })).toBeNull();
  expect(screen.queryByText("30 × 40")).toBeNull();
  await user.click(button("42 in"));
  expect(input("Plans A0 / 36 × 42 Whiteprint colour")).toHaveValue("120");
  await user.click(toggle("24 × 36"));
  await user.click(toggle("True to scale"));
  fill("Plans A1 / 24 × 36 Blue paper", "40");
  fill("Plans A2 / 20 × 30 Blue ink", "30");
  await user.click(save());
  await screen.findByText(/Price changes go through review/);
  expect(body()).toEqual({
    expectedVersion: "next",
    printerWidthInches: 42,
    trueScale: false,
    sizes: { plans: { "24x36": false } },
    listings: [
      {
        itemId: "plan",
        expressPricing: {
          plans: { blue_ink: { a2: { blue: 3000 } }, blue_paper: { a1: { blue: 4000 } } },
        },
      },
    ],
  });
});

it("lets managers change just one colour tier, preserves fractional money and recovers rejected and stale saves", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(reject(400, "invalid_paper_prices"))
    .mockResolvedValueOnce(reject(409, "paper_prices_stale"))
    .mockResolvedValueOnce(reply({ ...saved, version: "new", twoSided: false }));
  render(page({ ...shop, role: "manager" }));
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(input("Office A4 B&W")).toHaveValue("5.05");
  expect(input("Office A4 Light colour")).toHaveValue("7.50");
  expect(input("Protected A4 Full colour")).toBeDisabled();
  expect(screen.getAllByText(/Approved ₱9.00/)).toHaveLength(2);
  for (const invalid of ["0", "1.50", "-1", "3,4", "2.005", "4e3"]) {
    fill("Office A4 Full colour", invalid);
    expect(save()).toBeDisabled();
  }
  fill("Office A4 Full colour", "12");
  await user.click(toggle("Two sides"));
  await user.click(toggle("Long"));
  await user.click(save());
  await screen.findByText(/Changes rejected/);
  expect(input("Office A4 Full colour")).toHaveValue("12");
  expect(body()).toEqual({
    expectedVersion: "old",
    twoSided: false,
    sizes: { documents: { long: true } },
    listings: [{ itemId: "doc", expressPricing: { a4: { full: 1200 } } }],
  });
  await user.click(save());
  await user.click(await screen.findByText("Reload"));
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(toggle("Two sides")).not.toBeChecked();
  expect(input("Office A4 Full colour")).toHaveValue("10");
  expect(save()).toBeDisabled();
});

it("keeps an unsaved plan size visible for correction before saving a narrower width", async () => {
  const user = userEvent.setup();
  request.mockResolvedValueOnce(reply(saved));
  render(page());
  await user.click(await screen.findByLabelText("Plans sizes and prices"));
  await user.click(toggle("A0"));
  await user.click(button("24 in"));
  expect(save()).toBeDisabled();
  expect(screen.getByText(/A0 has an unsaved change/)).toBeVisible();
  await user.click(button("36 in"));
  expect(toggle("A0")).not.toBeChecked();
  await user.click(toggle("A0"));
  await user.click(button("24 in"));
  expect(save()).toBeEnabled();
  expect(request).toHaveBeenCalledTimes(1);
});

it("shows a saved 210 mm scanner and keeps the width on a fee-only save", async () => {
  const user = userEvent.setup();
  const compact = {
    ...saved,
    scanners: [{ ...saved.scanners[0], maxScanWidthMm: 210, scanFeesMinor: { a4: 505 } }],
  };
  request
    .mockResolvedValueOnce(reply(compact))
    .mockResolvedValueOnce(reply({ ...compact, version: "next" }));
  render(page());
  await user.click(await screen.findByLabelText("Scan and copy sizes and prices"));
  expect(button("210 mm")).toHaveAttribute("aria-pressed", "true");
  expect(screen.queryByLabelText("Scanner 1 A3 fee")).toBeNull();
  await user.click(button("A3"));
  expect(input("Scanner 1 A3 fee")).toBeVisible();
  await user.click(button("210 mm"));
  fill("Scanner 1 A4 fee", "7");
  await user.click(save());
  await screen.findByText("Changes saved.");
  expect(body()).toEqual({
    expectedVersion: "old",
    scanners: [{ supplierServiceId: "a", scanFeesMinor: { a4: 700 } }],
  });
});

it("sends only changed scanner lines and validates centavos, widths and hidden fees", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(reply({ ...saved, version: "next" }));
  render(page());
  await user.click(await screen.findByLabelText("Scan and copy sizes and prices"));
  fill("Scanner 1 A0 fee", "41");
  await user.click(screen.getAllByRole("button", { name: "A3" })[0]);
  expect(save()).toBeDisabled();
  expect(screen.queryByLabelText("Scanner 1 A0 fee")).toBeNull();
  await user.click(screen.getAllByRole("button", { name: "36 in" })[0]);
  fill("Scanner 1 A0 fee", "45");
  await user.click(screen.getAllByRole("button", { name: "A3" })[0]);
  await user.click(toggle("Scanner 2"));
  expect(save()).toBeDisabled();
  await user.click(screen.getAllByRole("button", { name: "24 in" })[1]);
  fill("Scanner 2 A1 fee", "4.99");
  expect(save()).toBeDisabled();
  fill("Scanner 2 A1 fee", "20.55");
  fill("Scanner 1 A4 fee", "");
  await user.click(save());
  await screen.findByText("Changes saved.");
  expect(body()).toEqual({
    expectedVersion: "old",
    scanners: [
      { supplierServiceId: "a", maxScanWidthMm: 297, scanFeesMinor: { a4: null } },
      {
        supplierServiceId: "b",
        enabled: true,
        maxScanWidthMm: 610,
        scanFeesMinor: { a1: 2055 },
      },
    ],
  });
});

it.each(["ops_admin", "super_admin"] as const)(
  "requires a reason for %s and respects audit access",
  async (role) => {
    const user = userEvent.setup();
    history.replaceState(
      {},
      "",
      role === "super_admin" ? "/admin/paper-prices" : "/ops/paper-prices",
    );
    request
      .mockResolvedValueOnce(
        Response.json({
          shops: [{ supplierId: "one", shopName: "Test shop", hours: {} }],
        }),
      )
      .mockResolvedValueOnce(reply(saved))
      .mockResolvedValueOnce(reply({ ...saved, version: "next" }));
    render(page(null, role));
    await user.click(await screen.findByText("Open"));
    await user.click(await screen.findByRole("switch", { name: "Documents" }));
    expect(!!screen.queryByText("View audit log")).toBe(role === "super_admin");
    fill("Reason for this change", "   ");
    expect(save()).toBeDisabled();
    fill("Reason for this change", " Maintenance ");
    await user.click(save());
    await screen.findByText("Changes saved.");
    expect(body()).toEqual({
      expectedVersion: "old",
      services: { documents: false },
      reason: "Maintenance",
    });
    const [url, init] = request.mock.calls.at(-1)!;
    expect(url).toMatch(/\/ops\/shops\/one\/paper-prices$/);
    expect(init.headers["X-GRIDGO-Role"]).toBe(role);
    expect(init.headers["X-GRIDGO-Shop-Id"]).toBeUndefined();
  },
);

it("refuses the wrong shop and reports preview withdrawal for a role recheck", async () => {
  const notify = vi.fn();
  const unsubscribe = onForbidden(notify);
  try {
    request
      .mockResolvedValueOnce(reply({ ...saved, shopId: "elsewhere" }))
      .mockResolvedValueOnce(reject(404, "not_found"));
    render(page());
    fireEvent.click(await screen.findByText("Try again"));
    await waitFor(() => expect(notify).toHaveBeenCalledOnce());
    expect(screen.queryByText("Sizes and prices")).toBeNull();
  } finally {
    unsubscribe();
  }
});

it("keeps the last table rate, clears only explicit leaves and locks a newly protected listing", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply({ ...saved, listings: [{ ...doc, table: true }] }))
    .mockResolvedValueOnce(reject(409, "paper_listing_read_only"));
  render(page());
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  fill("Office A4 B&W", "");
  fill("Office A4 Light colour", "");
  fill("Office A4 Full colour", "");
  expect(save()).toBeDisabled();
  expect(screen.getByText(/Keep one price/)).toBeVisible();
  fill("Office A4 B&W", "5.05");
  await user.click(save());
  await screen.findByText(/now read-only/);
  expect(body()).toEqual({
    expectedVersion: "old",
    listings: [{ itemId: "doc", expressPricing: { a4: { light: null, full: null } } }],
  });
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

it("preserves legacy catalog pricing and hidden sizes on switch-only changes", async () => {
  const user = userEvent.setup();
  const legacy: PaperPrices = {
    ...saved,
    listings: [{ ...doc, expressPricing: null, approvedExpressPricing: null }],
  };
  request
    .mockResolvedValueOnce(reply(legacy))
    .mockResolvedValueOnce(reply({ ...legacy, version: "next" }));
  render(page());
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(screen.getByText(/Existing listing rules apply/)).toBeVisible();
  await user.click(toggle("Short"));
  await user.click(button("Back to services"));
  await user.click(toggle("Documents"));
  await user.click(button("Plans sizes and prices"));
  await user.click(button("24 in"));
  await user.click(save());
  await screen.findByText("Changes saved.");
  expect(body()).toEqual({
    expectedVersion: "old",
    services: { documents: false },
    sizes: { documents: { short: false } },
    printerWidthInches: 24,
  });
});

it("saves free scans separately from missing fees when the minimum is zero", async () => {
  const user = userEvent.setup();
  const free = { ...saved, minimumScanFeeMinor: 0 };
  request
    .mockResolvedValueOnce(reply(free))
    .mockResolvedValueOnce(reply({ ...free, version: "next" }));
  render(page());
  await user.click(await screen.findByLabelText("Scan and copy sizes and prices"));
  fill("Scanner 1 A4 fee", "0");
  fill("Scanner 1 A0 fee", "");
  await user.click(save());
  await screen.findByText("Changes saved.");
  expect(body()).toEqual({
    expectedVersion: "old",
    scanners: [{ supplierServiceId: "a", scanFeesMinor: { a4: 0, a0: null } }],
  });
});

it("shows separate rates for protected tables with unknown size pairings", async () => {
  const user = userEvent.setup();
  const table = {
    ...saved,
    listings: saved.listings.map((item) => ({
      ...item,
      table: true,
      editable: false,
      ...(item.productType === "plans" && {
        expressPricing: {
          plans: { whiteprint: { a2: { colour: 10000 }, "20x30": { colour: 12000 } } },
        },
      }),
    })),
  };
  request
    .mockResolvedValueOnce(reply(table))
    .mockResolvedValueOnce(reply({ ...table, version: "next" }));
  render(page());
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(input("Office A4 Light colour")).toBeDisabled();
  await user.click(button("Back to services"));
  await user.click(button("Plans sizes and prices"));
  for (const [size, price] of [
    ["A2", "100"],
    ["20 × 30", "120"],
  ]) {
    const field = input(`Plans ${size} Whiteprint colour`);
    expect(field).toBeDisabled();
    expect(field).toHaveValue(price);
  }
  await user.click(toggle("True to scale"));
  await user.click(save());
  await screen.findByText("Changes saved.");
  expect(body()).toEqual({ expectedVersion: "old", trueScale: false });
});

const fallback = {
  ...doc,
  reviewStatus: "approved",
  approvedExpressPricing: doc.expressPricing,
  conversionPrices: { long: { bw: 300, light: 500, full: 500 } },
};
const protectedLong = {
  ...doc,
  readOnlySizes: { long: "legacy_option_price_conflict" },
};

it("shows listing rates on paused paper, restores one blocked clear and saves only explicit changes", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply({ ...saved, listings: [fallback] }))
    .mockResolvedValueOnce(reply({ ...saved, version: "new" }));
  render(page());
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(toggle("Long")).not.toBeChecked();
  expect(input("Office Long B&W")).toHaveValue("3");
  expect(input("Office Long Light colour")).toHaveValue("5");
  expect(input("Office Long Full colour")).toHaveValue("5");
  expect(input("Office Short B&W")).toBeDisabled();
  expect(screen.queryByText(/Approved —|No individual prices/)).toBeNull();
  fill("Office Long B&W", "3.00");
  expect(save()).toBeDisabled();
  fill("Office Long Light colour", "8");
  fill("Office A4 Full colour", "");
  expect(save()).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("A4 switch");
  expect(request).toHaveBeenCalledOnce();
  await user.click(button("Restore A4 Full colour and go to size switch"));
  expect(toggle("A4")).toHaveFocus();
  expect(toggle("A4")).toBeChecked();
  expect(input("Office A4 Full colour")).toHaveValue("10");
  expect(input("Office Long Light colour")).toHaveValue("8");
  await user.keyboard(" ");
  expect(request).toHaveBeenCalledOnce();
  await user.click(save());
  await screen.findByText(/Price changes go through review/);
  expect(request).toHaveBeenCalledTimes(2);
  expect(body()).toEqual({
    expectedVersion: "old",
    sizes: { documents: { a4: false } },
    listings: [{ itemId: "doc", expressPricing: { long: { light: 800 } } }],
  });
});

it("locks only conflicting sizes and links a manager to the listing and Add products", async () => {
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply({ ...saved, listings: [protectedLong] }))
    .mockResolvedValueOnce(reply({ ...saved, version: "new" }));
  render(page({ ...shop, role: "manager" }));
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  for (const tier of ["B&W", "Light colour", "Full colour"]) {
    expect(input("Office Long " + tier)).toBeDisabled();
    expect(input("Office Long " + tier)).toHaveAccessibleDescription(
      "Protected listing price",
    );
    expect(input("Office A4 " + tier)).toBeEnabled();
  }
  expect(screen.getByText(/Prices vary by option for Long/)).toBeVisible();
  expect(screen.getByRole("link", { name: "Open listing prices" })).toHaveAttribute(
    "href",
    "/supplier/catalogue/doc?step=price",
  );
  expect(screen.getByRole("link", { name: "Add products" })).toHaveAttribute(
    "href",
    "/supplier/catalogue/add",
  );
  expect(screen.getByText("Approved ₱9.00")).toBeVisible();
  fill("Office A4 Light colour", "8");
  await user.click(save());
  await screen.findByText(/Price changes go through review/);
  expect(body()).toEqual({
    expectedVersion: "old",
    listings: [{ itemId: "doc", expressPricing: { a4: { light: 800 } } }],
  });
});

it("uses fallback rates for a first matrix and disallows unsupported tiers", async () => {
  const user = userEvent.setup();
  request.mockResolvedValueOnce(
    reply({
      ...saved,
      listings: [
        {
          ...fallback,
          expressPricing: null,
          approvedExpressPricing: null,
          conversionPrices: { long: { bw: 300 } },
        },
      ],
    }),
  );
  render(page());
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(input("Office Long B&W")).toHaveValue("3");
  expect(input("Office Long Full colour")).toBeDisabled();
  expect(screen.queryByText(/No individual prices/)).toBeNull();
  fill("Office Long B&W", "");
  expect(save()).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent("Long switch");
  fill("Office Long B&W", "6");
  expect(save()).toBeEnabled();
  expect(request).toHaveBeenCalledOnce();
});

it("keeps Operations out of shop links and requires a reason for the remaining price edit", async () => {
  history.replaceState({}, "", "/ops/paper-prices");
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(
      Response.json({ shops: [{ supplierId: "one", shopName: "Shop", hours: {} }] }),
    )
    .mockResolvedValueOnce(
      reply({
        ...saved,
        listings: [
          protectedLong,
          {
            ...doc,
            name: "Revision",
            itemId: "two",
            editable: false,
            readOnlyReason: "legacy_conversion_changed",
          },
        ],
      }),
    )
    .mockResolvedValueOnce(reply({ ...saved, version: "new" }));
  render(page(null, "ops_admin"));
  await user.click(await screen.findByText("Open"));
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText(/return this listing for revision/)).toBeVisible();
  expect(input("Revision A4 B&W")).toBeDisabled();
  expect(input("Office Long B&W")).toBeDisabled();
  fill("Office A4 B&W", "8");
  expect(save()).toBeDisabled();
  fill("Reason for this change", "Requested adjustment");
  await user.click(save());
  await screen.findByText(/Price changes go through review/);
  expect(body()).toEqual({
    expectedVersion: "old",
    reason: "Requested adjustment",
    listings: [{ itemId: "doc", expressPricing: { a4: { bw: 800 } } }],
  });
});

it("returns from guided pricing only after a successful save", async () => {
  history.replaceState({}, "", "/supplier/paper-prices?setup=prices");
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(reject(400, "invalid_paper_prices"))
    .mockResolvedValueOnce(reply({ ...saved, version: "new" }));
  render(page());
  await user.click(await screen.findByLabelText("Documents sizes and prices"));
  fill("Office A4 Full colour", "13");
  await user.click(save());
  await screen.findByText(/Changes rejected/);
  expect(replace).not.toHaveBeenCalled();
  await user.click(save());
  await waitFor(() => expect(replace).toHaveBeenCalledWith("/supplier/dashboard"));
});
it.each([
  ["documents", "Documents"],
  ["plans", "Plans"],
  ["scanCopy", "Scan and copy"],
])(
  "opens the governed %s editor without a setup redirect or additional draft",
  async (section, title) => {
    history.replaceState({}, "", "/supplier/paper-prices?section=" + section);
    request.mockResolvedValueOnce(reply(saved));
    render(page());
    expect(await screen.findByRole("heading", { name: title, level: 2 })).toBeVisible();
    expect(screen.getByLabelText("Back to services")).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toMatch(/\/me\/paper-prices$/);
    expect(request.mock.calls[0][1].headers["X-GRIDGO-Shop-Id"]).toBe("one");
    expect(replace).not.toHaveBeenCalled();
  },
);

it("cancels a price write awaiting credentials when the shop changes", async () => {
  request
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(reply({ ...saved, shopId: "two" }));
  const view = render(page());
  fireEvent.click(await screen.findByLabelText("Documents sizes and prices"));
  fill("Office A4 Full colour", "12");
  let resume!: () => void;
  setTokenProvider(
    () =>
      new Promise<null>((resolve) => {
        resume = () => resolve(null);
      }),
  );
  fireEvent.click(save());
  await waitFor(() => expect(resume).toBeDefined());
  setTokenProvider(() => null);
  view.rerender(page({ ...shop, id: "two" }));
  resume();
  await screen.findByLabelText("Documents sizes and prices");
  expect(
    request.mock.calls.map(([, init]) => [init.method, init.headers["X-GRIDGO-Shop-Id"]]),
  ).toEqual([
    ["GET", "one"],
    ["GET", "two"],
  ]);
});

it("stays on the service list after a save once the shop left the linked section", async () => {
  history.replaceState({}, "", "/supplier/paper-prices?section=plans&from=products");
  const user = userEvent.setup();
  request
    .mockResolvedValueOnce(reply(saved))
    .mockResolvedValueOnce(
      reply({ ...saved, version: "new", services: { ...services, scanCopy: false } }),
    );
  render(page());
  await user.click(await screen.findByLabelText("Back to services"));
  expect(window.location.search).toBe("?from=products");
  await user.click(toggle("Scan and copy"));
  await user.click(save());
  expect(await screen.findByText("Changes saved.")).toBeVisible();
  expect(screen.getByLabelText("Plans sizes and prices")).toBeVisible();
  expect(screen.queryByLabelText("Back to services")).toBeNull();
});
