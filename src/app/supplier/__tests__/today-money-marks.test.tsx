// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";

import { render } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("React", React);

import { markKeyFacts } from "@/app/supplier/_components/today/TodayMoneyCard";

function marked(text: string): string[] {
  const { container } = render(<p>{markKeyFacts(text)}</p>);
  return [...container.querySelectorAll("span.text-action-yellow")].map((node) => node.textContent ?? "");
}

describe("the money card marks only the times and amounts", () => {
  it("marks the cash-out time and leaves the countdown plain", () => {
    expect(marked("Cash-out today, 4:00 PM (in 1 h 7 min). Set by GRIDGO.")).toEqual(["today, 4:00 PM"]);
  });

  it("marks the fee and its deadline", () => {
    expect(marked("Cash at your counter today: 1 pickup. GRIDGO fee to settle: ₱1,024.00, due tomorrow, 6:00 PM.")).toEqual([
      "₱1,024.00",
      "tomorrow, 6:00 PM",
    ]);
  });

  it("reads the same without the marks", () => {
    const text = "GRIDGO fee to settle: ₱24.00, due today, 6:00 PM.";
    const { container } = render(<p>{markKeyFacts(text)}</p>);
    expect(container.textContent).toBe(text);
  });

  it("marks nothing in a line with no time or amount", () => {
    expect(marked("2 open jobs pay in parts.")).toEqual([]);
  });
});
