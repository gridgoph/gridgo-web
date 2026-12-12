// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import { KnockLimits } from "@/components/settings/ServiceFeeView";
import type { AuditEntry, ShopMoneySettings } from "@/lib/api/types";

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
    expressDeliveryMinimumMinor: 5000,
    paymentGatewayDisplayName: "Payment gateway",
    orderChatCloseAfterPickupHours: 24,
    shopMoney: {
      acceptanceSeconds: 60,
      demandAlertsPerDay: 2,
      missedJobLimit: 3,
      weeklyDueWeekday: 1,
      weeklyDueTime: "23:59",
      weeklyNettingEnabled: false,
      overduePauseEnabled: false,
    },
    ...patch,
  };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Express settings", () => {
  it("omits knock limits on older servers", async () => {
    api.getSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);
    await screen.findByLabelText("Job alerts to closed shops, max per day");
    expect(screen.queryByLabelText("Knock wait")).toBeNull();
    expect(screen.queryByLabelText("Daily knock limit per client")).toBeNull();
  });

  it("validates both knock limits and saves only changed shop rules with an audit reason", async () => {
    const current = settings();
    const configured = settings({ shopMoney: { ...current.shopMoney, knockWaitMinutes: 15, knocksPerClientPerDay: 3 } });
    api.getSettings.mockResolvedValue(configured);
    api.updateSettings.mockResolvedValue(configured);
    render(<ExpressSettingsDesk />);
    await userEvent.click(await screen.findByRole("tab", { name: "Suppliers & ranking" }));
    const minutes = screen.getByLabelText("Knock wait");
    const daily = screen.getByLabelText("Daily knock limit per client");
    const save = screen.getByRole("button", { name: "Save changes" });
    for (const [wait, limit] of [["0", "0"], ["121", "21"], ["1.5", "2.5"]]) {
      fireEvent.change(minutes, { target: { value: wait } });
      fireEvent.change(daily, { target: { value: limit } });
      await userEvent.click(save);
      expect(minutes).toHaveAttribute("aria-invalid", "true");
      expect(daily).toHaveAttribute("aria-invalid", "true");
      expect(screen.queryByRole("alertdialog")).toBeNull();
    }
    fireEvent.change(minutes, { target: { value: "120" } });
    fireEvent.change(daily, { target: { value: "1" } });
    await userEvent.click(save);
    await userEvent.type(screen.getByLabelText("Why"), "Adjust knock limits");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledWith({
      expectedVersion: 4,
      reason: "Adjust knock limits",
      shopMoney: { knockWaitMinutes: 120, knocksPerClientPerDay: 1 },
    }));
  });

  it("shows Operations the current limits without any controls", () => {
    const { container, rerender } = render(<KnockLimits money={undefined} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<KnockLimits money={{ ...settings().shopMoney, knockWaitMinutes: 1, knocksPerClientPerDay: 20 } as ShopMoneySettings} />);
    expect(screen.getByText("1 min")).toBeVisible();
    expect(screen.getByText("20")).toBeVisible();
    expect(container.querySelector("input,button")).toBeNull();
  });

  it("shows both tabs in the report's order and words; an older API's fixed rules stay read-only", async () => {
    api.getSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);

    expect(await screen.findByLabelText("Fee percent")).toHaveValue("20");
    expect(screen.getByText("Changes apply to new orders. Every change is logged with your name.")).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(["Pricing & payments", "Suppliers & ranking"]);
    expect(screen.getByLabelText("Minimum fee per order")).toHaveValue("5");
    expect(screen.getByText("Used when 20% is lower (orders under ₱25).")).toBeInTheDocument();
    expect(screen.getByLabelText("Round order total up to")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("QR prints right away up to")).toHaveValue("300");
    expect(screen.getByLabelText("Hold the shop slot while checking")).toHaveValue("3");
    expect(screen.getByLabelText("Manual check starts")).toHaveValue("08:00");
    expect(screen.getByLabelText("Gateway name shown")).toHaveValue("Payment gateway");
    expect(screen.getByLabelText("Home printer order cap")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Delivery minimum (printing)")).toHaveValue("50");
    expect(screen.getByLabelText("Light colour = strong colour up to")).toHaveValue("25");
    expect(screen.getByLabelText("Accept window")).toHaveValue("60");
    expect(screen.getByRole("button", { name: "Manual check" })).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(screen.getByRole("tab", { name: "Suppliers & ranking" }));
    expect(screen.getByLabelText("Shops tried before asking the student")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Keep trying Nearby for")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Job alerts to closed shops, max per day")).toHaveValue("2");
    expect(screen.getByLabelText("Missed jobs in a row before pause")).toHaveValue("3");
    expect(screen.getByLabelText("Weekly settlement day")).toHaveValue("1");
    expect(screen.getByLabelText("Weekly settlement time")).toHaveValue("23:59");
    expect(screen.getByLabelText("Payout cap until verified")).toHaveValue("5,000");
    expect(screen.getByLabelText("Chat closes after pickup")).toHaveValue("24");
    expect(screen.getByLabelText("Stars")).toHaveValue("40");
    expect(screen.getByLabelText("Stars show after")).toHaveAttribute("readonly");
    expect(screen.getByLabelText("Top Shop badge")).toHaveValue("3");
    expect(screen.getAllByText("Fixed for now. Set in a later update.").length).toBeGreaterThanOrEqual(4);
  });

  it("hides every control when this API has not sent the settings", async () => {
    api.getSettings.mockResolvedValue({ version: 1 });
    render(<ExpressSettingsDesk />);
    expect(await screen.findByText(/not on this API yet/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Fee percent")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("saves a whole-peso change with a reason, and sends only what changed", async () => {
    api.getSettings.mockResolvedValue(settings());
    api.updateSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);

    const fee = await screen.findByLabelText("Minimum fee per order");
    await userEvent.clear(fee);
    await userEvent.type(fee, "8");
    const delivery = screen.getByLabelText("Delivery minimum (printing)");
    await userEvent.clear(delivery);
    await userEvent.type(delivery, "60");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(screen.getByText("Write why, for the audit log.")).toBeInTheDocument();
    expect(api.updateSettings).not.toHaveBeenCalled();

    await userEvent.type(screen.getByLabelText("Why"), "Cover the minimum");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    const sent = api.updateSettings.mock.calls[0][0];
    expect(sent).toEqual({
      expectedVersion: 4,
      reason: "Cover the minimum",
      expressCheckout: expect.objectContaining({ feeMinimumMinor: 800, feeRateBps: 2000 }),
      expressDeliveryMinimumMinor: 6000,
    });
  });

  it("sends a settlement change inside shopMoney without its money switches", async () => {
    api.getSettings.mockResolvedValue(settings());
    api.updateSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);
    await userEvent.click(await screen.findByRole("tab", { name: "Suppliers & ranking" }));
    await userEvent.selectOptions(screen.getByLabelText("Weekly settlement day"), "Tuesday");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.type(screen.getByLabelText("Why"), "Move the due day");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    expect(api.updateSettings.mock.calls[0][0].shopMoney).toEqual({ weeklyDueWeekday: 2 });
  });

  it("refuses weights that do not total 100 and opens their tab", async () => {
    api.getSettings.mockResolvedValue(settings());
    render(<ExpressSettingsDesk />);
    await userEvent.click(await screen.findByRole("tab", { name: "Suppliers & ranking" }));
    const stars = screen.getByLabelText("Stars");
    await userEvent.clear(stars);
    await userEvent.type(stars, "50");
    await userEvent.click(screen.getByRole("tab", { name: "Pricing & payments" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert")).toHaveTextContent("add up to 100. Now: 110%");
    expect(screen.getByRole("tab", { name: "Suppliers & ranking" })).toHaveAttribute("aria-selected", "true");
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
    expect(screen.getByText("Fee percent: 20% → 25%")).toBeInTheDocument();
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
    await userEvent.click(await screen.findByRole("button", { name: "Gateway" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.type(screen.getByLabelText("Why"), "Try the gateway");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("stays manual");
    expect(api.updateSettings.mock.calls[0][0].expressCheckout.paymentConfirmation).toBe("gateway");
  });

  it("on a version conflict loads the other save and keeps this person's edit", async () => {
    api.getSettings
      .mockResolvedValueOnce(settings())
      .mockResolvedValueOnce(settings({ version: 5, expressDeliveryMinimumMinor: 7000 }));
    api.updateSettings
      .mockRejectedValueOnce(new ApiError(409, { error: "settings_version_conflict" }))
      .mockResolvedValueOnce(settings({ version: 6 }));
    render(<ExpressSettingsDesk />);
    const fee = await screen.findByLabelText("Fee percent");
    await userEvent.clear(fee);
    await userEvent.type(fee, "18");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.type(screen.getByLabelText("Why"), "Lower the fee");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Someone else saved settings");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Fee percent")).toHaveValue("18");
    expect(screen.getByLabelText("Delivery minimum (printing)")).toHaveValue("70");

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.type(screen.getByLabelText("Why"), "Lower the fee");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(2));
    expect(api.updateSettings.mock.calls[1][0]).toEqual({
      expectedVersion: 5,
      reason: "Lower the fee",
      expressCheckout: expect.objectContaining({ feeRateBps: 1800 }),
    });
  });

  const configurable = () =>
    settings({
      expressCheckout: {
        ...settings().expressCheckout,
        shopsPerRound: 3,
        keepTryingNearbyMinutes: 5,
        roundTotalUpTo50Centavos: true,
      },
      shopLeaderboard: { ...settings().shopLeaderboard, minimumReviewsForStars: 5 },
    });

  it("edits the four rules the API now holds, and sends them with the version", async () => {
    api.getSettings.mockResolvedValue(configurable());
    api.updateSettings.mockResolvedValue(configurable());
    render(<ExpressSettingsDesk />);

    const rounding = await screen.findByLabelText("Round order total up to");
    expect(rounding).toHaveValue("0.50");
    expect(screen.getByText("Totals end in .00 or .50.")).toBeInTheDocument();
    await userEvent.selectOptions(rounding, "0.01");
    expect(screen.getByText("Totals round up to the next centavo.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("tab", { name: "Suppliers & ranking" }));
    const shops = screen.getByLabelText("Shops tried before asking the student");
    const nearby = screen.getByLabelText("Keep trying Nearby for");
    const stars = screen.getByLabelText("Stars show after");
    for (const field of [shops, nearby, stars]) expect(field).not.toHaveAttribute("readonly");
    await userEvent.clear(shops);
    await userEvent.type(shops, "4");
    await userEvent.clear(nearby);
    await userEvent.type(nearby, "8");
    await userEvent.clear(stars);
    await userEvent.type(stars, "10");
    expect(screen.queryByText("Fixed for now. Set in a later update.")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await userEvent.type(screen.getByLabelText("Why"), "Try a wider round");
    await userEvent.click(dialog().getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateSettings).toHaveBeenCalledTimes(1));
    const sent = api.updateSettings.mock.calls[0][0];
    expect(sent.expectedVersion).toBe(4);
    expect(sent.expressCheckout).toEqual(
      expect.objectContaining({
        shopsPerRound: 4,
        keepTryingNearbyMinutes: 8,
        roundTotalUpTo50Centavos: false,
      }),
    );
    expect(sent.shopLeaderboard).toEqual(expect.objectContaining({ minimumReviewsForStars: 10 }));
  });

  it("refuses out-of-range values for the new rules before sending", async () => {
    api.getSettings.mockResolvedValue(configurable());
    render(<ExpressSettingsDesk />);
    await userEvent.click(await screen.findByRole("tab", { name: "Suppliers & ranking" }));
    const shops = screen.getByLabelText("Shops tried before asking the student");
    await userEvent.clear(shops);
    await userEvent.type(shops, "21");
    const nearby = screen.getByLabelText("Keep trying Nearby for");
    await userEvent.clear(nearby);
    await userEvent.type(nearby, "0");
    const stars = screen.getByLabelText("Stars show after");
    await userEvent.clear(stars);
    await userEvent.type(stars, "2.5");
    await userEvent.click(screen.getByRole("tab", { name: "Pricing & payments" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("tab", { name: "Suppliers & ranking" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Enter a whole number from 1 to 20.")).toBeInTheDocument();
    expect(screen.getByText("Enter whole minutes from 1 to 60.")).toBeInTheDocument();
    expect(screen.getByText("Enter a whole number from 1 to 10,000.")).toBeInTheDocument();
    expect(api.updateSettings).not.toHaveBeenCalled();
  });
});
