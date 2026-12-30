// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { navForRole } from "@/lib/nav";
import { onForbidden } from "@/lib/api/client";
import type { ShopSummary } from "@/lib/api/types";
import { DesignPreview } from "@/lib/auth/design-preview";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { ShopSetupBanner, ShopSetupCheck, useNoWorkWaiting } from "../ShopSetupBanner";
import { useSetupReturn } from "../useSetupReturn";

vi.stubGlobal("React", React);
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
let refresh: () => Promise<void>;
vi.mock("@/lib/live/useLiveReload", () => ({
  useLiveReload: (_resources: string[], reload: typeof refresh) => {
    refresh = reload;
  },
}));
const request = vi.fn();
const owner: ShopSummary = { id: "one", name: "A", role: "owner", status: "active" };
function wrapper({
  children,
  shop = owner,
  enabled = true,
}: {
  children: React.ReactNode;
  shop?: ShopSummary;
  enabled?: boolean;
}) {
  return (
    <DesignPreview.Provider value={enabled ? "supplier" : null}>
      <ShopAccessProvider shop={shop}>{children}</ShopAccessProvider>
    </DesignPreview.Provider>
  );
}
function page(shop = owner, enabled = true) {
  return wrapper({
    shop,
    enabled,
    children: (
      <ShopSetupCheck enabled>
        <ShopSetupBanner>Quiet</ShopSetupBanner>
      </ShopSetupCheck>
    ),
  });
}
function expectPhotoStep() {
  const editor = navForRole("supplier", { designPreview: true }).find(
    (item) => item.id === "supplier-shop-photos" && item.ready,
  );
  if (editor) {
    expect(screen.getByRole("link")).toHaveAttribute("href", "/supplier/shop-photos?setup=photo");
  } else {
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText(/Photo uploads aren’t available here yet/)).toBeVisible();
  }
}
function reply(index: number, patch = {}) {
  const keys = ["hours", "prices", "payoutQr", "photo"];
  const steps = keys.map((key, i) => ({
    key,
    done: i < index || (index === 1 && i === 2),
  }));
  return Response.json({
    setup: {
      shopId: "one",
      steps,
      current: keys[index] ?? null,
      currentNumber: index + 1,
      total: 4,
      completed: steps.filter((x) => x.done).length,
      complete: index === 4,
      show: index !== 4,
      jobWaiting: false,
      snoozedUntil: null,
      ...patch,
    },
  });
}
beforeEach(() => {
  history.replaceState({}, "", "/supplier/dashboard");
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  request.mockReset();
  replace.mockClear();
});

