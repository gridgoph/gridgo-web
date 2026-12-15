// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ApiError, apiRequest } from "@/lib/api/client";
import type { InvalidatePing, ShopRole } from "@/lib/api/types";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { contextTitleForPath, shopStaffAllowsPath } from "@/lib/nav";
import { SHOP_STATUS_CHANGED } from "@/lib/shop-status";
import ClientsWaitingPage from "../page";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  apiRequest: vi.fn(),
}));
const listeners = new Set<(ping: InvalidatePing) => void>();
const live = {
  live: true,
  subscribe(listener: (ping: InvalidatePing) => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
vi.mock("@/lib/live/LiveProvider", () => ({ useLiveOptional: () => live }));
vi.stubGlobal("React", React);
// Base UI dispatches a pointer click on the hidden radio input in browsers.
vi.stubGlobal("PointerEvent", MouseEvent);

const request = vi.mocked(apiRequest);
const waiting = {
  closed: true,
  count: 54,
  clients: [
    {
      productType: "documents",
      paper: "a4",
      quantity: 12,
      colour: "bw",
      distanceMeters: 400,
      needed: "now",
      name: "Hidden name",
      file: "private.pdf",
    },
    {
      productType: "plans",
      paper: "a1",
      quantity: 1,
      colour: "blue",
      planType: "blue_ink",
      distanceMeters: 1200,
      needed: "now",
    },
  ],
};
const status = { version: 7, openOptions: { minutes: [60, 180], midnight: true } };
function page(role: ShopRole = "owner") {
  return (
    <ShopAccessProvider shop={{ id: "shop", role, name: "Shop", status: "active" }}>
      <ClientsWaitingPage />
    </ShopAccessProvider>
  );
}
const open = () => screen.findByRole("button", { name: "Open now and take jobs" });

beforeEach(() => {
  router.replace.mockReset();
  request.mockReset().mockImplementation(async (path, init) => {
    if (path === "/me/clients-waiting") return waiting;
    if (path === "/me/shop-status")
      return init?.method === "PATCH"
        ? { ...status, version: 8, isOpenNow: true }
        : status;
    throw new Error("Unexpected path");
  });
});
afterEach(cleanup);

it("shows the live total, anonymous print facts, rounded distances and Now in API order", async () => {
  render(page());
  expect(screen.getByRole("status")).toHaveTextContent("Loading clients waiting");
  await open();
  expect(request).toHaveBeenCalledWith("/me/clients-waiting");
  expect(screen.getByText("54")).toBeVisible();
  const rows = screen.getAllByRole("listitem");
  expect(rows[0]).toHaveTextContent("12 pages · B&W · A4");
  expect(rows[0]).toHaveTextContent("400 m");
  expect(rows[1]).toHaveTextContent("1 sheet · A1 Blue ink");
  expect(rows[1]).toHaveTextContent("1.2 km");
  expect(screen.getAllByText("Now")).toHaveLength(2);
  expect(document.body).not.toHaveTextContent(/Hidden name|private.pdf/);
  expect(screen.getByRole("radio", { name: "1 hour" })).toBeChecked();
  await userEvent.click(screen.getByRole("button", { name: "Not today" }));
  expect(router.replace).toHaveBeenCalledWith("/supplier/jobs");
  expect(request).toHaveBeenCalledTimes(2);
});

it.each([
  ["1 hour", 60],
  ["3 hours", 180],
  ["Rest of day", "midnight"],
] as const)(
  "opens for %s with only the current version and duration",
  async (name, openFor) => {
    render(page());
    const button = await open();
    const changed = vi.fn();
    window.addEventListener(SHOP_STATUS_CHANGED, changed, { once: true });
    await userEvent.click(screen.getByRole("radio", { name }));
    await userEvent.click(button);
    expect(request).toHaveBeenLastCalledWith("/me/shop-status", {
      method: "PATCH",
      body: JSON.stringify({ expectedVersion: 7, openFor }),
    });
    expect(changed).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledWith("/supplier/jobs");
  },
);

it("uses only advertised choices, rereads a stale version and locks actions while saving", async () => {
  const restricted = { version: 8, openOptions: { minutes: [180], midnight: false } };
  render(page());
  const button = await open();
  request
    .mockRejectedValueOnce(new ApiError(409, { error: "shop_profile_stale" }))
    .mockResolvedValueOnce(restricted);
  await userEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("changed on another screen");
  expect(screen.getAllByRole("radio")).toHaveLength(1);
  expect(screen.getByRole("radio", { name: "3 hours" })).toBeChecked();
  expect(router.replace).not.toHaveBeenCalled();
  let finish!: () => void;
  request.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ ...restricted, isOpenNow: true });
      }),
  );
  await userEvent.click(button);
  expect(button).toBeDisabled();
  expect(screen.getByRole("button", { name: "Not today" })).toBeDisabled();
  expect(request).toHaveBeenLastCalledWith("/me/shop-status", {
    method: "PATCH",
    body: JSON.stringify({ expectedVersion: 8, openFor: 180 }),
  });
  await act(async () => finish());
});

