import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  contextTitleForPath,
  navForRole,
  navGroupsForRole,
  navItemForPath,
  navSectionsForRole,
  ROLE_NAV,
  ROLE_NAV_GROUPS,
  shopStaffAllowsPath,
  testOperationsAllowsPath,
} from "@/lib/nav";

describe("ROLE_NAV", () => {
  it("keeps both staff routes under the Founding Users rail and header", () => {
    for (const [role, tree] of [["ops_admin", "ops"], ["super_admin", "admin"]] as const) {
      const item = ROLE_NAV[role].find((entry) => entry.href === `/${tree}/founding-testers`);
      expect(item).toMatchObject({ label: "Founding Users", title: "Founding Users" });
    }
  });

  it("calls the escalations page by one name on the rail and in the header", () => {
    for (const role of ["ops_admin", "super_admin"] as const) {
      const item = ROLE_NAV[role].find((entry) => entry.href.endsWith("/escalations"));
      expect(item?.label).toBe("Pickup escalations");
      expect(item?.title).toBe(item?.label);
    }
  });

  it("titles Daily payouts with its short rail label, so a phone header fits it", () => {
    for (const role of ["ops_admin", "super_admin"] as const) {
      const item = ROLE_NAV[role].find((entry) => entry.href.endsWith("/shop-money"));
      expect(item?.title).toBe("Daily payouts");
      expect(item?.title).toBe(item?.label);
    }
  });


  it("gives every page in a rail its own icon", () => {
    for (const items of Object.values(ROLE_NAV)) {
      const icons = items.map((item) => item.icon);
      expect(new Set(icons).size).toBe(icons.length);
    }
    const products = ROLE_NAV.super_admin.find(
      (item) => item.href === "/admin/supplier-products",
    );
    const catalogue = ROLE_NAV.super_admin.find(
      (item) => item.href === "/admin/catalogue",
    );
    expect(products?.icon).not.toBe(catalogue?.icon);
  });

  it("covers the full supplier surface", () => {
    const hrefs = ROLE_NAV.supplier.map((n) => n.href);
    expect(hrefs).toEqual([
      "/supplier/dashboard",
      "/supplier/board",
      "/supplier/jobs",
      "/supplier/schedule",
      "/supplier/performance",
      "/supplier/chat",
      "/supplier/payouts",
      "/supplier/payout-account",
      "/supplier/catalogue",
      "/supplier/capacity",
      "/supplier/shop-hours",
      "/supplier/my-shop",
      "/supplier/team",
      "/supplier/shop",
      "/supplier/documents",
      "/supplier/product-types",
      "/supplier/services",
      "/supplier/record",
      "/supplier/legal",
      "/supplier/privacy",
      "/supplier/report",
    ]);
  });

  it("covers the full operations surface", () => {
    const hrefs = ROLE_NAV.ops_admin.map((n) => n.href);
    expect(hrefs).toEqual([
      "/ops/overview",
      "/ops/orders",
      "/ops/big-orders",
      "/ops/chat",
      "/ops/order-chats",
      "/ops/quotes",
      "/ops/sample-batches",
      "/ops/finished-work",
      "/ops/service-lines",
      "/ops/listing-reviews",
      "/ops/product-setup",
      "/ops/colour-price-checks",
      "/ops/issue-reports",
      "/ops/recovery",
      "/ops/dispatch",
      "/ops/riders",
      "/ops/handoff-reminders",
      "/ops/rider-reviews",
      "/ops/escalations",
      "/ops/hub",
      "/ops/schedule",
      "/ops/express-price-changes",
      "/ops/express-file-replacements",
      "/ops/shop-verification",
      "/ops/rankings",
      "/ops/top-shop-stickers",
      "/ops/shop-hours",
      "/ops/shop-performance",
      "/ops/late-production",
      "/ops/shop-changes",
      "/ops/organizations",
      "/ops/partner-organizations",
      "/ops/founding-testers",
      "/ops/referrals",
      "/ops/play-testers",
      "/ops/early-access",
      "/ops/payouts",
      "/ops/shop-money",
      "/ops/supplier-invoices",
      "/ops/held-payments",
      "/ops/refunds",
      "/ops/cash",
      "/ops/claims",
      "/ops/promotions",
      "/ops/vouchers",
      "/ops/home-promos",
      "/ops/featured-prints",
      "/ops/legal",
      "/ops/acceptance-log",
      "/ops/privacy-requests",
      "/ops/account-deletion",
    ]);
  });

  it("covers the full super-admin surface", () => {
    const hrefs = ROLE_NAV.super_admin.map((n) => n.href);
    expect(hrefs).toEqual([
      "/admin/overview",
      "/admin/orders",
      "/admin/big-orders",
      "/admin/chat",
      "/admin/order-chats",
      "/admin/quotes",
      "/admin/sample-batches",
      "/admin/finished-work",
      "/admin/colour-price-checks",
      "/admin/shop-changes",
      "/admin/issue-reports",
      "/admin/survey-responses",
      "/admin/riders",
      "/admin/handoff-reminders",
      "/admin/rider-reviews",
      "/admin/escalations",
      "/admin/hub",
      "/admin/zones",
      "/admin/express-price-changes",
      "/admin/express-file-replacements",
      "/admin/verification",
      "/admin/shop-verification",
      "/admin/roles",
      "/admin/staff",
      "/admin/organizations",
      "/admin/partner-organizations",
      "/admin/founding-testers",
      "/admin/referrals",
      "/admin/play-testers",
      "/admin/early-access",
      "/admin/shop-hours",
      "/admin/top-shop-stickers",
      "/admin/shop-performance",
      "/admin/late-production",
      "/admin/catalogue",
      "/admin/listing-reviews",
      "/admin/product-setup",
      "/admin/supplier-products",
      "/admin/finance",
      "/admin/pricing",
      "/admin/shop-money",
      "/admin/supplier-invoices",
      "/admin/held-payments",
      "/admin/refunds",
      "/admin/cash",
      "/admin/promotions",
      "/admin/vouchers",
      "/admin/home-promos",
      "/admin/featured-prints",
      "/admin/broadcast",
      "/admin/legal",
      "/admin/acceptance-log",
      "/admin/privacy-requests",
      "/admin/account-deletion",
      "/admin/settings",
      "/admin/express-settings",
      "/admin/audit",
      "/admin/planning",
      "/admin/season-windows",
      "/admin/tracker",
      "/admin/file-retention",
    ]);
  });

  it.each([
    ["super_admin", "admin", []],
    // Settings and audit render "Super Admin only"; /ops/approvals is the old
    // address for service lines and sign-ups, kept for links already sent.
    ["ops_admin", "ops", ["settings", "audit", "approvals"]],
  ] as const)("puts every top-level %s page on the rail", (role, tree, offRail) => {
    const root = join(process.cwd(), "src/app", tree);
    const pages = readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.name.startsWith("_"))
      .filter((entry) => !(offRail as readonly string[]).includes(entry.name))
      .filter((entry) => existsSync(join(root, entry.name, "page.tsx")))
      .map((entry) => `/${tree}/${entry.name}`)
      .sort();
    const rail = navForRole(role, { designPreview: true }).map((item) => item.href).sort();
    expect(rail).toEqual(pages);
  });

  it("keeps File retention off the Operations and supplier rails", () => {
    for (const role of ["ops_admin", "supplier"] as const) {
      expect(ROLE_NAV[role].some((n) => n.href.includes("file-retention"))).toBe(false);
    }
  });

  it("marks only existing screens as ready", () => {
    const ready = Object.values(ROLE_NAV)
      .flat()
      .filter((n) => n.ready)
      .map((n) => n.href)
      .sort();
    expect(ready).toEqual([
      "/admin/acceptance-log",
      "/admin/account-deletion",
      "/admin/audit",
      "/admin/big-orders",
      "/admin/broadcast",
      "/admin/cash",
      "/admin/catalogue",
      "/admin/chat",
      "/admin/colour-price-checks",
      "/admin/early-access",
      "/admin/escalations",
      "/admin/express-file-replacements",
      "/admin/express-price-changes",
      "/admin/express-settings",
      "/admin/featured-prints",
      "/admin/file-retention",
      "/admin/finance",
      "/admin/finished-work",
      "/admin/founding-testers",
      "/admin/handoff-reminders",
      "/admin/held-payments",
      "/admin/home-promos",
      "/admin/hub",
      "/admin/issue-reports",
      "/admin/late-production",
      "/admin/legal",
      "/admin/listing-reviews",
      "/admin/order-chats",
      "/admin/orders",
      "/admin/organizations",
      "/admin/overview",
      "/admin/partner-organizations",
      "/admin/planning",
      "/admin/play-testers",
      "/admin/pricing",
      "/admin/privacy-requests",
      "/admin/product-setup",
      "/admin/promotions",
      "/admin/quotes",
      "/admin/referrals",
      "/admin/refunds",
      "/admin/rider-reviews",
      "/admin/riders",
      "/admin/roles",
      "/admin/sample-batches",
      "/admin/season-windows",
      "/admin/settings",
      "/admin/shop-changes",
      "/admin/shop-hours",
      "/admin/shop-money",
      "/admin/shop-performance",
      "/admin/shop-verification",
      "/admin/staff",
      "/admin/supplier-invoices",
      "/admin/supplier-products",
      "/admin/survey-responses",
      "/admin/top-shop-stickers",
      "/admin/tracker",
      "/admin/verification",
      "/admin/vouchers",
      "/admin/zones",
      "/ops/acceptance-log",
      "/ops/account-deletion",
      "/ops/big-orders",
      "/ops/cash",
      "/ops/chat",
      "/ops/claims",
      "/ops/colour-price-checks",
      "/ops/dispatch",
      "/ops/early-access",
      "/ops/escalations",
      "/ops/express-file-replacements",
      "/ops/express-price-changes",
      "/ops/featured-prints",
      "/ops/finished-work",
      "/ops/founding-testers",
      "/ops/handoff-reminders",
      "/ops/held-payments",
      "/ops/home-promos",
      "/ops/hub",
      "/ops/issue-reports",
      "/ops/late-production",
      "/ops/legal",
      "/ops/listing-reviews",
      "/ops/order-chats",
      "/ops/orders",
      "/ops/organizations",
      "/ops/overview",
      "/ops/partner-organizations",
      "/ops/payouts",
      "/ops/play-testers",
      "/ops/privacy-requests",
      "/ops/product-setup",
      "/ops/promotions",
      "/ops/quotes",
      "/ops/rankings",
      "/ops/recovery",
      "/ops/referrals",
      "/ops/refunds",
      "/ops/rider-reviews",
      "/ops/riders",
      "/ops/sample-batches",
      "/ops/schedule",
      "/ops/service-lines",
      "/ops/shop-changes",
      "/ops/shop-hours",
      "/ops/shop-money",
      "/ops/shop-performance",
      "/ops/shop-verification",
      "/ops/supplier-invoices",
      "/ops/top-shop-stickers",
      "/ops/vouchers",
      "/supplier/board",
      "/supplier/capacity",
      "/supplier/catalogue",
      "/supplier/chat",
      "/supplier/dashboard",
      "/supplier/documents",
      "/supplier/jobs",
      "/supplier/legal",
      "/supplier/my-shop",
      "/supplier/payout-account",
      "/supplier/payouts",
      "/supplier/performance",
      "/supplier/privacy",
      "/supplier/product-types",
      "/supplier/record",
      "/supplier/report",
      "/supplier/schedule",
      "/supplier/services",
      "/supplier/shop",
      "/supplier/shop-hours",
      "/supplier/team",
    ]);
  });

  it("keeps every href under its role prefix", () => {
    for (const item of ROLE_NAV.supplier) {
      expect(item.href.startsWith("/supplier/")).toBe(true);
    }
    for (const item of ROLE_NAV.ops_admin) {
      expect(item.href.startsWith("/ops/")).toBe(true);
    }
    for (const item of ROLE_NAV.super_admin) {
      expect(item.href.startsWith("/admin/")).toBe(true);
    }
  });

  it("gives each role only its own nav", () => {
    expect(navForRole("supplier").every((n) => n.href.startsWith("/supplier"))).toBe(
      true,
    );
    expect(navForRole("client")).toEqual([]);
    expect(navGroupsForRole("client")).toEqual([]);
  });

  it("keeps group membership as the rail source of truth", () => {
    expect(ROLE_NAV_GROUPS.ops_admin.map((g) => g.label ?? g.id)).toEqual([
      "ops-top",
      "Work queue",
      "Field & delivery",
      "Express",
      "People & shops",
      "Money",
      "Marketing",
      "Legal & privacy",
    ]);
    expect(navSectionsForRole("ops_admin").map((section) => section.label)).toEqual([
      "Desk",
      "Work",
      "Manage",
    ]);
    expect(ROLE_NAV_GROUPS.super_admin.map((g) => g.label ?? g.id)).toEqual([
      "admin-top",
      "Work queue",
      "Field & delivery",
      "Express",
      "People & shops",
      "Catalogue",
      "Money",
      "Marketing",
      "Legal & privacy",
      "System",
    ]);
    expect(navSectionsForRole("super_admin").map((section) => section.label)).toEqual([
      "Desk",
      "Work",
      "Manage",
      "Platform",
    ]);
    // The phone app's four sections, in its order (gridgoph/gridgo-web#327).
    expect(ROLE_NAV_GROUPS.supplier.map((g) => g.label ?? g.items[0]?.label)).toEqual([
      "To do",
      "Messages",
      "Money",
      "My shop",
    ]);
    expect(navSectionsForRole("supplier").map((section) => section.label)).toEqual([""]);

    expect(ROLE_NAV_GROUPS.ops_admin[0]?.label).toBeUndefined();

    const opsGroups: Record<string, string[]> = {
      "ops-top": ["/ops/overview", "/ops/orders", "/ops/big-orders", "/ops/chat", "/ops/order-chats"],
      "ops-queue": [
        "/ops/quotes",
        "/ops/sample-batches",
        "/ops/finished-work",
        "/ops/service-lines",
        "/ops/listing-reviews",
        "/ops/product-setup",
        "/ops/colour-price-checks",
        "/ops/issue-reports",
        "/ops/recovery",
      ],
      "ops-field": [
        "/ops/dispatch",
        "/ops/riders",
        "/ops/handoff-reminders",
        "/ops/rider-reviews",
        "/ops/escalations",
        "/ops/hub",
        "/ops/schedule",
      ],
      "ops-express": ["/ops/express-price-changes", "/ops/express-file-replacements"],
      "ops-people": [
        "/ops/shop-verification",
        "/ops/rankings",
        "/ops/top-shop-stickers",
        "/ops/shop-hours",
        "/ops/shop-performance",
        "/ops/late-production",
        "/ops/shop-changes",
        "/ops/organizations",
        "/ops/partner-organizations",
        "/ops/founding-testers",
        "/ops/referrals",
        "/ops/play-testers",
        "/ops/early-access",
      ],
      "ops-money": [
        "/ops/payouts",
        "/ops/shop-money",
        "/ops/supplier-invoices",
        "/ops/held-payments",
        "/ops/refunds",
        "/ops/cash",
        "/ops/claims",
      ],
      "ops-marketing": [
        "/ops/promotions",
        "/ops/vouchers",
        "/ops/home-promos",
        "/ops/featured-prints",
      ],
      "ops-legal": [
        "/ops/legal",
        "/ops/acceptance-log",
        "/ops/privacy-requests",
        "/ops/account-deletion",
      ],
    };
    for (const [id, hrefs] of Object.entries(opsGroups)) {
      expect(
        ROLE_NAV_GROUPS.ops_admin.find((g) => g.id === id)?.items.map((n) => n.href),
      ).toEqual(hrefs);
    }
    const adminGroups: Record<string, string[]> = {
      "admin-top": [
        "/admin/overview",
        "/admin/orders",
        "/admin/big-orders",
        "/admin/chat",
        "/admin/order-chats",
      ],
      "admin-work": [
        "/admin/quotes",
        "/admin/sample-batches",
        "/admin/finished-work",
        "/admin/colour-price-checks",
        "/admin/shop-changes",
        "/admin/issue-reports",
        "/admin/survey-responses",
      ],
      "admin-field": [
        "/admin/riders",
        "/admin/handoff-reminders",
        "/admin/rider-reviews",
        "/admin/escalations",
        "/admin/hub",
        "/admin/zones",
      ],
      "admin-express": ["/admin/express-price-changes", "/admin/express-file-replacements"],
      "admin-people": [
        "/admin/verification",
        "/admin/shop-verification",
        "/admin/roles",
        "/admin/staff",
        "/admin/organizations",
        "/admin/partner-organizations",
        "/admin/founding-testers",
        "/admin/referrals",
        "/admin/play-testers",
        "/admin/early-access",
        "/admin/shop-hours",
        "/admin/top-shop-stickers",
        "/admin/shop-performance",
        "/admin/late-production",
      ],
      "admin-catalog": [
        "/admin/catalogue",
        "/admin/listing-reviews",
        "/admin/product-setup",
        "/admin/supplier-products",
      ],
      "admin-money": [
        "/admin/finance",
        "/admin/pricing",
        "/admin/shop-money",
        "/admin/supplier-invoices",
        "/admin/held-payments",
        "/admin/refunds",
        "/admin/cash",
      ],
      "admin-marketing": [
        "/admin/promotions",
        "/admin/vouchers",
        "/admin/home-promos",
        "/admin/featured-prints",
        "/admin/broadcast",
      ],
      "admin-legal": [
        "/admin/legal",
        "/admin/acceptance-log",
        "/admin/privacy-requests",
        "/admin/account-deletion",
      ],
      "admin-system": [
        "/admin/settings",
        "/admin/express-settings",
        "/admin/audit",
        "/admin/planning",
        "/admin/season-windows",
        "/admin/tracker",
        "/admin/file-retention",
      ],
    };
    for (const [id, hrefs] of Object.entries(adminGroups)) {
      expect(
        ROLE_NAV_GROUPS.super_admin.find((g) => g.id === id)?.items.map((n) => n.href),
      ).toEqual(hrefs);
    }

    const supplierGroup = (id: string) =>
      ROLE_NAV_GROUPS.supplier.find((g) => g.id === id)?.items.map((n) => n.href);
    expect(supplierGroup("supplier-todo")).toEqual([
      "/supplier/dashboard",
      "/supplier/board",
      "/supplier/jobs",
      "/supplier/schedule",
      "/supplier/performance",
    ]);
    expect(supplierGroup("supplier-messages")).toEqual(["/supplier/chat"]);
    expect(supplierGroup("supplier-money")).toEqual([
      "/supplier/payouts",
      "/supplier/payout-account",
    ]);
    // My shop draws four rows matching the shop redesign prototype; the rest
    // stay routable and linked from Shop details and team.
    expect(
      ROLE_NAV_GROUPS.supplier
        .find((g) => g.id === "supplier-shop")
        ?.items.filter((n) => !n.railHidden)
        .map((n) => n.label),
    ).toEqual([
      "Listings",
      "Capacity",
      "Hours and closed days",
      "Shop details and team",
    ]);
    expect(
      ROLE_NAV_GROUPS.supplier
        .find((g) => g.id === "supplier-shop")
        ?.items.filter((n) => n.railHidden)
        .map((n) => n.href),
    ).toEqual([
      "/supplier/team",
      "/supplier/shop",
      "/supplier/documents",
      "/supplier/product-types",
      "/supplier/services",
      "/supplier/record",
      "/supplier/legal",
      "/supplier/privacy",
      "/supplier/report",
    ]);

    const grouped = Object.values(ROLE_NAV_GROUPS).flatMap((groups) =>
      groups.flatMap((group) => group.items.map((item) => item.href)),
    );
    const flat = Object.values(ROLE_NAV).flatMap((items) =>
      items.map((item) => item.href),
    );
    expect(grouped).toEqual(flat);
    expect(new Set(flat).size).toBe(flat.length);
  });
});

