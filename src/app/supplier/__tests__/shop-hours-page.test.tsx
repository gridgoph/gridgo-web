// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShopHours, WeeklyWindow } from "@/lib/api/types";

vi.stubGlobal("React", React);
// Base UI's switch dispatches a PointerEvent on click. jsdom does not implement it.
class FakePointerEvent extends MouseEvent {
  pointerType = "mouse";
}
vi.stubGlobal("PointerEvent", FakePointerEvent);
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
const api = vi.hoisted(() => ({
  getMyShopHours: vi.fn(),
  updateMyShopHours: vi.fn(),
  getSettings: vi.fn(),
}));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  ...api,
}));
const { ApiError } = await import("@/lib/api/client");
const { SHOP_STATUS_CHANGED } = await import("@/lib/shop-status");
const { default: SupplierShopHoursPage } = await import("@/app/supplier/shop-hours/page");

const MON_SAT: WeeklyWindow[] = [1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  opensMinute: 480,
  closesMinute: 1080,
}));

function hours(patch: Partial<ShopHours> = {}): ShopHours {
  return {
    version: 1,
    week: MON_SAT,
    closures: [],
    temporarilyClosed: false,
    isOpenNow: true,
    calendarAvailable: true,
    nextOpeningAt: "2026-10-16T02:00:00.000Z",
    todayExtension: null,
    dispatchWaits: false,
    ...patch,
  };
}

const EXTENDED = { day: "2026-10-16", opensMinute: 1080, closesMinute: 1200 };

beforeEach(() => {
  // Friday 16 Oct 2026, 10:00 AM in Manila. Only the clock is faked; timers run.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-16T10:00:00+08:00"));
  api.getSettings.mockResolvedValue({
    operatingHours: {
      timeZone: "Asia/Manila",
      schedule: {
        utcOffsetMinutes: 480,
        week: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1020 })),
        closures: [],
      },
      artworkReviewMinutes: 60,
      priorityDispatchCutoffMinute: 960,
    },
  });
});