it("keeps ordinary, manager, staff, PIN and pending shops on the regular card", () => {
  render(page(owner, false));
  render(page({ ...owner, role: "staff" }));
  render(page({ ...owner, role: "manager" }));
  render(page({ ...owner, status: "pending" }));
  render(page({ ...owner, worker: { pinStaffId: "pin", role: "staff", name: "Staff" } }));
  expect(request).not.toHaveBeenCalled();
});
it("follows the server's missing step on foreground, including nonconsecutive ticks and completion", async () => {
  request
    .mockResolvedValueOnce(reply(0))
    .mockResolvedValueOnce(reply(1))
    .mockResolvedValueOnce(reply(2))
    .mockResolvedValueOnce(reply(3))
    .mockResolvedValueOnce(reply(4));
  render(page());
  const paths = [
    "shop-hours?setup=hours",
    "paper-prices?setup=prices",
    "payout-account?setup=payoutQr",
    "shop-photos?setup=photo",
  ];
  for (const [index, path] of paths.entries()) {
    expect(await screen.findByText(`${index + 1} of 4 · shop setup`)).toBeVisible();
    if (index === 3) expectPhotoStep();
    else expect(screen.getByRole("link")).toHaveAttribute("href", "/supplier/" + path);
    if (index === 1) expect(screen.getByRole("list")).toHaveAccessibleName("2 of 4 done");
    fireEvent(document, new Event("visibilitychange"));
  }
  expect(await screen.findByText("Quiet")).toBeVisible();
  for (const [url, init] of request.mock.calls) {
    expect(url).toMatch(/\/me\/shop-setup$/);
    expect(init.headers).toMatchObject({
      "X-GRIDGO-Shop-Id": "one",
      "X-GRIDGO-Role": "supplier",
    });
    expect(init.cache).toBe("no-store");
  }
});
it("fills the bars through the selected position and ticks only completed steps", async () => {
  request.mockResolvedValueOnce(reply(1));
  render(page());
  await screen.findByText("Set your prices");
  function expectProgress(position: number) {
    const header = screen.getByText(`${position} of 4 · shop setup`);
    const bars = header.querySelectorAll('[aria-hidden="true"] > span');
    expect(bars).toHaveLength(4);
    bars.forEach((bar, index) => {
      expect(bar).toHaveClass(index < position ? "bg-action-yellow" : "bg-border");
    });
    expect(screen.getByRole("list")).toHaveAccessibleName("2 of 4 done");
    const items = screen.getAllByRole("listitem");
    expect(items.map((item) => item.textContent)).toEqual([
      "Done Opening hours",
      "Your prices",
      "Done Payout QR",
      "Shop photo",
    ]);
    expect(items[position - 1]).toHaveAttribute("aria-current", "step");
  }
  expectProgress(2);
  fireEvent.click(screen.getByText("Next: shop photo"));
  expectProgress(4);
  fireEvent.click(screen.getByText("Back to prices"));
  expectProgress(2);
  expect(request).toHaveBeenCalledOnce();
});

it("rechecks once for incoming work when updates arrive during snooze", async () => {
  const write = Promise.withResolvers<Response>();
  const followUp = Promise.withResolvers<Response>();
  const snoozed = {
    show: false,
    snoozedUntil: new Date(Date.now() + 60000).toISOString(),
  };
  request
    .mockResolvedValueOnce(reply(1))
    .mockReturnValueOnce(write.promise)
    .mockReturnValueOnce(followUp.promise);
  render(page());
  fireEvent.click(await screen.findByText("Remind me later"));
  await act(async () => {
    await refresh();
    await refresh();
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][1].signal.aborted).toBe(false);
  await act(async () => write.resolve(reply(1, snoozed)));
  expect(screen.queryByText("Quiet")).toBeNull();
  expect(screen.getByText("Checking requests…")).toBeVisible();
  expect(
    request.mock.calls.map(([url, init]) => [
      new URL(url, location.href).pathname.split("/me/")[1],
      init.method ?? "GET",
      init.headers["X-GRIDGO-Shop-Id"],
    ]),
  ).toEqual([
    ["shop-setup", "GET", "one"],
    ["shop-setup/snooze", "POST", "one"],
    ["shop-setup", "GET", "one"],
  ]);
  await act(async () => followUp.resolve(reply(1, { ...snoozed, jobWaiting: true })));
  expect(screen.getByText("A request needs your reply")).toBeVisible();
  expect(screen.queryByText("Quiet")).toBeNull();
  expect(request).toHaveBeenCalledTimes(3);
});

it("keeps a snooze failure visible if the queued read still shows setup", async () => {
  const write = Promise.withResolvers<Response>();
  request
    .mockResolvedValueOnce(reply(0))
    .mockReturnValueOnce(write.promise)
    .mockResolvedValueOnce(reply(0));
  render(page());
  fireEvent.click(await screen.findByText("Remind me later"));
  fireEvent(window, new Event("online"));
  await act(async () => write.resolve(Response.json({}, { status: 503 })));
  expect(screen.getByRole("alert")).toHaveTextContent("Could not save your reminder");
  expect(screen.getByText("Remind me later")).toBeEnabled();
  expect(request).toHaveBeenCalledTimes(3);
});