it.each(["staff", "manager"] as const)(
  "lets %s read but never open a shop",
  async (role) => {
    expect(shopStaffAllowsPath("/supplier/clients-waiting", role === "manager")).toBe(
      true,
    );
    expect(contextTitleForPath("/supplier/clients-waiting")).toBe("Clients waiting");
    render(page(role));
    expect(await screen.findByText("Only the owner can open the shop")).toBeVisible();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  },
);

it.each([403, 404, 405])(
  "leaves without showing the list or actions on %i",
  async (code) => {
    request.mockRejectedValueOnce(new ApiError(code, {}));
    render(page());
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/supplier/jobs"));
    expect(screen.queryByRole("list")).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  },
);

it("recovers from a failed read and hides actions if the status API is older", async () => {
  request
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(waiting)
    .mockResolvedValueOnce({ version: 2 });
  render(page());
  await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("list")).toBeVisible();
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByText("Open now and take jobs")).toBeNull();
});

it("refreshes on live updates and focus, hiding opening choices when open or empty", async () => {
  render(page());
  await open();
  request.mockResolvedValueOnce({
    ...waiting,
    closed: false,
    count: 1,
    clients: waiting.clients.slice(0, 1),
  });
  act(() => listeners.forEach((listener) => listener({ resource: "notifications" })));
  expect(await screen.findByText("client near you wants to print")).toBeVisible();
  expect(screen.queryByRole("radio")).toBeNull();
  request.mockResolvedValueOnce({ closed: true, count: 0, clients: [] });
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  expect(await screen.findByText("These clients found a shop")).toBeVisible();
  expect(screen.queryByRole("list")).toBeNull();
  await userEvent.click(screen.getByRole("button", { name: "Back to Jobs" }));
  expect(router.replace).toHaveBeenCalledWith("/supplier/jobs");
});

it("drops a previous shop's rows and ignores its late refusal after switching shops", async () => {
  const view = render(page());
  await open();
  let rejectOld!: () => void;
  request.mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectOld = () => reject(new ApiError(403, {}));
      }),
  );
  act(() => {
    window.dispatchEvent(new Event("focus"));
  });
  request.mockResolvedValueOnce({ closed: false, count: 0, clients: [] });
  view.rerender(
    <ShopAccessProvider
      shop={{ id: "next", name: "Another shop", role: "staff", status: "active" }}
    >
      <ClientsWaitingPage />
    </ShopAccessProvider>,
  );
  expect(screen.queryByRole("list")).toBeNull();
  await act(async () => rejectOld());
  expect(await screen.findByText("These clients found a shop")).toBeVisible();
  expect(router.replace).not.toHaveBeenCalled();
});

it("clears the list and leaves on a disabled switch after a successful read", async () => {
  render(page());
  await open();
  request.mockRejectedValueOnce(new ApiError(404, { error: "not_found" }));
  act(() => listeners.forEach((listener) => listener({ resource: "settings" })));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/supplier/jobs"));
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.queryByRole("radio")).toBeNull();
});
