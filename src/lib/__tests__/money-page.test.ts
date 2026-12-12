import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import {
  businessDaysLabel,
  cashOutAt,
  cashOutLine,
  cashOutRuleLine,
  CASH_OUT_STATUS_WORDS,
  counterCashLine,
  counterFeeLine,
  feeTileLine,
  moneyLists,
  nextCashOutAt,
  owedTileLine,
  qrCashOutEmpty,
  qrCashOutLine,
  qrCashOutTitle,
  stageCells,
  unacceptedOffersOwed,
} from "@/lib/money-page";
import { readShopMoneySchedule, type ShopMoneySchedule } from "@/lib/supplier-money";
import { escrowStages, legacyStages, released } from "@/test/payout-plans";

/** GRIDGO's shipped `shopMoney` settings, as `GET /settings` sends them. */
const SETTINGS = {
  payoutTime: "16:00",
  minimumMinor: 10000,
  payDeadline: "18:00",
  reminderTime: "17:00",
  bonusRateBps: 2000,
  bonusDays: 7,
  bonusCapMinor: 50000,
  businessWeekdays: [1, 2, 3, 4, 5],
  holidays: [] as string[],
  extraBusinessDates: [] as string[],
  weeklyNettingEnabled: false,
  overduePauseEnabled: false,
  weeklyDueWeekday: 1,
  weeklyDueTime: "23:59",
};

function schedule(overrides: Record<string, unknown> = {}): ShopMoneySchedule {
  const read = readShopMoneySchedule({ ...SETTINGS, ...overrides });
  if (!read) throw new Error("schedule did not parse");
  return read;
}

/** A Manila wall-clock time as an instant. */
const manila = (local: string) => new Date(`${local}+08:00`);

describe("nextCashOutAt: daily", () => {
  it("is today's cut-off while it is still ahead", () => {
    // Monday 23 Nov 2026, 10:00.
    expect(nextCashOutAt(schedule(), manila("2026-11-23T10:00:00"))).toBe(
      manila("2026-11-23T16:00:00").toISOString(),
    );
  });

  it("moves to tomorrow once the cut-off has passed", () => {
    expect(nextCashOutAt(schedule(), manila("2026-11-23T16:00:00"))).toBe(
      manila("2026-11-24T16:00:00").toISOString(),
    );
    const evening = manila("2026-11-23T19:30:00");
    expect(cashOutLine(nextCashOutAt(schedule(), evening), evening)).toBe(
      "tomorrow, 4:00 PM",
    );
  });

  it("skips the weekend to the next business day", () => {
    // Friday after the cut-off, Saturday and Sunday all go to Monday.
    for (const local of [
      "2026-11-27T17:00:00",
      "2026-11-28T09:00:00",
      "2026-11-29T15:00:00",
    ]) {
      expect(nextCashOutAt(schedule(), manila(local))).toBe(
        manila("2026-11-30T16:00:00").toISOString(),
      );
    }
    const saturday = manila("2026-11-28T09:00:00");
    expect(cashOutLine(nextCashOutAt(schedule(), saturday), saturday)).toBe(
      "Mon, 30 Nov, 4:00 PM",
    );
  });

  it("skips a holiday, and runs on an extra business date even when it is a holiday", () => {
    const holiday = schedule({ holidays: ["2026-11-30"] });
    expect(nextCashOutAt(holiday, manila("2026-11-28T09:00:00"))).toBe(
      manila("2026-12-01T16:00:00").toISOString(),
    );
    const extra = schedule({
      holidays: ["2026-11-28"],
      extraBusinessDates: ["2026-11-28"],
    });
    expect(nextCashOutAt(extra, manila("2026-11-28T09:00:00"))).toBe(
      manila("2026-11-28T16:00:00").toISOString(),
    );
  });

  it("follows GRIDGO's own cut-off time", () => {
    const noon = schedule({ payoutTime: "12:00", reminderTime: "13:00" });
    const at = manila("2026-11-23T12:30:00");
    expect(nextCashOutAt(noon, at)).toBe(manila("2026-11-24T12:00:00").toISOString());
  });

  it("says nothing without a calendar or a schedule", () => {
    expect(nextCashOutAt(null)).toBeNull();
    const old = readShopMoneySchedule({ ...SETTINGS, businessWeekdays: undefined });
    expect(nextCashOutAt(old, manila("2026-11-23T10:00:00"))).toBeNull();
  });
});