it("does not replay a queued read after a hidden preview response", async () => {
  const write = Promise.withResolvers<Response>();
  request.mockResolvedValueOnce(reply(0)).mockReturnValueOnce(write.promise);
  render(page());
  fireEvent.click(await screen.findByText("Remind me later"));
  await act(async () => refresh());
  await act(async () =>
    write.resolve(Response.json({ error: "not_found" }, { status: 404 })),
  );
  expect(screen.getByText("Quiet")).toBeVisible();
  expect(request).toHaveBeenCalledTimes(2);
});

it("discards a queued refresh when the active owner loses preview during snooze", async () => {
  const write = Promise.withResolvers<Response>();
  request.mockResolvedValueOnce(reply(0)).mockReturnValueOnce(write.promise);
  const view = render(page());
  fireEvent.click(await screen.findByText("Remind me later"));
  await act(async () => refresh());
  view.rerender(page(owner, false));
  expect(request.mock.calls[1][1].signal.aborted).toBe(true);
  await act(async () => write.resolve(reply(0, { jobWaiting: true })));
  expect(screen.getByText("Quiet")).toBeVisible();
  expect(request).toHaveBeenCalledTimes(2);
});

it("snoozes on the server and wakes up at its deadline", async () => {
  vi.useFakeTimers();
  request
    .mockResolvedValueOnce(reply(0))
    .mockResolvedValueOnce(
      reply(0, { show: false, snoozedUntil: new Date(Date.now() + 5000).toISOString() }),
    )
    .mockResolvedValueOnce(reply(0));
  render(page());
  await act(() => vi.advanceTimersByTimeAsync(0));
  fireEvent.click(screen.getByText("Remind me later"));
  await act(() => vi.advanceTimersByTimeAsync(0));
  await act(() => vi.advanceTimersByTimeAsync(4900));
  expect(screen.getByText("Quiet")).toBeVisible();
  expect(request.mock.calls[1][0]).toMatch(/\/me\/shop-setup\/snooze$/);
  expect(request.mock.calls[1][1]).toMatchObject({ method: "POST", body: "{}" });
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByText("Remind me later")).toBeVisible();
});
it("surfaces a waiting request ahead of setup and drops stale progress on withdrawal", async () => {
  const listener = vi.fn();
  const stop = onForbidden(listener);
  try {
    request
      .mockResolvedValueOnce(reply(1))
      .mockResolvedValueOnce(reply(1, { jobWaiting: true }))
      .mockResolvedValueOnce(reply(3))
      .mockResolvedValueOnce(Response.json({ error: "not_found" }, { status: 404 }));
    render(page());
    await screen.findByText("Remind me later");
    fireEvent(document, new Event("visibilitychange"));
    await screen.findByText("A request needs your reply");
    expect(screen.queryByText("Quiet")).toBeNull();
    fireEvent(document, new Event("visibilitychange"));
    await screen.findByText("Remind me later");
    fireEvent(document, new Event("visibilitychange"));
    await screen.findByText("Quiet");
    expect(listener).toHaveBeenCalledOnce();
  } finally {
    stop();
  }
});
it("returns only from a matching guided save by the current preview owner", () => {
  const { result, unmount } = renderHook(() => useSetupReturn("hours"), { wrapper });
  result.current();
  expect(replace).not.toHaveBeenCalled();
  history.replaceState({}, "", "/supplier/shop-hours?setup=hours");
  result.current();
  expect(replace).toHaveBeenCalledWith("/supplier/dashboard");
  unmount();
  result.current();
  expect(replace).toHaveBeenCalledOnce();
});

