// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ShopTokensPage from "@/app/dev/shop-tokens/page";
import { ShopTokenSheet } from "@/app/dev/shop-tokens/ShopTokenSheet";

const { notFoundMock } = vi.hoisted(() => ({
  notFoundMock: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.stubGlobal("React", React);

vi.mock("next/navigation", () => ({
  notFound: notFoundMock,
}));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("dev shop token sheet", () => {
  it("returns 404 in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => ShopTokensPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("renders all five labels, surfaces, and Archivo peso specimens in development", () => {
    render(<ShopTokenSheet />);

    expect(
      screen.getByRole("heading", { name: "Shop tokens and type" }),
    ).toBeVisible();

    for (const label of [
      "Express",
      "Regular",
      "Big order",
      "QR · GRIDGO pays you",
      "Cash on counter",
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }

    // Peso money and ticket codes carry the Archivo numeric utility class.
    const amount = screen.getAllByText("₱75.00")[0]!;
    expect(amount).toHaveClass("gg-shop-num");
    expect(screen.getAllByText("GG-24830")[0]).toHaveClass("gg-shop-num");

    // UI headings stay on Instrument Sans (no gg-shop-num).
    expect(
      screen.getByRole("heading", { name: "Shop tokens and type" }),
    ).not.toHaveClass("gg-shop-num");
  });
});
