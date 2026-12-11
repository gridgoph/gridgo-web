import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import {
  drawerStatusOf,
  goesTo,
  payBoxWords,
  ticketPayOf,
  ticketSteps,
  whatToMake,
} from "@/lib/ticket-drawer";
import { escrowStages, legacyStages } from "@/test/payout-plans";

const NOW = new Date("2026-12-11T04:00:00.000Z");

function order(over: Partial<Order> = {}): Order {
  return {
    id: "ord_1",
    state: "production",
    title: "Thesis copies",
    clientId: "c",
    supplierId: "s",
    riderId: null,
    deadline: null,
    address: "",
    totalMinor: 0,
    deliveryFeeMinor: 0,
    timeline: [],
    createdAt: "2026-12-11T01:00:00.000Z",
    updatedAt: "2026-12-11T01:00:00.000Z",
    ...over,
  } as Order;
}

function express(over: Partial<Order> = {}): Order {
  return order({
    orderType: "express",
    fulfillmentMode: "pickup",
    expressOrder: {
      printSettings: [
        { fileId: "f", pages: { printed: 12, total: 12 }, copies: 1, paper: "a4", colour: "colour", sides: "one" },
      ],
    },
    ...over,
  });
}

const steps = (o: Order) => ticketSteps(o, NOW).map((s) => `${s.name}:${s.at}`);

describe("ticketSteps", () => {
  it("draws New, Printing, Ready, Done for an order GRIDGO does not photo-check", () => {
    expect(steps(order({ state: "production" }))).toEqual([
      "New:done",
      "Printing:now",
      "Ready:next",
      "Done:next",
    ]);
  });

  it("adds GRIDGO checks for a rider-packs order, and puts a reviewed one there", () => {
    expect(steps(order({ state: "production", handoverFlow: "rider_packs" }))).toEqual([
      "New:done",
      "Printing:now",
      "GRIDGO checks:next",
      "Ready:next",
      "Done:next",
    ]);
    const inReview = order({
      state: "supplier_self_qc",
      handoverFlow: "rider_packs",
      shopHandover: {
        finished: { at: "2026-12-11T03:00:00.000Z", by: "s", supplierId: "s", photoFileIds: ["p"] },
        review: null,
      },
    });
    expect(steps(inReview)).toContain("GRIDGO checks:now");
  });

  it("marks GRIDGO checks done once GRIDGO approves, never back to Printing (QA X3)", () => {
    const approved = order({
      state: "supplier_self_qc",
      handoverFlow: "rider_packs",
      shopHandover: {
        finished: { at: "2026-12-11T03:00:00.000Z", by: "s", supplierId: "s", photoFileIds: ["p"] },
        review: { at: "2026-12-11T03:30:00.000Z", by: "ops_1", decision: "approved", note: "" },
      },
    });
    expect(steps(approved)).toEqual([
      "New:done",
      "Printing:done",
      "GRIDGO checks:done",
      "Ready:next",
      "Done:next",
    ]);
  });

  it("never stops an Express pickup at GRIDGO checks", () => {
    expect(steps(express({ state: "ready_for_dispatch" }))).toEqual([
      "New:done",
      "Printing:done",
      "Ready:now",
      "Done:next",
    ]);
  });

  it("marks Done as passed, and draws nothing for a job off the board", () => {
    expect(steps(order({ state: "delivered" })).at(-1)).toBe("Done:done");
    expect(ticketSteps(order({ state: "cancelled" }), NOW)).toEqual([]);
  });
});

describe("facts", () => {
  it("says what to make from the Express prints, else the size and material", () => {
    expect(whatToMake(express())).toMatch(/^12 pages · Colour/);
    expect(
      whatToMake(order({ quantity: 300, unit: "piece", size: "A5", material: "Matte" })),
    ).toBe("300 pieces · A5 · Matte");
    // QA X4: the board ticket's unit words, never the catalog code.
    expect(whatToMake(order({ quantity: 200, unit: "pack100" }))).toBe("200 packs of 100");
    expect(whatToMake(order())).toBe("Thesis copies");
  });

  it("says where it goes", () => {
    expect(goesTo(express())).toBe("The client picks it up at your counter");
    expect(goesTo(express({ fulfillmentMode: "delivery" }))).toBe(
      "A GRIDGO rider takes it to the client",
    );
    expect(goesTo(order())).toBe("A GRIDGO rider collects it from your shop");
  });
});

