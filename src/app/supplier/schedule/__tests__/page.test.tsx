// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ jobs: vi.fn(), hours: vi.fn(), open: vi.fn() }));
vi.stubGlobal("React", React);
vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  listJobs: mocks.jobs,
  getMyShopHours: mocks.hours,
}));
vi.mock("@/app/supplier/_components/ticket/TicketDrawer", () => ({
  useTicketDrawer: () => ({ openTicket: mocks.open, closeTicket: vi.fn(), openId: null }),
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: vi.fn() }));
import Page from "../page";
const hours = {
  week: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    opensMinute: 480,
    closesMinute: 1020,
  })),
  closures: [{ startDay: "2026-10-24", endDay: "2026-10-24" }],
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-23T06:00:00Z"));
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  mocks.jobs.mockReset().mockResolvedValue([
    {
      id: "j1",
      title: "Ready-by job",
      state: "production",
      readyBy: "2026-10-24T01:00:00Z",
      promisedDate: "2026-10-25T01:00:00Z",
      deadline: "2026-10-26T01:00:00Z",
      quantity: 1,
    },
  ]);
  mocks.hours.mockReset().mockResolvedValue(hours);
  mocks.open.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it("sets the week side by side: today edged in ink, closed and free days said in words", async () => {
  render(<Page />);
  const today = await screen.findByTestId("schedule-day-2026-10-23");
  expect(today).toHaveAttribute("data-today", "true");
  expect(within(today).getByRole("heading", { name: "Today" })).toBeInTheDocument();
  expect(today).toHaveTextContent("Free");
  expect(today).toHaveTextContent("Room for new work");
  const saturday = screen.getByTestId("schedule-day-2026-10-24");
  expect(
    within(saturday).getByRole("heading", { name: /^Tomorrow/ }),
  ).toBeInTheDocument();
  expect(saturday).toHaveTextContent("Closed day, 1 job due");
  const ticket = within(saturday).getByRole("link", { name: /Ready-by job, ready by/ });
  expect(ticket).toHaveAttribute("href", "/supplier/jobs/j1");
  // Placed by ready-by (24 Oct), never by the later promise or deadline.
  expect(screen.getByTestId("schedule-day-2026-10-25")).not.toHaveTextContent(
    "Ready-by job",
  );
  // The week opens on Today: no day already gone, and seven days in all.
  expect(screen.queryByTestId("schedule-day-2026-10-22")).not.toBeInTheDocument();
  expect(screen.getByTestId("schedule-days").querySelectorAll("section")).toHaveLength(7);
  expect(screen.getByTestId("schedule-day-2026-10-29")).toBeInTheDocument();
});

it("moves a week at a time, and a day already gone never offers room", async () => {
  const user = userEvent.setup();
  render(<Page />);
  await screen.findByTestId("schedule-day-2026-10-23");
  await user.click(screen.getByRole("button", { name: "Previous week" }));
  const gone = await screen.findByTestId("schedule-day-2026-10-16");
  expect(gone).toHaveTextContent("Nothing was due");
  expect(gone).not.toHaveTextContent("Room for new work");
  await user.click(screen.getByRole("button", { name: "Today" }));
  expect(await screen.findByTestId("schedule-day-2026-10-23")).toHaveAttribute(
    "data-today",
    "true",
  );
});

it("opens a ticket in the drawer on a plain click, and keeps the link for a new tab", async () => {
  const user = userEvent.setup();
  render(<Page />);
  const ticket = await screen.findByRole("link", { name: /Ready-by job/ });
  await user.click(ticket);
  expect(mocks.open).toHaveBeenCalledWith(
    "j1",
    expect.objectContaining({ onChange: expect.any(Function) }),
  );
});

it("keeps the month board, its selected day and moving between months", async () => {
  const user = userEvent.setup();
  render(<Page />);
  await screen.findByTestId("schedule-days");
  await user.click(screen.getByRole("button", { name: "Month" }));
  const day = await screen.findByRole("button", {
    name: /Saturday, October 24, 2026: Closure date, 1 job due/,
  });
  await user.click(day);
  const selected = screen.getByTestId("schedule-day-2026-10-24");
  expect(within(selected).getByRole("link", { name: /Ready-by job/ })).toBeVisible();
  expect(selected).toHaveTextContent("Closed day, 1 job due");
  await user.click(screen.getByRole("button", { name: "Next month" }));
  expect(screen.getByText("November 2026")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Previous month" }));
  expect(screen.getByText("October 2026")).toBeInTheDocument();
});

it("does not turn failed initial hours into an open day", async () => {
  mocks.hours.mockRejectedValue(new Error("offline"));
  const user = userEvent.setup();
  render(<Page />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "Could not refresh your hours and closed days.",
  );
  expect(screen.getByTestId("schedule-day-2026-10-23")).toHaveTextContent(
    "Hours not known",
  );
  expect(screen.queryByText("Room for new work")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Month" }));
  expect(screen.getAllByText("Hours unavailable").length).toBeGreaterThan(0);
  expect(screen.queryByText("Nothing booked")).not.toBeInTheDocument();
});

it("shows a failed initial job read with a retry, never an empty schedule", async () => {
  mocks.jobs.mockRejectedValue(new Error("offline"));
  const user = userEvent.setup();
  render(<Page />);
  await screen.findByRole("button", { name: "Try again" });
  expect(screen.queryByText("Nothing on your schedule")).not.toBeInTheDocument();
  mocks.jobs.mockResolvedValue([]);
  await user.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Nothing on your schedule")).toBeInTheDocument();
});

it("keeps jobs with no recorded ready-by reachable without using actual finish time", async () => {
  mocks.jobs.mockResolvedValue([
    {
      id: "undated",
      title: "Undated job",
      state: "production",
      readyAt: "2026-10-23T00:00:00Z",
      quantity: 1,
    },
  ]);
  render(<Page />);
  const section = await screen.findByRole("region", { name: "Ready-by not recorded" });
  expect(within(section).getByRole("link", { name: /Undated job/ })).toHaveAttribute(
    "href",
    "/supplier/jobs/undated",
  );
  expect(section).toHaveTextContent("Ready-by not recorded");
});

it("never shows what a job pays, so a Manager reads it as the Owner does", async () => {
  mocks.jobs.mockResolvedValue([
    {
      id: "paid",
      title: "Calling cards",
      state: "production",
      readyBy: "2026-10-23T05:00:00Z",
      supplierSubtotalMinor: 90_000,
      quantity: 1,
    },
  ]);
  render(<Page />);
  const today = await screen.findByTestId("schedule-day-2026-10-23");
  expect(within(today).getByRole("link", { name: /Calling cards/ })).toBeInTheDocument();
  expect(document.body).not.toHaveTextContent("₱");
});
