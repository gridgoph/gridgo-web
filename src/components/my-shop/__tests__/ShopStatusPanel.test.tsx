// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ShopCard } from "@/components/my-shop/ShopCard";
import { ShopStatusPanel } from "@/components/my-shop/ShopStatusPanel";
import { useMyShopStatus } from "@/components/my-shop/useMyShopStatus";
import { ApiError, apiRequest } from "@/lib/api/client";
import { normalizeMyShopStatus, type MyShopStatus } from "@/lib/my-shop-status";
import { shopCapabilities } from "@/lib/shop-team";

const readSettings = vi.hoisted(() => vi.fn(async (): Promise<unknown> => ({})));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  apiRequest: vi.fn(),
  getSettings: readSettings,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => undefined }));

vi.stubGlobal("React", React);
// Base UI's switch dispatches a PointerEvent on click. jsdom does not implement it.
class FakePointerEvent extends MouseEvent {
  constructor(type: string, init?: PointerEventInit) {
    super(type, init);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

const NOW = new Date("2026-11-22T02:00:00Z");

function status(over: Record<string, unknown> = {}): MyShopStatus {
  return normalizeMyShopStatus({
    version: 3,
    shopName: "Test Print Shop",
    hours: { temporarilyClosed: false, isOpenNow: true, schedule: { week: [{ weekday: 0, opensMinute: 480, closesMinute: 1080 }] } },
    todayHours: [{ opensMinute: 480, closesMinute: 1080 }],
    isOpenNow: true,
    expressEnabled: true,
    nightJobs: "off",
    printerDemandPings: false,
    pausedUntil: null,
    ...over,
  })!;
}

afterEach(cleanup);

function panel(props: Partial<React.ComponentProps<typeof ShopStatusPanel>> = {}) {
  const onSave = vi.fn();
  render(
    <ShopStatusPanel
      status={status()}
      loading={false}
      canEdit
      canEditHours
      busy={false}
      message={null}
      payoutLine="Wallet ••4821"
      onSave={onSave}
      now={NOW}
      {...props}
    />,
  );
  return onSave;
}

describe("Shop status panel", () => {
  it("lets the Owner switch Express, night jobs, pings and pause", async () => {
    const onSave = panel();
    const region = screen.getByRole("region", { name: "Shop status" });
    await userEvent.click(within(region).getByRole("switch", { name: "Express jobs" }));
    expect(onSave).toHaveBeenLastCalledWith({ expressEnabled: false });
    await userEvent.click(within(region).getByRole("switch", { name: "Night jobs" }));
    expect(onSave).toHaveBeenLastCalledWith({ nightJobs: "until_21" });
    await userEvent.click(within(region).getByRole("switch", { name: /Ping me/ }));
    expect(onSave).toHaveBeenLastCalledWith({ printerDemandPings: true });
    await userEvent.click(within(region).getByRole("button", { name: "Rest of today" }));
    expect(onSave).toHaveBeenLastCalledWith({ pause: "today" });
    expect(within(region).getByRole("link", { name: /Where you get paid/ })).toHaveAttribute(
      "href",
      "/supplier/payout-account",
    );
  });

  it("picks the night end time and resumes a pause", async () => {
    const onSave = panel({ status: status({ nightJobs: "until_21", pausedUntil: "2026-11-22T03:00:00Z" }) });
    await userEvent.click(screen.getByRole("button", { name: "11 PM" }));
    expect(onSave).toHaveBeenLastCalledWith({ nightJobs: "until_23" });
    expect(screen.getByText("Paused until 11 AM")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Resume now" }));
    expect(onSave).toHaveBeenLastCalledWith({ pause: null });
  });

  it("is read-only for Staff and Managers, with no payout row", () => {
    const onSave = panel({ canEdit: false, canEditHours: false, payoutLine: null });
    expect(screen.getByText("Only the shop owner can change these.")).toBeVisible();
    for (const control of screen.getAllByRole("switch")) expect(control).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("button", { name: "1 hour" })).toBeDisabled();
    expect(screen.queryByText("Where you get paid")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Hours/ })).not.toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it("gives a Manager the hours link only", () => {
    panel({ canEdit: false, canEditHours: true, payoutLine: null });
    expect(screen.getByRole("link", { name: /Hours/ })).toHaveAttribute("href", "/supplier/shop-hours");
  });
});

function ConnectedPanel() {
  const { state, busy, message, save } = useMyShopStatus();
  return (
    <ShopStatusPanel
      status={state.kind === "ready" ? state.status : null}
      loading={state.kind === "loading"}
      canEdit
      canEditHours
      busy={busy}
      message={message}
      payoutLine={null}
      onSave={save}
    />
  );
}

describe("Shop status notifications", () => {
  const defaults = { version: 3, printerDemandPings: true, clientsWaitingNight: true, nightKnocks: true };
  const request = vi.mocked(apiRequest);
  afterEach(() => {
    request.mockReset();
    readSettings.mockReset();
  });

  it("shows both defaults and saves each change alone with the latest version", async () => {
    const noPings = { ...defaults, version: 4, clientsWaitingNight: false };
    request.mockResolvedValueOnce(defaults)
      .mockResolvedValueOnce(noPings)
      .mockResolvedValueOnce({ ...noPings, version: 5, nightKnocks: false });
    render(<ConnectedPanel />);
    const pings = await screen.findByRole("switch", { name: "Night pings" });
    const knocks = screen.getByRole("switch", { name: "Night knocks" });
    expect(pings).toBeChecked();
    expect(knocks).toBeChecked();
    expect(knocks).toHaveAccessibleDescription("Clients can knock after 9 PM.");
    expect(pings).toHaveAccessibleDescription("Clients waiting after 9 PM.");

    await userEvent.click(pings);
    expect(await screen.findByText("Night pings are off.")).toBeVisible();
    expect(pings).not.toBeChecked();
    expect(knocks).toBeChecked();
    await userEvent.click(knocks);
    expect(await screen.findByText("Night knocks are off.")).toBeVisible();
    expect(knocks).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Tell me when clients are waiting" })).toBeChecked();
    expect(request.mock.calls).toEqual([
      ["/me/shop-status"],
      ["/me/shop-status", { method: "PATCH", body: JSON.stringify({ expectedVersion: 3, clientsWaitingNight: false }) }],
      ["/me/shop-status", { method: "PATCH", body: JSON.stringify({ expectedVersion: 4, nightKnocks: false }) }],
    ]);
  });

  it("uses the configured daily limit and distance in the Clients waiting note", async () => {
    readSettings.mockResolvedValueOnce({ shopMoney: { demandAlertsPerDay: 7, demandRadiusMeters: 2500 } });
    panel({ status: status(defaults) });
    expect(await screen.findByText(
      "At most 7 pings a day, only for clients within 2.5 km. Turning this off means you won't know when clients are waiting.",
    )).toBeVisible();
  });

  it("keeps the saved night preference read-only while the main alerts are off", async () => {
    readSettings.mockRejectedValueOnce(new Error("offline"));
    request.mockResolvedValueOnce(defaults)
      .mockResolvedValueOnce({ ...defaults, version: 4, printerDemandPings: false })
      .mockResolvedValueOnce({ ...defaults, version: 5 });
    render(<ConnectedPanel />);
    const main = await screen.findByRole("switch", { name: "Tell me when clients are waiting" });
    expect(screen.queryByText(/At most/i)).not.toBeInTheDocument();
    await userEvent.click(main);
    expect(await screen.findByRole("status")).toHaveTextContent("Clients waiting alerts are off.");
    expect(screen.queryByRole("switch", { name: "Night pings" })).not.toBeInTheDocument();
    expect(within(screen.getByText("Night pings").closest("li")!).getByText("On")).toBeVisible();
    expect(screen.getByRole("switch", { name: "Night knocks" })).toBeChecked();
    await userEvent.click(main);
    expect(await screen.findByRole("status")).toHaveTextContent("Clients waiting alerts are on.");
    expect(screen.getByRole("switch", { name: "Night pings" })).toBeChecked();
    expect(readSettings).toHaveBeenCalledTimes(1);
  });

  it("rereads a conflict and shows both fresh values without replaying the write", async () => {
    request.mockResolvedValueOnce(defaults)
      .mockRejectedValueOnce(new ApiError(409, { error: "shop_profile_stale" }))
      .mockResolvedValueOnce({ ...defaults, version: 7, clientsWaitingNight: false });
    render(<ConnectedPanel />);
    await userEvent.click(await screen.findByRole("switch", { name: "Night knocks" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("changed on another screen");
    expect(screen.getByRole("switch", { name: "Night knocks" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Night pings" })).not.toBeChecked();
    expect(request).toHaveBeenCalledTimes(3);
    expect(request).toHaveBeenLastCalledWith("/me/shop-status");
  });

  it("keeps the saved value after failure and lets the owner retry", async () => {
    request.mockResolvedValueOnce({ ...defaults, nightKnocks: false })
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ ...defaults, version: 4 });
    render(<ConnectedPanel />);
    const knocks = await screen.findByRole("switch", { name: "Night knocks" });
    await userEvent.click(knocks);
    expect(await screen.findByRole("alert")).toHaveTextContent("That did not save. Try again.");
    expect(knocks).not.toBeChecked();
    await userEvent.click(knocks);
    expect(await screen.findByText("Night knocks are on.")).toBeVisible();
    expect(knocks).toBeChecked();
    expect(request.mock.calls[2]).toEqual(request.mock.calls[1]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["staff", "manager"] as const)("shows text instead of notification switches to %s", (role) => {
    const can = shopCapabilities(role);
    panel({
      status: status({ ...defaults, nightKnocks: false }),
      canEdit: can.editStatus,
      canEditHours: can.editHours,
      payoutLine: null,
    });
    for (const [label, value] of [["Night pings", "On"], ["Night knocks", "Off"]]) {
      const row = screen.getByText(label).closest("li")!;
      expect(within(row).getByText(value)).toBeVisible();
      expect(within(row).queryByRole("switch")).not.toBeInTheDocument();
    }
    expect(readSettings).not.toHaveBeenCalled();
  });

  it("keeps the previous panel when neither field is offered", () => {
    panel();
    expect(screen.queryByText("Notifications")).not.toBeInTheDocument();
    expect(screen.queryByText(/Night pings|Night knocks/)).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: /Ping me/ })).toBeVisible();
    expect(screen.getByText("During night jobs, at most 3 a night")).toBeVisible();
    expect(readSettings).not.toHaveBeenCalled();
  });

  it.each([
    ["clientsWaitingNight", "Night pings", "Night knocks"],
    ["nightKnocks", "Night knocks", "Night pings"],
  ])("offers %s alone even when off", async (field, label, missing) => {
    const onSave = panel({ status: status({ printerDemandPings: true, [field]: false }) });
    expect(screen.queryByText(missing)).not.toBeInTheDocument();
    expect(screen.queryByText(/During night jobs/)).not.toBeInTheDocument();
    if (field === "nightKnocks") expect(readSettings).not.toHaveBeenCalled();
    const toggle = screen.getByRole("switch", { name: label });
    expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    expect(onSave).toHaveBeenCalledWith({ [field]: true });
  });
});

describe("Shop card sign", () => {
  it("asks before the Owner closes an open shop", async () => {
    const onSave = vi.fn();
    render(
      <ShopCard name="Test Print Shop" status={status()} canEdit canEditHours busy={false} onSave={onSave} now={NOW} />,
    );
    expect(screen.getByText("Express on")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /^Open\. 8 AM – 6 PM\. Close the shop/ }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Close the shop" }));
    expect(onSave).toHaveBeenCalledWith({ temporarilyClosed: true });
  });

  it("is a plain sign for Staff", () => {
    render(
      <ShopCard name="Test Print Shop" status={status()} canEdit={false} canEditHours={false} busy={false} onSave={vi.fn()} now={NOW} />,
    );
    expect(screen.getByTestId("shop-sign")).toHaveTextContent("OPEN");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
