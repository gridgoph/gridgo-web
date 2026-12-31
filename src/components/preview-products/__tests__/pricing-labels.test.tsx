// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  Choices,
  CustomerProduct,
  ProductDraft,
  ProductPricing,
  ProductSelection,
} from "@/lib/api/preview-products";
import { CustomerView } from "../CustomerView";
import { Groups } from "../Options";
import { Timing } from "../Preparation";
import { Pricing } from "../Pricing";

vi.stubGlobal("React", React);

afterEach(cleanup);

const choices: Choices = {
  categories: [
    {
      code: "marketing_collateral",
      name: "Marketing",
      supplierServiceIds: ["svc_1"],
    },
  ],
  productTypes: [
    {
      code: "posters",
      name: "Posters",
      categoryCode: "marketing_collateral",
      usable: true,
      supplierServiceIds: ["svc_1"],
      examples: [],
      imageUrl: null,
      paperDestination: null,
    },
  ],
  services: [
    {
      id: "svc_1",
      categoryCode: "marketing_collateral",
      state: "live",
      usable: true,
      expressAskPriceOnly: false,
      dayMinutes: 480,
    },
  ],
  formats: [{ code: "pdf", displayName: "PDF", inputKind: "file", uploadable: true }],
};

function baseDraft(pricing: ProductPricing): ProductDraft {
  return {
    name: "Posters",
    description: "Printed posters",
    custom: false,
    categoryCode: "marketing_collateral",
    subcategoryCode: "posters",
    supplierServiceId: "svc_1",
    pricing,
    groups: [
      {
        name: "Finish",
        kind: "addon",
        options: [{ id: "lam", name: "Laminated", extraMinor: 2000, active: true }],
      },
    ],
    photoFileIds: ["file_1"],
    formatCodes: ["pdf"],
    prep: "",
    productionTime: { mode: "days", minDays: 1, maxDays: 1 },
  };
}

function baseItem(
  pricing: CustomerProduct["pricing"],
  overrides: Partial<CustomerProduct> = {},
): CustomerProduct {
  return {
    name: "Posters",
    description: "Printed posters",
    custom: false,
    pricing,
    groups: [
      {
        name: "Finish",
        kind: "addon",
        options: [{ id: "lam", name: "Laminated", clientExtraMinor: 2900 }],
      },
    ],
    photos: [{ fileId: "file_1", downloadUrl: "https://example.test/poster.png" }],
    formatCodes: ["pdf"],
    prep: "",
    productionTime: { mode: "days", minDays: 1, maxDays: 1 },
    clientFromPriceMinor: 5075,
    ...overrides,
  };
}

