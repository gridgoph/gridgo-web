// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import {
  EXPRESS_ACCEPT_SECONDS,
  EXPRESS_URGENT_SECONDS,
  alreadyPaidAtCounter,
  collectsCashAtCounter,
  counterCashMinor,
  counterCodeDigits,
  counterCodeOutcome,
  pickupPinLockedByGridgo,
  downloadedFileIds,
  expressNeedsRegularSteps,
  expressPaymentReview,
  expressReadySteps,
  expressStage,
  fileAccessJobId,
  formatAnswerWindowSeconds,
  formatOfferClock,
  isExpressOfferUrgent,
  offerSecondsLeft,
  offerWindowFraction,
  offerWindowSeconds,
  paymentLine,
  printChips,
  settingsLine,
  shortcutAllowed,
  todoTitle,
  viewerBlobType,
  viewerKind,
  workLine,
  expressPaymentNotChosen,
  isExpressCounterPickup,
} from "@/lib/express-shop";

function express(over: Partial<Order> = {}): Order {
  return {
    id: "ord_3ff0128e105a",
    title: "Document printing",
    state: "supplier_assigned",
    orderType: "express",
    fulfillmentMode: "pickup",
    paymentMethod: "qr_manual",
    shopAcceptance: {
      supplierId: "shop_1",
      assignedAt: "2026-11-22T05:00:00.000Z",
      deadlineAt: "2026-11-22T05:05:00.000Z",
      workingMinutes: 5,
      status: "pending",
    },
    expressOrder: {
      status: "sending",
      acceptBy: "2026-11-22T05:05:00.000Z",
      printSettings: [
        { fileId: "file_a", pages: { printed: 12, total: 12 }, copies: 2, paper: "a4", colour: "bw", sides: "one", layout: "fit_to_paper", note: "Staple top-left" },
      ],
    },
    ...over,
  } as Order;
}

describe("Express job words", () => {
  it("says pages across copies, colour, and paper/sides/copies", () => {
    const order = express();
    expect(workLine(order)).toBe("24 pages · B&W");
    expect(settingsLine(order)).toBe("A4 · 1 side · 2 copies");
    expect(
      printChips({
        fileId: "file_a", pages: 12, range: null, totalPages: 12, copies: 2,
        paper: "a4", colour: "bw", sides: "one", layout: "fit_to_paper", note: "",
      }),
    ).toEqual(["A4", "B&W", "1 side", "2 copies", "Fit to page"]);
  });

  it("falls back to the title when GRIDGO sent no page count", () => {
    const order = express({ expressOrder: { printSettings: [{ fileId: "f", copies: 1 }] } });
    expect(workLine(order)).toBe("Document printing");
  });

  it("names how the client paid, and says don't collect cash only when GRIDGO says so", () => {
    expect(paymentLine(express())).toBe("Paid in app");
    expect(alreadyPaidAtCounter(express())).toBe(true);
    expect(paymentLine(express({ paymentClassification: "voucher" }))).toBe("Paid by voucher");
    expect(alreadyPaidAtCounter(express({ paymentClassification: "cash" }))).toBe(false);
    expect(alreadyPaidAtCounter(express({ paymentMethod: null }))).toBe(false);
    expect(paymentLine(express({ paymentMethod: "mystery" }))).toBeNull();
  });

  it("counts the title", () => {
    expect(todoTitle(0)).toBe("All done for now");
    expect(todoTitle(1)).toBe("1 thing to do");
    expect(todoTitle(3)).toBe("3 things to do");
  });
});