describe("the pay box follows the order's own settlement", () => {
  it("reads a daily QR order with GRIDGO's cash-out time, never a guessed one", () => {
    const pay = ticketPayOf(
      express({
        supplierPriceMinor: 7_500,
        clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
      }),
      { staff: false },
    );
    expect(pay).toEqual({ kind: "daily", payment: "qr", amountMinor: 7_500 });
    expect(payBoxWords(pay, { payoutTime: "16:00", owner: true })).toEqual({
      title: "GRIDGO pays you by QR · ₱75.00",
      body: "₱75.00 goes out in the daily cash-out at 4:00 PM, set by GRIDGO, once the order is done.",
    });
    expect(payBoxWords(pay, { payoutTime: null, owner: true })?.body).toBe(
      "₱75.00 goes out in GRIDGO's daily cash-out once the order is done.",
    );
  });

  it("reads cash at the counter from GRIDGO's own figure", () => {
    const cash = express({
      supplierPriceMinor: 9_600,
      clientPayment: { methods: ["counter_cash"], settlement: "daily" },
      expressOrder: { printSettings: [], counterCollection: { amountMinor: 11_520 } },
    });
    const pay = ticketPayOf(cash, { staff: false });
    expect(pay).toEqual({ kind: "cash", amountMinor: 9_600, collectMinor: 11_520 });
    expect(payBoxWords(pay, { payoutTime: "16:00", owner: true })).toEqual({
      title: "Cash on counter · ₱96.00",
      body: "The client pays ₱115.20 at your counter. You keep ₱96.00. GRIDGO's fee is settled with Pay GRIDGO on your Money page.",
    });
  });

  it("says nothing to collect on a paid one and waits for GRIDGO's figure otherwise", () => {
    const paid = ticketPayOf(
      express({
        clientPayment: { methods: ["counter_cash"] },
        expressOrder: { printSettings: [], counterCollection: { amountMinor: 0 } },
      }),
      { staff: true },
    );
    expect(payBoxWords(paid, { payoutTime: null, owner: false })?.body).toBe(
      "Already paid. Don't collect cash.",
    );
    const unknown = ticketPayOf(express({ clientPayment: { methods: ["counter_cash"] } }), {
      staff: true,
    });
    expect(payBoxWords(unknown, { payoutTime: null, owner: false })).toEqual({
      title: "Cash on counter",
      body: "The client pays at your counter when they pick it up. The amount to collect shows here once GRIDGO sends it.",
    });
  });

  it("counts a staged order's own stages, whatever its plan", () => {
    const escrow = ticketPayOf(
      order({
        supplierSubtotalMinor: 67_500,
        payoutMilestones: escrowStages(),
        clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
      }),
      { staff: false },
    );
    expect(payBoxWords(escrow, { payoutTime: "16:00", owner: true })).toEqual({
      title: "GRIDGO pays you in parts · ₱675.00",
      body: "3 parts of your own price, each released by Operations once they have seen the proof for that stage.",
    });
    const legacy = ticketPayOf(order({ payoutMilestones: legacyStages() }), { staff: false });
    expect(legacy).toMatchObject({ kind: "staged", stages: 4 });
  });

  it("hides the shop's price from Staff and draws nothing when nothing is known", () => {
    const staged = ticketPayOf(
      order({ supplierPriceMinor: 5_000, clientPayment: { methods: ["in_app_qr"], settlement: "staged" } }),
      { staff: true },
    );
    expect(staged.amountMinor).toBeNull();
    expect(payBoxWords(staged, { payoutTime: null, owner: false })?.title).toBe(
      "GRIDGO pays you in parts",
    );
    expect(payBoxWords(ticketPayOf(order(), { staff: false }), { payoutTime: null, owner: true })).toBeNull();
    expect(
      payBoxWords(ticketPayOf(order({ supplierPriceMinor: 5_000 }), { staff: false }), {
        payoutTime: null,
        owner: true,
      }),
    ).toEqual({ title: "You earn ₱50.00 on this job", body: "" });
  });
});

describe("cash on delivery: the rider pays the shop (QA X2)", () => {
  const cashStage = {
    code: "cash_shop",
    label: "Cash paid at shop",
    sharePercent: 100,
    amountMinor: 40_000,
    status: "pending_pof",
    pofFileIds: [],
    releasedAt: null,
    releasedBy: null,
    releaseRequires: "cash_shop_receipt",
  } as NonNullable<Order["payoutMilestones"]>[number];

  it("says the rider pays the shop's cash at pickup, from the stage's own amount", () => {
    const pay = ticketPayOf(
      order({
        supplierSubtotalMinor: 41_000,
        payoutPlanVersion: 3,
        payoutMilestones: [cashStage],
        clientPayment: { methods: ["cash_to_rider"], settlement: "staged" },
      }),
      { staff: false },
    );
    expect(pay).toEqual({ kind: "rider_cash", amountMinor: 40_000 });
    expect(payBoxWords(pay, { payoutTime: "16:00", owner: true })).toEqual({
      title: "The rider pays you in cash · ₱400.00",
      body: "The GRIDGO rider pays you ₱400.00 in cash at pickup.",
    });
  });

  it("knows cash on delivery from any one sign, even a daily settlement, and hides the amount from Staff", () => {
    const signs: Partial<Order>[] = [
      { clientPayment: { methods: ["cash_to_rider"], settlement: "daily" } },
      { clientPayment: { methods: ["cash_to_rider"] } },
      { cash: { method: "cash", version: 1, status: "due" } as Order["cash"] },
      { payoutMilestones: [cashStage] },
    ];
    for (const sign of signs) {
      const owner = ticketPayOf(order({ supplierSubtotalMinor: 40_000, ...sign }), { staff: false });
      expect(owner.kind).toBe("rider_cash");
      expect(payBoxWords(owner, { payoutTime: "16:00", owner: true })?.title).not.toMatch(/GRIDGO pays/);
      const staff = ticketPayOf(order({ supplierSubtotalMinor: 40_000, ...sign }), { staff: true });
      expect(staff).toEqual({ kind: "rider_cash", amountMinor: null });
      expect(payBoxWords(staff, { payoutTime: null, owner: false })).toEqual({
        title: "The rider pays you in cash",
        body: "The GRIDGO rider pays you in cash at pickup.",
      });
    }
  });

  it("leaves digital plans 1 and 2 with GRIDGO's staged words", () => {
    for (const stages of [legacyStages(), escrowStages()]) {
      const pay = ticketPayOf(
        order({ payoutMilestones: stages, clientPayment: { methods: ["in_app_qr"], settlement: "staged" } }),
        { staff: false },
      );
      expect(pay.kind).toBe("staged");
    }
  });
});

