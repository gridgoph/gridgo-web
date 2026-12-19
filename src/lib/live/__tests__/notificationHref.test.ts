import { describe, expect, it } from "vitest";

import type { Notification } from "@/lib/api/types";
import { notificationHref } from "@/lib/live/notificationHref";

function note(partial: Partial<Notification>): Notification {
  return {
    id: "ntf_1",
    userId: "user_1",
    title: "Hello",
    body: "Body",
    read: false,
    at: "2026-09-03T00:00:00.000Z",
    ...partial,
  };
}

describe("notificationHref", () => {
  it("opens the large-order request a team notice names, in the staff member's own tree", () => {
    const cancelled = note({
      type: "order_flow_update",
      orderFlowRequestId: "ofr/1",
      title: "Request cancelled",
    });
    expect(notificationHref("ops_admin", cancelled)).toBe("/ops/big-orders/ofr%2F1");
    expect(notificationHref("super_admin", cancelled)).toBe("/admin/big-orders/ofr%2F1");
    for (const title of [
      "New request message",
      "Client counter",
      "Offer accepted",
      "Print request expired",
      "[Review data] Request cancelled",
    ]) {
      expect(
        notificationHref("ops_admin", note({ ...cancelled, title })),
      ).toBe("/ops/big-orders/ofr%2F1");
    }
  });

  it("keeps the list for request notices that may not be in the staff queue", () => {
    // Sent for requests that went straight to a shop too, which staff cannot open.
    const status = note({
      type: "order_flow_update",
      orderFlowRequestId: "ofr_1",
      title: "Print request updated",
    });
    expect(notificationHref("ops_admin", status)).toBe("/ops/big-orders");
    expect(notificationHref("super_admin", status)).toBe("/admin/big-orders");
    expect(
      notificationHref("ops_admin", note({ ...status, title: "Print request replaced" })),
    ).toBe("/ops/big-orders");
    // No request named: nothing to open but the list.
    expect(
      notificationHref(
        "ops_admin",
        note({ type: "order_flow_update", title: "Request cancelled" }),
      ),
    ).toBe("/ops/big-orders");
  });

  it("opens Listing reviews in the staff member's tree for an Ask price awaiting review", () => {
    const row = note({ type: "express_price_pending_review", orderId: "o1" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/listing-reviews");
    expect(notificationHref("super_admin", row)).toBe("/admin/listing-reviews");
  });

  it("opens the live supplier list only for counted demand and the morning recap", () => {
    for (const row of [
      note({ type: "printer_demand", demandVersion: 3 }),
      note({ type: "clients_waiting_recap" }),
    ]) {
      expect(notificationHref("supplier", row)).toBe("/supplier/clients-waiting");
      expect(notificationHref("ops_admin", row)).toBeNull();
      expect(notificationHref("super_admin", row)).toBeNull();
    }
    for (const demandVersion of [undefined, 1, 2]) {
      const row = note({ type: "printer_demand", demandVersion, title: "2 clients near you want to print now" });
      expect(notificationHref("supplier", row)).toBe("/supplier/jobs");
    }
  });

  it("opens a single knock or the grouped queue only in the shop", () => {
    const single = note({ type: "express_knock", knockId: "a/b" });
    expect(notificationHref("supplier", single)).toBe("/supplier/jobs/knocks/a%2Fb");
    expect(notificationHref("supplier", note({ type: "express_knock", knockCount: 2 }))).toBe("/supplier/jobs");
    expect(notificationHref("ops_admin", single)).toBeNull();
    expect(notificationHref("super_admin", single)).toBeNull();
  });

  it("lands product template notices on the price check, the desk or the shop's products", () => {
    for (const type of [
      "template_product_price_check",
      "template_product_confirmation_required",
      "template_product_live",
      "template_product_price_checked",
    ]) {
      expect(notificationHref("super_admin", note({ type }))).toBe("/admin/listing-reviews");
      expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/listing-reviews");
      expect(notificationHref("supplier", note({ type }))).toBe("/supplier/catalogue");
      expect(notificationHref("supplier", note({ type, catalogItemId: "sci_1" }))).toBe(
        "/supplier/catalogue/product/sci_1",
      );
    }
    for (const type of ["product_setup_requested", "product_setup_updated", "template_request_completed"]) {
      expect(notificationHref("super_admin", note({ type }))).toBe("/admin/product-setup");
      expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/product-setup");
      expect(notificationHref("supplier", note({ type }))).toBe("/supplier/catalogue/add");
    }
    expect(notificationHref("super_admin", note({ type: "product_template_updated" }))).toBe(
      "/admin/product-setup?tab=templates",
    );
    expect(notificationHref("supplier", note({ type: "template_products_check" }))).toBe(
      "/supplier/catalogue/check",
    );
    expect(notificationHref("client", note({ type: "template_product_live" }))).toBeNull();
  });

  it("lands legal and privacy notices on each staff tree's own screen", () => {
    for (const type of ["legal.created", "legal.edited", "legal.published", "legal.deleted"]) {
      expect(notificationHref("super_admin", note({ type }))).toBe("/admin/legal");
      expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/legal");
    }
    expect(notificationHref("ops_admin", note({ type: "legal.accepted" }))).toBe("/ops/acceptance-log");
    for (const type of ["privacy.requested", "privacy.updated"]) {
      expect(notificationHref("super_admin", note({ type }))).toBe("/admin/privacy-requests");
      expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/privacy-requests");
      expect(notificationHref("supplier", note({ type }))).toBe("/supplier/privacy");
    }
  });

  it("opens the order a Sample First notice names, in each tree", () => {
    for (const type of [
      "sample_approved",
      "sample_rejected",
      "sample_batch_cancelled",
      "sample_batch_ordered",
    ]) {
      expect(notificationHref("ops_admin", note({ type, orderId: "ord_s" }))).toBe(
        "/ops/orders/ord_s",
      );
      expect(notificationHref("super_admin", note({ type, orderId: "ord_s" }))).toBe(
        "/admin/orders/ord_s",
      );
    }
    // The shop's own copies open its job.
    for (const type of ["shop_sample_approved", "shop_sample_rejected"]) {
      expect(notificationHref("supplier", note({ type, orderId: "ord_s" }))).toBe(
        "/supplier/jobs/ord_s",
      );
    }
  });

  it("opens the taken-down listing for the shop", () => {
    expect(
      notificationHref(
        "supplier",
        note({ type: "listing_suspended", catalogItemId: "sci_sticker" }),
      ),
    ).toBe("/supplier/catalogue/sci_sticker");
  });

  it("opens the colour price check queue in each staff tree, and nowhere for others", () => {
    const type = "colour_price_check";
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/colour-price-checks");
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/colour-price-checks");
    expect(notificationHref("supplier", note({ type }))).toBeNull();
  });

  it("opens Featured Prints in each staff tree, and nowhere for others", () => {
    const type = "featured_prints_updated";
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/featured-prints");
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/featured-prints");
    expect(notificationHref("supplier", note({ type }))).toBeNull();
  });

  it("opens Shop hours in each role's own tree for an hours change", () => {
    const type = "supplier_hours_updated";
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/shop-hours");
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/shop-hours");
    expect(notificationHref("supplier", note({ type }))).toBe("/supplier/shop-hours");
    expect(notificationHref("client", note({ type }))).toBeNull();
  });

  it("lands a listing-review notice on each role's own desk or board", () => {
    for (const type of ["catalog_review_pending", "catalog_review_decided"]) {
      expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/listing-reviews");
      expect(notificationHref("super_admin", note({ type }))).toBe("/admin/listing-reviews");
      expect(notificationHref("supplier", note({ type }))).toBe("/supplier/catalogue");
      expect(
        notificationHref("supplier", note({ type, catalogItemId: "sci_sticker" })),
      ).toBe("/supplier/catalogue/sci_sticker");
      expect(notificationHref("rider", note({ type }))).toBeNull();
    }
  });

  it("lands finished work waiting for review on the desk with that order open", () => {
    const type = "order_finished_review_required";
    expect(notificationHref("ops_admin", note({ type, orderId: "ord 1" }))).toBe(
      "/ops/finished-work?order=ord%201",
    );
    expect(notificationHref("super_admin", note({ type, orderId: "ord_1" }))).toBe(
      "/admin/finished-work?order=ord_1",
    );
    // The shop's decision notice and the rider's handover notices open the order.
    expect(
      notificationHref("supplier", note({ type: "order_finished_reviewed", orderId: "ord_1" })),
    ).toBe("/supplier/jobs/ord_1");
    expect(
      notificationHref("ops_admin", note({ type: "order_arrived_packed", orderId: "ord_1" })),
    ).toBe("/ops/orders/ord_1");
  });

  it("opens the restored listing for the shop, and nothing for staff", () => {
    expect(
      notificationHref(
        "supplier",
        note({ type: "listing_restored", catalogItemId: "sci_sticker" }),
      ),
    ).toBe("/supplier/catalogue/sci_sticker");
    expect(notificationHref("supplier", note({ type: "listing_restored" }))).toBe(
      "/supplier/catalogue",
    );
  });

  it("deep-links supplier jobs and ops/admin orders", () => {
    const row = note({ orderId: "ord_9" });
    expect(notificationHref("supplier", row)).toBe("/supplier/jobs/ord_9");
    expect(notificationHref("ops_admin", row)).toBe("/ops/orders/ord_9");
    expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord_9");
  });

  it("opens a survey submission on Super Admin's responses and every other copy on the order", () => {
    const submitted = note({ type: "order_survey_submitted", orderId: "ord_9" });
    expect(notificationHref("super_admin", submitted)).toBe("/admin/survey-responses?response=ord_9");
    expect(notificationHref("ops_admin", submitted)).toBe("/ops/orders/ord_9");
    for (const type of ["order_survey_available", "order_survey_dismissed"]) {
      expect(notificationHref("super_admin", note({ type, orderId: "ord_9" }))).toBe("/admin/orders/ord_9");
      expect(notificationHref("ops_admin", note({ type, orderId: "ord_9" }))).toBe("/ops/orders/ord_9");
    }
  });

  it("opens a supplier invoice notice on that order's invoice, in each staff tree", () => {
    for (const type of [
      "supplier_invoice_scanned",
      "supplier_invoice_expected",
      "supplier_invoice_submitted",
      "supplier_invoice_corrected",
      "supplier_invoice_collected",
    ]) {
      const row = note({ type, orderId: "ord_9" });
      expect(notificationHref("super_admin", row)).toBe("/admin/supplier-invoices?order=ord_9");
      expect(notificationHref("ops_admin", row)).toBe("/ops/supplier-invoices?order=ord_9");
    }
  });

  it("opens the order workspace from an Operations progress ping", () => {
    const row = note({ type: "ops_order_progress", orderId: "ord_9" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/orders/ord_9");
    expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord_9");
  });

  it("opens a new file check, a shop dropout and a deadline request on the order, in each tree", () => {
    for (const type of [
      "ops_job_needs_qa",
      "shop_recovery",
      "order_reschedule_requested",
      "order_reschedule_operations_required",
      "order_reschedule_refund_requested",
    ]) {
      const row = note({ type, orderId: "ord_9" });
      expect(notificationHref("ops_admin", row)).toBe("/ops/orders/ord_9");
      expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord_9");
    }
  });

  it("opens rider payout notices on the Riders tab, never the shop payout page", () => {
    const cases: [string, string][] = [
      ["rider_payout_ready", "?tab=riders"],
      ["rider_payout_paid", "?tab=riders&status=paid"],
      ["rider_payout_failed", "?tab=riders&status=failed"],
    ];
    for (const [type, query] of cases) {
      const row = note({ type, orderId: "ord_9" });
      expect(notificationHref("ops_admin", row)).toBe(`/ops/shop-money${query}`);
      expect(notificationHref("super_admin", row)).toBe(`/admin/shop-money${query}`);
    }
  });

  it("lands payout releases on the Operations payout desk", () => {
    const row = note({ type: "ops_payout_released", orderId: "ord_9" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/payouts/ord_9");
    expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord_9");
    expect(
      notificationHref(
        "supplier",
        note({ type: "shop_payout_released", orderId: "ord_9" }),
      ),
    ).toBe("/supplier/jobs/ord_9");
  });

  it.each(["refund_waiting", "refund_simulated", "refund_unpaid"])(
    "opens %s on the staff order workspace when there is no refund request",
    (type) => {
      const row = note({ type, orderId: "ord/9" });
      expect(notificationHref("ops_admin", row)).toBe("/ops/orders/ord%2F9");
      expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord%2F9");
    },
  );

  it("opens a client refund notice on the refund inbox for that order", () => {
    for (const type of ["refund_requested", "refund_unknown", "refund_supplier_paid"]) {
      const row = note({ type, orderId: "ord_9", title: "Client refund" });
      expect(notificationHref("ops_admin", row)).toBe("/ops/refunds?order=ord_9");
      expect(notificationHref("super_admin", row)).toBe("/admin/refunds?order=ord_9");
      // The shop's copy never reaches a refund surface. A client transfer is not the shop's job.
      expect(notificationHref("supplier", row)).toBe(
        type === "refund_unknown" ? null : "/supplier/jobs/ord_9",
      );
    }
  });

  it("sends signup rows to the role's approval surface", () => {
    const row = note({ type: "ops_signup_submitted", approvalCaseId: "case_1" });
    expect(notificationHref("ops_admin", row)).toBeNull();
    expect(notificationHref("super_admin", row)).toBe("/admin/verification");
    expect(notificationHref("supplier", row)).toBeNull();
  });

  it("opens the authorized service review queue from its action alert", () => {
    const submitted = note({ type: "ops_service_submitted" });
    expect(notificationHref("ops_admin", submitted)).toBe("/ops/service-lines");
    expect(notificationHref("super_admin", submitted)).toBe(
      "/admin/verification?tab=services",
    );
    expect(notificationHref("supplier", note({ type: "service_verified" }))).toBe(
      "/supplier/catalogue",
    );
  });

  it("opens a pickup escalation on its order, in the tree that role may use", () => {
    for (const type of [
      "pickup_check_escalation",
      "pickup_escalation_changed",
      "pickup_escalation_resolved",
    ]) {
      const row = note({ type, orderId: "ord_9" });
      expect(notificationHref("ops_admin", row)).toBe("/ops/orders/ord_9");
      expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord_9");
      expect(notificationHref("supplier", row)).toBe("/supplier/jobs/ord_9");
    }
    const shop = note({ type: "shop_pickup_issue_changed", orderId: "ord_9" });
    expect(notificationHref("supplier", shop)).toBe("/supplier/jobs/ord_9");
  });

  it("opens an escalation without an order on the escalations queue", () => {
    const row = note({ type: "pickup_check_escalation" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/escalations");
    expect(notificationHref("super_admin", row)).toBe("/admin/escalations");
  });

  it("opens a shop performance notice on the staff list, which finds the shop", () => {
    const row = note({ type: "supplier_performance_notice", orderId: "ord_1" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/shop-performance?order=ord_1");
    expect(notificationHref("super_admin", row)).toBe("/admin/shop-performance?order=ord_1");
    // The shop's own copy opens its job.
    expect(notificationHref("supplier", row)).toBe("/supplier/jobs/ord_1");
  });

  it("opens a problem report decision on the order, where the case is", () => {
    const row = note({ type: "issue_decision", orderId: "ord_1" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/orders/ord_1");
    expect(notificationHref("super_admin", row)).toBe("/admin/orders/ord_1");
  });

  it("opens a filed issue report on that role's reports desk", () => {
    const row = note({ type: "ops_issue_report_filed" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/issue-reports");
    expect(notificationHref("super_admin", row)).toBe("/admin/issue-reports");
    expect(notificationHref("client", row)).toBeNull();
    expect(notificationHref("supplier", row)).toBeNull();
    expect(notificationHref("rider", row)).toBeNull();
  });

  it("opens Top Shop awards and sticker deliveries on the sticker list", () => {
    for (const type of ["shop_top_award", "shop_top_sticker_delivered"]) {
      const row = note({ type });
      expect(notificationHref("ops_admin", row)).toBe("/ops/top-shop-stickers");
      expect(notificationHref("super_admin", row)).toBe("/admin/top-shop-stickers");
      expect(notificationHref("supplier", row)).toBeNull();
    }
  });

  it("opens early access sign-ups and grants in that role's tree", () => {
    const signup = note({ type: "ops_early_access_signup" });
    expect(notificationHref("ops_admin", signup)).toBe("/ops/early-access");
    expect(notificationHref("super_admin", signup)).toBe("/admin/early-access");
    expect(notificationHref("supplier", signup)).toBeNull();
    const granted = note({ type: "ops_early_access_granted" });
    expect(notificationHref("ops_admin", granted)).toBe("/ops/early-access?status=granted");
    expect(notificationHref("super_admin", granted)).toBe("/admin/early-access?status=granted");
    expect(notificationHref("client", granted)).toBeNull();
  });

  it("opens cash on delivery notices on the cash desk in that role's tree", () => {
    const topup = note({ type: "cash_topup_pending" });
    expect(notificationHref("ops_admin", topup)).toBe("/ops/cash");
    expect(notificationHref("super_admin", topup)).toBe("/admin/cash");
    const noShow = note({ type: "cash_no_show_report", orderId: "order-1" });
    expect(notificationHref("ops_admin", noShow)).toBe("/ops/cash?tab=incidents");
    expect(notificationHref("super_admin", noShow)).toBe("/admin/cash?tab=incidents");
    expect(notificationHref("supplier", noShow)).not.toContain("/cash");
  });

  it("opens a party support message on that role's chat desk", () => {
    const row = note({ type: "ops_support_message" });
    expect(notificationHref("ops_admin", row)).toBe("/ops/chat");
    expect(notificationHref("super_admin", row)).toBe("/admin/chat");
    expect(notificationHref("supplier", row)).toBeNull();
    expect(notificationHref("super_admin", row)).not.toMatch(/^\/ops\//);
  });

  it("opens an order conversation notice on Order chats with that order open", () => {
    for (const type of [
      "client_shop_chat_activity",
      "client_shop_chat_reported",
      "client_shop_chat_flagged",
    ]) {
      const row = note({ type, orderId: "ord_1" });
      expect(notificationHref("ops_admin", row)).toBe("/ops/order-chats?order=ord_1");
      expect(notificationHref("super_admin", row)).toBe("/admin/order-chats?order=ord_1");
    }
    // An approval record opens its order, where the Client approval row shows it.
    const approval = note({ type: "order_approval_recorded", orderId: "ord_1" });
    expect(notificationHref("ops_admin", approval)).toBe("/ops/orders/ord_1");
    expect(notificationHref("super_admin", approval)).toBe("/admin/orders/ord_1");
  });

  it("opens role events on the Super Admin roles desk", () => {
    const privileged = note({ type: "privileged_role_changed" });
    expect(notificationHref("super_admin", privileged)).toBe("/admin/roles");
    expect(notificationHref("ops_admin", note({ type: "role_changed" }))).toBe(
      "/ops/overview",
    );
  });

  it("opens an organization notice or reminder on that organization, in each tree", () => {
    const reminder = note({
      type: "organization_officer_confirmation",
      organizationUserId: "user_org",
    });
    expect(notificationHref("ops_admin", reminder)).toBe("/ops/organizations/user_org");
    expect(notificationHref("super_admin", reminder)).toBe(
      "/admin/organizations/user_org",
    );
    expect(notificationHref("supplier", reminder)).toBe("/supplier/jobs");
  });

  it("opens partner, member and perk notices on that partnership, in each tree", () => {
    for (const type of ["organization_partner.set", "membership.approved", "member_perk.set"]) {
      const notice = note({ type, organizationUserId: "user_org" });
      expect(notificationHref("super_admin", notice)).toBe(
        "/admin/partner-organizations/user_org",
      );
      expect(notificationHref("ops_admin", notice)).toBe("/ops/partner-organizations/user_org");
      expect(notificationHref("supplier", notice)).toBeNull();
    }
    expect(notificationHref("super_admin", note({ type: "member_perk.set" }))).toBe(
      "/admin/partner-organizations",
    );
  });

  it("lands hub pick-up alerts on the hub desk, even with an order", () => {
    for (const type of [
      "hub_unclaimed_escalated",
      "hub_redelivery_requested",
      "handover_escalated",
    ]) {
      expect(notificationHref("ops_admin", note({ type, orderId: "ord_1" }))).toBe(
        "/ops/hub",
      );
      expect(notificationHref("super_admin", note({ type, orderId: "ord_1" }))).toBe(
        "/admin/hub",
      );
    }
  });

  it("opens staff changes on Staff for Super Admin only", () => {
    expect(notificationHref("super_admin", note({ type: "staff_invite_created" }))).toBe(
      "/admin/staff",
    );
    expect(notificationHref("ops_admin", note({ type: "staff_invite_created" }))).toBe(
      "/ops/overview",
    );
  });

  it("sends a business permit request to the approval queue", () => {
    const permit = note({ type: "client_application_document_requested" });
    expect(notificationHref("ops_admin", permit)).toBeNull();
    expect(notificationHref("super_admin", permit)).toBe("/admin/verification");
  });
});

it("opens deletion requests in staff queues and the supplier's own privacy history", () => {
  for (const type of [
    "account_deletion_requested",
    "account_deletion_request_completed",
  ]) {
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/account-deletion");
    expect(notificationHref("super_admin", note({ type }))).toBe(
      "/admin/account-deletion",
    );
    expect(notificationHref("supplier", note({ type }))).toBe("/supplier/privacy");
    expect(notificationHref("client", note({ type }))).toBeNull();
    expect(notificationHref("rider", note({ type }))).toBeNull();
  }
});

it("opens packing-photo notifications in the staff member's own order workspace", () => {
  const row = note({ type: "order_packing_photo_received", orderId: "packed_job" });
  expect(notificationHref("ops_admin", row)).toBe("/ops/orders/packed_job");
  expect(notificationHref("super_admin", row)).toBe("/admin/orders/packed_job");
});

it("opens voucher activity on the Super Admin log and the Operations lookup", () => {
  for (const type of ["voucher_issued", "voucher_redeemed", "voucher_expiry_24h"]) {
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/vouchers?tab=activity");
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/vouchers");
    expect(notificationHref("supplier", note({ type }))).toBeNull();
  }
});

it("opens Founding User notices on the progress view in each staff tree", () => {
  for (const type of ["founding_tester_reminder", "founding_tester_awarded"]) {
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/founding-testers");
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/founding-testers");
    expect(notificationHref("supplier", note({ type }))).toBeNull();
  }
});

it("opens tester reward and invite notices on their tab in each staff tree", () => {
  for (const type of ["tester_reward_issued", "tester_reward_paused", "tester_reward_voided"]) {
    expect(notificationHref("super_admin", note({ type }))).toBe(
      "/admin/founding-testers?tab=rewards",
    );
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/founding-testers?tab=rewards");
    expect(notificationHref("supplier", note({ type }))).toBeNull();
  }
  expect(notificationHref("ops_admin", note({ type: "tester_invite_joined" }))).toBe(
    "/ops/founding-testers?tab=invites",
  );
});

it("opens Invite a friend referral notices on Referrals in each staff tree", () => {
  for (const type of [
    "referral_counted",
    "referral_rewarded",
    "referral_paused",
    "referral_not_counted",
    "referral_cancelled",
    "referral_mapped",
  ]) {
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/referrals");
    expect(notificationHref("ops_admin", note({ type }))).toBe("/ops/referrals");
    expect(notificationHref("supplier", note({ type }))).toBeNull();
  }
});

it("opens a rider's review screen in the reader's own tree", () => {
  for (const type of [
    "rider_under_review",
    "rider_needs_reupload",
    "rider_approved",
    // Starter riding, a staff reminder and a changed payout QR (gridgo-web#380).
    "rider_starter",
    "rider_documents_reminder",
    "rider_payout_account_changed",
  ]) {
    expect(notificationHref("ops_admin", note({ type, approvalCaseId: "apc_1" }))).toBe(
      "/ops/rider-reviews/apc_1",
    );
    expect(notificationHref("super_admin", note({ type, approvalCaseId: "apc_1" }))).toBe(
      "/admin/rider-reviews/apc_1",
    );
    expect(notificationHref("super_admin", note({ type }))).toBe("/admin/rider-reviews");
    expect(String(notificationHref("supplier", note({ type, approvalCaseId: "apc_1" })))).not.toMatch(
      /rider-reviews/,
    );
  }
});

it("opens the shop list for a map visibility change, never the sign-up queue", () => {
  const notice = note({ type: "shop_map_visibility_updated", approvalCaseId: "apc_shop" });
  expect(notificationHref("ops_admin", notice)).toBe("/ops/shop-hours");
  expect(notificationHref("super_admin", notice)).toBe("/admin/shop-hours");
  expect(String(notificationHref("supplier", notice))).not.toMatch(/shop-hours/);
});

it("routes logo reviews and monthly changes to the correct organization tree", () => {
  for (const type of ["organization_logo.submitted", "member_perk.monthly_set"]) {
    const row = note({ type, organizationUserId: "test/id" });
    expect(notificationHref("super_admin", row)).toBe("/admin/organizations/test%2Fid");
    expect(notificationHref("ops_admin", row)).toBe("/ops/organizations/test%2Fid");
    expect(notificationHref("supplier", row)).toBeNull();
  }
});
