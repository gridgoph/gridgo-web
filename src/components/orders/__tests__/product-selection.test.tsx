// @vitest-environment jsdom
import React from "react";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { JobTicket } from "@/components/handover/FinishedReviewPanel";
import { OrderMeta } from "@/components/orders/OrderMeta";
import { ProductSelectionRecord } from "@/components/orders/ProductSelectionRecord";
import { QualityReview } from "@/components/orders/QualityReview";
import { QueueOrderCell } from "@/components/orders/QueueOrderCell";
import { setTokenProvider } from "@/lib/api/client";
import type { Order, ProductionItem } from "@/lib/api/types";

vi.stubGlobal("React", React);

const at = "2026-10-16T02:00:00.000Z";

function previewLine(overrides: Partial<ProductionItem> = {}): ProductionItem {
  return {
    id: "line-shirt",
    itemName: "Shirts",
    quantity: 1,
    pricingUnit: "whole_job",
    packageQty: null,
    measurement: null,
    options: [
      { groupName: "Size", label: "2XL" },
      { groupName: "Color", label: "White" },
      { groupName: "Finishing", label: "Back print" },
    ],
    productSelection: {
      productId: "prod_shirt_01",
      version: 2,
      name: "Shirts",
      description: "Cotton, front print",
      mode: "each",
      quantity: 3,
      choices: [
        { id: "size_2xl", group: "Size", name: "2XL" },
        { id: "color_white", group: "Color", name: "White" },
        { id: "print_back", group: "Finishing", name: "Back print" },
      ],
      rush: true,
    },
    agreedTerms: {
      use: "Team event",
      placement: "outdoor",
      recommendedOptions: "Use breathable print",
    },
    ...overrides,
  };
}

function baseOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "order-shirt",
    clientId: "client-1",
    supplierId: "shop-1",
    riderId: null,
    title: "Shirts",
    state: "needs_qa",
    quantity: 1,
    unit: "whole_job",
    size: "",
    material: "",
    finish: null,
    zone: "Zone 1",
    deadline: at,
    readyBy: at,
    address: "Delivery address on file",
    subtotalMinor: 120000,
    totalMinor: 125000,
    deliveryFeeMinor: 5000,
    paymentMethod: "qr_manual",
    paymentStatus: "paid",
    promisedDate: null,
    artworkName: null,
    artworkFileIds: [],
    jobDetails: {
      material: "Not specified",
      zone: "Zone 1",
      promisedDate: at,
      missing: ["material"],
    },
    productionItems: [previewLine()],
    createdAt: at,
    updatedAt: at,
    timeline: [],
    payoutMilestones: [],
    fileCheck: {
      status: "pending",
      requestedAt: at,
      reviewedAt: null,
      reason: null,
      waitingSeconds: 60,
    },
    ...overrides,
  } as unknown as Order;
}

beforeEach(() => {
  setTokenProvider(() => "fixture-token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 })),
  );
});

afterEach(() => {
  cleanup();
  setTokenProvider(() => null);
  vi.unstubAllGlobals();
  vi.stubGlobal("React", React);
});

it("shows confirmed product selection and Ask terms on the shop job view without misleading whole-job or material placeholders", () => {
  render(<OrderMeta order={baseOrder()} showMoney={false} fromJobDetails />);
  const record = screen.getByTestId("product-selection-record");
  expect(within(record).getByText("Shirts")).toBeVisible();
  expect(within(record).getByText("Listing description: Cotton, front print")).toBeVisible();
  expect(within(record).getByText("3 pieces")).toBeVisible();
  expect(within(record).getByText("2XL")).toBeVisible();
  expect(within(record).getByText("White")).toBeVisible();
  expect(within(record).getByText("Back print")).toBeVisible();
  expect(within(record).getByText("Rush")).toBeVisible();
  expect(within(record).getByText("Team event")).toBeVisible();
  expect(within(record).getByText("Outdoor")).toBeVisible();
  expect(within(record).getByText("Use breathable print")).toBeVisible();

  // Never repeat choices, show internal IDs, or show misleading placeholders.
  expect(screen.getAllByText("2XL")).toHaveLength(1);
  expect(screen.queryByText(/whole job/i)).toBeNull();
  expect(screen.queryByText("Not specified")).toBeNull();
  expect(screen.queryByText(/prod_shirt_01/i)).toBeNull();
  expect(screen.queryByText(/size_2xl/i)).toBeNull();
  // Logistics fields stay intact.
  expect(screen.getByText("Zone 1")).toBeVisible();
  expect(screen.getByText("Delivery address on file")).toBeVisible();
});

