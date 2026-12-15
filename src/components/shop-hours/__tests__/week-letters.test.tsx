// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, expect, it, vi } from "vitest";

import { WeekLetters } from "@/components/shop-hours/WeekStrip";

vi.stubGlobal("React", React);
afterEach(cleanup);

it("writes each day as a short name on a neutral chip, not a lone letter", () => {
  render(
    <WeekLetters
      week={[1, 2, 3, 4, 5, 6].map((weekday) => ({
        weekday,
        opensMinute: 480,
        closesMinute: 1080,
      }))}
      todayWeekday={4}
      label="Open Mon to Sat"
    />,
  );
  const week = screen.getByRole("img", { name: "Open Mon to Sat" });
  const chips = Array.from(week.children);
  // Two Ts and two Ss in a row read as a typo; the names never repeat.
  expect(chips.map((chip) => chip.textContent)).toEqual([
    "Mon",
    "Tue",
    "Wed",
    "Thu",
    "Fri",
    "Sat",
    "Sun",
  ]);
  const open = chips.filter((chip) => chip.getAttribute("data-open") === "true");
  expect(open).toHaveLength(6);
  for (const chip of open) {
    expect(chip.className).toMatch(/bg-surface-variant/);
    expect(chip.getAttribute("style") ?? "").not.toMatch(/season-track|color-info/);
  }
  expect(chips[6]).toHaveAttribute("data-open", "false");
  expect(chips[3].className).toMatch(/underline/);
});
