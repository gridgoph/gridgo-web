import type { Notification, Role } from "@/lib/api/types";
import { SHOP_HOURS_NOTICE } from "@/lib/shop-hours";
import { clientTransferNotice } from "@/lib/shop-notices";

/**
 * Titles gridgo-api `order-flow-notices.js` sends to the staff handling a
 * large-order request. "Print request updated" is left out on purpose: it also
 * reports requests sent straight to a shop, which staff cannot open.
 */
const REQUEST_TEAM_NOTICES = new Set([
  "Request cancelled",
  "New request message",
  "Client counter",
  "Offer accepted",
  "Print request expired",
]);

const requestNoticeTitle = (title: string | undefined) =>
  (title ?? "").replace(/^\[Review data\]\s*/, "").trim();

/**
 * Where the inbox row should land.
 *
 * Super Admin stays inside `/admin` — RoleGate bounces `/ops/*` — so order,
 * escalation, and other operational slips have admin counterparts. Operations
 * keeps its existing `/ops/orders/:id` (and related) links.
 *
 * Unknown `ops_*` / `privileged_*` types still open a screen that role may use,
 * so a new API event is never a dead click while the portal catches up.
 */
export function notificationHref(role: Role, notification: Notification): string | null {
  const type = notification.type ?? "";

  if (role === "super_admin" || role === "ops_admin") {
    const tree = role === "super_admin" ? "admin" : "ops";
    // The price is reviewed on the listing, even though the notice carries an order ID.
    if (type === "express_price_pending_review") return `/${tree}/listing-reviews`;
    // These shop failure notices have no refund request to open in the inbox.
    if (
      notification.orderId &&
      (type === "refund_waiting" || type === "refund_simulated" || type === "refund_unpaid")
    )
      return `/${tree}/orders/${encodeURIComponent(notification.orderId)}`;
    if (type === "big_order_limit_updated")
      return tree === "admin" ? "/admin/catalogue/big-order-limits" : "/ops/big-orders/limits";
    if (type.startsWith("ops_big_order_")) {
      const target = notification.orderId ?? notification.orderFlowRequestId;
      return `/${tree}/big-orders` + (target ? `/${encodeURIComponent(target)}` : "");
    }
    // Staff also receive this event for requests sent directly to shops,
    // which are not in the staff queue. Only the notices the server sends to
    // the request's own team name a queue entry, so those open the request
    // (a cancelled one is not on the list's first view) and the rest the list.
    if (type === "order_flow_update") {
      const request = notification.orderFlowRequestId;
      return request && REQUEST_TEAM_NOTICES.has(requestNoticeTitle(notification.title))
        ? `/${tree}/big-orders/${encodeURIComponent(request)}`
        : `/${tree}/big-orders`;
    }
  }

  // These events carry no current shop ownership. The former shop loses order
  // access after replacement, while the new shop finds its offer in Jobs.
  if (role === "supplier") {
    if (
      type === "clients_waiting_recap" ||
      (type === "printer_demand" && notification.demandVersion === 3)
    )
      return "/supplier/clients-waiting";
    if (type === "express_knock") {
      return notification.knockId
        ? `/supplier/jobs/knocks/${encodeURIComponent(notification.knockId)}`
        : "/supplier/jobs";
    }
    if (type.startsWith("legal.")) return "/supplier/legal";
    if (
      type.startsWith("privacy.") ||
      type === "account_deletion_requested" ||
      type === "account_deletion_request_completed"
    )
      return "/supplier/privacy";
    if (type === "shop_recovery" || type === "order_reschedule_rematched")
      return "/supplier/jobs";
  }

  // Early access sign-ups and grants (EARLY_ACCESS_API.md) name no person:
  // a new sign-up is waiting work, a grant is history. Ahead of the account
  // sign-up rule, which matches any type containing "signup".
  if (type === "ops_early_access_signup" || type === "ops_early_access_granted") {
    const filter = type === "ops_early_access_granted" ? "?status=granted" : "";
    if (role === "super_admin") return `/admin/early-access${filter}`;
    if (role === "ops_admin") return `/ops/early-access${filter}`;
    return null;
  }

  // Rider document review (RIDER_ONBOARDING_API.md): every review-state
  // change reaches Operations and Super Admin with the rider's case. Ahead of
  // the sign-up rule, which matches any notice carrying an approval case.
  if (isRiderReview(type) && (role === "super_admin" || role === "ops_admin")) {
    const tree = role === "super_admin" ? "/admin" : "/ops";
    return notification.approvalCaseId
      ? `${tree}/rider-reviews/${encodeURIComponent(notification.approvalCaseId)}`
      : `${tree}/rider-reviews`;
  }

  // Rider payouts (RIDER_PAYOUTS_API.md) open the Riders tab of the daily
  // payouts desk, never the shop milestone payout page their order id would
  // otherwise pick. Ahead of the general payout rule. A changed payout QR
  // (`rider_payout_account_changed`) is a rider review notice, matched above.
  if (type.startsWith("rider_payout") && (role === "super_admin" || role === "ops_admin")) {
    const tree = role === "super_admin" ? "/admin" : "/ops";
    const status = type === "rider_payout_paid" ? "&status=paid" : type === "rider_payout_failed" ? "&status=failed" : "";
    return `${tree}/shop-money?tab=riders${status}`;
  }

  // Shop map visibility (SHOP_MAP_VISIBILITY_API.md): the notice names no
  // shop, so it opens the shop list where every shop's switches show. Ahead
  // of the sign-up rule: it carries the shop's approval case.
  if (type === "shop_map_visibility_updated" && (role === "super_admin" || role === "ops_admin")) {
    return role === "super_admin" ? "/admin/shop-hours" : "/ops/shop-hours";
  }

  // Cash on delivery (CASH_ON_DELIVERY_API.md). Top-up notices name no
  // order; every other cash notice opens the incidents the desk decides.
  if (type.startsWith("cash_") && (role === "super_admin" || role === "ops_admin")) {
    const tree = role === "super_admin" ? "/admin" : "/ops";
    return type.startsWith("cash_topup_") ? `${tree}/cash` : `${tree}/cash?tab=incidents`;
  }

  if (
    (type === "listing_suspended" || type === "listing_restored") &&
    role === "supplier"
  ) {
    return notification.catalogItemId
      ? `/supplier/catalogue/${encodeURIComponent(notification.catalogItemId)}`
      : "/supplier/catalogue";
  }

  // Product templates (gridgo-supplier#268, PRODUCT_TEMPLATES_API.md). The
  // notices name no product today, so each lands on the screen that lists it.
  const templateHref = productTemplateHref(role, type, notification.catalogItemId ?? null);
  if (templateHref !== undefined) return templateHref;

  // Listing review (gridgo-api#154). The notice names no listing, so staff
  // land on the desk and the shop on its board, where the standing shows.
  if (type === "catalog_review_pending" || type === "catalog_review_decided") {
    if (role === "super_admin") return "/admin/listing-reviews";
    if (role === "ops_admin") return "/ops/listing-reviews";
    if (role === "supplier") {
      return notification.catalogItemId
        ? `/supplier/catalogue/${encodeURIComponent(notification.catalogItemId)}`
        : "/supplier/catalogue";
    }
    return null;
  }

  // Monthly Top Shop awards and sticker deliveries (SHOP_LEADERBOARDS_API.md).
  // Shops get the award notice on their own account; staff open the sticker list.
  if (type === "shop_top_award" || type === "shop_top_sticker_delivered") {
    if (role === "super_admin") return "/admin/top-shop-stickers";
    if (role === "ops_admin") return "/ops/top-shop-stickers";
    return null;
  }

  // A shop's hours or temporary closure changed (gridgo-api#219). The notice
  // names no shop, so staff land on the list, sorted closed-for-now first.
  if (type === SHOP_HOURS_NOTICE) {
    if (role === "super_admin") return "/admin/shop-hours";
    if (role === "ops_admin") return "/ops/shop-hours";
    if (role === "supplier") return "/supplier/shop-hours";
    return null;
  }

  // A colour analysis left a draft cart page without a shop price
  // (gridgo-api docs/COLOUR_PRICING_API.md). Staff land on the queue.
  if (type === "colour_price_check") {
    if (role === "super_admin") return "/admin/colour-price-checks";
    if (role === "ops_admin") return "/ops/colour-price-checks";
    return null;
  }

  // Quote requests (gridgo-api#226): staff open the request the notice names,
  // or the Quotes desk when it names none.
  if (type.startsWith("ops_quote_")) {
    const tree = role === "super_admin" ? "admin" : role === "ops_admin" ? "ops" : null;
    if (!tree) return null;
    return notification.quoteRequestId
      ? `/${tree}/quotes/${encodeURIComponent(notification.quoteRequestId)}`
      : `/${tree}/quotes`;
  }

  // Someone saved the client Home row; staff land on the setting.
  if (type === "featured_prints_updated") {
    if (role === "super_admin") return "/admin/featured-prints";
    if (role === "ops_admin") return "/ops/featured-prints";
    return null;
  }

  if (isSupplierServiceDecision(type) && role === "supplier") {
    return "/supplier/catalogue";
  }

  if (isServiceReview(type)) {
    if (role === "super_admin") return "/admin/verification?tab=services";
    if (role === "ops_admin") return "/ops/service-lines";
  }

  if (type.startsWith("organization_logo.") || type === "member_perk.monthly_set") {
    const tree = role === "super_admin" ? "admin" : role === "ops_admin" ? "ops" : null;
    if (!tree) return null;
    return notification.organizationUserId
      ? `/${tree}/organizations/${encodeURIComponent(notification.organizationUserId)}`
      : `/${tree}/partner-organizations`;
  }

  // Partner, member and perk notices say what happened, never to whom: staff
  // land on that organization's totals, or the list for the standard perk.
  if (/^(organization_partner|member_perk|membership)\./.test(type)) {
    const tree = role === "super_admin" ? "admin" : role === "ops_admin" ? "ops" : null;
    if (!tree) return null;
    return notification.organizationUserId
      ? `/${tree}/partner-organizations/${encodeURIComponent(notification.organizationUserId)}`
      : `/${tree}/partner-organizations`;
  }

  // Organization reminders and Operations' own notices name the account.
  if (
    notification.organizationUserId &&
    (role === "super_admin" || role === "ops_admin")
  ) {
    const tree = role === "super_admin" ? "admin" : "ops";
    return `/${tree}/organizations/${encodeURIComponent(notification.organizationUserId)}`;
  }

  // A permit request is a decision on the business application.
  if (type === "client_application_document_requested") {
    if (role === "super_admin") return "/admin/verification";
    return null;
  }

  // Unclaimed pick-ups and paid redelivery requests are worked on the hub desk.
  if (isHub(type)) {
    if (role === "super_admin") return "/admin/hub";
    if (role === "ops_admin") return "/ops/hub";
  }

  // Staff invites and profile changes: Super Admin manages them.
  if (type.startsWith("staff_")) {
    if (role === "super_admin") return "/admin/staff";
    if (role === "ops_admin") return "/ops/overview";
    return null;
  }

  if (isSignup(notification)) {
    if (role === "super_admin") return "/admin/verification";
    return null;
  }

  // A shop's finished, unpacked work is decided on the Finished work desk,
  // with that order open. Every other handover notice falls through to the order.
  if (type === "order_finished_review_required" && notification.orderId) {
    const order = encodeURIComponent(notification.orderId);
    if (role === "super_admin") return `/admin/finished-work?order=${order}`;
    if (role === "ops_admin") return `/ops/finished-work?order=${order}`;
  }

  // A pickup escalation opens its order, where the counter check shows the
  // count, the six checks, the photos and the Resolve action together. Only
  // a notice without an order falls back to the escalations queue.
  if (isEscalation(type)) {
    if (notification.orderId) {
      if (role === "super_admin") return `/admin/orders/${notification.orderId}`;
      if (role === "ops_admin") return `/ops/orders/${notification.orderId}`;
    }
    if (role === "super_admin") return "/admin/escalations";
    if (role === "ops_admin") return "/ops/escalations";
  }

  if (isRoleEvent(type)) {
    if (role === "super_admin") return "/admin/roles";
    if (role === "ops_admin") return "/ops/overview";
    if (role === "supplier") return "/supplier/dashboard";
    return null;
  }

  // Voucher activity and expiry reminders (gridgo-api#204) name no account
  // or order for staff: Super Admin lands on the activity log, Operations on
  // its read-only lookup.
  if (type.startsWith("voucher_")) {
    if (role === "super_admin") return "/admin/vouchers?tab=activity";
    if (role === "ops_admin") return "/ops/vouchers";
    return null;
  }

  // Home promo edits (gridgo-client#402) open the Home promos page in the reader's tree.
  if (type === "home_promotion_updated") {
    if (role === "super_admin") return "/admin/home-promos";
    if (role === "ops_admin") return "/ops/home-promos";
    return null;
  }

  // Founding User reminders and awards (gridgo-api#293) name no client for
  // staff, so staff land on the progress view in their own tree.
  if (type.startsWith("founding_tester_")) {
    if (role === "super_admin") return "/admin/founding-testers";
    if (role === "ops_admin") return "/ops/founding-testers";
    return null;
  }

  // Tester reward and invite updates (gridgo-client#323) name no client
  // either: staff land on the matching tab of the same page.
  if (type.startsWith("tester_reward_") || type.startsWith("tester_invite_")) {
    const tab = type.startsWith("tester_reward_") ? "rewards" : "invites";
    if (role === "super_admin") return `/admin/founding-testers?tab=${tab}`;
    if (role === "ops_admin") return `/ops/founding-testers?tab=${tab}`;
    return null;
  }

  // Invite a friend referral updates (gridgo-api#596): staff land on Referrals.
  if (type.startsWith("referral_")) {
    if (role === "super_admin") return "/admin/referrals";
    if (role === "ops_admin") return "/ops/referrals";
    return null;
  }

  // Client refund notices name the order, not the request, so staff land on
  // the refund inbox with that order and it opens the request. The shop's copy
  // falls through to its job, where the settled payout shows. A shop
  // settlement payout notice is money for Operations: it goes to the refund
  // too, where that payout is recorded.
  if (isRefund(type) && notification.orderId) {
    const order = encodeURIComponent(notification.orderId);
    if (role === "super_admin") return `/admin/refunds?order=${order}`;
    if (role === "ops_admin") return `/ops/refunds?order=${order}`;
  }

  if (type.includes("credit") && role === "super_admin") {
    return "/admin/overview";
  }

  if (
    type === "account_deletion_requested" ||
    type === "account_deletion_request_completed"
  ) {
    return role === "super_admin"
      ? "/admin/account-deletion"
      : role === "ops_admin"
        ? "/ops/account-deletion"
        : null;
  }

  // Legal library and privacy queue (LEGAL_API.md). The notice names no
  // document or person, so staff land on the screen that lists them.
  if (type === "legal.accepted") {
    if (role === "super_admin") return "/admin/acceptance-log";
    if (role === "ops_admin") return "/ops/acceptance-log";
    return null;
  }
  if (type.startsWith("legal.")) {
    if (role === "super_admin") return "/admin/legal";
    if (role === "ops_admin") return "/ops/legal";
    return null;
  }
  if (type.startsWith("privacy.")) {
    if (role === "super_admin") return "/admin/privacy-requests";
    if (role === "ops_admin") return "/ops/privacy-requests";
    return null;
  }

  // Post-order survey (SURVEY_API.md). Only Super Admin can read answers, so
  // a submission opens that response there; Operations' copy, and the
  // opened/skipped notices that carry no answer, fall through to the order.
  if (
    type === "order_survey_submitted" &&
    role === "super_admin" &&
    notification.orderId
  ) {
    return `/admin/survey-responses?response=${encodeURIComponent(notification.orderId)}`;
  }

  // Supplier invoices (SUPPLIER_INVOICES_API.md): a scan, an entry, a
  // correction or a collection opens that order's invoice on the desk, which
  // finds the month it counts in.
  if (type.startsWith("supplier_invoice_") && notification.orderId) {
    const order = encodeURIComponent(notification.orderId);
    if (role === "super_admin") return `/admin/supplier-invoices?order=${order}`;
    if (role === "ops_admin") return `/ops/supplier-invoices?order=${order}`;
  }

  // A shop performance notice names only its order (SUPPLIER_PERFORMANCE_API.md):
  // staff land on the list, which opens the shop holding that order. The
  // shop's own copy falls through to its job.
  if (type === "supplier_performance_notice" && notification.orderId) {
    const order = encodeURIComponent(notification.orderId);
    if (role === "super_admin") return `/admin/shop-performance?order=${order}`;
    if (role === "ops_admin") return `/ops/shop-performance?order=${order}`;
  }

  if (type === "ops_issue_report_filed") {
    if (role === "super_admin") return "/admin/issue-reports";
    if (role === "ops_admin") return "/ops/issue-reports";
    return null;
  }

  // A client–shop order conversation: a message, a report or a first flag
  // (gridgo-api docs/ORDER_CLIENT_SHOP_CHAT_API.md). Staff land on the
  // Order chats desk with that conversation open.
  if (type.startsWith("client_shop_chat_") && notification.orderId) {
    const order = encodeURIComponent(notification.orderId);
    if (role === "super_admin") return `/admin/order-chats?order=${order}`;
    if (role === "ops_admin") return `/ops/order-chats?order=${order}`;
  }

  // The shop reads its client chats in Messages, with the ticket beside them.
  if (role === "supplier" && type === "client_shop_chat_message" && notification.orderId) {
    return `/supplier/chat?order=${encodeURIComponent(notification.orderId)}`;
  }

  if (role === "supplier" && type === "support_message") {
    return notification.threadId
      ? `/supplier/chat?thread=${encodeURIComponent(notification.threadId)}`
      : "/supplier/chat";
  }

  if (role === "supplier" && type === "pickup_chat_message" && notification.orderId) {
    return `/supplier/jobs/${encodeURIComponent(notification.orderId)}#pickup-chat`;
  }

  // Forward-compatible only: today's API emits catalog_review_decided for
  // product-type and listing decisions alike; both keep the shared board above.
  if (role === "supplier" && type === "product_type.review") {
    return "/supplier/product-types";
  }

  if (role === "supplier" && clientTransferNotice(type)) return null;

  if (type === "ops_support_message") {
    if (role === "super_admin") return "/admin/chat";
    if (role === "ops_admin") return "/ops/chat";
    return null;
  }

  // Money lands on the payout desk, where the release control is; the order
  // workspace is one link away from there. Super Admin has no payout tree, so
  // its copy still opens the order.
  if (notification.orderId && isPayout(type) && role === "ops_admin") {
    return `/ops/payouts/${notification.orderId}`;
  }

  if (notification.orderId) {
    if (role === "supplier") {
      // Keep legacy order slips and known job families useful. An unrecognised
      // event can carry an old order id, so its safe fallback is the inbox.
      return !type ||
        /^(order_|refund_|production_lapse_|pickup_|shop_|supplier_invoice_|client_shop_chat_|handover_|issue_|milestone_|payout_)/.test(
          type,
        ) ||
        type === "supplier_performance_notice"
        ? `/supplier/jobs/${encodeURIComponent(notification.orderId)}`
        : "/supplier/jobs";
    }
    if (role === "ops_admin") return `/ops/orders/${notification.orderId}`;
    if (role === "super_admin") return `/admin/orders/${notification.orderId}`;
    return null;
  }

  if (type.startsWith("ops_") || type.startsWith("privileged_")) {
    if (role === "ops_admin") return "/ops/overview";
    if (role === "super_admin") return "/admin/overview";
  }

  return role === "supplier" ? "/supplier/jobs" : null;
}

