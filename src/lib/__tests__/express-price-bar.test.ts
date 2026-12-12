import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import {
  PRICE_LOCKED_LINE,
  locksPrice,
  lowerPriceConfirm,
  parsePriceTalk,
  priceBarError,
  priceBarState,
  priceInForce,
  priceLoweringSwitchedOn,
  readPriceDraft,
  type PriceBarState,
} from "@/lib/express-price-bar";

const NOW = new Date("2026-12-11T02:00:00.000Z");
const LATER = "2026-12-11T02:10:00.000Z";
const EARLIER = "2026-12-11T01:50:00.000Z";

/** An accept-first Express order, offered to the shop at ₱600 printing. */
function express(
  extra: Record<string, unknown> = {},
  expressExtra: Record<string, unknown> = {},
): Order {
  return {
    id: "ord_e1",
    state: "supplier_assigned",
    orderType: "express",
    supplierPriceMinor: 60_000,
    shopAcceptance: { status: "discussing" },
    expressOrder: { acceptFlow: 2, ...expressExtra },
    ...extra,
  } as unknown as Order;
}

const talk = (over: Record<string, unknown> = {}) =>
  parsePriceTalk({
    status: "discussing",
    deadlineAt: LATER,
    listedPrintingMinor: 60_000,
    ...over,
  });

/** The client's Pay window: accepted, unpaid, before `payBy`. */
const paying = (payment: Record<string, unknown> = { status: "not_submitted" }) =>
  express(
    {
      state: "awaiting_initial_payment",
      shopAcceptance: { status: "accepted" },
      payments: { initial: payment },
    },
    { payBy: LATER },
  );

const open = (state: PriceBarState | null) => {
  if (state?.kind !== "open")
    throw new Error(`expected an open bar, got ${JSON.stringify(state)}`);
  return state;
};

describe("price bar: who and which orders", () => {
  it("never shows to Staff or a Manager", () => {
    expect(
      priceBarState(express(), { owner: false, switchOn: true, talk: talk(), now: NOW }),
    ).toBeNull();
    expect(
      priceBarState(paying(), { owner: false, switchOn: true, now: NOW }),
    ).toBeNull();
  });

  it("never shows on a Regular order, an older Express flow, Ask price, groups, baskets or rider cash", () => {
    const opts = { owner: true, switchOn: true, talk: talk(), now: NOW };
    expect(priceBarState(express({ orderType: "standard" }), opts)).toBeNull();
    expect(priceBarState(express({}, { acceptFlow: 1 }), opts)).toBeNull();
    expect(priceBarState(express({}, { askPrice: true }), opts)).toBeNull();
    expect(priceBarState(express({ groupOrder: { id: "g" } }), opts)).toBeNull();
    expect(priceBarState(express({ basketId: "b" }), opts)).toBeNull();
    expect(priceBarState(express({ cash: { collect: true } }), opts)).toBeNull();
    expect(priceBarState(null, opts)).toBeNull();
  });

  it("only takes GRIDGO's switch when it is exactly true", () => {
    expect(priceLoweringSwitchedOn({ expressPriceLoweringEnabled: true })).toBe(true);
    expect(priceLoweringSwitchedOn({ expressPriceLoweringEnabled: "true" })).toBe(false);
    expect(priceLoweringSwitchedOn({})).toBe(false);
    expect(priceLoweringSwitchedOn(null)).toBe(false);
  });

  it("compares with the printing on the shop's extras before the order price", () => {
    expect(priceInForce(express({}, { shopExtras: { printingMinor: 55_000 } }))).toBe(
      55_000,
    );
    expect(priceInForce(express())).toBe(60_000);
  });
});

describe("price bar: inside a price talk", () => {
  it("takes a lower or a higher price with the switch on and no card sent", () => {
    const state = open(
      priceBarState(express(), { owner: true, switchOn: true, talk: talk(), now: NOW }),
    );
    expect(state).toEqual({
      kind: "open",
      mode: "either",
      window: "discussion",
      currentMinor: 60_000,
      listedMinor: 60_000,
    });
  });

  it("takes only a higher card with the switch off", () => {
    expect(
      open(
        priceBarState(express(), {
          owner: true,
          switchOn: false,
          talk: talk(),
          now: NOW,
        }),
      ).mode,
    ).toBe("raise");
  });

  it("takes only a lower price once the card is sent", () => {
    const sent = talk({ status: "price_sent", offer: { id: "po" } });
    expect(
      open(
        priceBarState(express(), { owner: true, switchOn: true, talk: sent, now: NOW }),
      ).mode,
    ).toBe("lower");
    expect(
      priceBarState(express(), { owner: true, switchOn: false, talk: sent, now: NOW }),
    ).toBeNull();
  });

  it("closes when the talk's clock ran out", () => {
    expect(
      priceBarState(express(), {
        owner: true,
        switchOn: true,
        talk: talk({ deadlineAt: EARLIER }),
        now: NOW,
      }),
    ).toBeNull();
  });

  it("reads the talk from the order when the chat sent none", () => {
    const order = express(
      {},
      {
        priceDiscussion: {
          status: "discussing",
          deadlineAt: LATER,
          listedPrintingMinor: 60_000,
        },
      },
    );
    expect(
      open(priceBarState(order, { owner: true, switchOn: false, now: NOW })).mode,
    ).toBe("raise");
  });
});

