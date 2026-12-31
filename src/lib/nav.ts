/**
 * Single source of truth for portal primary navigation.
 *
 * Group membership lives here (`ROLE_NAV_GROUPS`). AppShell renders
 * `navGroupsForRole(role)` only. Middleware + RoleGate still enforce
 * role path isolation — this list never grants cross-role access.
 *
 * `ROLE_NAV` is the flattened item list (titles, tests).
 * Do not maintain a second nav array in the shell.
 *
 * When `ready` is false, AppShell shows a "Soon" badge on the rail row.
 */

import type { Role } from "@/lib/api/types";

/** Portal roles that have a signed-in surface in this app. */
export type PortalRole = Extract<Role, "supplier" | "ops_admin" | "super_admin">;

/**
 * Stable icon keys — mapped to Lucide components only in AppShell so this
 * module stays free of React for tests.
 */
export type NavIconKey =
  | "dashboard"
  | "board"
  | "jobs"
  | "catalogue"
  | "schedule"
  | "capacity"
  | "payouts"
  | "overview"
  | "qa"
  | "payments"
  | "approvals"
  | "matching"
  | "recovery"
  | "dispatch"
  | "riders"
  | "rider-reviews"
  | "handoff-reminders"
  | "rankings"
  | "stickers"
  | "lapses"
  | "performance"
  | "escalations"
  | "claims"
  | "settings"
  | "express"
  | "audit"
  | "verification"
  | "shop-verification"
  | "roles"
  | "zones"
  | "credits"
  | "finance"
  | "pricing"
  | "planning"
  | "seasons"
  | "broadcast"
  | "chat"
  | "order-chats"
  | "account-deletion"
  | "reports"
  | "tracker"
  | "big-orders"
  | "held-payments"
  | "refunds"
  | "organizations"
  | "partner-organizations"
  | "retention"
  | "dropouts"
  | "products"
  | "hub"
  | "staff"
  | "listing-reviews"
  | "product-setup"
  | "colour-price-checks"
  | "featured-prints"
  | "vouchers"
  | "promotions"
  | "home-promos"
  | "founding-testers"
  | "referrals"
  | "play-testers"
  | "early-access"
  | "cash"
  | "shop-money"
  | "legal"
  | "acceptances"
  | "privacy"
  | "surveys"
  | "invoices"
  | "finished-work"
  | "shop-hours"
  | "quotes"
  | "sample-batches"
  | "team"
  | "today"
  | "my-shop"
  | "shop-code"
  | "shop-photos"
  | "preview-products"
  | "price-changes"
  | "file-replacements"
  // Labeled rail groups: the parent row that folds a section's pages away.
  | "group-shop"
  | "group-todo"
  | "group-money"
  | "group-queue"
  | "group-field"
  | "group-system"
  | "group-people"
  | "group-catalog"
  | "group-legal"
  | "group-marketing"
  | "group-express";

export type NavItem = {
  /** Stable id for tests / analytics. */
  id: string;
  href: string;
  /** Short rail label. */
  label: string;
  /** Page heading (header + placeholder title). */
  title: string;
  /** Only show the rail link when this desk is available on the server. */
  orderDesk?: "bigOrders" | "heldPayments";
  /** Icon key rendered by AppShell. */
  icon: NavIconKey;
  /**
   * When false, AppShell shows a "Soon" badge on the rail row.
   */
  ready: boolean;
  /** Placeholder body — what the screen will do and which client helpers to use. */
  placeholderBody: string;
  /**
   * The live count this row carries, when the app already has a cheap source
   * for it. Sources and their wording live in `src/lib/nav-counts.ts`.
   */
  count?: NavCountKey;
  /**
   * Kept for titles, breadcrumbs and Staff rules, but not drawn on the rail:
   * a page the shop opens from its section's own page (My shop), so the rail
   * stays at the phone's four sections.
   */
  railHidden?: boolean;
};

/**
 * Work the rail can count without a new endpoint. Each key names one existing
 * list read and what its number means — never an invented figure.
 */
export type NavCountKey =
  | "orders-waiting"
  | "signups-waiting"
  | "escalations-open"
  | "claims-open"
  | "chat-unread"
  | "order-chats-unread"
  | "issue-reports-new"
  | "jobs-need-action"
  | "tracker-needs-decision"
  | "refunds-waiting"
  | "shop-changes-needs-ops"
  | "listing-reviews-waiting"
  | "product-setup-waiting"
  | "colour-price-checks-waiting"
  | "privacy-requests-open"
  | "finished-work-waiting"
  | "quotes-waiting"
  | "early-access-waiting"
  | "rider-reviews-waiting"
  | "cash-topups-waiting"
  | "shop-money-open"
  | "shop-chats-unread";

/**
 * One rail section. A missing `label` is a top-level cluster (Overview / Jobs)
 * whose items sit on the rail as plain rows. A labeled group is a collapsible
 * parent row (icon + label + chevron) with its pages indented beneath it; in
 * the icon rail the parent opens its pages in a flyout. Every labeled group
 * carries an `icon`.
 */
export type NavGroup = {
  id: string;
  /**
   * The small muted heading this group sits under (sidebar-07 "Platform").
   * Consecutive groups sharing a section share one heading; headings hide on
   * the icon rail.
   */
  section: string;
  label?: string;
  icon?: NavIconKey;
  items: readonly NavItem[];
};