describe("nextCashOutAt: weekly netting", () => {
  const weekly = schedule({ weeklyNettingEnabled: true });

  it("is this Monday's run before it, else next Monday's", () => {
    expect(nextCashOutAt(weekly, manila("2026-11-23T09:00:00"))).toBe(
      manila("2026-11-23T16:00:00").toISOString(),
    );
    expect(nextCashOutAt(weekly, manila("2026-11-23T16:00:00"))).toBe(
      manila("2026-11-30T16:00:00").toISOString(),
    );
    expect(nextCashOutAt(weekly, manila("2026-11-26T09:00:00"))).toBe(
      manila("2026-11-30T16:00:00").toISOString(),
    );
    // Sunday belongs to the week that started the Monday before.
    expect(nextCashOutAt(weekly, manila("2026-11-29T22:00:00"))).toBe(
      manila("2026-11-30T16:00:00").toISOString(),
    );
  });
});

describe("cashOutAt and its words", () => {
  const now = manila("2026-11-23T13:55:00");

  it("prefers GRIDGO's nextPayoutAt while it is ahead, with a countdown on the day", () => {
    const api = manila("2026-11-23T16:00:00").toISOString();
    expect(cashOutAt(api, null, now)).toBe(api);
    expect(cashOutLine(api, now)).toBe("today, 4:00 PM (in 2 h 5 min)");
    expect(cashOutLine(api, manila("2026-11-23T15:20:00"))).toBe(
      "today, 4:00 PM (in 40 min)",
    );
  });

  it("falls back to the schedule once GRIDGO's time has passed", () => {
    const stale = manila("2026-11-23T16:00:00").toISOString();
    const later = manila("2026-11-23T16:10:00");
    expect(cashOutAt(stale, schedule(), later)).toBe(
      manila("2026-11-24T16:00:00").toISOString(),
    );
    expect(cashOutAt(null, null, later)).toBeNull();
  });
});

describe("schedule copy: daily vs weekly", () => {
  it("names the daily cut-off, the business days, the minimum and the same-day fee deadline", () => {
    expect(qrCashOutLine(schedule())).toBe(
      "GRIDGO sends what you finished at 4:00 PM, Monday to Friday, to your payout QR. Under ₱100.00, it waits for the next one.",
    );
    expect(feeTileLine(schedule())).toBe(
      "GRIDGO fee from cash orders, settle by 6:00 PM on cash-out days",
    );
    expect(counterCashLine(schedule())).toContain(
      "GRIDGO takes the fee out of the 4:00 PM cash-out; anything left is due by 6:00 PM that day, or new orders pause.",
    );
  });

  it("follows a changed setting", () => {
    const changed = schedule({
      payoutTime: "15:00",
      reminderTime: "16:00",
      payDeadline: "17:30",
      minimumMinor: 5000,
    });
    expect(qrCashOutLine(changed)).toContain("at 3:00 PM");
    expect(qrCashOutLine(changed)).toContain("Under ₱50.00");
    expect(feeTileLine(changed)).toContain("by 5:30 PM");
  });

  it("says weekly, with the weekly due day and time, when GRIDGO nets weekly", () => {
    const weekly = schedule({
      weeklyNettingEnabled: true,
      weeklyDueWeekday: 2,
      weeklyDueTime: "20:00",
    });
    expect(qrCashOutLine(weekly)).toContain("once a week, Mondays at 4:00 PM");
    // The weekly run has no minimum: never tell the shop small money waits.
    expect(qrCashOutLine(weekly)).toContain("The weekly run has no minimum.");
    expect(qrCashOutLine(weekly)).not.toMatch(/Under ₱/);
    expect(feeTileLine(weekly)).toBe(
      "GRIDGO fee from cash orders, settle weekly by Tuesday 8:00 PM",
    );
    expect(counterCashLine(weekly)).toContain("The fee settles weekly");
    expect(counterCashLine(weekly)).not.toContain("pauses new orders");
    expect(
      counterCashLine(
        schedule({ weeklyNettingEnabled: true, overduePauseEnabled: true }),
      ),
    ).toContain("An unpaid fee pauses new orders.");
  });

  it("reads weekly as off on an API that does not send it", () => {
    const old = readShopMoneySchedule({
      payoutTime: "16:00",
      minimumMinor: 10000,
      payDeadline: "18:00",
      bonusRateBps: 2000,
      bonusDays: 7,
      bonusCapMinor: 50000,
    });
    expect(old?.weekly).toBeNull();
    expect(qrCashOutLine(old)).toContain("at 4:00 PM, business days");
  });

  it("names business days plainly", () => {
    expect(businessDaysLabel([1, 2, 3, 4, 5])).toBe("Monday to Friday");
    expect(businessDaysLabel([1, 3, 5])).toBe("Monday, Wednesday and Friday");
    expect(businessDaysLabel([6])).toBe("Saturdays");
    expect(businessDaysLabel(null)).toBe("business days");
  });
});