describe("Operational settings and audit", () => {
  it("keeps both on the Super Admin menu only", () => {
    const admin = navForRole("super_admin");
    expect(admin.find((n) => n.href === "/admin/settings")).toMatchObject({
      label: "Operational settings",
      ready: true,
    });
    expect(admin.find((n) => n.href === "/admin/audit")).toMatchObject({
      label: "Audit",
      ready: true,
    });
    const system = navGroupsForRole("super_admin").find((g) => g.id === "admin-system");
    expect(system?.items.map((n) => n.href)).toEqual(
      expect.arrayContaining(["/admin/settings", "/admin/audit"]),
    );

    for (const role of ["ops_admin", "supplier", "client", "rider"] as const) {
      const hrefs = navForRole(role).map((n) => n.href);
      expect(
        hrefs.some((href) => href.endsWith("/settings") || href.endsWith("/audit")),
      ).toBe(false);
    }
    expect(contextTitleForPath("/ops/settings", "ops_admin")).toBe("Super Admin only");
    expect(contextTitleForPath("/ops/audit", "ops_admin")).toBe("Super Admin only");
    expect(contextTitleForPath("/admin/settings", "super_admin")).toBe(
      "Operational settings",
    );
    expect(contextTitleForPath("/admin/audit", "super_admin")).toBe("Audit log");
  });
});