it.each([false, true])(
  "can skip prices without ticking them, even when payout is done (%s)",
  async (paid) => {
    const steps = ["hours", "prices", "payoutQr", "photo"].map((key, index) => ({
      key,
      done: !index || (paid && index === 2),
    }));
    request.mockResolvedValueOnce(reply(1, { steps, completed: paid ? 2 : 1 }));
    render(page());
    const next = paid ? "Next: shop photo" : "Next: payout QR";
    fireEvent.click(await screen.findByText(next));
    if (paid) expectPhotoStep();
    else expect(screen.getByRole("link")).toHaveAttribute("href", "/supplier/payout-account?setup=payoutQr");
    expect(screen.getByText("Your prices").closest("li")).not.toHaveAttribute(
      "aria-current",
    );
    expect(screen.getByRole("list")).toHaveAccessibleName(
      paid ? "2 of 4 done" : "1 of 4 done",
    );
    expect(screen.queryByText("Done Your prices")).toBeNull();
    fireEvent.click(screen.getByText("Back to prices"));
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      "/supplier/paper-prices?setup=prices",
    );
    expect(request).toHaveBeenCalledOnce();
  },
);

function ConsentCheck() {
  return useNoWorkWaiting() ? <p>Consent ready</p> : null;
}

it.each(["one", "legacy", "neither"])(
  "checks incoming work independently of a storefront for a home owner (%s)",
  async (flow) => {
    let waiting = false;
    let offline = false;
    request.mockImplementation(async (url: string) => {
      if (url.endsWith("/me/shop-setup"))
        return Response.json({ error: "shop_not_found" }, { status: 404 });
      if (url.endsWith("/settings"))
        return Response.json({
          settings: {
            oneOrderFlow: { enabled: flow === "one" },
            newOrderFlow: { enabled: flow === "legacy" },
            knock: { enabled: true },
          },
        });
      if (url.endsWith("/jobs")) return Response.json({ jobs: [] });
      if (url.includes("/me/knocks")) return Response.json({ knocks: [], count: 0 });
      if (
        !url.endsWith(
          flow === "one"
            ? "/supplier/one-order-flow/requests"
            : "/supplier/order-flow/requests",
        )
      )
        throw Error("Unexpected read");
      if (offline && flow === "legacy")
        return Response.json({ error: "not_found" }, { status: 404 });
      if (offline) throw Error("offline");
      return Response.json({
        requests:
          flow === "one"
            ? [
                {
                  actionBy: waiting ? "supplier" : "client",
                  status: "discussing",
                  acceptStartsAt: new Date(0).toISOString(),
                },
              ]
            : waiting
              ? [{ id: "waiting" }]
              : [],
      });
    });
    render(
      wrapper({
        children: (
          <ShopSetupCheck enabled>
            <ShopSetupBanner>Quiet</ShopSetupBanner>
            <ConsentCheck />
          </ShopSetupCheck>
        ),
      }),
    );
    expect(await screen.findByText("Consent ready")).toBeVisible();
    expect(screen.queryByText("Remind me later")).toBeNull();
    expect(request.mock.calls.filter(([url]) => url.endsWith("/requests"))).toHaveLength(
      flow === "neither" ? 0 : 1,
    );
    for (const [, init] of request.mock.calls) {
      expect(init.headers).toMatchObject({
        "X-GRIDGO-Shop-Id": "one",
        "X-GRIDGO-Role": "supplier",
      });
      expect(init.cache).toBe("no-store");
    }
    if (flow === "neither") return;
    waiting = true;
    fireEvent(window, new Event("online"));
    if (flow === "legacy") {
      await screen.findByText("You have an open request");
      expect(screen.getByText(/shop app to check its status/)).toBeVisible();
      expect(screen.queryByText(/reply/i)).toBeNull();
    } else {
      await screen.findByText("A request needs your reply");
    }
    expect(screen.queryByText("Consent ready")).toBeNull();
    offline = true;
    fireEvent.click(screen.getByText("Check again"));
    await screen.findByText("Could not check requests");
    expect(screen.queryByText("Consent ready")).toBeNull();
    expect(screen.queryByText("Quiet")).toBeNull();
  },
);