describe("Express stage and clock", () => {
  it("reads offer, working, counter and rider", () => {
    expect(expressStage(express())).toBe("offer");
    expect(expressStage(express({ state: "payment_authorized" }))).toBe("working");
    expect(expressStage(express({ state: "production" }))).toBe("working");
    expect(expressStage(express({ state: "ready_for_dispatch" }))).toBe("counter");
    expect(expressStage(express({ state: "ready_for_dispatch", fulfillmentMode: "delivery" }))).toBe("rider");
    expect(expressStage({ ...express(), orderType: undefined } as Order)).toBeNull();
  });

  it("drops an offer this shop let go", () => {
    const order = express();
    order.shopAcceptance = { ...order.shopAcceptance!, status: "declined" };
    expect(expressStage(order)).toBeNull();
  });

  it("counts down the acceptance window and never below zero", () => {
    const order = express();
    expect(offerSecondsLeft(order, new Date("2026-11-22T05:00:48.000Z"))).toBe(252);
    expect(formatOfferClock(252)).toBe("4:12");
    expect(offerSecondsLeft(order, new Date("2026-11-22T06:00:00.000Z"))).toBe(0);
  });

  it("computes the ring fraction from windowSeconds and falls back to 300 s when absent", () => {
    const sixty = express({
      shopAcceptance: {
        supplierId: "shop_1",
        assignedAt: "2026-11-22T05:00:00.000Z",
        deadlineAt: "2026-11-22T05:01:00.000Z",
        workingMinutes: 1,
        windowSeconds: 60,
        status: "pending",
      },
      expressOrder: { status: "sending", acceptBy: "2026-11-22T05:01:00.000Z" },
    });
    expect(offerWindowSeconds(sixty)).toBe(60);
    expect(offerWindowFraction(sixty, new Date("2026-11-22T05:00:15.000Z"))).toBeCloseTo(0.75, 5);
    expect(offerWindowFraction(sixty, new Date("2026-11-22T05:00:48.000Z"))).toBeCloseTo(0.2, 5);
    expect(offerWindowFraction(sixty, new Date("2026-11-22T04:59:30.000Z"))).toBe(1);
    expect(offerWindowFraction(sixty, new Date("2026-11-22T05:02:00.000Z"))).toBe(0);

    const threeHundred = express({
      shopAcceptance: { ...express().shopAcceptance!, windowSeconds: 300 },
    });
    expect(offerWindowSeconds(threeHundred)).toBe(300);
    expect(offerWindowFraction(threeHundred, new Date("2026-11-22T05:00:30.000Z"))).toBeCloseTo(0.9, 5);

    const absent = express();
    expect(offerWindowSeconds(absent)).toBeNull();
    expect(EXPRESS_ACCEPT_SECONDS).toBe(300);
    expect(offerWindowFraction(absent, new Date("2026-11-22T05:04:15.000Z"))).toBeCloseTo(45 / 300, 5);
  });

  it("flags urgency strictly under 15 seconds and formats window lengths", () => {
    expect(EXPRESS_URGENT_SECONDS).toBe(15);
    expect(isExpressOfferUrgent(15)).toBe(false);
    expect(isExpressOfferUrgent(14)).toBe(true);
    expect(isExpressOfferUrgent(12)).toBe(true);
    expect(isExpressOfferUrgent(1)).toBe(true);
    expect(isExpressOfferUrgent(0)).toBe(false);

    expect(formatAnswerWindowSeconds(45)).toBe("45 seconds");
    expect(formatAnswerWindowSeconds(60)).toBe("1 minute");
    expect(formatAnswerWindowSeconds(90)).toBe("1 minute 30 seconds");
    expect(formatAnswerWindowSeconds(300)).toBe("5 minutes");
    expect(formatAnswerWindowSeconds(3600)).toBe("1 hour");
    expect(formatAnswerWindowSeconds(5400)).toBe("1 hour 30 minutes");
  });
});

describe("It's ready", () => {
  it("sends one step, or the press-then-ready chain on an older API", () => {
    const accepted = express({ state: "payment_authorized" });
    expect(expressReadySteps(accepted, true)).toEqual(["ready_for_dispatch"]);
    expect(expressReadySteps(accepted, false)).toEqual(["production", "ready_for_dispatch"]);
    expect(expressReadySteps(express({ state: "production" }), false)).toEqual(["ready_for_dispatch"]);
    expect(expressReadySteps(express(), true)).toEqual([]);
  });
});

describe("an API that still gates Express like a regular job", () => {
  it("keeps the regular steps once the job is on the press or a shop step is still owed", () => {
    expect(expressNeedsRegularSteps({ state: "payment_authorized" })).toBe(false);
    expect(expressNeedsRegularSteps({ state: "production" })).toBe(true);
    expect(expressNeedsRegularSteps({ state: "supplier_self_qc" })).toBe(true);
    const owed = (code: string) => ({
      state: "payment_authorized",
      transitionReadiness: { ready_for_dispatch: { allowed: false, missing: [{ code, message: "" }] } },
    });
    expect(expressNeedsRegularSteps(owed("production_finished_required") as never)).toBe(true);
    // A hold that is not the shop's step (a claim) does not bring them back.
    expect(expressNeedsRegularSteps(owed("claim_hold_active") as never)).toBe(false);
  });
});