describe("Tracker visibility", () => {
  it("shows the Tracker to Super Admin only, under Platform › System, counting decisions", () => {
    const tracker = navForRole("super_admin").find((n) => n.href === "/admin/tracker");
    expect(tracker).toMatchObject({
      label: "Tracker",
      ready: true,
      count: "tracker-needs-decision",
    });
    const system = navGroupsForRole("super_admin").find((g) => g.id === "admin-system");
    expect(system?.section).toBe("Platform");
    expect(system?.items.some((n) => n.href === "/admin/tracker")).toBe(true);

    for (const role of ["ops_admin", "supplier", "client", "rider"] as const) {
      expect(navForRole(role).some((n) => n.href.includes("tracker"))).toBe(false);
      expect(navItemForPath("/admin/tracker", role)).toBeNull();
    }
    expect(contextTitleForPath("/admin/tracker", "super_admin")).toBe("Tracker");
  });
});

describe("nav helpers", () => {
  it("heads the shop's money page Money, as its rail group says (QA N2)", () => {
    expect(contextTitleForPath("/supplier/payouts", "supplier")).toBe("Money");
  });

  it("resolves nested job and QA titles", () => {
    expect(contextTitleForPath("/supplier/jobs/ord_1", "supplier")).toBe("Job");
    expect(contextTitleForPath("/ops/orders/ord_1", "ops_admin")).toBe("Order workspace");
    expect(contextTitleForPath("/admin/orders/ord_1", "super_admin")).toBe(
      "Order workspace",
    );
    expect(contextTitleForPath("/admin/escalations", "super_admin")).toBe(
      "Pickup escalations",
    );
    expect(contextTitleForPath("/admin/zones", "super_admin")).toBe("Delivery zones");
    expect(contextTitleForPath("/ops/shop-hours/user_a", "ops_admin")).toBe(
      "Shop's hours",
    );
    expect(contextTitleForPath("/admin/shop-hours", "super_admin")).toBe("Shop hours");
    expect(contextTitleForPath("/admin/supplier-products", "super_admin")).toBe(
      "Supplier products",
    );
    expect(
      contextTitleForPath("/admin/supplier-products/sci_sticker", "super_admin"),
    ).toBe("Supplier product");
    expect(contextTitleForPath("/admin/catalogue/jobs/new", "super_admin")).toBe(
      "Add print job",
    );
    expect(contextTitleForPath("/admin/catalogue/jobs/flyers", "super_admin")).toBe(
      "Print job",
    );
    expect(contextTitleForPath("/admin/catalogue/categories/new", "super_admin")).toBe(
      "Add category",
    );
    expect(
      contextTitleForPath(
        "/admin/catalogue/categories/marketing_collateral",
        "super_admin",
      ),
    ).toBe("Category");
  });

  it("finds the longest matching nav item", () => {
    const item = navItemForPath("/ops/orders/ord_1", "ops_admin");
    expect(item?.href).toBe("/ops/orders");
  });
});

