import type { Order, PayoutMilestone } from "@/lib/api/types";
import { normalizeOrder } from "@/lib/payments";

/**
 * An Express counter pickup as gridgo-api's `publicOrderFor` sends it to
 * Operations: payout plan 4, `handoverFlow: "rider_packs"`, no rider, no
 * delivery evidence and no proof, whatever the state.
 */
export function counterPickupResponse(overrides: Record<string, unknown> = {}): Order {
  return {
    id: "ord_pickup",
    title: "Document print, 4 pages",
    orderType: "express",
    fulfillmentMode: "pickup",
    handoverFlow: "rider_packs",
    shopHandoverVersion: 2,
    clientId: "c1",
    supplierId: "s1",
    state: "issue_window_open",
    totalMinor: 4_350,
    supplierPriceMinor: 3_600,
    deliveryFeeMinor: 0,
    refundHold: false,
    refundDisposition: null,
    supplierPayoutAccount: null,
    supplierSettlementPayouts: [],
    changeRequests: [],
    payoutPlanVersion: 4,
    payoutMilestones: [
      {
        code: "delivered",
        label: "Express delivered",
        sharePercent: 100,
        amountMinor: 3_600,
        status: "pending_pof",
        pofFileIds: [],
        releasedAt: null,
        releasedBy: null,
        releaseRequires: "delivery_proof",
      },
    ],
    paymentAllocations: [
      { component: "supplier_principal", paymentCode: "initial", amountMinor: 3_600 },
    ],
    payments: {
      initial: { status: "confirmed", amountMinor: 4_350 },
      final_online: { status: "not_required", amountMinor: 0 },
    },
    productionProgress: { status: "waiting_for_photo", photos: [] },
    issueWindowExpiresAt: "2026-09-24T01:23:00.000Z",
    createdAt: "2026-09-23T01:00:00.000Z",
    updatedAt: "2026-09-23T01:23:00.000Z",
    timeline: [],
    ...overrides,
  } as unknown as Order;
}

/** The same order after the API client has mapped its payments. */
export function counterPickup(overrides: Record<string, unknown> = {}): Order {
  return normalizeOrder(counterPickupResponse(overrides));
}

export function counterShare(order: Order): PayoutMilestone {
  return order.payoutMilestones![0];
}
