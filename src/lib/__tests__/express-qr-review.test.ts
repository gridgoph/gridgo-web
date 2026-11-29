import { describe, expect, it } from "vitest";

import type { Order } from "@/lib/api/types";
import {
  expressQrReview,
  expressReviewHours,
  reviewDeskOpen,
  reviewHoursWords,
  reviewTimeLeft,
  skipsManualFileCheck,
} from "@/lib/express-qr-review";

const NOW = Date.parse("2026-11-27T06:00:00.000Z");

function order(extra: Partial<Order> = {}): Order {
  return {
    id: "ord_1",
    state: "initial_payment_review",
    orderType: "express",
    payments: {
      initial: { status: "pending_confirmation", amountMinor: 45000 },
    },
    expressOrder: {
      acceptFlow: 2,
      payment: {
        review: {
          requestedAt: "2026-11-27T05:58:00.000Z",
          dueAt: "2026-11-27T06:01:00.000Z",
          overdueAt: null,
        },
      },
    },
    ...extra,
  } as Order;
}

describe("express QR review", () => {
  it("reads a receipt above the limit and ignores one that is not waiting", () => {
    expect(expressQrReview(order())?.dueAt).toBe("2026-11-27T06:01:00.000Z");
    expect(expressQrReview(order({ orderType: "standard" }))).toBeNull();
    expect(
      expressQrReview(
        order({
          payments: { initial: { status: "confirmed", amountMinor: 45000 } },
        } as Partial<Order>),
      ),
    ).toBeNull();
    expect(expressQrReview(order({ expressOrder: { acceptFlow: 2 } }))).toBeNull();
  });

  it("says how long is left, and overdue once the due time has passed", () => {
    expect(reviewTimeLeft("2026-11-27T06:01:00.000Z", NOW)).toEqual({
      overdue: false,
      label: "1 min left",
    });
    expect(reviewTimeLeft("2026-11-27T06:00:20.000Z", NOW)).toEqual({
      overdue: false,
      label: "20 s left",
    });
    expect(reviewTimeLeft("2026-11-27T05:59:00.000Z", NOW).overdue).toBe(true);
  });

  it("keeps the 8:00 AM to 5:00 PM desk unless settings name another window", () => {
    expect(reviewHoursWords()).toBe("8:00 AM to 5:00 PM");
    expect(expressReviewHours(null)).toEqual({ opens: "08:00", closes: "17:00" });
    expect(
      expressReviewHours({
        expressCheckout: { manualQrReviewOpens: "09:00", manualQrReviewCloses: "18:00" },
      }),
    ).toEqual({ opens: "09:00", closes: "18:00" });
    expect(
      expressReviewHours({
        expressCheckout: { manualQrReviewOpens: "18:00", manualQrReviewCloses: "08:00" },
      }),
    ).toEqual({ opens: "08:00", closes: "17:00" });
    // 06:00Z is 2:00 PM in Manila; 10:00Z is 6:00 PM.
    expect(reviewDeskOpen(NOW)).toBe(true);
    expect(reviewDeskOpen(Date.parse("2026-11-27T10:00:00.000Z"))).toBe(false);
  });
});

describe("Express file check", () => {
  it("skips the manual check only when the API already checked the file", () => {
    expect(skipsManualFileCheck(order({ fileCheck: { automatic: true } }))).toBe(true);
    expect(skipsManualFileCheck(order())).toBe(true);
    expect(
      skipsManualFileCheck(
        order({
          orderType: "express",
          expressOrder: { acceptFlow: 1 },
          fileCheck: { automatic: false },
        } as Partial<Order>),
      ),
    ).toBe(false);
    expect(
      skipsManualFileCheck(
        order({ orderType: "standard", express: true } as Partial<Order>),
      ),
    ).toBe(false);
  });
});