function order(extra: Partial<Order> & Pick<Order, "id" | "state">): Order {
  return {
    title: "Document printing, A4",
    clientId: "client_1",
    supplierId: "shop_1",
    timeline: [],
    payoutHold: false,
    payoutMilestones: [],
    createdAt: "2026-11-23T01:00:00.000Z",
    updatedAt: "2026-11-23T02:00:00.000Z",
    ...extra,
  } as unknown as Order;
}

const expressStage = (
  status: "pending" | "released" = "pending",
  releasedAt = "2026-11-22T08:00:00.000Z",
) =>
  [
    {
      code: "delivered",
      label: "Express delivered",
      sharePercent: 100,
      releaseRequires: "delivery_proof",
      amountMinor: 7500,
      status,
      pofFileIds: [],
      releasedAt: status === "released" ? releasedAt : null,
    },
  ] as unknown as Order["payoutMilestones"];

describe("moneyLists", () => {
  const now = manila("2026-11-23T10:00:00");

  it("puts daily QR jobs in the cash-out list and counter cash in its own, staged jobs in neither", () => {
    const lists = moneyLists(
      [
        order({
          id: "ord_done",
          state: "completed",
          orderType: "express",
          clientPayment: { methods: ["in_app_qr"] },
          payoutMilestones: expressStage(),
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_printing",
          state: "production",
          orderType: "express",
          clientPayment: { methods: ["in_app_qr"] },
          supplierPriceMinor: 60000,
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_sent",
          state: "completed",
          orderType: "express",
          clientPayment: { methods: ["in_app_qr"] },
          payoutMilestones: expressStage("released"),
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_cash",
          state: "ready_for_dispatch",
          orderType: "express",
          clientPayment: { methods: ["counter_cash"] },
          expressOrder: { counterCollection: { amountMinor: 14400 } },
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_cash_later",
          state: "production",
          orderType: "express",
          clientPayment: { methods: ["counter_cash"] },
          expressOrder: {},
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_regular",
          state: "production",
          clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
          payoutMilestones: escrowStages(),
        } as Partial<Order> & Pick<Order, "id" | "state">),
      ],
      [],
      now,
    );
    expect(lists.qr.map((row) => [row.order.id, row.status])).toEqual([
      ["ord_done", "finished"],
      ["ord_printing", "when_done"],
      ["ord_sent", "sent"],
    ]);
    // No transfer figure is added up on the page.
    expect(lists).not.toHaveProperty("nextCashOutMinor");
    expect(lists.qr.find((row) => row.order.id === "ord_printing")?.amountMinor).toBe(
      60000,
    );
    expect(lists.cash.map((row) => [row.order.id, row.status, row.collectMinor])).toEqual(
      [
        ["ord_cash", "collect", 14400],
        ["ord_cash_later", "collect_at_handover", null],
      ],
    );
    expect([...lists.dailyIds].sort()).toEqual([
      "ord_cash",
      "ord_cash_later",
      "ord_done",
      "ord_printing",
      "ord_sent",
    ]);
  });

  it("takes the settlement and payment from the Owner's money read when the order lacks them", () => {
    const lists = moneyLists(
      [order({ id: "ord_a", state: "completed" })],
      [
        {
          orderId: "ord_a",
          createdAt: "2026-11-23T01:00:00.000Z",
          clientPayment: { methods: ["voucher"], settlement: "daily" },
          shopPayMinor: 3000,
          bonus: null,
        },
      ],
      now,
    );
    expect(lists.qr).toHaveLength(1);
    expect(lists.qr[0]).toMatchObject({
      payment: "voucher",
      status: "finished",
      amountMinor: 3000,
    });
  });

  it("leaves a job of unknown settlement to the staged list", () => {
    const lists = moneyLists([order({ id: "ord_x", state: "completed" })], [], now);
    expect(lists.qr).toEqual([]);
    expect(lists.dailyIds.size).toBe(0);
  });

  it("holds a held job out of the next cash-out", () => {
    const lists = moneyLists(
      [
        order({
          id: "ord_h",
          state: "completed",
          orderType: "express",
          payoutHold: true,
          clientPayment: { methods: ["in_app_qr"] },
          payoutMilestones: expressStage(),
        } as Partial<Order> & Pick<Order, "id" | "state">),
      ],
      [],
      now,
    );
    expect(lists.qr[0]?.status).toBe("held");
  });
});