const RIDER_REVIEW_TYPES = new Set([
  "rider_under_review",
  // Starter riding, staff reminders and a changed payout QR (gridgo-web#380).
  "rider_starter",
  "rider_documents_reminder",
  "rider_payout_account_changed",
  "rider_needs_reupload",
  "rider_approved",
  "rider_rejected",
  "rider_suspended",
]);

function isRiderReview(type: string): boolean {
  return RIDER_REVIEW_TYPES.has(type);
}

function isHub(type: string): boolean {
  return (
    type.startsWith("hub_") ||
    type.startsWith("ops_hub_") ||
    type === "handover_escalated"
  );
}

function isPayout(type: string): boolean {
  return type.includes("payout");
}

function isSignup(notification: Notification): boolean {
  const type = notification.type ?? "";

  return (
    Boolean(notification.approvalCaseId) ||
    type === "ops_signup_submitted" ||
    type.startsWith("approval_") ||
    type.includes("signup")
  );
}

function isServiceReview(type: string): boolean {
  return (
    type === "ops_service_submitted" ||
    type.startsWith("ops_service") ||
    type === "supplier_service_decision" ||
    type === "service_verified" ||
    type === "service_suspended"
  );
}

function isSupplierServiceDecision(type: string): boolean {
  return (
    type === "supplier_service_decision" ||
    type === "service_verified" ||
    type === "service_suspended"
  );
}

