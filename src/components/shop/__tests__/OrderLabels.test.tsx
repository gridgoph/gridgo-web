// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OrderLabels, OrderLabelsLegend } from "@/components/shop/OrderLabels";

vi.stubGlobal("React", React);

afterEach(cleanup);

describe("OrderLabels", () => {
  it("draws the type and the long payment label on a ticket", () => {
    const { container } = render(
      <OrderLabels
        order={{ orderType: "express", clientPayment: { methods: ["in_app_qr"] } }}
      />,
    );
    expect(screen.getByText("Express")).toBeVisible();
    expect(screen.getByText("QR · GRIDGO pays you")).toBeVisible();
    expect(container.querySelector('[data-label="type-express"]')).toHaveClass(
      "gg-shop-label",
      "gg-shop-label-express",
    );
    expect(container.querySelector('[data-label="payment-qr"]')).toHaveClass(
      "gg-shop-label-qr",
    );
  });

  it("shows the short form but reads the long one aloud", () => {
    const { container } = render(
      <OrderLabels form="short" order={{ paymentMethod: "counter_cash" }} />,
    );
    const label = container.querySelector('[data-label="payment-cash"]') as HTMLElement;
    expect(label).toHaveAttribute("title", "Cash on counter");
    expect(within(label).getByText("Cash")).toHaveAttribute("aria-hidden");
    expect(within(label).getByText("Cash on counter")).toHaveClass("sr-only");
  });

  it("labels a big order only when the API says so", () => {
    const { container, rerender } = render(
      <OrderLabels order={{ bigOrder: { isBigOrder: true } }} />,
    );
    expect(screen.getByText("Big order")).toBeVisible();
    expect(container.querySelector('[data-label="type-big"]')).toHaveClass(
      "gg-shop-label-big",
    );
    rerender(<OrderLabels order={{}} />);
    expect(screen.queryByText("Big order")).toBeNull();
    expect(screen.getByText("Regular")).toBeVisible();
  });

  it("leaves the payment label out when nothing is known (older server)", () => {
    const { container } = render(<OrderLabels order={{}} />);
    expect(container.querySelectorAll(".gg-shop-label")).toHaveLength(1);
    expect(screen.queryByText(/Cash|QR|Voucher/)).toBeNull();
  });
});

describe("OrderLabelsLegend", () => {
  it("lists every label in order", () => {
    render(<OrderLabelsLegend />);
    const items = within(screen.getByRole("list", { name: "Label key" })).getAllByRole(
      "listitem",
    );
    expect(items.map((item) => item.textContent)).toEqual([
      "Express",
      "Regular",
      "Big order",
      "QR · GRIDGO pays you",
      "Cash on counter",
      "Voucher · GRIDGO pays you",
    ]);
  });

  it("uses the short forms on a mini board", () => {
    const { container } = render(<OrderLabelsLegend form="short" />);
    expect(container.querySelector('[data-label="payment-qr"]')).toHaveAttribute(
      "title",
      "QR · GRIDGO pays you",
    );
    expect(screen.getByText("QR")).toBeVisible();
  });
});
