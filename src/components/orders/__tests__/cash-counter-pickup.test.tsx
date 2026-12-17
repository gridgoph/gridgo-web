// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rollupFinance } from "@/app/admin/_lib/finance";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import { pickOverviewNextAction } from "@/app/ops/_lib/overview";
import { operationsAction } from "@/app/ops/_lib/pipeline";
import OpsPayoutReviewPage from "@/app/ops/payouts/[id]/page";
import OpsPayoutsPage from "@/app/ops/payouts/page";
import { buildPayoutRows, shopEarnings } from "@/app/supplier/_lib/payouts";
import { MilestoneList } from "@/components/orders/MilestoneList";
import { PayoutMilestones } from "@/components/orders/PayoutMilestones";
import { SettlementPayouts } from "@/components/orders/SettlementPayouts";
import { ApiError, setTokenProvider } from "@/lib/api/client";
import { milestoneReleaseBlocker } from "@/lib/api/constraints";
import type { Claim, Order } from "@/lib/api/types";
import { stageCells } from "@/lib/money-page";
import {
  milestoneReadiness,
  payoutProgress,
  payoutQueueGroup,
  payoutSummary,
  releasableMilestones,
} from "@/lib/payouts";
import {
  counterPickup,
  counterPickupResponse,
  counterShare,
} from "@/test/counter-pickup";

vi.stubGlobal("React", React);
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "ord_pickup" }),
  useSearchParams: () => new URLSearchParams(),
}));

/* The shop takes ₱43.50 in cash, keeps its ₱36.00 and owes GRIDGO the fee. Each
   marker alone has to stop the payout: missing one would pay the shop twice. */
const MARKERS: [string, Record<string, unknown>][] = [
  ["paymentMethod", { paymentMethod: "counter_cash" }],
  [
    "clientPayment",
    { clientPayment: { methods: ["counter_cash"], settlement: "daily" } },
  ],
  [
    "clientPayment with a voucher",
    { clientPayment: { methods: ["counter_cash", "voucher"] } },
  ],
  [
    "confirmationSource",
    {
      payments: {
        initial: {
          status: "confirmed",
          amountMinor: 4_350,
          confirmationSource: "counter_cash",
        },
        final_online: { status: "not_required", amountMinor: 0 },
      },
    },
  ],
  [
    "expressOrder payment method",
    { expressOrder: { payment: { method: "cash_at_pickup" } } },
  ],
  [
    "expressOrder payment release",
    { expressOrder: { payment: { release: { method: "cash_at_pickup" } } } },
  ],
];
const CASH = { paymentMethod: "counter_cash" };
const GROUP = { groupOrder: { id: "g1", memberCount: 3 } };
const STATES = [
  "supplier_assigned",
  "payment_authorized",
  "production",
  "supplier_self_qc",
  "ready_for_dispatch",
  "delivered",
  "issue_window_open",
  "completed",
  "cancelled",
];
const PROOF = {
  payoutMilestones: [
    { ...counterShare(counterPickup()), status: "pof_attached", pofFileIds: ["p1"] },
  ],
  deliveryEvidence: { fileId: "p1", recordedAt: "2026-09-23T01:23:00.000Z" },
};
const NO_PAYOUT = /in cash at the counter.*GRIDGO owes no payout\./;

function expectNeverPayable(order: Order, holds: Claim[] = []) {
  const share = counterShare(order);
  expect(milestoneReadiness(order, share, holds)).toBe("no_payout_due");
  expect(milestoneReleaseBlocker(order, share)).toMatch(/GRIDGO owes no payout\./);
  expect(releasableMilestones(order, holds)).toEqual([]);
  expect(payoutQueueGroup(order, holds)).not.toBe("ready");
  expect(payoutSummary(order, holds)).toMatch(/GRIDGO owes no payout\./);
  expect(payoutProgress(order).outstandingMinor).toBe(0);
}

beforeEach(() => {
  vi.stubGlobal("React", React);
});

afterEach(() => {
  cleanup();
  setTokenProvider(() => null);
  vi.unstubAllGlobals();
});