describe("the client's code", () => {
  it("keeps six digits and leading zeroes", () => {
    expect(counterCodeDigits("01 23-45 67")).toBe("012345");
  });

  it("reads wrong and locked codes", () => {
    expect(counterCodeOutcome(new ApiError(409, { error: "express_pickup_code_mismatch" }))).toEqual({ kind: "wrong" });
    const now = new Date("2026-11-22T05:00:00.000Z");
    const locked = counterCodeOutcome(
      new ApiError(429, { error: "express_pickup_attempts_exceeded", retryAfter: "2026-11-22T05:15:00.000Z" }),
      now,
    );
    expect(locked).toEqual({ kind: "locked", until: new Date("2026-11-22T05:15:00.000Z") });
    expect(counterCodeOutcome(new ApiError(409, { error: "payment_required" }))).toEqual({ kind: "unpaid" });
    expect(counterCodeOutcome(new Error("x"))).toEqual({ kind: "other" });
  });

  it("reads a locked PIN and a missing cash confirmation", () => {
    expect(counterCodeOutcome(new ApiError(423, { error: "express_pickup_pin_locked" }))).toEqual({
      kind: "pin_locked",
    });
    expect(
      counterCodeOutcome(new ApiError(409, { error: "express_cash_confirmation_required" })),
    ).toEqual({ kind: "cash_required" });
  });
});

describe("cash at the counter", () => {
  const express = (expressOrder: Order["expressOrder"]) =>
    ({ orderType: "express", expressOrder }) as Pick<Order, "orderType" | "expressOrder">;

  it("takes GRIDGO's amount as sent, never working it out", () => {
    const order = express({ counterCollection: { amountMinor: 11_520 } });
    expect(counterCashMinor(order)).toBe(11_520);
    expect(collectsCashAtCounter(order)).toBe(true);
  });

  it("collects nothing when GRIDGO says 0 or sends nothing", () => {
    expect(counterCashMinor(express({ counterCollection: { amountMinor: 0 } }))).toBe(0);
    expect(collectsCashAtCounter(express({ counterCollection: { amountMinor: 0 } }))).toBe(false);
    expect(counterCashMinor(express({}))).toBeNull();
    expect(counterCashMinor(express(null))).toBeNull();
    expect(collectsCashAtCounter(express({}))).toBe(false);
  });

  it("reads GRIDGO's PIN lock, missing as unlocked", () => {
    expect(pickupPinLockedByGridgo(express({ pickupPinLocked: true }))).toBe(true);
    expect(pickupPinLockedByGridgo(express({ pickupPinLocked: false }))).toBe(false);
    expect(pickupPinLockedByGridgo(express({}))).toBe(false);
  });

  it("ignores a malformed amount and a non-Express order", () => {
    expect(counterCashMinor(express({ counterCollection: { amountMinor: -5 } }))).toBeNull();
    expect(counterCashMinor(express({ counterCollection: { amountMinor: 1.5 } }))).toBeNull();
    expect(
      counterCashMinor({ orderType: "standard", expressOrder: { counterCollection: { amountMinor: 500 } } } as never),
    ).toBeNull();
  });
});