describe("test operations rail", () => {
  const hrefs = navForRole("ops_admin", { testOperations: true }).map(
    (item) => item.href,
  );

  it("keeps only the pages a test order runs through, plus the review-only partner desk, rider review and shop pages", () => {
    expect(hrefs).toEqual([
      "/ops/overview",
      "/ops/orders",
      "/ops/big-orders",
      "/ops/chat",
      "/ops/order-chats",
      "/ops/finished-work",
      "/ops/service-lines",
      "/ops/listing-reviews",
      "/ops/colour-price-checks",
      "/ops/dispatch",
      "/ops/riders",
      "/ops/rider-reviews",
      "/ops/escalations",
      "/ops/hub",
      // Express price changes: the API lists only test orders here.
      "/ops/express-price-changes",
      "/ops/express-file-replacements",
      // Each shop's page, for its map visibility (gridgo-web#381).
      "/ops/shop-hours",
      "/ops/partner-organizations",
      // Daily payouts, which opens on test riders' payouts only.
      "/ops/shop-money",
      "/ops/held-payments",
    ]);
  });

  it("keeps test Daily payouts and Held payments from Money, and drops Legal & privacy, account deletion and issue reports", () => {
    const groups = navGroupsForRole("ops_admin", { testOperations: true });
    const labels = groups.map((group) => group.label);
    expect(labels).not.toContain("Legal & privacy");
    const money = groups.find((group) => group.label === "Money");
    expect(money?.items.map((item) => item.href)).toEqual(["/ops/shop-money", "/ops/held-payments"]);
    for (const hidden of [
      "/ops/account-deletion",
      "/ops/issue-reports",
      "/ops/payouts",
      "/ops/refunds",
      "/ops/cash",
      "/ops/supplier-invoices",
      "/ops/privacy-requests",
      "/ops/settings",
    ]) {
      expect(hrefs).not.toContain(hidden);
    }
  });

  it("shows Daily payouts without the shops count the API refuses this login", () => {
    const testItem = navForRole("ops_admin", { testOperations: true }).find(
      (item) => item.id === "ops-shop-money",
    );
    expect(testItem?.count).toBeUndefined();
    expect(testOperationsAllowsPath("/ops/shop-money")).toBe(true);
    // Ordinary Operations keeps the count.
    expect(ROLE_NAV.ops_admin.find((item) => item.id === "ops-shop-money")?.count).toBe(
      "shop-money-open",
    );
  });

  it("changes nothing for ordinary Operations or another role", () => {
    expect(navForRole("ops_admin")).toEqual(ROLE_NAV.ops_admin);
    expect(navForRole("super_admin", { testOperations: true })).toEqual(
      ROLE_NAV.super_admin,
    );
  });

  it("opens rail pages and the pages beneath them, nothing else", () => {
    expect(testOperationsAllowsPath("/ops/orders")).toBe(true);
    expect(testOperationsAllowsPath("/ops/orders/ord_1")).toBe(true);
    expect(testOperationsAllowsPath("/ops")).toBe(true);
    expect(testOperationsAllowsPath("/ops/payouts/ord_1")).toBe(false);
    expect(testOperationsAllowsPath("/ops/settings")).toBe(false);
    expect(testOperationsAllowsPath("/ops/audit")).toBe(false);
    expect(testOperationsAllowsPath("/ops/issue-reports")).toBe(false);
    expect(testOperationsAllowsPath("/ops/organizations/usr_1")).toBe(false);
  });

  it("opens the review-only partner desk and keeps the other guards", () => {
    expect(testOperationsAllowsPath("/ops/partner-organizations")).toBe(true);
    expect(testOperationsAllowsPath("/ops/partner-organizations/usr_1")).toBe(true);
    expect(
      navForRole("ops_admin", { testOperations: true }).map((item) => item.href),
    ).toContain("/ops/partner-organizations");
    expect(testOperationsAllowsPath("/ops/play-testers")).toBe(false);
    expect(testOperationsAllowsPath("/ops/organizations")).toBe(false);
    expect(testOperationsAllowsPath("/ops/founding-testers")).toBe(false);
    expect(testOperationsAllowsPath("/ops/referrals")).toBe(false);
  });
});