it("renders nothing for legacy or malformed productSelection and preserves legacy OrderMeta rows", () => {
  const legacyOrder = baseOrder({
    title: "Flyers",
    quantity: 4,
    unit: "pack100",
    size: "A5",
    material: "Coated 150gsm",
    finish: "Matte",
    jobDetails: {
      material: "Coated 150gsm",
      zone: "Zone 1",
      promisedDate: at,
      missing: [],
    },
    productionItems: [
      {
        id: "line-legacy",
        itemName: "Flyers",
        quantity: 4,
        pricingUnit: "per_package",
        packageQty: 100,
        measurement: null,
        productSelection: { name: "", mode: "each", quantity: 0, choices: [] } as unknown as ProductionItem["productSelection"],
      },
    ],
  });

  const { container } = render(<ProductSelectionRecord order={legacyOrder} />);
  expect(container).toBeEmptyDOMElement();

  render(<OrderMeta order={legacyOrder} showMoney={false} fromJobDetails />);
  expect(screen.queryByTestId("product-selection-record")).toBeNull();
  expect(screen.getByText("4 packs of 100")).toBeVisible();
  expect(screen.getByText("A5")).toBeVisible();
  expect(screen.getByText("Coated 150gsm")).toBeVisible();
  expect(screen.getByText("Matte")).toBeVisible();
});

it("shows confirmed selection details and real quantity in Operations QA checklist without duplicating choices", async () => {
  render(
    <QualityReview
      order={baseOrder()}
      checked={{}}
      onCheck={() => {}}
      disabled={false}
      note=""
      onNote={() => {}}
      onRequestFile={() => {}}
    />,
  );

  fireEvent.click(await screen.findByRole("button", { name: /^Show step \d+: .*spec/i }));
  expect(screen.getByText("Shirts")).toBeVisible();
  expect(screen.queryByText(/Cotton, front print/)).toBeNull();
  expect(screen.getByText("2XL")).toBeVisible();
  expect(screen.getByText("White")).toBeVisible();
  expect(screen.getByText("Back print")).toBeVisible();
  expect(screen.getByText("Rush")).toBeVisible();
  expect(screen.getByText("Team event")).toBeVisible();
  expect(screen.getByText("Outdoor")).toBeVisible();
  expect(screen.getByText("Use breathable print")).toBeVisible();
  expect(screen.getAllByText("2XL")).toHaveLength(1);

  fireEvent.click(await screen.findByRole("button", { name: /^Show step \d+: .*quantity/i }));
  expect(screen.getByText("3 pieces")).toBeVisible();
  expect(screen.getByText("Job price")).toBeVisible();
  expect(screen.queryByText("Unit price")).toBeNull();
  expect(screen.getByText("₱1,250.00")).toBeVisible();
});

it("shows Ask written structuredSpec.size alongside a different Size choice in OrderMeta, JobTicket, and QueueOrderCell", () => {
  const askOrder = baseOrder({
    title: "Event banner",
    size: "24x36 in",
    productionItems: [
      previewLine({
        itemName: "Event banner",
        structuredSpec: { size: "24x36 in" },
        productSelection: {
          productId: "prod_ask_1",
          version: 1,
          name: "Event banner",
          description: "Standard listing copy",
          mode: "ask",
          quantity: 12,
          choices: [
            { id: "sz_2xl", group: "Size", name: "2XL" },
            { id: "pl_back", group: "Placement", name: "Back print" },
            { id: "qty_opt", group: "Quantity", name: "Bulk bundle" },
          ],
          rush: true,
        },
        agreedTerms: {
          use: "Team event",
          placement: "outdoor",
          recommendedOptions: "Use tarpaulin with grommets",
        },
      }),
    ],
  });

  const { unmount } = render(<OrderMeta order={askOrder} showMoney={false} fromJobDetails />);
  const record = screen.getByTestId("product-selection-record");
  expect(within(record).getByText("12 pieces")).toBeVisible();
  expect(within(record).getByText("2XL")).toBeVisible();
  expect(within(record).getByText("Requested size")).toBeVisible();
  expect(within(record).getByText("24x36 in")).toBeVisible();
  expect(within(record).getByText("Placement")).toBeVisible();
  expect(within(record).getByText("Back print")).toBeVisible();
  expect(within(record).getByText("Ask placement")).toBeVisible();
  expect(within(record).getByText("Outdoor")).toBeVisible();
  expect(within(record).getByText("Quantity (option)")).toBeVisible();
  expect(within(record).getByText("Bulk bundle")).toBeVisible();
  expect(within(record).getByText("Listing description: Standard listing copy")).toBeVisible();
  unmount();

  const { unmount: unmountTicket } = render(<JobTicket order={askOrder} />);
  const ticket = screen.getByRole("complementary", { name: "Job ticket" });
  expect(within(ticket).getByText("12 pieces")).toBeVisible();
  expect(within(ticket).getByText(/Size: 2XL/)).toBeVisible();
  expect(within(ticket).getByText(/Requested size: 24x36 in/)).toBeVisible();
  expect(within(ticket).getByText(/Quantity \(option\): Bulk bundle/)).toBeVisible();
  expect(within(ticket).getByText(/Turnaround: Rush/)).toBeVisible();
  expect(within(ticket).getByText(/Ask placement: Outdoor/)).toBeVisible();
  expect(within(ticket).getByText("Listing description: Standard listing copy")).toBeVisible();
  expect(within(ticket).queryByText("1 item")).toBeNull();
  unmountTicket();

  render(<QueueOrderCell order={askOrder} shopCounts={new Map()} />);
  expect(screen.getByText(/12 pieces/)).toBeVisible();
  expect(screen.queryByText(/1 item/)).toBeNull();
});
