import { describe, expect, it } from "vitest";

import {
  RENEW_LEAD_MS,
  countdownLabel,
  joinQrRoles,
  joinQrTiming,
  readRefreshSeconds,
  refreshEveryLine,
  secondsLeft,
} from "@/lib/join-qr";
import { shopCapabilities } from "@/lib/shop-team";

const AT = Date.parse("2026-12-12T02:00:00.000Z");

describe("who may show which join code", () => {
  it("gives the Owner Staff and Manager codes, a Manager Staff only, and Staff none", () => {
    expect(joinQrRoles(shopCapabilities("owner"))).toEqual(["staff", "manager"]);
    expect(joinQrRoles(shopCapabilities("manager"))).toEqual(["staff"]);
    expect(joinQrRoles(shopCapabilities("staff"))).toEqual([]);
  });
});

describe("join QR timing", () => {
  it("times a rotating code from its arrival plus refreshSeconds, renewing just before", () => {
    const timing = joinQrTiming(
      {
        refreshSeconds: 60,
        invite: {
          createdAt: "2026-12-12T02:00:00.000Z",
          expiresAt: "2026-12-12T02:01:00.000Z",
        },
      },
      AT,
    );
    expect(timing).toEqual({
      rotating: true,
      refreshSeconds: 60,
      deadline: AT + 60_000,
      renewAt: AT + 60_000 - RENEW_LEAD_MS,
    });
  });

  it("follows GRIDGO's setting, never a fixed minute", () => {
    const timing = joinQrTiming(
      {
        refreshSeconds: 30,
        invite: {
          createdAt: "2026-12-12T02:00:00.000Z",
          expiresAt: "2026-12-12T02:00:30.000Z",
        },
      },
      AT,
    );
    expect(timing.deadline).toBe(AT + 30_000);
    expect(timing.renewAt).toBe(AT + 30_000 - RENEW_LEAD_MS);
  });

  it("is not thrown off by a device clock that runs hours ahead or behind", () => {
    const skewed = AT + 3 * 3_600_000;
    const timing = joinQrTiming(
      {
        refreshSeconds: 60,
        invite: {
          createdAt: "2026-12-12T02:00:00.000Z",
          expiresAt: "2026-12-12T02:01:00.000Z",
        },
      },
      skewed,
    );
    expect(timing.deadline - skewed).toBe(60_000);
  });

  it("keeps an older GRIDGO's 24-hour QR still, timed by expiresAt", () => {
    const timing = joinQrTiming(
      {
        invite: {
          createdAt: "2026-12-12T02:00:00.000Z",
          expiresAt: "2026-12-13T02:00:00.000Z",
        },
      },
      AT,
    );
    expect(timing).toEqual({
      rotating: false,
      refreshSeconds: null,
      deadline: Date.parse("2026-12-13T02:00:00.000Z"),
      renewAt: null,
    });
  });

  it("ignores a refreshSeconds outside GRIDGO's 15–300 bounds", () => {
    expect(readRefreshSeconds(60)).toBe(60);
    expect(readRefreshSeconds(15)).toBe(15);
    expect(readRefreshSeconds(300)).toBe(300);
    expect(readRefreshSeconds(5)).toBeNull();
    expect(readRefreshSeconds(301)).toBeNull();
    expect(readRefreshSeconds(60.5)).toBeNull();
    expect(readRefreshSeconds("60")).toBeNull();
    expect(readRefreshSeconds(undefined)).toBeNull();
  });
});

describe("join QR words", () => {
  it("counts down in minutes and seconds", () => {
    expect(secondsLeft(AT + 41_200, AT)).toBe(42);
    expect(secondsLeft(AT - 1, AT)).toBe(0);
    expect(countdownLabel(42)).toBe("0:42");
    expect(countdownLabel(65)).toBe("1:05");
    expect(countdownLabel(0)).toBe("0:00");
  });

  it("says how often the code changes from the setting", () => {
    expect(refreshEveryLine(60)).toBe("every minute");
    expect(refreshEveryLine(120)).toBe("every 2 minutes");
    expect(refreshEveryLine(30)).toBe("every 30 seconds");
    expect(refreshEveryLine(90)).toBe("every 90 seconds");
  });
});