describe("rider handoff reminders", () => {
  it("sit beside Riders for Operations and Super Admin, and nowhere for a shop", () => {
    for (const [role, tree] of [
      ["ops_admin", "ops"],
      ["super_admin", "admin"],
    ] as const) {
      const hrefs = navForRole(role).map((item) => item.href);
      const riders = hrefs.indexOf(`/${tree}/riders`);
      expect(hrefs[riders + 1]).toBe(`/${tree}/handoff-reminders`);
      expect(contextTitleForPath(`/${tree}/handoff-reminders`, role)).toBe(
        "Rider handoff reminders",
      );
    }
    expect(navForRole("supplier").some((item) => item.href.includes("handoff"))).toBe(
      false,
    );
  });

  it("stay off a test operations login, which runs test orders only", () => {
    expect(
      navForRole("ops_admin", { testOperations: true }).some((item) =>
        item.href.includes("handoff"),
      ),
    ).toBe(false);
    expect(testOperationsAllowsPath("/ops/handoff-reminders")).toBe(false);
  });
});

describe("supplier rail by shop role", () => {
  const visibleLabels = (scope: { shopStaff?: boolean; shopManager?: boolean } = {}) =>
    navGroupsForRole("supplier", scope).map((group) => [
      group.label ?? group.items[0]?.label,
      group.items.filter((item) => !item.railHidden).map((item) => item.label),
    ]);

  it("shows Owner To do with Board, Messages, Money, and My shop's four rows", () => {
    expect(visibleLabels()).toEqual([
      ["To do", ["Today", "Board", "All jobs", "Schedule", "How the shop is doing"]],
      ["Messages", ["Messages"]],
      ["Money", ["Payouts", "Where you get paid"]],
      ["My shop", ["Listings", "Capacity", "Hours and closed days", "Shop details and team"]],
    ]);
    expect(navItemForPath("/supplier/board", "supplier")).toMatchObject({
      id: "supplier-board",
      icon: "board",
      label: "Board",
      title: "Board",
    });
    // Every railHidden My shop page stays routable with a resolved nav item.
    for (const hidden of [
      "/supplier/team",
      "/supplier/shop",
      "/supplier/documents",
      "/supplier/product-types",
      "/supplier/services",
      "/supplier/record",
      "/supplier/legal",
      "/supplier/privacy",
      "/supplier/report",
    ]) {
      expect(navItemForPath(hidden, "supplier")?.href).toBe(hidden);
    }
  });

  it("shows Manager work pages, Listings, Hours and closed days, and Shop details and team — never Money or Capacity", () => {
    expect(visibleLabels({ shopStaff: true, shopManager: true })).toEqual([
      ["To do", ["Today", "Board", "All jobs", "Schedule"]],
      ["Messages", ["Messages"]],
      ["My shop", ["Listings", "Hours and closed days", "Shop details and team"]],
    ]);
  });

  it("shows Staff Today, Board, All jobs, Messages, and Shop details and team — never Money, Listings, Capacity, or Hours", () => {
    expect(visibleLabels({ shopStaff: true })).toEqual([
      ["To do", ["Today", "Board", "All jobs"]],
      ["Messages", ["Messages"]],
      ["My shop", ["Shop details and team"]],
    ]);
  });
});

