import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import { paymentKind } from "@/lib/express-shop";
import {
  NOT_CHOSEN_WORDS,
  orderTypeLabel,
  orderTypeOf,
  paymentLabel,
  paymentNotChosen,
  paymentOf,
  type ShopOrderType,
  type ShopPaymentLabel,
} from "@/lib/shop-labels";

type O = Partial<Order>;

describe("orderTypeOf: every orderType × bigOrder combination", () => {
  const orderTypes: Array<[string, O]> = [
    ["absent (older server)", {}],
    ["null", { orderType: null as unknown as string }],
    ["express", { orderType: "express" }],
    ["standard", { orderType: "standard" }],
    ["unknown word", { orderType: "rush" }],
  ];
  const bigOrders: Array<[string, O, boolean]> = [
    ["absent (older server or switch off)", {}, false],
    ["null", { bigOrder: null }, false],
    ["empty object", { bigOrder: {} }, false],
    ["isBigOrder false", { bigOrder: { isBigOrder: false } }, false],
    [
      "isBigOrder truthy non-boolean",
      { bigOrder: { isBigOrder: "yes" as unknown as boolean } },
      false,
    ],
    [
      "isBigOrder true",
      { bigOrder: { isBigOrder: true, status: "pending_review" } },
      true,
    ],
  ];

  for (const [typeName, typeFields] of orderTypes) {
    for (const [bigName, bigFields, isBig] of bigOrders) {
      const express = typeFields.orderType === "express";
      const expected: ShopOrderType = express ? "express" : isBig ? "big" : "regular";
      it(`orderType ${typeName}, bigOrder ${bigName} → ${expected}`, () => {
        expect(orderTypeOf({ ...typeFields, ...bigFields })).toBe(expected);
      });
    }
  }

  it("ignores the older express: true scheduling tag", () => {
    expect(orderTypeOf({ express: true } as Partial<Order>)).toBe("regular");
  });

  it("reads null and undefined as Regular", () => {
    expect(orderTypeOf(null)).toBe("regular");
    expect(orderTypeOf(undefined)).toBe("regular");
  });
});

describe("paymentOf", () => {
  const cases: Array<[string, O, ShopPaymentLabel | null]> = [
    // Nothing known: no label, never a guess.
    ["no payment facts at all (older server)", {}, null],
    ["null clientPayment", { clientPayment: null }, null],
    ["empty methods", { clientPayment: { methods: [] } }, null],
    [
      "unknown method only",
      { clientPayment: { methods: ["gcash_direct" as never] } },
      null,
    ],
    ["unknown classification", { paymentClassification: "bank" }, null],
    ["unknown payment method", { paymentMethod: "bank_transfer" }, null],

    // clientPayment.methods
    [
      "in_app_qr",
      { clientPayment: { methods: ["in_app_qr"], settlement: "staged" } },
      "qr",
    ],
    [
      "counter_cash",
      { clientPayment: { methods: ["counter_cash"], settlement: "daily" } },
      "cash",
    ],
    ["voucher covers it all", { clientPayment: { methods: ["voucher"] } }, "voucher"],
    [
      "in_app_qr + voucher",
      { clientPayment: { methods: ["in_app_qr", "voucher"] } },
      "qr",
    ],
    [
      "counter_cash + voucher",
      { clientPayment: { methods: ["counter_cash", "voucher"] } },
      "cash",
    ],
    [
      "cash_to_rider (cash on delivery)",
      { clientPayment: { methods: ["cash_to_rider"] } },
      null,
    ],
    [
      "cash_to_rider + voucher",
      { clientPayment: { methods: ["cash_to_rider", "voucher"] } },
      null,
    ],
    [
      "unknown + in_app_qr",
      { clientPayment: { methods: ["gcash_direct" as never, "in_app_qr"] } },
      "qr",
    ],
    ["methods not an array", { clientPayment: { methods: "in_app_qr" as never } }, null],

    // Owner view: the order's own method.
    ["paymentMethod counter_cash", { paymentMethod: "counter_cash" }, "cash"],
    ["paymentMethod qr_manual", { paymentMethod: "qr_manual" }, "qr"],
    // A bare "cash" is counter cash only on Express; elsewhere it is cash on delivery.
    ["paymentMethod cash, Regular (cash on delivery)", { paymentMethod: "cash" }, null],
    [
      "paymentMethod cash, Express",
      { orderType: "express", paymentMethod: "cash" },
      "cash",
    ],
    ["paymentMethod gridgo_voucher", { paymentMethod: "gridgo_voucher" }, "voucher"],

    // Staff view: GRIDGO's bounded classification.
    ["classification in_app", { paymentClassification: "in_app" }, "qr"],
    [
      "classification cash, Regular Staff view (cash on delivery)",
      { paymentClassification: "cash", paymentMethod: "cash" },
      null,
    ],
    [
      "classification cash, Big order Staff view (cash on delivery)",
      { paymentClassification: "cash", bigOrder: { isBigOrder: true } },
      null,
    ],
    [
      "classification cash, Express Staff view (counter cash)",
      { orderType: "express", paymentClassification: "cash", paymentMethod: "cash" },
      "cash",
    ],
    ["classification voucher", { paymentClassification: "voucher" }, "voucher"],

    // The snapshot wins: it alone tells counter cash from QR.
    [
      "snapshot over classification",
      { clientPayment: { methods: ["counter_cash"] }, paymentClassification: "in_app" },
      "cash",
    ],
    [
      "unknown snapshot falls back to classification",
      { clientPayment: { methods: [] }, paymentClassification: "in_app" },
      "qr",
    ],
    [
      "counter_cash method over a classification",
      { paymentMethod: "counter_cash", paymentClassification: "in_app" },
      "cash",
    ],
  ];

  it.each(cases)("%s", (_name, order, expected) => {
    expect(paymentOf(order)).toBe(expected);
  });

  it("reads null and undefined as nothing known", () => {
    expect(paymentOf(null)).toBeNull();
    expect(paymentOf(undefined)).toBeNull();
  });

  it("agrees with paymentKind wherever no snapshot or counter_cash method is sent", () => {
    const fallbacks: O[] = [
      {},
      { paymentClassification: "in_app" },
      { paymentClassification: "cash" },
      { paymentClassification: "voucher" },
      { paymentMethod: "qr_manual" },
      { paymentMethod: "cash" },
      { paymentMethod: "gridgo_voucher" },
      { paymentMethod: "bank_transfer" },
    ];
    const asLabel = { in_app: "qr", cash: "cash", voucher: "voucher" } as const;
    for (const base of fallbacks) {
      // On Express, paymentKind's "cash" is always counter cash.
      const express: O = { ...base, orderType: "express" };
      const kind = paymentKind(express);
      expect(paymentOf(express)).toBe(kind ? asLabel[kind] : null);
      // Elsewhere it is cash on delivery, which has no counter label.
      const regularKind = paymentKind(base);
      expect(paymentOf(base)).toBe(
        regularKind === "cash" ? null : regularKind ? asLabel[regularKind] : null,
      );
    }
  });

  it("never shows Cash on counter for a cash-on-delivery order, in any view", () => {
    const owner: O = {
      clientPayment: { methods: ["cash_to_rider"] },
      paymentMethod: "cash",
    };
    const staff: O = { paymentClassification: "cash", paymentMethod: "cash" };
    expect(paymentOf(owner)).toBeNull();
    expect(paymentOf(staff)).toBeNull();
  });
});