export const ROLE_NAV_GROUPS: Record<PortalRole, readonly NavGroup[]> = {
  // The shop's four sections, the same words and order as the phone app
  // (gridgoph/gridgo-web#327, gridgo-supplier#269): To do, Messages, Money and
  // My shop. No section headings: four rows need none. Every earlier page is
  // still here; the rarely used ones sit off the rail (`railHidden`) and are
  // linked from the My shop page.
  supplier: [
    {
      id: "supplier-todo",
      section: "",
      label: "To do",
      icon: "group-todo",
      items: [
        {
          id: "supplier-today",
          href: "/supplier/dashboard",
          label: "Today",
          title: "Today",
          icon: "today",
          ready: true,
          placeholderBody: "",
          count: "jobs-need-action",
        },
        {
          id: "supplier-board",
          href: "/supplier/board",
          label: "Board",
          title: "Board",
          icon: "board",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "supplier-jobs",
          href: "/supplier/jobs",
          label: "All jobs",
          title: "All jobs",
          icon: "jobs",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "supplier-schedule",
          href: "/supplier/schedule",
          label: "Schedule",
          title: "Schedule",
          icon: "schedule",
          ready: true,
          placeholderBody:
            "Show promised dates and capacity commitments for accepted jobs. Built on listJobs / getOrder — no separate schedule endpoint.",
        },
        {
          id: "supplier-performance",
          href: "/supplier/performance",
          label: "How the shop is doing",
          title: "How the shop is doing",
          icon: "dashboard",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "supplier-messages",
      section: "",
      items: [
        {
          id: "supplier-chat",
          href: "/supplier/chat",
          label: "Messages",
          title: "Messages",
          icon: "chat",
          ready: true,
          placeholderBody: "",
          // Unread client messages across the shop's Express chats (`GET /me/shop-chats`).
          count: "shop-chats-unread",
        },
      ],
    },
    {
      id: "supplier-money",
      section: "",
      label: "Money",
      icon: "group-money",
      items: [
        {
          id: "supplier-payouts",
          href: "/supplier/payouts",
          label: "Payouts",
          // The page is Money, as its rail group and the prototype name it.
          title: "Money",
          icon: "payouts",
          ready: true,
          placeholderBody:
            "Track completed jobs and payout holds. Use listJobs with payoutHold on Order, plus listClaims / listIssues scoped to your orders. Active holds block payout_released.",
        },
        {
          id: "supplier-payout-account",
          href: "/supplier/payout-account",
          label: "Where you get paid",
          title: "Where you get paid",
          icon: "payments",
          ready: true,
          placeholderBody:
            "The receiving QR and account Operations pays your jobs to. getMyPayoutAccount / updateMyPayoutAccount / uploadPayoutQr.",
        },
      ],
    },
    {
      id: "supplier-shop",
      section: "",
      label: "My shop",
      icon: "group-shop",
      items: [
        {
          id: "supplier-catalogue",
          href: "/supplier/catalogue",
          label: "Listings",
          title: "Your listings",
          icon: "catalogue",
          ready: true,
          placeholderBody:
            "The shop board: listings clients pick from. Hunt, filter, and open a listing page. Uses GET/POST /me/catalog-items.",
        },
        {
          id: "supplier-capacity",
          href: "/supplier/capacity",
          label: "Capacity",
          title: "Capacity",
          icon: "capacity",
          ready: true,
          placeholderBody:
            "Edit daily/weekly capacity and turnaround on live service lines via updateSupplierService. Capability expansion re-enters verification.",
        },
        {
          id: "supplier-shop-hours",
          href: "/supplier/shop-hours",
          label: "Hours and closed days",
          title: "Hours and closed days",
          icon: "shop-hours",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "supplier-my-shop",
          href: "/supplier/my-shop",
          label: "Shop details and team",
          title: "Shop details and team",
          icon: "my-shop",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "supplier-team",
          href: "/supplier/team",
          label: "Staff",
          title: "Staff",
          icon: "team",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-shop",
          href: "/supplier/shop",
          label: "Shop details",
          title: "Shop details",
          icon: "verification",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-documents",
          href: "/supplier/documents",
          label: "Shop papers",
          title: "Shop papers",
          icon: "reports",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-product-types",
          href: "/supplier/product-types",
          label: "Product types",
          title: "Product types",
          icon: "listing-reviews",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-services",
          href: "/supplier/services",
          label: "Services",
          title: "Services you offer",
          icon: "products",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-record",
          href: "/supplier/record",
          label: "Reviews",
          title: "Reviews and shop record",
          icon: "performance",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-legal",
          href: "/supplier/legal",
          label: "Legal",
          title: "Legal & privacy",
          icon: "legal",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-privacy",
          href: "/supplier/privacy",
          label: "Your data",
          title: "Your data",
          icon: "privacy",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
        {
          id: "supplier-report",
          href: "/supplier/report",
          label: "Report a problem",
          title: "Report a problem",
          icon: "escalations",
          ready: true,
          placeholderBody: "",
          railHidden: true,
        },
      ],
    },
  ],

  ops_admin: [
    {
      id: "ops-top",
      section: "Desk",
      items: [
        {
          id: "ops-overview",
          href: "/ops/overview",
          label: "Overview",
          title: "Operations overview",
          icon: "overview",
          ready: true,
          placeholderBody: "",
        },
        {
          // One queue. Payments and QA were the same order at two moments of the
          // same job, and matching is gone -- GRIDGO chooses the press.
          id: "ops-orders",
          href: "/ops/orders",
          label: "Orders",
          title: "Orders",
          icon: "qa",
          ready: true,
          placeholderBody: "",
          count: "orders-waiting",
        },
        {
          id: "ops-big-orders",
          href: "/ops/big-orders",
          label: "Big orders",
          title: "Big orders",
          icon: "big-orders",
          orderDesk: "bigOrders",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-chat",
          href: "/ops/chat",
          label: "Chat",
          title: "Support chat",
          icon: "chat",
          ready: true,
          placeholderBody: "",
          count: "chat-unread",
        },
        {
          id: "ops-order-chats",
          href: "/ops/order-chats",
          label: "Order chats",
          title: "Order chats",
          icon: "order-chats",
          ready: true,
          placeholderBody: "",
          count: "order-chats-unread",
        },
      ],
    },
    {
      id: "ops-queue",
      section: "Work",
      label: "Work queue",
      icon: "group-queue",
      items: [
        {
          // Custom signage and 3D printing briefs: Operations gathers shop
          // prices and publishes up to three anonymous options
          // (QUOTE_REQUESTS_API.md in gridgo-api).
          id: "ops-quotes",
          href: "/ops/quotes",
          label: "Quotes",
          title: "Quotes",
          icon: "quotes",
          ready: true,
          placeholderBody: "",
          count: "quotes-waiting",
        },
        {
          // Sample First: a paid sample, then the batch at a held price
          // (SAMPLE_FIRST_API.md in gridgo-api). Read-only; clients decide.
          id: "ops-sample-batches",
          href: "/ops/sample-batches",
          label: "Sample batches",
          title: "Sample batches",
          icon: "sample-batches",
          ready: true,
          placeholderBody: "",
        },
        {
          // Rider-packs orders stop here until GRIDGO approves the shop's
          // photos of the finished, unpacked work (SHOP_HANDOVER_API.md).
          id: "ops-finished-work",
          href: "/ops/finished-work",
          label: "Finished work",
          title: "Finished work",
          icon: "finished-work",
          ready: true,
          placeholderBody: "",
          count: "finished-work-waiting",
        },
        {
          id: "ops-approvals",
          href: "/ops/service-lines",
          label: "Service lines",
          title: "Service lines",
          icon: "approvals",
          ready: true,
          placeholderBody: "",
        },
        {
          // New listings and changes to live ones wait here until approved.
          id: "ops-listing-reviews",
          href: "/ops/listing-reviews",
          label: "Listing reviews",
          title: "Listing reviews",
          icon: "listing-reviews",
          ready: true,
          placeholderBody: "",
          count: "listing-reviews-waiting",
        },
        {
          // GRIDGO product templates: shops' requests, the template list, and
          // products prepared or matched for one shop (gridgo-supplier#268).
          id: "ops-product-setup",
          href: "/ops/product-setup",
          label: "Product setup",
          title: "Product setup",
          icon: "product-setup",
          ready: true,
          placeholderBody: "",
          count: "product-setup-waiting",
        },
        {
          // Draft carts whose pages fall in a colour tier the shop left blank.
          id: "ops-colour-price-checks",
          href: "/ops/colour-price-checks",
          label: "Colour price checks",
          title: "Colour price checks",
          icon: "colour-price-checks",
          ready: true,
          placeholderBody: "",
          count: "colour-price-checks-waiting",
        },
        {
          id: "ops-issue-reports",
          href: "/ops/issue-reports",
          label: "Issue reports",
          title: "Issue reports",
          icon: "reports",
          ready: true,
          placeholderBody: "",
          count: "issue-reports-new",
        },
        {
          id: "ops-recovery",
          href: "/ops/recovery",
          label: "Recovery",
          title: "Recovery",
          icon: "recovery",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "ops-field",
      section: "Work",
      label: "Field & delivery",
      icon: "group-field",
      items: [
        {
          id: "ops-dispatch",
          href: "/ops/dispatch",
          label: "Dispatch",
          title: "Dispatch",
          icon: "dispatch",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-riders",
          href: "/ops/riders",
          label: "Riders",
          title: "Rider locations",
          icon: "riders",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-handoff-reminders",
          href: "/ops/handoff-reminders",
          label: "Handoff reminders",
          title: "Rider handoff reminders",
          icon: "handoff-reminders",
          ready: true,
          placeholderBody: "",
        },
        {
          // One screen per rider: documents, plate, license, commission-free
          // dates; Approve or Ask re-upload (issue report 3D146B7C).
          id: "ops-rider-reviews",
          href: "/ops/rider-reviews",
          label: "Rider review",
          title: "Rider review",
          icon: "rider-reviews",
          ready: true,
          placeholderBody: "",
          count: "rider-reviews-waiting",
        },
        {
          id: "ops-escalations",
          href: "/ops/escalations",
          label: "Pickup escalations",
          title: "Pickup escalations",
          icon: "escalations",
          ready: true,
          placeholderBody: "",
          count: "escalations-open",
        },
        {
          id: "ops-hub",
          href: "/ops/hub",
          label: "Hub pick-up",
          title: "Hub pick-up",
          icon: "hub",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-schedule",
          href: "/ops/schedule",
          label: "Schedule",
          title: "Schedule",
          icon: "schedule",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      // Express: what happened on the fast lane. Read-only for both trees
      // (gridgo-api#529, EXPRESS_API.md "Chat, notifications, and staff read").
      id: "ops-express",
      section: "Work",
      label: "Express",
      icon: "group-express",
      items: [
        {
          id: "ops-express-price-changes",
          href: "/ops/express-price-changes",
          label: "Price changes",
          title: "Express price changes",
          icon: "price-changes",
          ready: true,
          placeholderBody: "",
        },
        {
          // The File replaced log (gridgo-api#532): observe only.
          id: "ops-express-file-replacements",
          href: "/ops/express-file-replacements",
          label: "File replaced",
          title: "Express file replaced",
          icon: "file-replacements",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "ops-people",
      section: "Manage",
      label: "People & shops",
      icon: "group-people",
      items: [
        {
          // Shops taking jobs before GRIDGO checks their papers (gridgo-api#411).
          id: "ops-shop-verification",
          href: "/ops/shop-verification",
          label: "Shop verification",
          title: "Shop verification",
          icon: "shop-verification",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-rankings",
          href: "/ops/rankings",
          label: "Shop rankings",
          title: "Shop rankings",
          icon: "rankings",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-top-shop-stickers",
          href: "/ops/top-shop-stickers",
          label: "Top Shop stickers",
          title: "Top Shop stickers",
          icon: "stickers",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-shop-hours",
          href: "/ops/shop-hours",
          label: "Shop hours",
          title: "Shop hours",
          icon: "shop-hours",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-shop-performance",
          href: "/ops/shop-performance",
          label: "Shop performance",
          title: "Shop performance",
          icon: "performance",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-late-production",
          href: "/ops/late-production",
          label: "Late production",
          title: "Late production",
          icon: "lapses",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-shop-changes",
          href: "/ops/shop-changes",
          label: "Dropouts & delays",
          title: "Shop dropouts and delays",
          icon: "dropouts",
          ready: true,
          placeholderBody: "",
          count: "shop-changes-needs-ops",
        },
        {
          id: "ops-organizations",
          href: "/ops/organizations",
          label: "Organizations",
          title: "Organizations",
          icon: "organizations",
          ready: true,
          placeholderBody: "",
        },
        {
          // Partner organizations and the member perk (issue report F67EAE25).
          id: "ops-partner-organizations",
          href: "/ops/partner-organizations",
          label: "Partners",
          title: "Partners",
          icon: "partner-organizations",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-founding-testers",
          href: "/ops/founding-testers",
          label: "Founding Users",
          title: "Founding Users",
          icon: "founding-testers",
          ready: true,
          placeholderBody: "",
        },
        {
          // Invite a friend referrals (gridgo-api#596, docs/INVITE_FRIEND_API.md).
          id: "ops-referrals",
          href: "/ops/referrals",
          label: "Referrals",
          title: "Invite a friend referrals",
          icon: "referrals",
          ready: true,
          placeholderBody: "",
        },
        {
          // Google Play's 14-day closed test (gridgo-api docs/TESTER_PROGRAM_API.md).
          id: "ops-play-testers",
          href: "/ops/play-testers",
          label: "Play testers",
          title: "Google Play testers",
          icon: "play-testers",
          ready: true,
          placeholderBody: "",
        },
        {
          // The website's Android waitlist (gridgo-api docs/EARLY_ACCESS_API.md).
          id: "ops-early-access",
          href: "/ops/early-access",
          label: "Early access",
          title: "Early access",
          icon: "early-access",
          ready: true,
          placeholderBody: "",
          count: "early-access-waiting",
        },
      ],
    },
    {
      id: "ops-money",
      section: "Manage",
      label: "Money",
      icon: "group-money",
      items: [
        {
          id: "ops-payouts",
          href: "/ops/payouts",
          label: "Supplier payouts",
          title: "Supplier payouts",
          icon: "payouts",
          ready: true,
          placeholderBody: "",
        },
        {
          // Daily shop balances, the 4 PM run and Pay GRIDGO (gridgo-api#416),
          // and the Riders tab: daily rider payouts at the same time (gridgo-api#509).
          id: "ops-shop-money",
          href: "/ops/shop-money",
          label: "Daily payouts",
          // The rail label: the longer "…for shops and riders" clipped on a phone,
          // and the page's Shops and Riders tabs already say it.
          title: "Daily payouts",
          icon: "shop-money",
          ready: true,
          placeholderBody: "",
          count: "shop-money-open",
        },
        {
          id: "ops-supplier-invoices",
          href: "/ops/supplier-invoices",
          label: "Supplier invoices",
          title: "Supplier invoices",
          icon: "invoices",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-held-payments",
          href: "/ops/held-payments",
          label: "Held payments",
          title: "Held payments",
          icon: "held-payments",
          orderDesk: "heldPayments",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-refunds",
          href: "/ops/refunds",
          label: "Client refunds",
          title: "Client refunds",
          icon: "refunds",
          ready: true,
          placeholderBody: "",
          count: "refunds-waiting",
        },
        {
          id: "ops-cash",
          href: "/ops/cash",
          label: "Cash on delivery",
          title: "Cash on delivery",
          icon: "cash",
          ready: true,
          placeholderBody: "",
          count: "cash-topups-waiting",
        },
        {
          id: "ops-claims",
          href: "/ops/claims",
          label: "Claims & holds",
          title: "Claims & payout holds",
          icon: "claims",
          ready: true,
          placeholderBody: "",
          count: "claims-open",
        },
      ],
    },
    {
      id: "ops-marketing",
      section: "Manage",
      label: "Marketing",
      icon: "group-marketing",
      items: [
        {
          id: "ops-promotions",
          href: "/ops/promotions",
          label: "Promotions",
          title: "Promotions",
          icon: "promotions",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-vouchers",
          href: "/ops/vouchers",
          label: "Vouchers",
          title: "Vouchers",
          icon: "vouchers",
          ready: true,
          placeholderBody: "",
        },
        {
          // Partner cards rotating with Reorder on the client's Home (gridgo-client#402).
          id: "ops-home-promos",
          href: "/ops/home-promos",
          label: "Home promos",
          title: "Home promos",
          icon: "home-promos",
          ready: true,
          placeholderBody: "",
        },
        {
          // The client Home row: approved products GRIDGO chooses to show.
          id: "ops-featured-prints",
          href: "/ops/featured-prints",
          label: "Featured Prints",
          title: "Featured Prints",
          icon: "featured-prints",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      // Legal library, consent evidence and the manual privacy queue
      // (gridgo-api#202, LEGAL_API.md). Operations reads the library;
      // only Super Admin edits and publishes. Account deletion is a privacy request too.
      id: "ops-legal",
      section: "Manage",
      label: "Legal & privacy",
      icon: "group-legal",
      items: [
        {
          id: "ops-legal-documents",
          href: "/ops/legal",
          label: "Legal documents",
          title: "Legal documents",
          icon: "legal",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-legal-acceptances",
          href: "/ops/acceptance-log",
          label: "Acceptance log",
          title: "Acceptance log",
          icon: "acceptances",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "ops-privacy-requests",
          href: "/ops/privacy-requests",
          label: "Privacy requests",
          title: "Privacy requests",
          icon: "privacy",
          ready: true,
          placeholderBody: "",
          count: "privacy-requests-open",
        },
        { id: "ops-account-deletion", href: "/ops/account-deletion", label: "Account deletion", title: "Account deletion", icon: "account-deletion", ready: true, placeholderBody: "" },
      ],
    },
  ],
  super_admin: [
    {
      id: "admin-top",
      section: "Desk",
      items: [
        {
          id: "admin-overview",
          href: "/admin/overview",
          label: "Overview",
          title: "Platform overview",
          icon: "overview",
          ready: true,
          placeholderBody: "",
        },
        {
          // The same queue Operations works from (OrdersQueue); its rows open
          // the order in /admin. Waiting-on-Operations count, like /ops.
          id: "admin-orders",
          href: "/admin/orders",
          label: "Orders",
          title: "Orders",
          icon: "qa",
          ready: true,
          placeholderBody: "",
          count: "orders-waiting",
        },
        {
          id: "admin-big-orders",
          href: "/admin/big-orders",
          label: "Big orders",
          title: "Big orders",
          icon: "big-orders",
          orderDesk: "bigOrders",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-chat",
          href: "/admin/chat",
          label: "Chat",
          title: "Support chat",
          icon: "chat",
          ready: true,
          placeholderBody: "",
          count: "chat-unread",
        },
        {
          id: "admin-order-chats",
          href: "/admin/order-chats",
          label: "Order chats",
          title: "Order chats",
          icon: "order-chats",
          ready: true,
          placeholderBody: "",
          count: "order-chats-unread",
        },
      ],
    },
    {
      // Order work that waits on a person, after the Orders queue itself.
      id: "admin-work",
      section: "Work",
      label: "Work queue",
      icon: "group-queue",
      items: [
        {
          id: "admin-quotes",
          href: "/admin/quotes",
          label: "Quotes",
          title: "Quotes",
          icon: "quotes",
          ready: true,
          placeholderBody: "",
          count: "quotes-waiting",
        },
        {
          // Sample First: a paid sample, then the batch at a held price
          // (SAMPLE_FIRST_API.md in gridgo-api). Read-only; clients decide.
          id: "admin-sample-batches",
          href: "/admin/sample-batches",
          label: "Sample batches",
          title: "Sample batches",
          icon: "sample-batches",
          ready: true,
          placeholderBody: "",
        },
        {
          // The same desk as Operations': no rider is called until the
          // shop's finished, unpacked work is approved.
          id: "admin-finished-work",
          href: "/admin/finished-work",
          label: "Finished work",
          title: "Finished work",
          icon: "finished-work",
          ready: true,
          placeholderBody: "",
          count: "finished-work-waiting",
        },
        {
          id: "admin-colour-price-checks",
          href: "/admin/colour-price-checks",
          label: "Colour price checks",
          title: "Colour price checks",
          icon: "colour-price-checks",
          ready: true,
          placeholderBody: "",
          count: "colour-price-checks-waiting",
        },
        {
          id: "admin-shop-changes",
          href: "/admin/shop-changes",
          label: "Dropouts & delays",
          title: "Shop dropouts and delays",
          icon: "dropouts",
          ready: true,
          placeholderBody: "",
          count: "shop-changes-needs-ops",
        },
        {
          id: "admin-issue-reports",
          href: "/admin/issue-reports",
          label: "Issue reports",
          title: "Issue reports",
          icon: "reports",
          ready: true,
          placeholderBody: "",
          count: "issue-reports-new",
        },
        {
          id: "admin-survey-responses",
          href: "/admin/survey-responses",
          label: "Survey responses",
          title: "Survey responses",
          icon: "surveys",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "admin-field",
      section: "Work",
      label: "Field & delivery",
      icon: "group-field",
      items: [
        {
          id: "admin-riders",
          href: "/admin/riders",
          label: "Riders",
          title: "Rider locations",
          icon: "riders",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-handoff-reminders",
          href: "/admin/handoff-reminders",
          label: "Handoff reminders",
          title: "Rider handoff reminders",
          icon: "handoff-reminders",
          ready: true,
          placeholderBody: "",
        },
        {
          // One screen per rider: documents, plate, license, commission-free
          // dates; Approve or Ask re-upload (issue report 3D146B7C).
          id: "admin-rider-reviews",
          href: "/admin/rider-reviews",
          label: "Rider review",
          title: "Rider review",
          icon: "rider-reviews",
          ready: true,
          placeholderBody: "",
          count: "rider-reviews-waiting",
        },
        {
          // Mounts the Operations page; its order links stay in /admin.
          id: "admin-escalations",
          href: "/admin/escalations",
          label: "Pickup escalations",
          title: "Pickup escalations",
          icon: "escalations",
          ready: true,
          placeholderBody: "",
          count: "escalations-open",
        },
        {
          id: "admin-hub",
          href: "/admin/hub",
          label: "Hub pick-up",
          title: "Hub pick-up",
          icon: "hub",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-zones",
          href: "/admin/zones",
          label: "Delivery zones",
          title: "Delivery zones",
          icon: "zones",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      // Express: what happened on the fast lane. Read-only for both trees
      // (gridgo-api#529, EXPRESS_API.md "Chat, notifications, and staff read").
      id: "admin-express",
      section: "Work",
      label: "Express",
      icon: "group-express",
      items: [
        {
          id: "admin-express-price-changes",
          href: "/admin/express-price-changes",
          label: "Price changes",
          title: "Express price changes",
          icon: "price-changes",
          ready: true,
          placeholderBody: "",
        },
        {
          // The File replaced log (gridgo-api#532): observe only.
          id: "admin-express-file-replacements",
          href: "/admin/express-file-replacements",
          label: "File replaced",
          title: "Express file replaced",
          icon: "file-replacements",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "admin-people",
      section: "Manage",
      label: "People & shops",
      icon: "group-people",
      items: [
        {
          id: "admin-verification",
          href: "/admin/verification",
          label: "Accreditation",
          title: "Accreditation",
          icon: "verification",
          ready: true,
          placeholderBody: "",
          count: "signups-waiting",
        },
        {
          // Shops taking jobs before GRIDGO checks their papers (gridgo-api#411).
          id: "admin-shop-verification",
          href: "/admin/shop-verification",
          label: "Shop verification",
          title: "Shop verification",
          icon: "shop-verification",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-roles",
          href: "/admin/roles",
          label: "Roles",
          title: "Roles",
          icon: "roles",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-staff",
          href: "/admin/staff",
          label: "Staff",
          title: "Staff",
          icon: "staff",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-organizations",
          href: "/admin/organizations",
          label: "Organizations",
          title: "Organizations",
          icon: "organizations",
          ready: true,
          placeholderBody: "",
        },
        {
          // Partner organizations and the member perk (issue report F67EAE25).
          id: "admin-partner-organizations",
          href: "/admin/partner-organizations",
          label: "Partners",
          title: "Partners",
          icon: "partner-organizations",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-founding-testers",
          href: "/admin/founding-testers",
          label: "Founding Users",
          title: "Founding Users",
          icon: "founding-testers",
          ready: true,
          placeholderBody: "",
        },
        {
          // Invite a friend referrals (gridgo-api#596, docs/INVITE_FRIEND_API.md).
          id: "admin-referrals",
          href: "/admin/referrals",
          label: "Referrals",
          title: "Invite a friend referrals",
          icon: "referrals",
          ready: true,
          placeholderBody: "",
        },
        {
          // Google Play's 14-day closed test (gridgo-api docs/TESTER_PROGRAM_API.md).
          id: "admin-play-testers",
          href: "/admin/play-testers",
          label: "Play testers",
          title: "Google Play testers",
          icon: "play-testers",
          ready: true,
          placeholderBody: "",
        },
        {
          // The website's Android waitlist (gridgo-api docs/EARLY_ACCESS_API.md).
          id: "admin-early-access",
          href: "/admin/early-access",
          label: "Early access",
          title: "Early access",
          icon: "early-access",
          ready: true,
          placeholderBody: "",
          count: "early-access-waiting",
        },
        {
          id: "admin-shop-hours",
          href: "/admin/shop-hours",
          label: "Shop hours",
          title: "Shop hours",
          icon: "shop-hours",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-top-shop-stickers",
          href: "/admin/top-shop-stickers",
          label: "Top Shop stickers",
          title: "Top Shop stickers",
          icon: "stickers",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-shop-performance",
          href: "/admin/shop-performance",
          label: "Shop performance",
          title: "Shop performance",
          icon: "performance",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-late-production",
          href: "/admin/late-production",
          label: "Late production",
          title: "Late production",
          icon: "lapses",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "admin-catalog",
      section: "Manage",
      label: "Catalogue",
      icon: "group-catalog",
      items: [
        {
          id: "admin-catalogue",
          href: "/admin/catalogue",
          label: "Catalogue & taxonomy",
          title: "Catalogue & taxonomy",
          icon: "catalogue",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-listing-reviews",
          href: "/admin/listing-reviews",
          label: "Listing reviews",
          title: "Listing reviews",
          icon: "listing-reviews",
          ready: true,
          placeholderBody: "",
          count: "listing-reviews-waiting",
        },
        {
          id: "admin-product-setup",
          href: "/admin/product-setup",
          label: "Product setup",
          title: "Product setup",
          icon: "product-setup",
          ready: true,
          placeholderBody: "",
          count: "product-setup-waiting",
        },
        {
          id: "admin-supplier-products",
          href: "/admin/supplier-products",
          label: "Supplier products",
          title: "Supplier products",
          icon: "products",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "admin-money",
      section: "Manage",
      label: "Money",
      icon: "group-money",
      items: [
        {
          id: "admin-finance",
          href: "/admin/finance",
          label: "Finance",
          title: "Finance",
          icon: "finance",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-pricing",
          href: "/admin/pricing",
          label: "Pricing",
          title: "Pricing",
          icon: "pricing",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-shop-money",
          href: "/admin/shop-money",
          label: "Daily payouts",
          // The rail label: the longer "…for shops and riders" clipped on a phone,
          // and the page's Shops and Riders tabs already say it.
          title: "Daily payouts",
          icon: "shop-money",
          ready: true,
          placeholderBody: "",
          count: "shop-money-open",
        },
        {
          id: "admin-supplier-invoices",
          href: "/admin/supplier-invoices",
          label: "Supplier invoices",
          title: "Supplier invoices",
          icon: "invoices",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-held-payments",
          href: "/admin/held-payments",
          label: "Held payments",
          title: "Held payments",
          icon: "held-payments",
          orderDesk: "heldPayments",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-refunds",
          href: "/admin/refunds",
          label: "Client refunds",
          title: "Client refunds",
          icon: "refunds",
          ready: true,
          placeholderBody: "",
          count: "refunds-waiting",
        },
        {
          id: "admin-cash",
          href: "/admin/cash",
          label: "Cash on delivery",
          title: "Cash on delivery",
          icon: "cash",
          ready: true,
          placeholderBody: "",
          count: "cash-topups-waiting",
        },
      ],
    },
    {
      // What clients see promoted, and the push megaphone last.
      id: "admin-marketing",
      section: "Manage",
      label: "Marketing",
      icon: "group-marketing",
      items: [
        {
          id: "admin-promotions",
          href: "/admin/promotions",
          label: "Promotions",
          title: "Promotions",
          icon: "promotions",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-vouchers",
          href: "/admin/vouchers",
          label: "Vouchers",
          title: "Vouchers",
          icon: "vouchers",
          ready: true,
          placeholderBody: "",
        },
        {
          // Partner cards rotating with Reorder on the client's Home (gridgo-client#402).
          id: "admin-home-promos",
          href: "/admin/home-promos",
          label: "Home promos",
          title: "Home promos",
          icon: "home-promos",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-featured-prints",
          href: "/admin/featured-prints",
          label: "Featured Prints",
          title: "Featured Prints",
          icon: "featured-prints",
          ready: true,
          placeholderBody: "",
        },
        // Last on purpose. This is the one control here that reaches outside the
        // platform onto people's phones, and it cannot be undone — it should take
        // a deliberate trip down the group, not sit under the cursor.
        {
          id: "admin-broadcast",
          href: "/admin/broadcast",
          label: "Broadcast",
          title: "Push broadcast",
          icon: "broadcast",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      // Legal library, consent evidence and the manual privacy queue
      // (gridgo-api#202, LEGAL_API.md). Operations reads the library;
      // only Super Admin edits and publishes. Account deletion is a privacy request too.
      id: "admin-legal",
      section: "Platform",
      label: "Legal & privacy",
      icon: "group-legal",
      items: [
        {
          id: "admin-legal-documents",
          href: "/admin/legal",
          label: "Legal documents",
          title: "Legal documents",
          icon: "legal",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-legal-acceptances",
          href: "/admin/acceptance-log",
          label: "Acceptance log",
          title: "Acceptance log",
          icon: "acceptances",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-privacy-requests",
          href: "/admin/privacy-requests",
          label: "Privacy requests",
          title: "Privacy requests",
          icon: "privacy",
          ready: true,
          placeholderBody: "",
          count: "privacy-requests-open",
        },
        {
          id: "admin-account-deletion",
          href: "/admin/account-deletion",
          label: "Account deletion",
          title: "Account deletion",
          icon: "account-deletion",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
    {
      id: "admin-system",
      section: "Platform",
      label: "System",
      icon: "group-system",
      items: [
        {
          id: "admin-settings",
          href: "/admin/settings",
          label: "Operational settings",
          title: "Operational settings",
          icon: "settings",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-express-settings",
          href: "/admin/express-settings",
          label: "Express settings",
          title: "Express settings",
          icon: "express",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-audit",
          href: "/admin/audit",
          label: "Audit",
          title: "Audit log",
          icon: "audit",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-planning",
          href: "/admin/planning",
          label: "Planning calendar",
          title: "Planning calendar",
          icon: "planning",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-season-windows",
          href: "/admin/season-windows",
          label: "Season windows",
          title: "Season windows",
          icon: "seasons",
          ready: true,
          placeholderBody: "",
        },
        {
          id: "admin-tracker",
          href: "/admin/tracker",
          label: "Tracker",
          title: "Tracker",
          icon: "tracker",
          ready: true,
          placeholderBody: "",
          count: "tracker-needs-decision",
        },
        {
          id: "admin-file-retention",
          href: "/admin/file-retention",
          label: "File retention",
          title: "File retention",
          icon: "retention",
          ready: true,
          placeholderBody: "",
        },
      ],
    },
  ],
};

/** One headed run of groups, in rail order. */
export type NavSection = {
  label: string;
  groups: readonly NavGroup[];
};

/** Consecutive groups with the same `section` share one heading. */
export function navSectionsForRole(
  role: Role | string,
  scope: NavScope = {},
): readonly NavSection[] {
  const sections: { label: string; groups: NavGroup[] }[] = [];
  for (const group of navGroupsForRole(role, scope)) {
    const last = sections[sections.length - 1];
    if (last && last.label === group.section) last.groups.push(group);
    else sections.push({ label: group.section, groups: [group] });
  }
  return sections;
}

function flattenNavGroups(groups: readonly NavGroup[]): readonly NavItem[] {
  return groups.flatMap((group) => group.items);
}

/** Flat item list derived from `ROLE_NAV_GROUPS` — titles, helpers, tests. */
export const ROLE_NAV: Record<PortalRole, readonly NavItem[]> = {
  supplier: flattenNavGroups(ROLE_NAV_GROUPS.supplier),
  ops_admin: flattenNavGroups(ROLE_NAV_GROUPS.ops_admin),
  super_admin: flattenNavGroups(ROLE_NAV_GROUPS.super_admin),
};

export function isPortalRole(role: Role | string): role is PortalRole {
  return role === "supplier" || role === "ops_admin" || role === "super_admin";
}

/**
 * Who is reading the rail beyond their role. A test operations login is an
 * Operations membership the API fences to test data
 * (`gridgoph/gridgo-api` docs/REVIEW_DATA_API.md).
 */
export type NavScope = {
  designPreview?: boolean;
  orderDesks?: { bigOrders: boolean; heldPayments: boolean };
  testOperations?: boolean;
  /**
   * A shop Staff login (`shop.role === "staff"` on `/auth/me/supplier`). The
   * API refuses every Owner-only route (`403 shop_owner_required`); this keeps
   * the rail and the address bar from leading there.
   */
  shopStaff?: boolean;
  /** A shop Manager (`shop.role === "manager"`); implies `shopStaff`. */
  shopManager?: boolean;
};

/**
 * Everything a shop's Staff may open: receiving and processing orders. Prices,
 * products, production times, hours, profile, payouts, earnings, reports and
 * the team stay with the Owner (gridgo-api docs/SHOP_TEAM_API.md).
 */
export const SHOP_STAFF_NAV_IDS: ReadonlySet<string> = new Set([
  "supplier-today",
  "supplier-board",
  "supplier-jobs",
  // Client and rider chats: GRIDGO answers `/me/shop-chats` and the order
  // chats to Staff and Managers (gridgo-api `staffRouteAllowed`). The GRIDGO
  // support chat stays the Owner's; the Messages page hides it for them.
  "supplier-chat",
  // Read-only shop status and the positive team view (gridgoph/gridgo-web#328).
  "supplier-my-shop",
  "supplier-team",
]);

/**
 * A shop Manager: Staff's pages plus the schedule, products, hours and staff
 * (the API's Manager allowlist, gridgo-api docs/SHOP_TEAM_API.md). Never Money.
 */
export const SHOP_MANAGER_NAV_IDS: ReadonlySet<string> = new Set([
  ...SHOP_STAFF_NAV_IDS,
  "supplier-schedule",
  "supplier-catalogue",
  "supplier-shop-hours",
]);

/** Pages outside the rail that Staff may still open. */
const SHOP_STAFF_EXTRA_PATHS: readonly string[] = [
  "/supplier/phone-app",
  "/supplier/notice",
  "/supplier/clients-waiting",
];

/**
 * Guided setup after sign-up (gridgoph/gridgo-web#328): a Manager sets hours
 * and staff there and sends the owner the claim link. Never Staff.
 */
const SHOP_MANAGER_EXTRA_PATHS: readonly string[] = ["/supplier/setup"];

/** Where a Staff login lands, and where the logo and refusals send them. */
export const SHOP_STAFF_HOME = "/supplier/dashboard";

/**
 * Whether a Staff (or, with `manager`, a Manager) login may open `pathname`.
 * Anything else in the supplier tree shows "Owner only" without reading, so a
 * typed address does nothing.
 */
export function shopStaffAllowsPath(pathname: string, manager = false, designPreview = false): boolean {
  const path = pathname.replace(/\/+$/, "");
  if (path === "/supplier" || (designPreview && path === "/supplier/paper-prices")) return true;
  const allowed = [
    ...navForRole("supplier", { shopStaff: true, shopManager: manager }).map((item) => item.href),
    ...SHOP_STAFF_EXTRA_PATHS,
    ...(manager ? SHOP_MANAGER_EXTRA_PATHS : []),
  ];
  return allowed.some((href) => path === href || path.startsWith(`${href}/`));
}

/**
 * The Operations pages a test operations login needs to run a test order end
 * to end, plus the review-only partner desk, rider review, shop map visibility and test
 * riders' daily payouts, the test big order queue and simulated held payments.
 * No shop money or other money desks,
 * legal and privacy, account deletion, issue reports or shop administration. The API refuses the rest
 * (`403 test_operations_forbidden`); this list keeps the rail and the address
 * bar from leading there.
 */
export const TEST_OPERATIONS_NAV_IDS: ReadonlySet<string> = new Set([
  "ops-overview",
  "ops-chat",
  "ops-order-chats",
  "ops-orders",
  "ops-big-orders",
  "ops-held-payments",
  "ops-finished-work",
  "ops-approvals",
  "ops-listing-reviews",
  "ops-colour-price-checks",
  // The API lists only test orders' price changes to this login.
  "ops-express-price-changes",
  // Likewise only test orders' file replacements (the API's test-operations list).
  "ops-express-file-replacements",
  "ops-dispatch",
  "ops-riders",
  // The API reads and decides only test riders' cases for this login.
  "ops-rider-reviews",
  // Each shop's page, to set who sees a test shop on the map (gridgo-web#381).
  // The API scopes the list to test shops and keeps Temporarily closed.
  "ops-shop-hours",
  "ops-hub",
  "ops-escalations",
  // Daily payouts opens on its Riders tab only: the API lists and decides test
  // riders' payouts for this login and refuses the Shops desk (gridgo-api#509).
  "ops-shop-money",
  // Review-only: the API lists only test organizations to this login and keeps
  // every partnership and perk write with Super Admin.
  "ops-partner-organizations",
]);

export function navGroupsForRole(
  role: Role | string,
  scope: NavScope = {},
): readonly NavGroup[] {
  if (!isPortalRole(role)) return [];
  const desks = scope.orderDesks;
  let groups = desks
    ? ROLE_NAV_GROUPS[role].map((group) => ({
        ...group,
        items: group.items.filter((item) => !item.orderDesk || desks[item.orderDesk]),
      }))
    : ROLE_NAV_GROUPS[role];
  if (scope.designPreview && !scope.testOperations) {
    const tree = role === "super_admin" ? "admin" : role === "ops_admin" ? "ops" : "supplier";
    const paper: NavItem = {
      id: `${tree}-paper-prices`, href: `/${tree}/paper-prices`,
      label: "Paper and prices", title: "Paper and prices",
      icon: "pricing", ready: true, placeholderBody: "",
    };
    if (role === "supplier") {
      groups = groups.map(group => group.id === "supplier-shop"
        ? { ...group, items: group.items.flatMap(item => item.id === "supplier-catalogue" ? [item, paper] : [item]) }
        : group);
    }
    const supplier = role === "supplier";
    const productsTitle = supplier ? "Products" : "Product reviews";
    const products: NavItem = {
      id: `${tree}-preview-products`,
      href: supplier ? "/supplier/products" : `/${tree}/product-reviews`,
      label: productsTitle, title: productsTitle,
      icon: "preview-products", ready: true, placeholderBody: "",
    };
    const beside = supplier ? "supplier-catalogue" : `${tree}-listing-reviews`;
    groups = groups.map(group => ({
      ...group,
      items: group.items.flatMap(item => item.id === beside ? [products, item] : [item]),
    }));
    const id = `${tree}-shop-codes`;
    const page = role === "supplier" ? "my-shop-qr" : "shop-codes";
    const title = role === "supplier" ? "My shop QR" : "Shop codes";
    const codes: NavGroup = {
      id,
      section: role === "supplier" ? "" : "Manage",
      items: [{
        id, href: `/${tree}/${page}`, label: title, title,
        icon: "shop-code", ready: true, placeholderBody: "",
      }],
    };
    const photos: NavItem = {
      id: `${tree}-shop-photos`, href: `/${tree}/shop-photos`, label: "Shop photos",
      title: "Shop photos", icon: "shop-photos", ready: true, placeholderBody: "",
    };
    groups = groups.flatMap((group) => {
      if (group.id === "supplier-shop") return [{ ...group, items: [...group.items, photos] }];
      if (group.id !== `${tree}-money`) return [group];
      return role === "supplier" ? [codes, group] : [{ ...codes, items: [...codes.items, photos] }, { id: paper.id, section: "Manage", items: [paper] }, group];
    });
  }
  if ((scope.shopStaff || scope.shopManager) && role === "supplier") {
    const ids = scope.shopManager ? SHOP_MANAGER_NAV_IDS : SHOP_STAFF_NAV_IDS;
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => ids.has(item.id) || item.id === "supplier-paper-prices"),
      }))
      .filter((group) => group.items.length > 0);
  }
  if (!scope.testOperations || role !== "ops_admin") return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items
        .filter((item) => TEST_OPERATIONS_NAV_IDS.has(item.id))
        .map((item) => TEST_OPERATIONS_NAV_OVERRIDES[item.id]?.(item) ?? item),
    }))
    .filter((group) => group.items.length > 0);
}

/**
 * How an allowed rail row reads for a test operations login. Daily payouts
 * shows riders only there, so it drops its count: that count reads the shops
 * desk, which the API refuses this login.
 */
const TEST_OPERATIONS_NAV_OVERRIDES: Readonly<Record<string, (item: NavItem) => NavItem>> = {
  "ops-shop-money": (item) => ({ ...item, count: undefined }),
};

export function navForRole(
  role: Role | string,
  scope: NavScope = {},
): readonly NavItem[] {
  return flattenNavGroups(navGroupsForRole(role, scope));
}

/**
 * Whether a test operations login may open `pathname`: a rail page or a page
 * beneath one (an order's workspace under Orders). Everything else in the
 * Operations tree shows "Not available for test operations" without reading.
 */
export function testOperationsAllowsPath(pathname: string): boolean {
  if (pathname === "/ops" || pathname === "/ops/") return true;
  return navForRole("ops_admin", { testOperations: true }).some(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
}

/** Best matching nav item for a pathname (longest href prefix wins). */
export function navItemForPath(
  pathname: string,
  role?: Role | string | null,
  scope?: NavScope,
): NavItem | null {
  const pools: readonly NavItem[] = role
    ? navForRole(role, scope)
    : Object.values(ROLE_NAV).flat();

  let best: NavItem | null = null;
  for (const item of pools) {
    if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
      if (!best || item.href.length > best.href.length) best = item;
    }
  }
  return best;
}

export function contextTitleForPath(
  pathname: string,
  role?: Role | string | null,
): string {
  // Nested workspaces that share a list parent
  if (/^\/supplier\/jobs\/[^/]+\/files$/.test(pathname)) return "Job files";
  // A shop opens a job, not an order workspace (Operations' word).
  if (pathname.startsWith("/supplier/jobs/knocks/")) return "Knock";
  if (pathname.startsWith("/supplier/jobs/")) return "Job";
  if (pathname === "/supplier/catalogue/new") return "Custom product";
  if (pathname === "/supplier/catalogue/add") return "Add a listing";
  if (pathname === "/supplier/catalogue/ask") return "Ask GRIDGO";
  if (pathname === "/supplier/catalogue/setup") return "Let GRIDGO set it up";
  if (pathname === "/supplier/catalogue/check") return "Check your products";
  if (pathname === "/supplier/setup/ready") return "Setup done";
  if (pathname === "/supplier/setup") return "Set up your shop";
  if (pathname === "/supplier/phone-app") return "Phone app";
  // The rail says Capacity; the page says what it is for (shop redesign PR 12).
  if (pathname === "/supplier/capacity") return "How much you can make";
  if (pathname === "/supplier/notice") return "Opening update";
  if (pathname === "/supplier/clients-waiting") return "Clients waiting";
  if (pathname.startsWith("/supplier/catalogue/")) return "Product";
  if (pathname === "/admin/catalogue/jobs/new") return "Add print job";
  if (pathname.startsWith("/admin/catalogue/jobs/")) return "Print job";
  if (pathname === "/admin/catalogue/categories/new") return "Add category";
  if (pathname.startsWith("/admin/catalogue/categories/")) return "Category";
  if (pathname === "/ops/settings" || pathname === "/ops/audit")
    return "Super Admin only";
  if (pathname === "/admin/catalogue/big-order-limits" || pathname === "/ops/big-orders/limits")
    return "Big order limits";
  if (/^\/(ops|admin)\/big-orders\/[^/]+$/.test(pathname)) return "Big order review";
  if (pathname.startsWith("/ops/orders/")) return "Order workspace";
  if (pathname.startsWith("/ops/payouts/")) return "Payout review";
  if (pathname.startsWith("/ops/refunds/") || pathname.startsWith("/admin/refunds/")) {
    return "Refund case";
  }
  if (/^\/(ops|admin)\/supplier-products\/[^/]+/.test(pathname))
    return "Supplier product";
  if (/^\/(ops|admin)\/product-setup\/templates\/new$/.test(pathname)) return "New template";
  if (/^\/(ops|admin)\/product-setup\/templates\/[^/]+/.test(pathname)) return "Product template";
  if (/^\/(ops|admin)\/product-setup\/shops\/[^/]+/.test(pathname)) return "Shop products";
  if (/^\/(ops|admin)\/rider-reviews\/[^/]+/.test(pathname)) return "Rider";
  if (/^\/(ops|admin)\/quotes\/[^/]+/.test(pathname)) return "Quote request";
  if (/^\/(ops|admin)\/sample-batches\/[^/]+/.test(pathname)) return "Sample batch";
  if (pathname.startsWith("/admin/vouchers/")) return "Voucher campaign";
  if (/^\/(ops|admin)\/home-promos\/new$/.test(pathname)) return "New Home promo";
  if (/^\/(ops|admin)\/home-promos\/[^/]+/.test(pathname)) return "Home promo";
  if (/^\/(ops|admin)\/founding-testers\/[^/]+/.test(pathname)) return "Client account";
  if (/^\/(ops|admin)\/legal\/[^/]+/.test(pathname)) return "Legal document";
  if (/^\/(ops|admin)\/organizations\/[^/]+\/statement$/.test(pathname)) {
    return "Organization statement";
  }
  if (pathname === "/admin/partner-organizations/standard-perk") return "Perk";
  if (/^\/admin\/partner-organizations\/[^/]+\/perk$/.test(pathname)) return "Perk";
  if (/^\/(ops|admin)\/partner-organizations\/[^/]+$/.test(pathname)) return "Partner";
  if (pathname.startsWith("/admin/orders/")) return "Order workspace";
  // One organization; its statement page below it has a title of its own.
  if (/^\/(ops|admin)\/organizations\/[^/]+\/?$/.test(pathname)) return "Organization";
  if (
    pathname.startsWith("/ops/late-production/") ||
    pathname.startsWith("/admin/late-production/")
  ) {
    return "Shop's late jobs";
  }
  if (/^\/(ops|admin)\/shop-hours\/[^/]+/.test(pathname)) return "Shop's hours";
  if (/^\/(ops|admin)\/shop-performance\/[^/]+/.test(pathname))
    return "Shop's performance";
  if (pathname === "/admin/escalations" || pathname.startsWith("/admin/escalations/")) {
    return "Pickup escalations";
  }

  const item = navItemForPath(pathname, role);
  if (item) return item.title;
  return "GRIDGO";
}