describe("files and the delete reminder", () => {
  const rows = [
    { jobId: "job_1", userId: "u", deviceId: "d", fileId: "file_a", action: "opened", firstAt: "2026-11-22T05:00:00Z", lastAt: "2026-11-22T05:00:00Z", count: 1 },
    { jobId: "job_1", userId: "u", deviceId: "d", fileId: "file_b", action: "download_authorized", firstAt: "2026-11-22T05:01:00Z", lastAt: "2026-11-22T05:01:00Z", count: 1 },
  ];

  it("reminds only about files actually downloaded", () => {
    expect(downloadedFileIds({ fileAccesses: rows })).toEqual([]);
    expect(
      downloadedFileIds({
        fileAccesses: [...rows, { ...rows[0], fileId: "file_c", action: "downloaded" }],
      }),
    ).toEqual(["file_c"]);
    expect(downloadedFileIds({ fileAccesses: [] }, ["file_local"])).toEqual(["file_local"]);
  });

  it("reuses GRIDGO's job id for a file read, else asks for every job", () => {
    expect(fileAccessJobId({ fileAccesses: rows }, "file_b")).toBe("job_1");
    expect(fileAccessJobId({ fileAccesses: [] }, "file_b")).toBe("");
  });

  it("prints PDFs and pictures in the browser; Word files download", () => {
    expect(viewerKind("application/pdf")).toBe("pdf");
    expect(viewerKind("image/jpeg")).toBe("image");
    expect(
      viewerKind("application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    ).toBe("download_only");
  });

  it("never shows a file because of its name, and keeps SVG and HTML as downloads", () => {
    expect(viewerKind(null)).toBe("download_only");
    expect(viewerKind("text/html")).toBe("download_only");
    expect(viewerKind("image/svg+xml")).toBe("download_only");
    expect(viewerBlobType("pdf", "text/html")).toBe("application/pdf");
    expect(viewerBlobType("download_only", "text/html")).toBeNull();
  });
});

describe("shortcut keys", () => {
  const base = { key: "a", altKey: false, ctrlKey: false, metaKey: false };

  it("act on the page, never while typing or with a modifier", () => {
    expect(shortcutAllowed({ ...base, target: document.body })).toBe(true);
    expect(shortcutAllowed({ ...base, target: document.createElement("input") })).toBe(false);
    expect(shortcutAllowed({ ...base, target: document.createElement("textarea") })).toBe(false);
    expect(shortcutAllowed({ ...base, ctrlKey: true, target: document.body })).toBe(false);
    const editable = document.createElement("div");
    editable.contentEditable = "true";
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(shortcutAllowed({ ...base, target: editable })).toBe(false);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const button = document.createElement("button");
    dialog.appendChild(button);
    expect(shortcutAllowed({ ...base, target: button })).toBe(false);
  });
});

describe("expressPaymentReview", () => {
  it("reads lowered_price_unconfirmed with payable total and null expected amount", () => {
    expect(
      expressPaymentReview({
        orderType: "express",
        expressOrder: {
          payment: {
            review: {
              requestedAt: "2026-12-10T08:00:00Z",
              dueAt: "2026-12-10T08:03:00Z",
              reason: "lowered_price_unconfirmed",
              expectedAmountMinor: null,
              payableAmountMinor: 8000,
            },
          },
        },
      }),
    ).toEqual({
      reason: "lowered_price_unconfirmed",
      message:
        "Shop lowered the price; the client's app did not confirm the amount. Check the transfer matches the new total.",
      payableLabel: "New total",
      payableAmountMinor: 8000,
      expectedAmountMinor: null,
    });
  });

  it("reads amount_mismatch with both payable and client-reported amounts, including zero", () => {
    expect(
      expressPaymentReview({
        orderType: "express",
        expressOrder: {
          payment: {
            review: {
              requestedAt: "2026-12-10T08:00:00Z",
              dueAt: "2026-12-10T08:03:00Z",
              reason: "amount_mismatch",
              expectedAmountMinor: 10000,
              payableAmountMinor: 8000,
            },
          },
        },
      }),
    ).toEqual({
      reason: "amount_mismatch",
      message:
        "The amount the client's app showed differs from the total. Check the transfer.",
      payableLabel: "Expected total",
      payableAmountMinor: 8000,
      expectedAmountMinor: 10000,
    });

    expect(
      expressPaymentReview({
        orderType: "express",
        expressOrder: {
          payment: {
            review: {
              reason: "amount_mismatch",
              expectedAmountMinor: 0,
              payableAmountMinor: 0,
            },
          },
        },
      }),
    ).toMatchObject({
      payableAmountMinor: 0,
      expectedAmountMinor: 0,
    });
  });

  it("returns null when reason is missing, unknown, confirmed, or not Express", () => {
    expect(expressPaymentReview(null)).toBeNull();
    expect(expressPaymentReview({ orderType: "express", expressOrder: {} })).toBeNull();
    expect(
      expressPaymentReview({
        orderType: "express",
        expressOrder: {
          payment: {
            review: { requestedAt: "2026-12-10T08:00:00Z", dueAt: "2026-12-10T08:03:00Z" },
          },
        },
      }),
    ).toBeNull();
    expect(
      expressPaymentReview({
        orderType: "express",
        expressOrder: {
          payment: {
            review: {
              reason: "some_future_reason",
              payableAmountMinor: 8000,
              expectedAmountMinor: 10000,
            },
          },
        },
      }),
    ).toBeNull();
    expect(
      expressPaymentReview({
        orderType: "express",
        expressOrder: {
          payment: {
            review: {
              reason: "lowered_price_unconfirmed",
              confirmedAt: "2026-12-10T08:02:00Z",
              payableAmountMinor: 8000,
            },
          },
        },
      }),
    ).toBeNull();
    expect(
      expressPaymentReview({
        orderType: "standard",
        expressOrder: {
          payment: {
            review: { reason: "amount_mismatch", payableAmountMinor: 8000, expectedAmountMinor: 10000 },
          },
        },
      }),
    ).toBeNull();
  });
});

describe("how the client pays, before and after they choose (pre-release QA)", () => {
  const acceptFirst = (over: Partial<Order> = {}) =>
    express({
      expressOrder: { ...express().expressOrder, acceptFlow: 2 },
      payments: {
        downpayment: {
          amountMinor: 900, method: "qr_manual", status: "not_submitted", reference: null,
          submittedAt: null, confirmedAt: null, confirmedBy: null, confirmationSource: null,
        },
      },
      ...over,
    });

  it("says cash at the shop's own counter on a pickup, and to the rider on a delivery", () => {
    expect(paymentLine(express({ paymentClassification: "cash" }))).toBe("Cash at your counter");
    expect(paymentLine(express({ paymentMethod: "counter_cash" }))).toBe("Cash at your counter");
    expect(
      paymentLine(express({ paymentClassification: "cash", fulfillmentMode: "delivery" })),
    ).toBe("Cash to the rider");
  });

  it("reads an accept-first offer as not chosen until the client chooses", () => {
    expect(expressPaymentNotChosen(acceptFirst())).toBe(true);
    expect(paymentLine(acceptFirst())).toBe("Payment not chosen yet");
    // Accepted, the client still choosing.
    expect(expressPaymentNotChosen(acceptFirst({ state: "awaiting_initial_payment" }))).toBe(true);
    // Staff see no payments, only the default method: still not chosen.
    expect(expressPaymentNotChosen(acceptFirst({ payments: undefined }))).toBe(true);
  });

  it("follows the client's choice", () => {
    expect(
      expressPaymentNotChosen(
        acceptFirst({ state: "awaiting_initial_payment", paymentMethod: "counter_cash" }),
      ),
    ).toBe(false);
    expect(
      expressPaymentNotChosen(acceptFirst({ state: "awaiting_initial_payment", paymentMethod: "cash" })),
    ).toBe(false);
    const sent = acceptFirst({ state: "awaiting_initial_payment" });
    sent.payments!.downpayment!.status = "pending_confirmation";
    expect(expressPaymentNotChosen(sent)).toBe(false);
    expect(expressPaymentNotChosen(acceptFirst({ state: "payment_authorized" }))).toBe(false);
    // A voucher, as the Staff projection says it (review N-a).
    const staff = { payments: undefined, clientPayment: undefined };
    expect(expressPaymentNotChosen(acceptFirst({ ...staff, paymentMethod: "gridgo_voucher" }))).toBe(false);
    expect(expressPaymentNotChosen(acceptFirst({ ...staff, paymentClassification: "voucher" }))).toBe(false);
  });

  it("leaves pay-at-checkout Express and every other order as they are", () => {
    expect(expressPaymentNotChosen(express())).toBe(false);
    expect(paymentLine(express())).toBe("Paid in app");
    expect(expressPaymentNotChosen(acceptFirst({ orderType: undefined }))).toBe(false);
  });

  it("knows a counter pickup from a delivery and from a regular job", () => {
    expect(isExpressCounterPickup(express())).toBe(true);
    expect(isExpressCounterPickup(express({ fulfillmentMode: "delivery" }))).toBe(false);
    expect(isExpressCounterPickup(express({ orderType: undefined }))).toBe(false);
  });
});
