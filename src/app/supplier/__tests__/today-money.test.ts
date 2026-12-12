import { describe, expect, it } from "vitest";

import {
  cashOutLine,
  cashPickupsToday,
  countdownLabel,
  feeLine,
  todayMoney,
} from "@/app/supplier/_lib/today-money";
import type { Order } from "@/lib/api/types";
import { boardColumns } from "@/lib/shop-board";
import type { ShopMoneyRead, ShopMoneySchedule } from "@/lib/supplier-money";

// 1:53 PM in Manila.
const NOW = new Date("2026-12-11T05:53:00.000Z");

const SCHEDULE: ShopMoneySchedule = {
  payoutTime: "16:00",
  minimumMinor: 10_000,
  payDeadline: "18:00",
  reminderTime: null,
  bonusRateBps: 0,
  bonusDays: 0,
  bonusCapMinor: 0,
};

function money(over: Partial<ShopMoneyRead["balances"]> = {}, payGridgo: ShopMoneyRead["payGridgo"] = null): ShopMoneyRead {
  return {
    balances: {
      owedMinor: 90_000,
      owingMinor: 0,
      netMinor: 90_000,
      paidMinor: 0,
      overdue: false,
      paused: false,
      nextPayoutAt: "2026-12-11T08:00:00.000Z",
      ...over,
    },
    jobs: [],
    history: [],
    earningsByDay: [],
    paymentMethods: {},
    payGridgo,
  };
}

describe("Today's money card", () => {
  it("counts down to GRIDGO's own next cash-out", () => {
    expect(countdownLabel(67 * 60_000)).toBe("in 1 h 7 min");
    expect(countdownLabel(25 * 60_000)).toBe("in 25 min");
    expect(countdownLabel(20_000)).toBe("in under a minute");
    expect(countdownLabel(0)).toBeNull();
    expect(cashOutLine("2026-12-11T08:00:00.000Z", SCHEDULE, NOW)).toBe(
      "Cash-out today, 4:00 PM (in 2 h 7 min). Set by GRIDGO.",
    );
  });

  it("says tomorrow when GRIDGO's next cut-off is tomorrow", () => {
    const late = new Date("2026-12-11T09:00:00.000Z");
    expect(cashOutLine("2026-12-12T08:00:00.000Z", SCHEDULE, late)).toMatch(/^Cash-out tomorrow, 4:00 PM/);
  });

  it("falls back to the setting once the cut-off on screen has passed, and says nothing without either", () => {
    const after = new Date("2026-12-11T08:30:00.000Z");
    expect(cashOutLine("2026-12-11T08:00:00.000Z", SCHEDULE, after)).toBe(
      "Cash-out at 4:00 PM on business days. Set by GRIDGO.",
    );
    expect(cashOutLine(null, null, NOW)).toBeNull();
  });

  it("states the fee owed and GRIDGO's own deadline, and nothing when nothing is owed", () => {
    expect(feeLine(money(), NOW)).toBeNull();
    expect(
      feeLine(
        money(
          { owingMinor: 2_400, netMinor: 87_600 },
          { requestId: "r", amountMinor: 2_400, reference: "GG-1", deadlineAt: "2026-12-11T10:00:00.000Z", qrImageUrl: null },
        ),
        NOW,
      ),
    ).toBe("GRIDGO fee to settle: ₱24.00, due today, 6:00 PM.");
  });

  it("counts counter-cash pickups made today, never a peso figure it cannot see", () => {
    const cash = (id: string, pickedUpAt: string | null) =>
      ({
        id,
        state: "ready_for_dispatch",
        orderType: "express",
        clientPayment: { methods: ["counter_cash"] },
        expressOrder: { status: "picked_up", pickedUpAt, printSettings: [] },
      }) as unknown as Order;
    const qr = {
      id: "qr",
      state: "ready_for_dispatch",
      orderType: "express",
      clientPayment: { methods: ["in_app_qr"] },
      expressOrder: { status: "picked_up", pickedUpAt: "2026-12-11T03:00:00.000Z", printSettings: [] },
    } as unknown as Order;
    const jobs = [
      cash("today", "2026-12-11T03:00:00.000Z"),
      cash("yesterday", "2026-12-10T03:00:00.000Z"),
      cash("not_yet", null),
      qr,
    ];
    expect(cashPickupsToday(jobs, NOW)).toBe(1);
  });

  it("names which way the balance points and counts open jobs paid in parts", () => {
    const staged = {
      id: "staged",
      state: "production",
      clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
    } as unknown as Order;
    const view = todayMoney(money(), SCHEDULE, [staged], boardColumns([staged], NOW), NOW);
    expect(view.label).toBe("GRIDGO pays you");
    expect(view.amountMinor).toBe(90_000);
    expect(view.counter).toBeNull();
    expect(view.parts).toBe("1 open job pays in parts as it moves.");
    const owing = todayMoney(money({ owedMinor: 0, owingMinor: 500, netMinor: -500 }), SCHEDULE, [], [], NOW);
    expect(owing.label).toBe("You pay GRIDGO");
    expect(owing.amountMinor).toBe(500);
    expect(owing.parts).toBeNull();
  });
});
