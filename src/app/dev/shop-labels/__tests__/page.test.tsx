// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ShopLabelsPage from "@/app/dev/shop-labels/page";
import { ShopLabelsSheet } from "@/app/dev/shop-labels/ShopLabelsSheet";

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

describe("dev shop labels sheet", () => {
  it("returns 404 in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => ShopLabelsPage()).toThrow("NEXT_NOT_FOUND");
    expect(notFoundMock).toHaveBeenCalledTimes(1);
  });

  it("renders both legends and the older-server sample with no payment label", () => {
    render(<ShopLabelsSheet />);
    expect(screen.getByRole("heading", { name: "Order labels" })).toBeVisible();
    expect(screen.getAllByRole("list", { name: "Label key" })).toHaveLength(2);
    const older = screen.getByText(/Older server/).closest("li") as HTMLElement;
    expect(older.querySelectorAll('[data-label^="payment-"]')).toHaveLength(0);
    expect(older.querySelectorAll('[data-label="type-regular"]')).toHaveLength(2);
    const cod = screen.getByText(/cash on delivery/).closest("li") as HTMLElement;
    expect(cod.querySelectorAll('[data-label^="payment-"]')).toHaveLength(0);
  });
});
