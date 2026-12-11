// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ANSWER_CLOCK_CIRCUMFERENCE,
  AnswerClock,
  answerClockView,
  regularMinutesLeft,
  type AnswerClockOrder,
} from "@/components/shop/AnswerClock";

vi.stubGlobal("React", React);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function expressOrder(opts: {
  assignedAt?: string;
  acceptBy?: string;
  windowSeconds?: number | null;
  workingMinutes?: number;
  includeAcceptance?: boolean;
  state?: string;
  status?: "pending" | "accepted" | "declined" | "timed_out";
} = {}): AnswerClockOrder {
  const {
    assignedAt = "2026-12-11T08:00:00.000Z",
    acceptBy = "2026-12-11T08:01:00.000Z",
    workingMinutes = 1,
    includeAcceptance = true,
    state = "supplier_assigned",
    status = "pending",
  } = opts;
  const hasWindowSeconds = "windowSeconds" in opts;
  const windowSeconds = hasWindowSeconds ? opts.windowSeconds : 60;
  return {
    state,
    orderType: "express",
    expressOrder: { status: "sending", acceptBy },
    shopAcceptance: includeAcceptance
      ? {
          supplierId: "shop_1",
          assignedAt,
          deadlineAt: acceptBy,
          workingMinutes,
          ...(windowSeconds !== undefined ? { windowSeconds } : {}),
          status,
        }
      : null,
  };
}

function regularOrder({
  assignedAt = "2026-12-11T08:00:00.000Z",
  deadlineAt = "2026-12-11T09:00:00.000Z",
  workingMinutes = 60,
  state = "supplier_assigned",
  status = "pending",
}: {
  assignedAt?: string;
  deadlineAt?: string;
  workingMinutes?: number;
  state?: string;
  status?: "pending" | "accepted" | "declined" | "timed_out";
} = {}): AnswerClockOrder {
  return {
    state,
    orderType: "standard",
    shopAcceptance: {
      supplierId: "shop_1",
      assignedAt,
      deadlineAt,
      workingMinutes,
      status,
    },
  };
}

describe("AnswerClock fraction and window labels", () => {
  it("uses shopAcceptance.windowSeconds for 60 s Express offers", () => {
    const order = expressOrder({ windowSeconds: 60 });
    const now = new Date("2026-12-11T08:00:15.000Z"); // 45 s left

    render(<AnswerClock order={order} now={now} />);

    const timer = screen.getByRole("timer");
    expect(timer).toHaveAttribute("data-clock-kind", "express");
    expect(timer).not.toHaveAttribute("data-clock-urgent");
    expect(screen.getByText("0:45")).toBeVisible();
    expect(screen.getByText("to accept")).toBeVisible();
    expect(screen.getByText("Express: 1 minute")).toBeVisible();

    const arc = screen.getByTestId("answer-clock-arc");
    expect(arc).toHaveAttribute("stroke", "var(--color-text-primary)");
    expect(Number(arc.getAttribute("stroke-dashoffset"))).toBeCloseTo(
      ANSWER_CLOCK_CIRCUMFERENCE * (1 - 45 / 60),
      2,
    );
  });

  it("uses shopAcceptance.windowSeconds for 300 s Express offers and reads the window label", () => {
    const order = expressOrder({
      acceptBy: "2026-12-11T08:05:00.000Z",
      windowSeconds: 300,
      workingMinutes: 5,
    });
    const now = new Date("2026-12-11T08:00:30.000Z"); // 270 s left (4:30)

    render(<AnswerClock order={order} now={now} />);

    expect(screen.getByText("4:30")).toBeVisible();
    expect(screen.getByText("Express: 5 minutes")).toBeVisible();
    expect(screen.queryByText(/1 minute/)).not.toBeInTheDocument();

    const arc = screen.getByTestId("answer-clock-arc");
    expect(Number(arc.getAttribute("stroke-dashoffset"))).toBeCloseTo(
      ANSWER_CLOCK_CIRCUMFERENCE * (1 - 270 / 300),
      2,
    );
  });

  it("falls back to 300 s for the ring when windowSeconds is absent and never guesses a window label", () => {
    const order = expressOrder({
      acceptBy: "2026-12-11T08:05:00.000Z",
      windowSeconds: undefined,
      workingMinutes: 5,
    });
    const now = new Date("2026-12-11T08:04:15.000Z"); // 45 s left

    render(<AnswerClock order={order} now={now} />);

    expect(screen.getByText("0:45")).toBeVisible();
    expect(screen.getByText("to accept")).toBeVisible();
    expect(screen.getByText("Express")).toBeVisible();
    expect(screen.queryByText(/1 minute|5 minutes/)).not.toBeInTheDocument();

    const arc = screen.getByTestId("answer-clock-arc");
    expect(Number(arc.getAttribute("stroke-dashoffset"))).toBeCloseTo(
      ANSWER_CLOCK_CIRCUMFERENCE * (1 - 45 / 300),
      2,
    );
  });
});

