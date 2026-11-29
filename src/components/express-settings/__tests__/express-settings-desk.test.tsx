// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { AuditEntry } from "@/lib/api/types";

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);

const api = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  listAuditPage: vi.fn(),
}));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  ...api,
}));

const { ExpressSettingsDesk } = await import("@/components/express-settings/ExpressSettingsDesk");

const dialog = () => within(screen.getByRole("alertdialog"));

function settings(patch: Record<string, unknown> = {}) {
  return {
    version: 4,
    expressCheckout: {
      feeMinimumMinor: 500,
      feeRateBps: 2000,
      paymentConfirmation: "manual",
      manualQrInstantMaxMinor: 30000,
      manualQrReviewMinutes: 3,
      manualQrReviewOpens: "08:00",
      manualQrReviewCloses: "17:00",
    },
    shopLeaderboard: {
      weights: { stars: 40, acceptance: 30, onTime: 20, answerSpeed: 10 },
      minimumOrders: 5,
      radiusKm: 5,
      monthlyTopCount: 3,
    },
    expressLightColourMaxBps: 2500,
    shopTeamJoinQrRefreshSeconds: 60,
    supplierVerification: { payoutCapMinor: 500000, windowDays: 30 },
    ...patch,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Express settings", () => {
  it("shows the landed settings and the fixed rounding, and leaves the rest off", async () => {
    api.getSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);

    expect(await screen.findByLabelText("Fee percent")).toHaveValue("20");
    expect(screen.getByLabelText("Minimum fee")).toHaveValue("5");
    expect(screen.getByLabelText("QR instant limit")).toHaveValue("300");
    expect(screen.getByLabelText("Stars weight")).toHaveValue("40");
    expect(screen.getByLabelText("Payout cap until verified")).toHaveValue("5000");
    expect(screen.getByText(/rounds up to the next/)).toHaveTextContent("₱0.50");
    expect(screen.getByText(/closed month keeps the Top Shop badges/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/accept window/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/delivery minimum/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /gateway name/i })).not.toBeInTheDocument();
    expect(screen.getByText(/No gateway name is set/)).toBeInTheDocument();
  });

  it("hides every control when this API has not sent the settings", async () => {
    api.getSettings.mockResolvedValue({ version: 1 });
    render(<ExpressSettingsDesk />);
    expect(await screen.findByText(/not on this API yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Fee percent")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  it("saves a whole-peso fee change with a reason, and leaves the ranking alone", async () => {
    api.getSettings.mockResolvedValue(settings());
    api.updateSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);

    const fee = await screen.findByLabelText("Minimum fee");
    await userEvent.clear(fee);
    await userEvent.type(fee, "8");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Write why, for the audit log.")).toBeInTheDocument();
    expect(api.updateSettings).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Why"), "Cover the minimum");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedVersion: 4,
        reason: "Cover the minimum",
        expressCheckout: expect.objectContaining({ feeMinimumMinor: 800, feeRateBps: 2000 }),
      }),
    );
    expect(api.updateSettings.mock.calls[0][0]).not.toHaveProperty("shopLeaderboard");
  });

  it("refuses weights that do not total 100", async () => {
    api.getSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);
    const stars = await screen.findByLabelText("Stars weight");
    await userEvent.clear(stars);
    await userEvent.type(stars, "50");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent("total 100");
    expect(api.updateSettings).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("shows the change log with the person, the time and both values", async () => {
    api.getSettings.mockResolvedValue(settings());
    const entry: AuditEntry = {
      id: "aud_1",
      at: "2026-11-27T06:00:00.000Z",
      actorId: "user_1",
      actorName: "Ada Cruz",
      actorRole: "super_admin",
      action: "settings.operational_update",
      entityType: "settings",
      entityId: "operational",
      orderId: null,
      detail: null,
      reason: "Raise the fee",
      before: { expressCheckout: { feeRateBps: 2000 }, issueWindowHours: 24 },
      after: { expressCheckout: { feeRateBps: 2500 }, issueWindowHours: 48 },
    };
    api.listAuditPage.mockResolvedValue({
      audit: [entry],
      limit: 20,
      offset: 0,
      nextOffset: null,
      legacy: false,
    });
    render(<ExpressSettingsDesk />);
    await screen.findByLabelText("Fee percent");
    await userEvent.click(screen.getByRole("button", { name: "View change log" }));
    expect(await screen.findByText("Ada Cruz")).toBeInTheDocument();
    expect(screen.getByText("Fee percent from 20% to 25%.")).toBeInTheDocument();
    expect(screen.getByText("Raise the fee")).toBeInTheDocument();
    expect(screen.queryByText(/issue window/i)).not.toBeInTheDocument();
    expect(api.listAuditPage).toHaveBeenCalledWith({
      action: "settings.operational_update",
      entityType: "settings",
      entityId: "operational",
      limit: 20,
    });
  });

  it("keeps confirmation manual when no gateway is connected", async () => {
    api.getSettings.mockResolvedValue(settings());
    api.updateSettings.mockRejectedValue(new ApiError(409, { error: "payment_gateway_not_configured" }));
    render(<ExpressSettingsDesk />);
    await userEvent.selectOptions(await screen.findByLabelText("Payment confirmation"), "gateway");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.type(screen.getByLabelText("Why"), "Try the gateway");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("stays manual");
  });
});