describe("the drawer's status chip on Express (QA X1)", () => {
  const regular = { label: "Awaiting downpayment", tone: "warning", icon: "clock" } as const;

  it("says the board's words, not a downpayment, while an accepted Express job waits for payment", () => {
    expect(drawerStatusOf(express({ state: "awaiting_initial_payment" }), regular)).toEqual({
      label: "Waiting for the client's payment",
      tone: "info",
      icon: "clock",
    });
    expect(
      drawerStatusOf(express({ state: "initial_payment_review" }), {
        label: "Downpayment needs confirming",
        tone: "warning",
        icon: "triangle-alert",
      }).label,
    ).toBe("GRIDGO is confirming the payment");
  });

  it("leaves a Regular job's chip and any chip that speaks over the state", () => {
    expect(drawerStatusOf(order({ state: "awaiting_initial_payment" }), regular)).toBe(regular);
    const paused = { label: "Paused", tone: "warning", icon: "clock" } as const;
    expect(drawerStatusOf(express({ state: "awaiting_initial_payment" }), paused)).toBe(paused);
  });
});

describe("Express on the drawer (pre-release QA)", () => {
  it("never draws GRIDGO checks on Express, even with the rider-packs flow projected", () => {
    expect(steps(express({ state: "payment_authorized", handoverFlow: "rider_packs" }))).toEqual([
      "New:done",
      "Printing:now",
      "Ready:next",
      "Done:next",
    ]);
  });

  const acceptFirst = (over: Partial<Order> = {}) =>
    express({
      state: "supplier_assigned",
      supplierPriceMinor: 900,
      paymentMethod: "qr_manual",
      paymentClassification: "in_app",
      clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
      expressOrder: {
        acceptFlow: 2,
        printSettings: [
          { fileId: "f", pages: { printed: 12, total: 12 }, copies: 1, paper: "a4", colour: "colour", sides: "one" },
        ],
      },
      ...over,
    });

  it("reads an accept-first offer's payment as not chosen until the client pays", () => {
    const offer = ticketPayOf(acceptFirst(), { staff: false });
    expect(offer).toEqual({ kind: "not_chosen", amountMinor: 900, offer: true });
    expect(payBoxWords(offer, { payoutTime: "16:00", owner: true })).toEqual({
      title: "How you get paid",
      body: "The client chooses how to pay after you accept. This box shows how you get paid once they have.",
    });
    expect(
      payBoxWords(ticketPayOf(acceptFirst(), { staff: true }), { payoutTime: null, owner: false })
        ?.title,
    ).toBe("How you get paid");
    // Accepted, still waiting for the client: still not chosen, and the box
    // now carries the price, since the offer card is gone (review F1).
    const accepted = ticketPayOf(acceptFirst({ state: "awaiting_initial_payment" }), { staff: false });
    expect(accepted).toEqual({ kind: "not_chosen", amountMinor: 900, offer: false });
    expect(payBoxWords(accepted, { payoutTime: "16:00", owner: true })).toEqual({
      title: "How you get paid · ₱9.00",
      body: "You accepted. The client is choosing how to pay now; this box shows how you get paid once they have.",
    });
    expect(
      payBoxWords(ticketPayOf(acceptFirst({ state: "awaiting_initial_payment" }), { staff: true }), {
        payoutTime: null,
        owner: false,
      })?.title,
    ).toBe("How you get paid");
  });

  it("follows the client's choice once it is made", () => {
    const cash = acceptFirst({
      state: "payment_authorized",
      paymentMethod: "counter_cash",
      clientPayment: { methods: ["counter_cash"], settlement: "daily" },
    });
    expect(ticketPayOf(cash, { staff: false }).kind).toBe("cash");
    const qr = acceptFirst({ state: "payment_authorized" });
    expect(ticketPayOf(qr, { staff: false }).kind).toBe("daily");
  });
});