describe("label words", () => {
  it("names each order type", () => {
    expect(orderTypeLabel("express")).toBe("Express");
    expect(orderTypeLabel("regular")).toBe("Regular");
    expect(orderTypeLabel("big")).toBe("Big order");
  });

  it("has a long form for tickets and a short form for mini tickets", () => {
    expect(paymentLabel("qr")).toBe("QR · GRIDGO pays you");
    expect(paymentLabel("qr", "short")).toBe("QR");
    expect(paymentLabel("cash", "long")).toBe("Cash on counter");
    expect(paymentLabel("cash", "short")).toBe("Cash");
    expect(paymentLabel("voucher", "long")).toBe("Voucher · GRIDGO pays you");
    expect(paymentLabel("voucher", "short")).toBe("Voucher");
  });

  it("never puts a peso sign on a label", () => {
    for (const p of ["qr", "cash", "voucher"] as const) {
      expect(paymentLabel(p, "long")).not.toContain("₱");
      expect(paymentLabel(p, "short")).not.toContain("₱");
    }
  });
});

describe("an accept-first offer before the client pays (pre-release QA S3)", () => {
  const offer = {
    orderType: "express",
    state: "supplier_assigned",
    paymentMethod: "qr_manual",
    paymentClassification: "in_app",
    clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
    expressOrder: { acceptFlow: 2 },
  } as O;

  it("draws no QR label, and says the payment is not chosen yet", () => {
    expect(paymentOf(offer)).toBeNull();
    expect(paymentNotChosen(offer)).toBe(true);
    expect(NOT_CHOSEN_WORDS).toEqual({ long: "Payment not chosen yet", short: "Not paid yet" });
  });

  it("labels the payment once the client has chosen", () => {
    expect(
      paymentOf({
        ...offer,
        state: "payment_authorized",
        paymentMethod: "counter_cash",
        clientPayment: { methods: ["counter_cash"], settlement: "daily" },
      } as O),
    ).toBe("cash");
    expect(paymentOf({ ...offer, state: "payment_authorized" } as O)).toBe("qr");
    expect(paymentNotChosen({ ...offer, state: "payment_authorized" } as O)).toBe(false);
  });

  it("leaves an Express order paid at checkout as it was", () => {
    const paid = { ...offer, expressOrder: {} } as O;
    expect(paymentOf(paid)).toBe("qr");
    expect(paymentNotChosen(paid)).toBe(false);
  });
});