describe("stageCells", () => {
  it("lists the escrow plan's parts in the API's order with the API's shares", () => {
    const cells = stageCells(
      order({
        id: "ord_r",
        state: "delivered",
        payoutPlanVersion: 2,
        payoutMilestones: escrowStages({ production_started: released() }),
      } as Partial<Order> & Pick<Order, "id" | "state">),
    );
    expect(cells.map((c) => [c.name, c.sharePercent, c.amountMinor])).toEqual([
      ["Start of production", 40, 40000],
      ["Delivered", 35, 35000],
      ["Issue window closed", 25, 25000],
    ]);
    expect(cells[0]?.status.label).toBe("Released");
  });

  it("lists a legacy order's four parts as they come", () => {
    const cells = stageCells(
      order({
        id: "ord_l",
        state: "production",
        payoutPlanVersion: 1,
        payoutMilestones: legacyStages(),
      } as Partial<Order> & Pick<Order, "id" | "state">),
    );
    expect(cells.map((c) => c.sharePercent)).toEqual([50, 15, 25, 10]);
  });
});

describe("settled rows and the words for a finished job", () => {
  const now = manila("2026-11-23T10:00:00");

  it("drops a QR job sent more than a week ago and a cash job collected more than a week ago", () => {
    const lists = moneyLists(
      [
        order({
          id: "ord_sent_old",
          state: "completed",
          orderType: "express",
          clientPayment: { methods: ["in_app_qr"] },
          payoutMilestones: expressStage("released", "2026-11-10T08:00:00.000Z"),
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_sent_new",
          state: "completed",
          orderType: "express",
          clientPayment: { methods: ["in_app_qr"] },
          payoutMilestones: expressStage("released", "2026-11-20T08:00:00.000Z"),
        } as Partial<Order> & Pick<Order, "id" | "state">),
        order({
          id: "ord_cash_old",
          state: "completed",
          orderType: "express",
          clientPayment: { methods: ["counter_cash"] },
          updatedAt: "2026-11-01T02:00:00.000Z",
        } as Partial<Order> & Pick<Order, "id" | "state">),
      ],
      [],
      now,
    );
    expect(lists.qr.map((row) => row.order.id)).toEqual(["ord_sent_new"]);
    expect(lists.cash).toEqual([]);
    // Still daily-paid: the staged list must not pick them up.
    expect(lists.dailyIds.has("ord_sent_old")).toBe(true);
    expect(lists.dailyIds.has("ord_cash_old")).toBe(true);
  });

  it("never promises a finished job a place in the next transfer", () => {
    expect(CASH_OUT_STATUS_WORDS.finished).toBe("Finished, not sent yet");
    expect(Object.values(CASH_OUT_STATUS_WORDS).join(" ")).not.toMatch(/next cash-out/i);
  });
});

describe("cashOutRuleLine: the API's net, in the API's terms", () => {
  it("says the cash-out sends what of the net is ready, from the minimum", () => {
    expect(cashOutRuleLine({ netMinor: 12100 }, schedule())).toBe(
      "The cash-out sends what of this is ready to release, if it is ₱100.00 or more, to your payout QR. GRIDGO pays the transfer fee.",
    );
    expect(cashOutRuleLine({ netMinor: 6000 }, schedule())).toBe(
      "Under the ₱100.00 minimum, so it waits and is added to the next one.",
    );
  });

  it("says when a negative net is due, daily or weekly", () => {
    expect(cashOutRuleLine({ netMinor: -3800 }, schedule())).toBe(
      "Still owed at 4:00 PM, it is due by 6:00 PM with Pay GRIDGO.",
    );
    expect(
      cashOutRuleLine({ netMinor: -3800 }, schedule({ weeklyNettingEnabled: true })),
    ).toBe(
      "Still owed after the Monday cash-out, it is due by Monday 11:59 PM with Pay GRIDGO.",
    );
    expect(cashOutRuleLine({ netMinor: 0 }, schedule())).toBeNull();
  });

  it("states no minimum when GRIDGO nets weekly, even for a small net", () => {
    const weekly = schedule({ weeklyNettingEnabled: true });
    expect(cashOutRuleLine({ netMinor: 6000 }, weekly)).toBe(
      "The cash-out sends what of this is ready to release to your payout QR. GRIDGO pays the transfer fee.",
    );
    expect(cashOutRuleLine({ netMinor: 12100 }, weekly)).not.toMatch(/minimum|₱100\.00/);
  });
});