describe("preview product one-off pricing labels", () => {
  it("qualifies table cell and option labels for 1 while keeping the exact server fee-band total", () => {
    const draft = baseDraft({
      mode: "table",
      cells: [{ id: "c1", size: "A3", material: "Matte", priceMinor: 3500 }],
    });
    const item = baseItem({
      mode: "table",
      cells: [{ id: "c1", size: "A3", material: "Matte", clientPriceMinor: 5075 }],
    });
    const selection: ProductSelection = {
      quantity: 100,
      cellId: "c1",
      optionIds: ["lam"],
    };

    render(
      <CustomerView
        draft={draft}
        data={choices}
        selection={selection}
        select={vi.fn()}
        view={{
          item,
          quote: {
            status: "priced",
            priceMinor: 550000,
            clientItemSubtotalMinor: 727500,
          },
          error: undefined,
          retry: vi.fn(),
        }}
      />,
    );

    expect(screen.getByText("From ₱50.75 for 1 piece")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "A3 · Matte · ₱50.75 for 1" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Laminated (+₱29.00 for 1)" }),
    ).toBeVisible();
    expect(screen.getByText("Total ₱7,275.00")).toBeVisible();
    expect(screen.queryByText("Total ₱7,975.00")).toBeNull();
    expect(screen.getByText(/Prices for 1 include the GRIDGO fee/)).toBeVisible();
  });

  it("shows one-off estimates in table, tiers, pack, unit, area, length, options and rush editors", () => {
    const tablePricing: ProductPricing = {
      mode: "table",
      cells: [{ id: "c1", size: "A3", material: "Matte", priceMinor: 3500 }],
    };
    const { rerender } = render(
      <Pricing
        p={tablePricing}
        change={vi.fn()}
        client={{
          mode: "table",
          cells: [{ id: "c1", size: "A3", material: "Matte", clientPriceMinor: 5075 }],
        }}
      />,
    );
    expect(screen.getByText("For 1: ₱50.75")).toBeVisible();

    rerender(
      <Pricing
        p={{
          mode: "each",
          tiers: [
            { minQty: 1, priceMinor: 3500 },
            { minQty: 100, priceMinor: 2500 },
          ],
        }}
        change={vi.fn()}
        client={{
          mode: "each",
          tiers: [
            { minQty: 1, clientPriceMinor: 5075 },
            { minQty: 100, clientPriceMinor: 3625 },
          ],
        }}
      />,
    );
    expect(screen.getByText("For 1 (est.)")).toBeVisible();
    expect(screen.getByText("₱50.75")).toBeVisible();
    expect(screen.getByText("₱36.25")).toBeVisible();

    rerender(
      <Pricing
        p={{ mode: "pack", packQty: 50, priceMinor: 20000 }}
        change={vi.fn()}
        client={{ mode: "pack", packQty: 50, clientPriceMinor: 29000 }}
      />,
    );
    expect(screen.getByText("Clients see ₱290.00 for 1 pack of 50")).toBeVisible();

    rerender(
      <Pricing
        p={{ mode: "unit", unit: "ream", priceMinor: 5000 }}
        change={vi.fn()}
        client={{ mode: "unit", unit: "ream", clientPriceMinor: 7250 }}
      />,
    );
    expect(screen.getByText("Clients see ₱72.50 for 1 ream")).toBeVisible();

    rerender(
      <Pricing
        p={{
          mode: "area",
          priceMinor: 5000,
          printerMaxWidthFeet: 10,
          minWidthMilli: 1000,
          minHeightMilli: 1000,
        }}
        change={vi.fn()}
        client={{ mode: "area", clientPriceMinor: 7250 }}
      />,
    );
    expect(screen.getByText("Clients see ₱72.50 for 1 sq ft")).toBeVisible();

    rerender(
      <Pricing
        p={{ mode: "length", unit: "metre", priceMinor: 5000, minLengthMilli: 1000 }}
        change={vi.fn()}
        client={{ mode: "length", unit: "metre", clientPriceMinor: 7250 }}
      />,
    );
    expect(screen.getByText("Clients see ₱72.50 for 1 metre")).toBeVisible();

    const draft = {
      ...baseDraft(tablePricing),
      rush: { productionTime: { mode: "same_day" as const, hours: 2 }, feeMinor: 5000 },
    };
    const clientRates = baseItem(tablePricing, {
      rush: { productionTime: { mode: "same_day", hours: 2 }, clientFeeMinor: 7250 },
    });

    const groupsView = render(<Groups d={draft} patch={vi.fn()} client={clientRates} />);
    expect(groupsView.getByText("For 1: +₱29.00 (est.)")).toBeVisible();
    groupsView.unmount();

    const timingView = render(
      <Timing d={draft} data={choices} patch={vi.fn()} client={clientRates} />,
    );
    expect(
      timingView.getByText("Clients see up to +₱72.50 (can be less on larger orders)"),
    ).toBeVisible();
    timingView.unmount();
  });

  it("keeps tier rows unmodified and qualifies quote-only (ask) option estimates", () => {
    const eachDraft = baseDraft({
      mode: "each",
      tiers: [
        { minQty: 1, priceMinor: 3500 },
        { minQty: 100, priceMinor: 2500 },
      ],
    });
    const eachItem = baseItem(
      {
        mode: "each",
        tiers: [
          { minQty: 1, clientPriceMinor: 5075 },
          { minQty: 100, clientPriceMinor: 3625 },
        ],
      },
      {
        clientFromPriceMinor: 3625,
        rush: { productionTime: { mode: "same_day", hours: 2 }, clientFeeMinor: 7250 },
      },
    );
    const { rerender } = render(
      <CustomerView
        draft={eachDraft}
        data={choices}
        selection={{ quantity: 100, optionIds: ["lam"], rush: true }}
        select={vi.fn()}
        view={{
          item: eachItem,
          quote: {
            status: "priced",
            priceMinor: 455000,
            clientItemSubtotalMinor: 615000,
          },
          error: undefined,
          retry: vi.fn(),
        }}
      />,
    );
    expect(screen.getByText("From ₱36.25 for 1 piece")).toBeVisible();
    expect(screen.getByText("1+ pieces")).toBeVisible();
    expect(screen.getByText("100+ pieces")).toBeVisible();
    expect(screen.getByText("₱50.75")).toBeVisible();
    expect(screen.getByText("₱36.25")).toBeVisible();
    expect(screen.getByText(/Rush · 2 hours · up to \+₱72.50/)).toBeVisible();
    expect(screen.getByText("Total ₱6,150.00")).toBeVisible();

    const askDraft = baseDraft({ mode: "ask" });
    const askItem = baseItem({ mode: "ask" }, { clientFromPriceMinor: null });
    rerender(
      <CustomerView
        draft={askDraft}
        data={choices}
        selection={{ quantity: 45, optionIds: ["lam"] }}
        select={vi.fn()}
        view={{
          item: askItem,
          quote: {
            status: "ask",
            priceMinor: null,
            clientItemSubtotalMinor: null,
            extrasMinor: 2000,
            clientExtrasMinor: 2900,
          },
          error: undefined,
          retry: vi.fn(),
        }}
      />,
    );
    expect(screen.getByText("Ask for a price")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Laminated (est. +₱29.00 for 1)" }),
    ).toBeVisible();
    expect(screen.getByText("Request a quote")).toBeVisible();
    expect(screen.getByText("Estimated extras (for 1)")).toBeVisible();
    expect(
      screen.getByText(/Final price is quoted by the shop for the whole job/),
    ).toBeVisible();

    // Also check pack/area/length customer headers via Sample+CustomerView
    const terms: [Omit<ProductPricing, "priceMinor">, number, string][] = [
      [{ mode: "pack", packQty: 50 }, 29000, "From ₱290.00 for 1 pack of 50"],
      [
        {
          mode: "area",
          minWidthMilli: 1000,
          minHeightMilli: 1000,
          printerMaxWidthFeet: 10,
        },
        7250,
        "From ₱72.50 for 1 sq ft",
      ],
      [
        { mode: "length", unit: "foot", minLengthMilli: 1000 },
        7250,
        "From ₱72.50 for 1 foot",
      ],
      [{ mode: "unit", unit: "roll" }, 7250, "From ₱72.50 for 1 roll"],
    ];
    for (const [pricing, from, expected] of terms) {
      rerender(
        <CustomerView
          draft={baseDraft({ ...pricing, priceMinor: 5000 })}
          data={choices}
          selection={{ quantity: 1, optionIds: [] }}
          select={vi.fn()}
          view={{
            item: baseItem(
              { ...pricing, clientPriceMinor: from },
              { clientFromPriceMinor: from },
            ),
            quote: { status: "priced", priceMinor: 5000, clientItemSubtotalMinor: from },
            error: undefined,
            retry: vi.fn(),
          }}
        />,
      );
      expect(screen.getByText(expected)).toBeVisible();
    }
  });
});
