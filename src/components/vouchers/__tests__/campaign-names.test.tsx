// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, expect, it, vi } from "vitest";

import { CampaignList } from "@/components/vouchers/CampaignList";
import { VoucherTicket } from "@/components/vouchers/VoucherTicket";
import { listVoucherCampaigns } from "@/lib/api/client";
import type { VoucherCampaign } from "@/lib/api/types";

vi.stubGlobal("React", React);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  listVoucherCampaigns: vi.fn(),
  listVoucherLedger: async () => ({ total: 0, budgetUsedMinor: "0" }),
}));

afterEach(cleanup);

const campaign: VoucherCampaign = {
  id: "c1",
  name: "Founding Tester invite reward",
  code: "TESTER-EXAMPLE",
  mode: "shared",
  valueMinor: 1500,
  totalLimit: 10,
  perAccountLimit: 1,
  validityDays: 30,
  endsAt: null,
  status: "active",
  createdAt: "2026-10-01T00:00:00Z",
  updatedAt: "2026-10-01T00:00:00Z",
};

it("uses the current campaign name for the ticket and keeps the shared code", () => {
  render(<VoucherTicket campaign={campaign} />);
  expect(
    screen.getByRole("article", { name: /^Founding User invite reward,/ }),
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Founding User invite reward" }),
  ).toBeVisible();
  expect(screen.getByText(campaign.code)).toBeVisible();
});

it("finds an older campaign by its displayed name", async () => {
  vi.mocked(listVoucherCampaigns).mockResolvedValue([
    campaign,
    { ...campaign, id: "c2", name: "Founding 30", code: "FOUNDER" },
  ]);
  render(<CampaignList />);
  const table = within(await screen.findByRole("table"));
  expect(await table.findByText("Founding 30")).toBeVisible();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "founding user" } });
  expect(table.getByText("Founding User invite reward")).toBeVisible();
  expect(table.queryByText("Founding 30")).toBeNull();
});