describe("rider review", () => {
  it("sits after Handoff reminders for Operations and Super Admin, and titles one rider", () => {
    for (const [role, tree] of [["ops_admin", "ops"], ["super_admin", "admin"]] as const) {
      const hrefs = navForRole(role).map((item) => item.href);
      expect(hrefs[hrefs.indexOf(`/${tree}/handoff-reminders`) + 1]).toBe(`/${tree}/rider-reviews`);
      expect(contextTitleForPath(`/${tree}/rider-reviews`, role)).toBe("Rider review");
      expect(contextTitleForPath(`/${tree}/rider-reviews/apc_1`, role)).toBe("Rider");
    }
    expect(navForRole("supplier").some((item) => item.href.includes("rider-reviews"))).toBe(false);
  });

  it("opens the queue and a rider's page to a test operations login, which the API fences to test riders", () => {
    expect(testOperationsAllowsPath("/ops/rider-reviews")).toBe(true);
    expect(testOperationsAllowsPath("/ops/rider-reviews/apc_1")).toBe(true);
    const field = navGroupsForRole("ops_admin", { testOperations: true }).find((group) =>
      group.items.some((item) => item.href === "/ops/riders"),
    );
    expect(field?.items.map((item) => item.href)).toContain("/ops/rider-reviews");
    expect(testOperationsAllowsPath("/ops/handoff-reminders")).toBe(false);
  });
});

