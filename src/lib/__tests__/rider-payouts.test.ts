import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, markRiderPayoutFailed, markRiderPayoutPaid } from "@/lib/api/client";
import {
  riderFailureWords,
  riderHolderWords,
  riderNameOf,
  riderPaidBlockers,
  riderPayoutBlocker,
  riderPayoutErrorMessage,
  riderPayoutFilterOf,
  riderPayoutState,
  riderPayoutTotals,
  RIDER_PAYOUT_FILTERS,
} from "@/lib/rider-payouts";

describe("rider payout filters", () => {
  it("offers To pay, Paid and Failed, in that order, with To pay as the default", () => {
    expect(RIDER_PAYOUT_FILTERS.map((f) => [f.status, f.label])).toEqual([
      ["pending", "To pay"],
      ["paid", "Paid"],
      ["failed", "Failed"],
    ]);
    expect(riderPayoutFilterOf(null)).toBe("pending");
    expect(riderPayoutFilterOf("bogus")).toBe("pending");
    expect(riderPayoutFilterOf("failed")).toBe("failed");
  });
});

describe("rider payout state", () => {
  it("reads each status in words, never the API code", () => {
    expect(riderPayoutState({ status: "pending", blockedReason: null, failureCode: null }).label).toBe("To pay");
    expect(riderPayoutState({ status: "pending", blockedReason: "rider_dispute_open", failureCode: null }).label).toBe("On hold");
    expect(riderPayoutState({ status: "pending", blockedReason: "rider_payout_order_removed", failureCode: null }).label).toBe(
      "Cannot pay yet",
    );
    expect(riderPayoutState({ status: "paid", blockedReason: null, failureCode: null }).label).toBe("Paid");
    expect(riderPayoutState({ status: "failed", blockedReason: null, failureCode: "missing_payout_qr" }).label).toBe("No payout QR");
    expect(riderPayoutState({ status: "failed", blockedReason: null, failureCode: "transfer_failed" }).label).toBe("Transfer failed");
  });

  it("explains a blocked pending payout and nothing else", () => {
    expect(riderPayoutBlocker({ status: "pending", blockedReason: null })).toBeNull();
    expect(riderPayoutBlocker({ status: "paid", blockedReason: "rider_dispute_open" })).toBeNull();
    expect(riderPayoutBlocker({ status: "pending", blockedReason: "rider_dispute_open" })).toMatch(/open dispute/);
    expect(riderPayoutBlocker({ status: "pending", blockedReason: "missing_payout_qr" })).toMatch(/payout QR/);
    expect(riderPayoutBlocker({ status: "pending", blockedReason: "something_new" })).toMatch(/cannot take a payment/);
  });

  it("names whose account and why a payout failed", () => {
    expect(riderHolderWords("mine")).toBe("The rider's own account");
    expect(riderHolderWords("family")).toBe("A family member's account");
    expect(riderHolderWords("other")).toBe("Someone else's account");
    expect(riderHolderWords(null)).toBeNull();
    expect(riderFailureWords({ failureCode: "missing_payout_qr", failureReason: null })).toMatch(/no usable payout QR/);
    expect(riderFailureWords({ failureCode: "transfer_failed", failureReason: " Wallet rejected the QR " })).toBe(
      "Wallet rejected the QR",
    );
    expect(riderNameOf({ rider: { id: "usr_abcdef123456", name: null } })).toBe("Rider 123456");
  });

  it("sums a page for the header", () => {
    expect(
      riderPayoutTotals([
        { amountMinor: 17800, deliveryCount: 2, blockedReason: null },
        { amountMinor: 5000, deliveryCount: 1, blockedReason: "rider_dispute_open" },
      ]),
    ).toEqual({ amountMinor: 22800, deliveries: 3, blocked: 1 });
  });
});

describe("mark as paid checks", () => {
  const ok = { typedAmount: "178.00", reference: "REF-1", hasReceipt: true, confirmed: true };
  it("passes only with the exact amount, a reference, a receipt and the tick", () => {
    expect(riderPaidBlockers(17800, ok)).toEqual([]);
    expect(riderPaidBlockers(17800, { ...ok, typedAmount: "178" })).toEqual([]);
    expect(riderPaidBlockers(17800, { ...ok, typedAmount: "177.99" })[0]).toMatch(/exactly the payout amount/);
    expect(riderPaidBlockers(17800, { ...ok, typedAmount: "" })[0]).toMatch(/Type the amount/);
    expect(riderPaidBlockers(17800, { ...ok, reference: "  " })).toEqual(["Enter the transfer reference from the receipt."]);
    expect(riderPaidBlockers(17800, { ...ok, hasReceipt: false })).toEqual(["Add the receipt screenshot."]);
    expect(riderPaidBlockers(17800, { ...ok, confirmed: false })).toEqual(["Tick that you sent it once."]);
  });
});

describe("rider payout errors", () => {
  it("maps API codes to recovery copy", () => {
    const err = (status: number, code: string) => new ApiError(status, { error: code });
    expect(riderPayoutErrorMessage(err(409, "rider_payout_closed"), "x")).toMatch(/already recorded a different outcome/);
    expect(riderPayoutErrorMessage(err(409, "payout_reference_conflict"), "x")).toMatch(/already recorded on another rider payout/);
    expect(riderPayoutErrorMessage(err(403, "forbidden"), "x")).toBe("Your account cannot do this here.");
    expect(riderPayoutErrorMessage(new Error("boom"), "fallback")).toBe("fallback");
  });
});

describe("rider payout decisions on the wire", () => {
  afterEach(() => vi.unstubAllGlobals());

  function captureFetch() {
    const calls: { url: string; body: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
        return new Response(JSON.stringify({ payout: { id: "rpo_1" }, replayed: false }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    return calls;
  }

  it("sends simulated only for a review payout", async () => {
    const calls = captureFetch();
    await markRiderPayoutPaid({ id: "rpo_1", simulated: false }, { amountMinor: 17800, reference: "R1", receiptFileId: "file_1" });
    await markRiderPayoutPaid({ id: "rpo_2", simulated: true }, { amountMinor: 100, reference: "R2", receiptFileId: "file_2" });
    await markRiderPayoutFailed({ id: "rpo_3", simulated: true }, "Wallet rejected the QR");
    expect(calls[0].url).toMatch(/\/ops\/rider-payouts\/rpo_1\/mark-paid$/);
    expect(calls[0].body).toEqual({ amountMinor: 17800, reference: "R1", receiptFileId: "file_1" });
    expect(calls[1].body).toEqual({ amountMinor: 100, reference: "R2", receiptFileId: "file_2", simulated: true });
    expect(calls[2].url).toMatch(/\/ops\/rider-payouts\/rpo_3\/mark-failed$/);
    expect(calls[2].body).toEqual({ reason: "Wallet rejected the QR", simulated: true });
  });
});