/** Flips "Stay open later today" on and accepts the past-GRIDGO-hours question. */
async function switchOnLater() {
  fireEvent.click(await screen.findByRole("switch", { name: "Stay open later today" }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: /^Stay open until / }));
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("supplier Shop hours", () => {
  it("says the shop is open, until when, in Philippine time", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    render(<SupplierShopHoursPage />);
    expect(await screen.findByRole("heading", { name: "Open now" })).toBeInTheDocument();
    expect(screen.getByText("Until 6:00 PM today.")).toBeInTheDocument();
    expect(screen.getByText("Times are Philippine time.")).toBeInTheDocument();
    expect(screen.getByText("Closes 6:00 PM")).toBeInTheDocument();
    // The week, Monday first, one row a day; Sunday reads Closed.
    const week = screen.getByRole("table", { name: "Weekly hours" });
    const rows = within(week).getAllByRole("row");
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent("Mon8:00 AM to 6:00 PM");
    expect(rows[4]).toHaveTextContent("FriToday8:00 AM to 6:00 PM");
    expect(rows[6]).toHaveTextContent("SunClosed");
  });

  it("closes the shop for now only after saying what changes", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    api.updateMyShopHours.mockResolvedValue(hours({ version: 2, temporarilyClosed: true, isOpenNow: false }));
    render(<SupplierShopHoursPage />);
    fireEvent.click(await screen.findByRole("switch", { name: "Closed for now" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Close your shop for now?")).toBeInTheDocument();
    expect(within(dialog).getByText(/GRIDGO sends you no new jobs until you reopen/)).toBeInTheDocument();
    expect(api.updateMyShopHours).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close for now" }));
    await waitFor(() =>
      expect(api.updateMyShopHours).toHaveBeenCalledWith(1, { temporarilyClosed: true }),
    );
    expect(
      await screen.findByText("No reopening date is set. You reopen when you switch this off."),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Closed for now" })).toBeInTheDocument();
    expect(screen.getByText("No new jobs")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Stay open later today" })).toHaveAttribute("aria-disabled", "true");
    expect(
      screen.getByText("Reopen your shop first. A temporarily closed shop cannot extend its hours."),
    ).toBeInTheDocument();
  });

  it("saves two hours past the usual close when the switch goes on, asking first when that is past GRIDGO's hours", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    const saved = hours({ version: 2, todayExtension: EXTENDED, dispatchWaits: true });
    api.updateMyShopHours.mockResolvedValue(saved);
    render(<SupplierShopHoursPage />);
    const later = await screen.findByRole("switch", { name: "Stay open later today" });
    expect(later).not.toBeChecked();
    fireEvent.click(later);
    // GRIDGO closes at 5:00 PM here, so the shop is told before anything saves.
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Stay open until 8:00 PM today?")).toBeInTheDocument();
    expect(within(dialog).getByText(/past GRIDGO's own hours today/)).toBeInTheDocument();
    expect(api.updateMyShopHours).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Stay open until 8:00 PM" }));
    await waitFor(() =>
      expect(api.updateMyShopHours).toHaveBeenCalledWith(1, { extension: { closesMinute: 1200 } }),
    );
    expect(await screen.findByText("Until 8:00 PM today")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Stay open later today" })).toBeChecked();
    expect(screen.getByTestId("dispatch-notice")).toBeInTheDocument();
    cleanup();
    // After a reload the switch reads what GRIDGO holds: still on, still 8:00 PM.
    api.getMyShopHours.mockResolvedValue(saved);
    render(<SupplierShopHoursPage />);
    expect(await screen.findByRole("switch", { name: "Stay open later today" })).toBeChecked();
    expect(screen.getByText("Until 8:00 PM today")).toBeInTheDocument();
  });

  it("saves straight away when the time is inside GRIDGO's hours", async () => {
    api.getSettings.mockResolvedValue({
      operatingHours: {
        timeZone: "Asia/Manila",
        schedule: {
          utcOffsetMinutes: 480,
          week: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1320 })),
          closures: [],
        },
        artworkReviewMinutes: 60,
        priorityDispatchCutoffMinute: 960,
      },
    });
    api.getMyShopHours.mockResolvedValue(hours());
    api.updateMyShopHours.mockResolvedValue(hours({ version: 2, todayExtension: EXTENDED }));
    render(<SupplierShopHoursPage />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalled());
    await act(async () => undefined);
    fireEvent.click(await screen.findByRole("switch", { name: "Stay open later today" }));
    await waitFor(() =>
      expect(api.updateMyShopHours).toHaveBeenCalledWith(1, { extension: { closesMinute: 1200 } }),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(await screen.findByText("Until 8:00 PM today")).toBeInTheDocument();
  });

  it("stays off and saves nothing when the shop says Not now", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    render(<SupplierShopHoursPage />);
    fireEvent.click(await screen.findByRole("switch", { name: "Stay open later today" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Not now" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(api.updateMyShopHours).not.toHaveBeenCalled();
    expect(screen.getByRole("switch", { name: "Stay open later today" })).not.toBeChecked();
  });

  it("stays off with GRIDGO's reason when the save is refused", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    api.updateMyShopHours.mockRejectedValue(new ApiError(500, { error: "server_error" }));
    render(<SupplierShopHoursPage />);
    await switchOnLater();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Stay open later today" })).not.toBeChecked();
  });

  it("sends today's extension again with a new week", async () => {
    api.getMyShopHours.mockResolvedValue(hours({ todayExtension: EXTENDED }));
    api.updateMyShopHours.mockResolvedValue(hours({ version: 2, todayExtension: EXTENDED }));
    render(<SupplierShopHoursPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Change weekly hours" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sunday" }));
    fireEvent.click(screen.getByRole("button", { name: "Save weekly hours" }));
    await waitFor(() => expect(api.updateMyShopHours).toHaveBeenCalled());
    expect(api.updateMyShopHours).toHaveBeenCalledWith(1, {
      schedule: {
        utcOffsetMinutes: 480,
        week: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensMinute: 480, closesMinute: 1080 })),
        closures: [],
        weekdayOverrides: [],
      },
      extension: { closesMinute: 1200 },
    });
  });

  it("keeps one set of hours as before, with every day on the usual hours", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    render(<SupplierShopHoursPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Change weekly hours" }));
    const saturday = await screen.findByRole("switch", { name: "Saturday, different hours" });
    expect(saturday).not.toBeChecked();
    expect(screen.getAllByRole("switch", { name: /, different hours$/ })).toHaveLength(6);
    expect(screen.queryByText(/not available yet/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Saturday opens")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save weekly hours" })).not.toBeInTheDocument();
    // Switched on at the usual times is no change yet.
    fireEvent.click(saturday);
    expect(await screen.findByLabelText("Saturday opens")).toBeInTheDocument();
    expect(screen.getByLabelText("Saturday closes")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save weekly hours" })).not.toBeInTheDocument();
  });

  it("reads a short Saturday and puts it back on the usual hours", async () => {
    const SAT = { weekday: 6, opensMinute: 420, closesMinute: 900 };
    api.getMyShopHours.mockResolvedValue(hours({ overrides: [SAT] }));
    api.updateMyShopHours.mockResolvedValue(hours({ version: 2 }));
    render(<SupplierShopHoursPage />);
    expect(await screen.findByTestId("week-row-6")).toHaveTextContent("7:00 AM to 3:00 PM");
    fireEvent.click(screen.getByRole("button", { name: "Change weekly hours" }));
    const saturday = await screen.findByRole("switch", { name: "Saturday, different hours" });
    expect(saturday).toBeChecked();
    expect(screen.getByText("7:00 AM–3:00 PM")).toBeInTheDocument();
    fireEvent.click(saturday);
    fireEvent.click(screen.getByRole("button", { name: "Save weekly hours" }));
    await waitFor(() => expect(api.updateMyShopHours).toHaveBeenCalled());
    expect(api.updateMyShopHours).toHaveBeenCalledWith(1, {
      schedule: { utcOffsetMinutes: 480, week: MON_SAT, closures: [], weekdayOverrides: [] },
    });
  });

  it("shows the API's refusal in plain words beside the day that changed", async () => {
    const SAT = { weekday: 6, opensMinute: 420, closesMinute: 900 };
    api.getMyShopHours.mockResolvedValue(hours({ overrides: [SAT] }));
    api.updateMyShopHours.mockRejectedValue(new ApiError(400, { error: "invalid_shop_hours" }));
    render(<SupplierShopHoursPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Change weekly hours" }));
    fireEvent.click(await screen.findByRole("switch", { name: "Saturday, different hours" }));
    fireEvent.click(screen.getByRole("button", { name: "Save weekly hours" }));
    const alert = await screen.findByText(/Each day needs a closing time later than its opening time/);
    const row = screen.getByRole("switch", { name: "Saturday, different hours" }).closest("div.border-t");
    expect(row).toContainElement(alert);
  });

  it("asks before a save that has to end today's extension", async () => {
    api.getMyShopHours.mockResolvedValue(hours({ todayExtension: EXTENDED }));
    render(<SupplierShopHoursPage />);
    // Friday off: today stops being an open day, so the extension cannot stay.
    fireEvent.click(await screen.findByRole("button", { name: "Change weekly hours" }));
    fireEvent.click(await screen.findByRole("button", { name: "Friday, today" }));
    fireEvent.click(screen.getByRole("button", { name: "Save weekly hours" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Save and end today's extension to 8:00 PM?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep the extension" }));
    expect(await screen.findByText("Nothing was saved. Today's extension is unchanged.")).toBeInTheDocument();
    expect(api.updateMyShopHours).not.toHaveBeenCalled();
  });

  it("refuses an overlapping closure before sending it", async () => {
    api.getMyShopHours.mockResolvedValue(
      hours({ closures: [{ startDay: "2026-12-24", endDay: "2026-12-26" }] }),
    );
    render(<SupplierShopHoursPage />);
    expect(await screen.findByText("3 of 90 closed days used.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add closed days" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("First closed day"), { target: { value: "2026-12-26" } });
    fireEvent.change(within(dialog).getByLabelText("Last closed day"), { target: { value: "2026-12-27" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Add closed days" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/overlaps your closure/);
    expect(api.updateMyShopHours).not.toHaveBeenCalled();
  });

  it("reloads and says so when the hours changed somewhere else", async () => {
    api.getMyShopHours.mockResolvedValueOnce(hours()).mockResolvedValueOnce(hours({ version: 3 }));
    api.updateMyShopHours.mockRejectedValue(new ApiError(409, { error: "supplier_profile_stale" }));
    render(<SupplierShopHoursPage />);
    await switchOnLater();
    expect(
      await screen.findByText(/Your shop's details changed somewhere else while this page was open/),
    ).toBeInTheDocument();
    await waitFor(() => expect(api.getMyShopHours).toHaveBeenCalledTimes(2));
  });
  it("tells the rail's shop box to refresh after every saved change", async () => {
    api.getMyShopHours.mockResolvedValue(hours());
    api.updateMyShopHours.mockResolvedValue(
      hours({ version: 2, todayExtension: { day: "2026-10-16", opensMinute: 1080, closesMinute: 1110 } }),
    );
    const heard = vi.fn();
    window.addEventListener(SHOP_STATUS_CHANGED, heard);
    try {
      render(<SupplierShopHoursPage />);
      await switchOnLater();
      await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    } finally {
      window.removeEventListener(SHOP_STATUS_CHANGED, heard);
    }
  });

  it("asks before ending a saved extension from its switch", async () => {
    api.getMyShopHours.mockResolvedValue(hours({ todayExtension: EXTENDED }));
    api.updateMyShopHours.mockResolvedValue(hours({ version: 2 }));
    render(<SupplierShopHoursPage />);
    const later = await screen.findByRole("switch", { name: "Stay open later today" });
    expect(later).toBeChecked();
    expect(screen.getByText("Until 8:00 PM today")).toBeInTheDocument();
    expect(screen.getByText("Closes 8:00 PM")).toBeInTheDocument();
    fireEvent.click(later);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("End today's extension to 8:00 PM?")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "End extension" }));
    await waitFor(() => expect(api.updateMyShopHours).toHaveBeenCalledWith(1, { extension: null }));
  });

  it("changes a closed day from its row", async () => {
    api.getMyShopHours.mockResolvedValue(
      hours({ closures: [{ startDay: "2026-12-25", endDay: "2026-12-25" }] }),
    );
    api.updateMyShopHours.mockResolvedValue(
      hours({ version: 2, closures: [{ startDay: "2026-12-25", endDay: "2026-12-26" }] }),
    );
    render(<SupplierShopHoursPage />);
    fireEvent.click(await screen.findByRole("button", { name: /^Change closed days/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Change closed days")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Last closed day"), { target: { value: "2026-12-26" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save closed days" }));
    await waitFor(() =>
      expect(api.updateMyShopHours).toHaveBeenCalledWith(1, {
        schedule: {
          utcOffsetMinutes: 480,
          week: MON_SAT,
          closures: [{ startDay: "2026-12-25", endDay: "2026-12-26" }],
          weekdayOverrides: [],
        },
      }),
    );
    expect(await screen.findByText("Closed days changed.")).toBeInTheDocument();
  });
});