describe("an Express counter pickup paid in cash at the shop", () => {
  describe.each([
    ["solo", {}],
    ["group", GROUP],
  ])("%s", (_kind, extra) => {
    it.each(MARKERS)(
      "is never payable in any state, from %s alone",
      (_marker, marker) => {
        for (const state of STATES) {
          expectNeverPayable(counterPickup({ ...extra, ...marker, state }));
          expectNeverPayable(counterPickup({ ...extra, ...marker, ...PROOF, state }));
        }
      },
    );

    it("still releases the same pickup paid by QR", () => {
      const order = counterPickup({
        ...extra,
        paymentMethod: "qr_manual",
        clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
        expressOrder: { payment: { method: "qr_ph", release: { method: "qr_ph" } } },
      });
      expect(milestoneReadiness(order, counterShare(order))).toBe("ready");
      expect(payoutQueueGroup(order)).toBe("ready");
      expect(payoutSummary(order)).toContain("₱36.00 is ready to release");
    });
  });

  it("stays unpayable under a hold, so lifting the hold changes nothing", () => {
    const claim = { id: "c", orderId: "ord_pickup", status: "open" } as Claim;
    expectNeverPayable(counterPickup(CASH), [claim]);
    expectNeverPayable(counterPickup({ ...CASH, payoutHold: true }));
    expectNeverPayable(counterPickup({ ...CASH, refundHold: true }));
  });

  it("does not reclassify cash paid to a rider", () => {
    const order = counterPickup({ ...CASH, fulfillmentMode: "delivery" });
    expect(milestoneReadiness(order, counterShare(order))).toBe("waiting_proof");
  });

  it("keeps a share that was already released on the record", () => {
    const share = { ...counterShare(counterPickup()), status: "released" };
    const order = counterPickup({ ...CASH, payoutMilestones: [share] });
    expect(milestoneReadiness(order, share as never)).toBe("released");
    expect(payoutSummary(order)).toContain("₱36.00 paid");
  });

  it("stays out of what GRIDGO still owes shops, and off the next action", () => {
    const cash = counterPickup({ ...CASH, ...PROOF });
    const qr = counterPickup({ id: "ord_qr" });
    expect(rollupFinance([cash, qr], []).supplierOutstanding).toEqual({
      kind: "amount",
      minor: 3_600,
    });
    expect(pickOverviewNextAction([cash])).toBeNull();
    expect(shopEarnings(cash)).toMatchObject({ totalMinor: 0, awaitingReleaseMinor: 0 });
    expect(shopEarnings(qr).totalMinor).toBe(3_600);
    expect(buildPayoutRows([cash])[0]).toMatchObject({
      outstandingMinor: 0,
      settlement: { label: "No payout due" },
    });
    expect(stageCells(cash)[0].status.label).toBe("No payout due");
  });

  it("offers no release button on any share list", () => {
    const order = counterPickup({
      ...CASH,
      supplierSettlementPayouts: [{ id: "sp", status: "pending", amountMinor: 2_000 }],
    });
    const { container } = render(
      <>
        <PayoutMilestones
          order={order}
          onRelease={() => {}}
          onReleaseSettlement={() => {}}
        />
        <MilestoneList order={order} onRelease={() => {}} releasing={null} />
        <SettlementPayouts order={order} onRelease={() => {}} />
      </>,
    );
    expect(screen.queryByRole("button", { name: /^(Release|Record)/ })).toBeNull();
    expect(container).not.toHaveTextContent(/Ready to|Proof needed|is ready/);
    expect(screen.getAllByText("No payout due").length).toBeGreaterThan(2);
  });
});

describe("the payout desk", () => {
  let order: Order;
  beforeEach(() => {
    setTokenProvider(() => "fixture-token");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const path = new URL(String(input), "http://localhost").pathname;
        const body = path.endsWith("/orders/ord_pickup")
          ? { order }
          : path.endsWith("/orders")
            ? { orders: [order] }
            : { claims: [], refunds: [] };
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );
  });

  it("says the client paid the shop in cash and has nothing to release", async () => {
    order = counterPickupResponse(CASH);
    render(<OpsPayoutReviewPage />);
    expect((await screen.findAllByText(NO_PAYOUT)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /^Release/ })).toBeNull();
    expect(screen.queryByText(/Where this money goes/i)).toBeNull();
    expect(screen.queryByText("Still to go")).toBeNull();
  });

  it("keeps it out of Ready to release in the queue", async () => {
    order = counterPickupResponse(CASH);
    render(<OpsPayoutsPage />);
    const ready = await screen.findByRole("region", { name: /Ready to release/ });
    expect(ready).toHaveTextContent("Nothing to release right now");
    expect(
      within(screen.getByRole("region", { name: /Fully paid/ })).getByText(NO_PAYOUT),
    ).toBeInTheDocument();
  });
});

it("holds a pickup whose payment is disputed, even with no hold flag", () => {
  const order = counterPickup({ heldPayment: { status: "disputed" } });
  expect(milestoneReadiness(order, counterShare(order))).toBe("held");
  expect(milestoneReleaseBlocker(order, counterShare(order))).not.toBeNull();
  expect(payoutQueueGroup(order)).toBe("held");
  const held = counterPickup({ heldPayment: { status: "held" } });
  expect(milestoneReadiness(held, counterShare(held))).toBe("ready");
});

it("never asks for a rider on a counter pickup when the offers cannot be read", () => {
  const ready = { state: "ready_for_dispatch" };
  const unread = { dispatchable: null };
  expect(operationsAction(counterPickup(ready), unread)).toBeNull();
  expect(
    operationsAction(counterPickup({ ...ready, ...GROUP, ...CASH }), unread),
  ).toBeNull();
  expect(
    operationsAction(counterPickup({ ...ready, fulfillmentMode: "delivery" }), unread),
  ).toBe("assign_rider");
});

it.each([
  ["supplier_principal_not_collected", /confirmed payments do not cover/],
  ["supplier_payout_paused", /payouts are paused/],
  ["supplier_payout_account_required", /no confirmed payout account/],
  ["shop_owner_claim_required", /claimed this shop/],
  ["review_data_money_forbidden", /test order/],
])("explains a refused release: %s", (code, words) => {
  const error = new ApiError(409, { error: code });
  expect(opsErrorMessage(error, "fallback")).toMatch(words);
});