describe("price bar: the client's Pay window", () => {
  it("takes a lower price before the client starts paying, with the switch on", () => {
    expect(
      open(priceBarState(paying(), { owner: true, switchOn: true, now: NOW })),
    ).toEqual({
      kind: "open",
      mode: "lower",
      window: "payment",
      currentMinor: 60_000,
      listedMinor: null,
    });
  });

  it("shows nothing with the switch off or once the Pay window closed", () => {
    expect(
      priceBarState(paying(), { owner: true, switchOn: false, now: NOW }),
    ).toBeNull();
    const expired = express(
      { state: "awaiting_initial_payment", shopAcceptance: { status: "accepted" } },
      { payBy: EARLIER },
    );
    expect(priceBarState(expired, { owner: true, switchOn: true, now: NOW })).toBeNull();
  });

  it("locks once the client has started paying", () => {
    expect(
      priceBarState(paying({ status: "submitted" }), {
        owner: true,
        switchOn: true,
        now: NOW,
      }),
    ).toEqual({
      kind: "locked",
      line: PRICE_LOCKED_LINE,
    });
    expect(
      priceBarState(express({ state: "initial_payment_review" }), {
        owner: true,
        switchOn: true,
        now: NOW,
      }),
    ).toEqual({ kind: "locked", line: PRICE_LOCKED_LINE });
  });

  it("locks after GRIDGO refuses with 409 express_price_payment_started", () => {
    const refusal = new ApiError(409, { error: "express_price_payment_started" });
    expect(locksPrice(refusal)).toBe(true);
    const line = priceBarError(refusal, true);
    expect(line).toBe(PRICE_LOCKED_LINE);
    expect(
      priceBarState(paying(), { owner: true, switchOn: true, locked: line, now: NOW }),
    ).toEqual({
      kind: "locked",
      line,
    });
  });

  it("goes quiet after payment is confirmed: nothing left to change", () => {
    expect(
      priceBarState(express({ state: "payment_authorized" }), {
        owner: true,
        switchOn: true,
        now: NOW,
      }),
    ).toBeNull();
  });
});

describe("price draft", () => {
  const either = open(
    priceBarState(express(), { owner: true, switchOn: true, talk: talk(), now: NOW }),
  );
  const lower = open(priceBarState(paying(), { owner: true, switchOn: true, now: NOW }));
  const raise = open(
    priceBarState(express(), { owner: true, switchOn: false, talk: talk(), now: NOW }),
  );

  it("reads pesos to centavos and decides lower or higher", () => {
    expect(readPriceDraft("₱550.5", either)).toEqual({
      ok: true,
      minor: 55_050,
      lower: true,
    });
    expect(readPriceDraft("1,200", either)).toEqual({
      ok: true,
      minor: 120_000,
      lower: false,
    });
    expect(readPriceDraft("600", either)).toMatchObject({ ok: false });
  });

  it("refuses a price the bar does not take", () => {
    expect(readPriceDraft("700", lower)).toEqual({
      ok: false,
      error: "Type a price below ₱600.00, the price now.",
    });
    expect(readPriceDraft("500", raise)).toEqual({
      ok: false,
      error: "Type a price above ₱600.00, your listed price.",
    });
    expect(readPriceDraft("", lower)).toMatchObject({ ok: false });
    expect(readPriceDraft("5.555", lower)).toMatchObject({ ok: false });
    expect(readPriceDraft("0", lower)).toMatchObject({ ok: false });
  });

  it("asks before a lower price, saying it applies at once", () => {
    const words = lowerPriceConfirm(60_000, 50_000, "payment");
    expect(words.question).toBe("Lower your price from ₱600.00 to ₱500.00?");
    expect(words.consequence).toMatch(/applies at once/);
    expect(lowerPriceConfirm(60_000, 50_000, "discussion").consequence).toMatch(
      /also accepts the job/,
    );
  });

  it("says every refusal in the shop's words, and locks only on the final ones", () => {
    expect(
      priceBarError(new ApiError(403, { error: "shop_owner_required" }), true),
    ).toMatch(/Only the shop Owner/);
    expect(
      priceBarError(new ApiError(409, { error: "express_price_must_increase" }), false),
    ).toMatch(/higher/);
    expect(priceBarError(new Error("offline"), true)).toMatch(/connection/);
    expect(locksPrice(new ApiError(409, { error: "express_price_offer_used" }))).toBe(
      false,
    );
    expect(locksPrice(new ApiError(409, { error: "express_payment_expired" }))).toBe(
      true,
    );
  });
});
