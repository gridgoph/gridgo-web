// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import CounterPage from "../page";

vi.stubGlobal("React", React);
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  apiRequest: request,
}));
vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => ({ status: "mapped", user: { id: "sample" } }),
}));
const token = "a".repeat(43);
const card = {
  membershipId: "sample-01",
  name: "Test Member",
  label: "DC",
  organizationName: "Drafting Club",
  status: "active",
  perk: {
    rateBps: 950,
    maxOrdersPerMonth: 5,
    available: true,
    left: 2,
    validUntil: "2099-02-01T00:00:00Z",
  },
};
const scan = async (code = token) => {
  const input = await screen.findByLabelText("Counter scanner");
  fireEvent.change(input, { target: { value: code } });
  fireEvent.submit(input.closest("form")!);
};
beforeEach(() => {
  request.mockResolvedValue({ staff: { role: "booth_staff" } });
});
afterEach(() => {
  cleanup();
  request.mockReset();
});

it.each(["ops_admin", "super_admin", "hub_staff"])(
  "does not let %s scan",
  async (role) => {
    request.mockResolvedValue({ staff: { role } });
    render(<CounterPage />);
    expect(await screen.findByText(/active booth staff/)).toBeVisible();
    expect(screen.queryByLabelText("Counter scanner")).toBeNull();
  },
);
it("requires a valid token and staff projection, shows server terms and clears the previous card", async () => {
  render(<CounterPage />);
  await scan("invalid");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith("/staff/me", {
    headers: { "X-GRIDGO-Role": "staff" },
  });
  request.mockResolvedValueOnce({ card });
  await scan();
  expect(await screen.findByText("Test Member")).toBeVisible();
  expect(request).toHaveBeenLastCalledWith("/staff/member-cards/scan", {
    headers: { "X-GRIDGO-Role": "staff" },
    method: "POST",
    body: JSON.stringify({ token }),
  });
  expect(screen.getByText("2 of 5 left this month")).toBeVisible();
  expect(screen.getByText(/9.5% off/)).toBeVisible();
  fireEvent.click(screen.getByText("Check another member"));
  expect(screen.queryByText("Test Member")).toBeNull();
  request.mockRejectedValueOnce(new ApiError(404, { error: "member_card_invalid" }));
  await scan();
  expect(await screen.findByRole("alert")).toHaveTextContent("fresh QR");
  request.mockReset().mockResolvedValue({
    card: {
      ...card,
      perk: {
        amountMinor: 250,
        maxOrdersPerTerm: 3,
        validUntil: card.perk.validUntil,
        available: false,
        left: 1,
      },
    },
  });
  await scan();
  expect(await screen.findByText("1 of 3 left this term")).toBeVisible();
  expect(screen.getByText("Up to ₱2.50 off")).toBeVisible();
  expect(screen.getByText("Perk unavailable")).toBeVisible();
});
it("stops scanning after staff access is withdrawn", async () => {
  render(<CounterPage />);
  await screen.findByLabelText("Counter scanner");
  request.mockRejectedValueOnce(new ApiError(403, { error: "forbidden" }));
  await scan();
  expect(await screen.findByText(/active booth staff/)).toBeVisible();
});
it("handles older servers without treating a missing route as a failed membership", async () => {
  render(<CounterPage />);
  await screen.findByLabelText("Counter scanner");
  request.mockRejectedValueOnce(new ApiError(404, { error: "not_found" }));
  await scan();
  expect(await screen.findByText(/does not support/)).toBeVisible();
  expect(screen.queryByLabelText("Counter scanner")).toBeNull();
});
it("leaves hardware scanning available when camera access is unavailable", async () => {
  render(<CounterPage />);
  fireEvent.click(await screen.findByText("Scan with camera"));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("Camera unavailable"),
  );
  expect(screen.getByLabelText("Counter scanner")).toBeVisible();
});

it("discards an inactive result and only displays an active card with no perk", async () => {
  render(<CounterPage />);
  await screen.findByLabelText("Counter scanner");
  request.mockResolvedValueOnce({ card: { ...card, status: "expired" } });
  await scan();
  expect(await screen.findByRole("alert")).toHaveTextContent("fresh QR");
  expect(screen.queryByText("Test Member")).toBeNull();
  request
    .mockResolvedValueOnce({ card: { ...card, perk: null, logoFileId: "published/id" } })
    .mockResolvedValueOnce({ url: "/signed" });
  await scan();
  expect(await screen.findByText("No active perk")).toBeVisible();
  expect(await screen.findByAltText("DC logo")).toHaveAttribute("src", "/signed");
  expect(request).toHaveBeenLastCalledWith("/files/published%2Fid/download-url", {
    headers: { "X-GRIDGO-Role": "staff" },
  });
});