describe("supplier rail by shop role", () => {
  const visibleLabels = (scope: { shopStaff?: boolean; shopManager?: boolean } = {}) =>
    navGroupsForRole("supplier", scope).map((group) => [
      group.label ?? group.items[0]?.label,
      group.items.filter((item) => !item.railHidden).map((item) => item.label),
    ]);

  it("shows Owner To do with Board, Messages, Money, and My shop's four rows", () => {
    expect(visibleLabels()).toEqual([
      ["To do", ["Today", "Board", "All jobs", "Schedule", "How the shop is doing"]],
      ["Messages", ["Messages"]],
      ["Money", ["Payouts", "Where you get paid"]],
      ["My shop", ["Listings", "Capacity", "Hours and closed days", "Shop details and team"]],
    ]);
    expect(navItemForPath("/supplier/board", "supplier")).toMatchObject({
      id: "supplier-board",
      icon: "board",
      label: "Board",
      title: "Board",
    });
    // Every railHidden My shop page stays routable with a resolved nav item.
    for (const hidden of [
      "/supplier/team",
      "/supplier/shop",
      "/supplier/documents",
      "/supplier/product-types",
      "/supplier/services",
      "/supplier/record",
      "/supplier/legal",
      "/supplier/privacy",
      "/supplier/report",
    ]) {
      expect(navItemForPath(hidden, "supplier")?.href).toBe(hidden);
    }
  });

  it("shows Manager work pages, Listings, Hours and closed days, and Shop details and team — never Money or Capacity", () => {
    expect(visibleLabels({ shopStaff: true, shopManager: true })).toEqual([
      ["To do", ["Today", "Board", "All jobs", "Schedule"]],
      ["Messages", ["Messages"]],
      ["My shop", ["Listings", "Hours and closed days", "Shop details and team"]],
    ]);
  });

  it("shows Staff Today, Board, All jobs, Messages, and Shop details and team — never Money, Listings, Capacity, or Hours", () => {
    expect(visibleLabels({ shopStaff: true })).toEqual([
      ["To do", ["Today", "Board", "All jobs"]],
      ["Messages", ["Messages"]],
      ["My shop", ["Shop details and team"]],
    ]);
  });
});

it.each(["ops_admin", "super_admin"] as const)("shows shop codes only to preview %s", (role) => {
  expect(navForRole(role).some(item => item.icon === "shop-code")).toBe(false);
  expect(navForRole(role, { designPreview: true }).some(item => item.icon === "shop-code")).toBe(true);
  expect(navForRole(role, { designPreview: true, testOperations: true }).some(item => item.icon === "shop-code")).toBe(false);
});

it("hides My shop QR from the ordinary rail and both team roles", () => {
  expect(navForRole("supplier").some(item => item.icon === "shop-code")).toBe(false);
  expect(navForRole("supplier", { designPreview: true }).some(item => item.icon === "shop-code")).toBe(true);
  for (const shopManager of [true, false]) {
    expect(navForRole("supplier", { designPreview: true, shopStaff: true, shopManager })
      .some(item => item.icon === "shop-code")).toBe(false);
    expect(shopStaffAllowsPath("/supplier/my-shop-qr", shopManager)).toBe(false);
  }
});