function isEscalation(type: string): boolean {
  return (
    type === "pickup_check_escalation" ||
    type === "pickup_escalation_resolved" ||
    type.includes("escalation")
  );
}

function isRoleEvent(type: string): boolean {
  return (
    type === "privileged_role_changed" ||
    type === "role_changed" ||
    type.startsWith("privileged_role")
  );
}

function isRefund(type: string): boolean {
  return type.startsWith("refund_");
}

const TEMPLATE_PRODUCT_NOTICES = new Set([
  "template_product_price_check",
  "template_product_confirmation_required",
  "template_product_live",
  "template_product_price_checked",
]);
const SETUP_REQUEST_NOTICES = new Set([
  "product_setup_requested",
  "product_setup_updated",
  "template_request_completed",
]);

/**
 * `undefined` when the type is not a template notice. Staff land on the
 * price check (listing reviews) or the Product setup desk; Super Admin stays
 * in `/admin`. The shop lands on the product, its check list, or Add.
 */
function productTemplateHref(
  role: Role,
  type: string,
  catalogItemId: string | null,
): string | null | undefined {
  const known =
    TEMPLATE_PRODUCT_NOTICES.has(type) ||
    SETUP_REQUEST_NOTICES.has(type) ||
    type === "template_products_check" ||
    type === "product_template_updated";
  if (!known) return undefined;
  if (role === "super_admin" || role === "ops_admin") {
    const tree = role === "super_admin" ? "/admin" : "/ops";
    if (TEMPLATE_PRODUCT_NOTICES.has(type)) return `${tree}/listing-reviews`;
    if (type === "product_template_updated") return `${tree}/product-setup?tab=templates`;
    if (type === "template_products_check") return `${tree}/product-setup?tab=shops`;
    return `${tree}/product-setup`;
  }
  if (role === "supplier") {
    if (TEMPLATE_PRODUCT_NOTICES.has(type)) {
      return catalogItemId
        ? `/supplier/catalogue/product/${encodeURIComponent(catalogItemId)}`
        : "/supplier/catalogue";
    }
    if (type === "template_products_check") return "/supplier/catalogue/check";
    if (SETUP_REQUEST_NOTICES.has(type)) return "/supplier/catalogue/add";
    return "/supplier/catalogue";
  }
  return null;
}