describe("the QR list's title follows the schedule (QA W3)", () => {
  it("says daily, weekly, or no rhythm", () => {
    expect(qrCashOutTitle(schedule())).toBe("QR orders: daily cash-out");
    expect(qrCashOutTitle(schedule({ weeklyNettingEnabled: true }))).toBe(
      "QR orders: weekly cash-out",
    );
    expect(qrCashOutTitle(null)).toBe("QR orders: cash-out");
    expect(qrCashOutEmpty(schedule({ weeklyNettingEnabled: true }))).toBe(
      "No QR jobs paid at the weekly cash-out yet.",
    );
  });
});

describe("a collected counter job's fee (QA N1)", () => {
  const waived = [{ kind: "bonus_award", orderId: "ord_1", waivesCounterFee: true }];
  it("says the fee was waived when GRIDGO waived it", () => {
    expect(counterFeeLine("ord_1", waived, schedule())).toBe(
      "No GRIDGO fee: waived for launch week",
    );
    expect(counterFeeLine("ord_2", waived, schedule())).toBe(
      "The fee is in You owe GRIDGO",
    );
  });
  it("says when a charged fee settles", () => {
    expect(counterFeeLine("ord_1", [], schedule({ weeklyNettingEnabled: true }))).toBe(
      "The fee settles at the Monday cash-out",
    );
    expect(counterFeeLine("ord_1", [], null)).toBe("GRIDGO settles its fee with you");
  });
});

describe("shop pay booked on offers not accepted yet (QA W2)", () => {
  const pending = {
    supplierId: "shop_1",
    assignedAt: "2026-11-23T01:00:00.000Z",
    deadlineAt: "2026-11-23T02:00:00.000Z",
    workingMinutes: 60,
    status: "pending" as const,
  };
  const history = [
    { orderId: "offer", owedDeltaMinor: 100000 },
    { orderId: "offer", owedDeltaMinor: 20000 },
    { orderId: "accepted", owedDeltaMinor: 50000 },
    { orderId: "declined", owedDeltaMinor: 30000 },
    { orderId: null, owedDeltaMinor: -6000 },
  ];

  it("adds up what GRIDGO booked on each unanswered offer, and nothing else", () => {
    const orders = [
      order({ id: "offer", state: "supplier_assigned", shopAcceptance: pending }),
      order({ id: "accepted", state: "production" }),
      order({
        id: "declined",
        state: "supplier_assigned",
        shopAcceptance: { ...pending, status: "declined" },
      }),
      order({ id: "unbooked", state: "supplier_assigned", shopAcceptance: pending }),
    ];
    expect(unacceptedOffersOwed(orders, history)).toEqual({ minor: 120000, offers: 1 });
  });

  it("words the tile without claiming every peso is on accepted jobs", () => {
    expect(owedTileLine(null)).toBe("Your shop pay on paid orders, not sent yet.");
    expect(owedTileLine({ minor: 0, offers: 0 })).toBe(
      "Your shop pay on paid orders, not sent yet.",
    );
    expect(owedTileLine({ minor: 2400000, offers: 9 })).toBe(
      "Your shop pay on paid orders, not sent yet. ₱24,000.00 of it is on 9 offers you have not accepted yet.",
    );
  });

  it("never says more is on offers than GRIDGO owes in all", () => {
    expect(owedTileLine({ minor: 2400000, offers: 9 }, 1000000)).toBe(
      "Your shop pay on paid orders, not sent yet. ₱10,000.00 of it is on 9 offers you have not accepted yet.",
    );
    expect(owedTileLine({ minor: 2400000, offers: 9 }, 0)).toBe(
      "Your shop pay on paid orders, not sent yet.",
    );
    expect(owedTileLine({ minor: 2400000, offers: 9 }, -500)).toBe(
      "Your shop pay on paid orders, not sent yet.",
    );
  });
});