describe("AnswerClock Express red threshold", () => {
  it("stays normal at 15 s and turns red with a word at 14 s and 12 s", () => {
    const order = expressOrder({ windowSeconds: 60 });

    const { rerender } = render(
      <AnswerClock order={order} now={new Date("2026-12-11T08:00:45.000Z")} />,
    );
    expect(screen.getByText("0:15")).toBeVisible();
    expect(screen.getByText("to accept")).toBeVisible();
    expect(screen.getByRole("timer")).not.toHaveAttribute("data-clock-urgent");
    expect(screen.getByTestId("answer-clock-arc")).toHaveAttribute(
      "stroke",
      "var(--color-text-primary)",
    );

    rerender(<AnswerClock order={order} now={new Date("2026-12-11T08:00:46.000Z")} />);
    expect(screen.getByText("0:14")).toBeVisible();
    expect(screen.getByText("Hurry · to accept")).toBeVisible();
    expect(screen.getByRole("timer")).toHaveAttribute("data-clock-urgent", "true");
    expect(screen.getByTestId("answer-clock-arc")).toHaveAttribute("stroke", "var(--color-error)");

    rerender(<AnswerClock order={order} now={new Date("2026-12-11T08:00:48.000Z")} />);
    expect(screen.getByText("0:12")).toBeVisible();
    expect(screen.getByText("Hurry · to accept")).toBeVisible();
    expect(Number(screen.getByTestId("answer-clock-arc").getAttribute("stroke-dashoffset"))).toBeCloseTo(
      ANSWER_CLOCK_CIRCUMFERENCE * (1 - 12 / 60),
      2,
    );
  });

  it("shows Time's up with an empty ring at 0:00", () => {
    const order = expressOrder({ windowSeconds: 60 });
    render(<AnswerClock order={order} now={new Date("2026-12-11T08:01:00.000Z")} />);

    expect(screen.getByText("0:00")).toBeVisible();
    expect(screen.getByText("Time's up")).toBeVisible();
    expect(screen.getByRole("timer")).toHaveAttribute("data-clock-expired", "true");
    expect(screen.queryByTestId("answer-clock-arc")).not.toBeInTheDocument();
  });
});

describe("AnswerClock Regular minute rounding", () => {
  it("rounds fractional minutes up and never shows 0 while time remains", () => {
    expect(regularMinutesLeft(38 * 60_000)).toBe(38);
    expect(regularMinutesLeft(37 * 60_000 + 30_000)).toBe(38);
    expect(regularMinutesLeft(37 * 60_000 + 1)).toBe(38);
    expect(regularMinutesLeft(60_000)).toBe(1);
    expect(regularMinutesLeft(30_000)).toBe(1);
    expect(regularMinutesLeft(1)).toBe(1);
    expect(regularMinutesLeft(0)).toBe(0);
  });

  it("renders minutes stacked with min and reads the window length from workingMinutes", () => {
    const order = regularOrder({ workingMinutes: 60 });
    // 37 min 30 s left rounds to 38 min
    const now = new Date("2026-12-11T08:22:30.000Z");

    render(<AnswerClock order={order} now={now} />);

    expect(screen.getByRole("timer")).toHaveAttribute("data-clock-kind", "regular");
    expect(screen.getByText("38")).toBeVisible();
    expect(screen.getByText("min")).toBeVisible();
    expect(screen.getByText("to answer")).toBeVisible();
    expect(screen.getByText("Regular: 1 hour")).toBeVisible();

    const arc = screen.getByTestId("answer-clock-arc");
    expect(arc).toHaveAttribute("stroke", "var(--color-text-primary)");
    expect(Number(arc.getAttribute("stroke-dashoffset"))).toBeCloseTo(
      ANSWER_CLOCK_CIRCUMFERENCE * (1 - 37.5 / 60),
      2,
    );
  });

  it("reads non-hour Regular windows and omits duration when workingMinutes is absent", () => {
    const halfHour = regularOrder({
      deadlineAt: "2026-12-11T08:30:00.000Z",
      workingMinutes: 30,
    });
    const halfHourView = answerClockView(halfHour, new Date("2026-12-11T08:10:00.000Z"));
    expect(halfHourView).toMatchObject({
      kind: "regular",
      minutesLeft: 20,
      secondaryLabel: "Regular: 30 minutes",
    });

    const unknownWindow = regularOrder({ workingMinutes: 0 });
    const unknownView = answerClockView(unknownWindow, new Date("2026-12-11T08:22:00.000Z"));
    expect(unknownView).toMatchObject({
      kind: "regular",
      minutesLeft: 38,
      secondaryLabel: "Regular",
    });
  });
});

describe("AnswerClock live ticking and closed-shop pause", () => {
  it("ticks Express offers every second over useAcceptClock and crosses the red threshold", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T08:00:44.000Z")); // 16 s left

    const order = expressOrder({ windowSeconds: 60 });
    render(<AnswerClock order={order} />);

    expect(screen.getByText("0:16")).toBeVisible();
    expect(screen.getByText("to accept")).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.getByText("0:14")).toBeVisible();
    expect(screen.getByText("Hurry · to accept")).toBeVisible();
    expect(screen.getByRole("timer")).toHaveAttribute("data-clock-urgent", "true");

    act(() => {
      vi.advanceTimersByTime(14_000);
    });
    expect(screen.getByText("0:00")).toBeVisible();
    expect(screen.getByText("Time's up")).toBeVisible();
  });

  it("ticks legacy Express offers that carry expressOrder.acceptBy without shopAcceptance", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T08:00:15.000Z"));

    const order = expressOrder({ includeAcceptance: false });
    render(<AnswerClock order={order} />);

    expect(screen.getByText("0:45")).toBeVisible();
    expect(screen.getByText("Express")).toBeVisible();

    act(() => {
      vi.advanceTimersByTime(1_000);
    });
    expect(screen.getByText("0:44")).toBeVisible();
  });

  it("pauses across closed hours with no interval ticks and wakes once at deadlineAt", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-11T09:50:00.000Z"));
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");

    const overnight = regularOrder({
      assignedAt: "2026-12-11T09:50:00.000Z",
      deadlineAt: "2026-12-12T00:50:00.000Z", // 15 hours span > 60 min working window
      workingMinutes: 60,
    });

    render(<AnswerClock order={overnight} />);

    expect(screen.getByRole("timer")).toHaveAttribute("data-clock-kind", "paused");
    expect(screen.getByText("Paused while closed")).toBeVisible();
    expect(screen.getByText(/^Answer by /)).toBeVisible();
    expect(screen.queryByTestId("answer-clock-arc")).not.toBeInTheDocument();
    expect(setIntervalSpy).not.toHaveBeenCalled();

    // Advancing through closed hours keeps the clock paused with no countdown.
    act(() => {
      vi.advanceTimersByTime(3 * 60 * 60_000);
    });
    expect(screen.getByText("Paused while closed")).toBeVisible();

    // Reaching deadlineAt wakes the single timeout and transitions to expired.
    act(() => {
      vi.advanceTimersByTime(12 * 60 * 60_000);
    });
    expect(screen.getByText("Time's up")).toBeVisible();
    setIntervalSpy.mockRestore();
  });

  it("renders nothing once accepted, declined, or past supplier_assigned", () => {
    expect(answerClockView(expressOrder({ status: "accepted" }))).toBeNull();
    expect(answerClockView(expressOrder({ status: "declined" }))).toBeNull();
    expect(answerClockView(expressOrder({ state: "payment_authorized" }))).toBeNull();
    expect(answerClockView(regularOrder({ status: "accepted" }))).toBeNull();
  });
});
