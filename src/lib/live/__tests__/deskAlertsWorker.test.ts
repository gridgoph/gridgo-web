import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { expect, it, vi } from "vitest";

import {
  DESKTOP_ALERT_CLICK_MESSAGE,
  DESKTOP_ALERT_SHOW_MESSAGE,
  DESKTOP_ALERTS_WORKER_URL,
} from "../desktopAlerts";

const source = readFileSync(
  path.resolve(__dirname, "../../../../public", DESKTOP_ALERTS_WORKER_URL.slice(1)),
  "utf8",
);

type FakeClient = {
  url: string;
  focused: boolean;
  visibilityState: "visible" | "hidden";
  focus: ReturnType<typeof vi.fn>;
  postMessage: ReturnType<typeof vi.fn>;
};

function client(
  url: string,
  state: Partial<Pick<FakeClient, "focused" | "visibilityState">> = {},
): FakeClient {
  const next: FakeClient = {
    url: `https://portal.test${url}`,
    focused: state.focused ?? false,
    visibilityState: state.visibilityState ?? "hidden",
    focus: vi.fn(),
    postMessage: vi.fn(),
  };
  next.focus.mockImplementation(async () => next);
  return next;
}

function loadWorker(windows: FakeClient[]) {
  const handlers = new Map<string, (event: unknown) => void>();
  const showNotification = vi.fn(async () => undefined);
  const openWindow = vi.fn(async () => null);
  const self = {
    location: { origin: "https://portal.test" },
    registration: { showNotification },
    clients: {
      matchAll: vi.fn(async () => windows),
      openWindow,
      claim: vi.fn(async () => undefined),
    },
    skipWaiting: vi.fn(),
    addEventListener: (type: string, handler: (event: unknown) => void) => {
      handlers.set(type, handler);
    },
  };
  vm.runInNewContext(source, { self, URL, URLSearchParams });
  async function dispatch(type: string, event: Record<string, unknown>) {
    let pending: Promise<unknown> = Promise.resolve();
    handlers.get(type)?.({
      ...event,
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise;
      },
    });
    await pending;
  }
  return { dispatch, showNotification, openWindow, handlers };
}

const alert = {
  tag: "gridgo-desk:n1",
  title: "Payment submitted",
  body: "Confirm the transfer",
  href: "/ops/orders/ord_1",
  notificationId: "n1",
  tree: "/ops/",
};

it("raises the alert silently with the row's deep link while no portal window has focus", async () => {
  const worker = loadWorker([client("/ops/orders")]);
  await worker.dispatch("message", { data: { type: DESKTOP_ALERT_SHOW_MESSAGE, alert } });
  expect(worker.showNotification).toHaveBeenCalledWith("Payment submitted", {
    body: "Confirm the transfer",
    tag: "gridgo-desk:n1",
    icon: "/icon.png",
    silent: true,
    data: { href: "/ops/orders/ord_1", notificationId: "n1", tree: "/ops/" },
  });
});

it("drops the alert when another portal tab has focus (its toast carries the slip)", async () => {
  const worker = loadWorker([
    client("/ops/orders"),
    client("/ops/dispatch", { focused: true, visibilityState: "visible" }),
  ]);
  await worker.dispatch("message", { data: { type: DESKTOP_ALERT_SHOW_MESSAGE, alert } });
  expect(worker.showNotification).not.toHaveBeenCalled();
  await worker.dispatch("message", {
    data: { type: DESKTOP_ALERT_SHOW_MESSAGE, alert: { ...alert, force: true } },
  });
  expect(worker.showNotification).toHaveBeenCalledTimes(1);
});

it("ignores unrelated messages and strips foreign destinations", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("message", { data: { type: "other", alert } });
  await worker.dispatch("message", { data: null });
  expect(worker.showNotification).not.toHaveBeenCalled();
  await worker.dispatch("message", {
    data: {
      type: DESKTOP_ALERT_SHOW_MESSAGE,
      alert: { ...alert, href: "https://evil.test", tree: "//evil.test" },
    },
  });
  expect(worker.showNotification).toHaveBeenCalledWith(
    "Payment submitted",
    expect.objectContaining({
      data: { href: null, notificationId: "n1", tree: "/" },
    }),
  );
});

it("focuses a tab in the alert's workspace and hands it the row", async () => {
  const supplierTab = client("/supplier/jobs");
  const opsTab = client("/ops/orders");
  const worker = loadWorker([supplierTab, opsTab]);
  const close = vi.fn();
  await worker.dispatch("notificationclick", {
    notification: {
      close,
      data: { href: "/ops/orders/ord_1", notificationId: "n1", tree: "/ops/" },
    },
  });
  expect(close).toHaveBeenCalled();
  expect(supplierTab.focus).not.toHaveBeenCalled();
  expect(opsTab.focus).toHaveBeenCalled();
  expect(opsTab.postMessage).toHaveBeenCalledWith({
    type: DESKTOP_ALERT_CLICK_MESSAGE,
    notificationId: "n1",
    href: "/ops/orders/ord_1",
  });
  expect(worker.openWindow).not.toHaveBeenCalled();
});

it("opens the destination fresh when every portal tab is gone", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("notificationclick", {
    notification: {
      close: vi.fn(),
      data: { href: "/supplier/jobs/ord_1", notificationId: "n1", tree: "/supplier/" },
    },
  });
  expect(worker.openWindow).toHaveBeenCalledWith("/supplier/jobs/ord_1");
});

it("opens the workspace for a burst alert with no single row", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("notificationclick", {
    notification: {
      close: vi.fn(),
      data: { href: null, notificationId: null, tree: "/admin/" },
    },
  });
  expect(worker.openWindow).toHaveBeenCalledWith("/admin/");
});

/* ----------------------------------------------------------------------------
   Web Push for the installed supplier app
   ------------------------------------------------------------------------- */

function pushData(value: unknown) {
  return {
    json: () => (typeof value === "string" ? JSON.parse(value) : value),
    text: () => (typeof value === "string" ? value : JSON.stringify(value)),
  };
}

it("never handles fetch, so no API response is ever cached by the worker", () => {
  const worker = loadWorker([]);
  expect(worker.handlers.has("fetch")).toBe(false);
  expect(worker.handlers.has("push")).toBe(true);
});

it("shows a pushed slip under the Desk's tag and opens it through the notice page", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("push", {
    data: pushData({
      title: "New job offer",
      body: "Flyers A5, 500 pcs",
      data: {
        notificationId: "n7",
        type: "shop_job_offered",
        orderId: "ord_9",
        at: "2026-10-15T00:00:00Z",
      },
      url: "/supplier",
    }),
  });
  expect(worker.showNotification).toHaveBeenCalledWith("New job offer", {
    body: "Flyers A5, 500 pcs",
    tag: "gridgo-desk:n7",
    icon: "/pwa/icon-192.png",
    badge: "/pwa/badge-96.png",
    data: {
      href: "/supplier/notice?id=n7&type=shop_job_offered&orderId=ord_9",
      notificationId: "n7",
      tree: "/supplier/",
    },
  });
});

it("replaces grouped pushes by tag but keeps each click tied to the latest slip", async () => {
  const worker = loadWorker([]);
  for (const notificationId of ["n1", "n2"]) {
    await worker.dispatch("push", {
      data: pushData({
        title: "Clients waiting",
        tag: "gridgo-desk:topic",
        data: { notificationId, type: "printer_demand", demandVersion: "3" },
      }),
    });
    expect(worker.showNotification).toHaveBeenLastCalledWith(
      "Clients waiting",
      expect.objectContaining({
        tag: "gridgo-desk:topic",
        data: {
          notificationId,
          href: `/supplier/notice?id=${notificationId}&type=printer_demand&demandVersion=3`,
          tree: "/supplier/",
        },
      }),
    );
  }
});

it("uses a Knock group tag and keeps legacy demand on its own notification ID", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("push", {
    data: pushData({
      tag: "gridgo-desk:knocks",
      data: { notificationId: "k", type: "express_knock" },
    }),
  });
  expect(worker.showNotification).toHaveBeenLastCalledWith(
    "GRIDGO",
    expect.objectContaining({
      tag: "gridgo-desk:knocks",
      data: expect.objectContaining({ href: "/supplier/notice?id=k&type=express_knock" }),
    }),
  );
  await worker.dispatch("push", {
    data: pushData({
      tag: "",
      data: { notificationId: "old", type: "printer_demand", demandVersion: "2" },
    }),
  });
  expect(worker.showNotification).toHaveBeenLastCalledWith(
    "GRIDGO",
    expect.objectContaining({
      tag: "gridgo-desk:old",
      data: expect.objectContaining({ href: "/supplier/notice?id=old&type=printer_demand" }),
    }),
  );
});

it("shows every push, even with a focused window, because the browser requires it", async () => {
  const worker = loadWorker([
    client("/supplier/jobs", { focused: true, visibilityState: "visible" }),
  ]);
  await worker.dispatch("push", {
    data: pushData({ title: "Payout released", body: "" }),
  });
  expect(worker.showNotification).toHaveBeenCalledTimes(1);
});

it("falls back to the payload's own path, never a foreign one, and to plain text", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("push", {
    data: pushData({ title: "Update", body: "Hi", url: "/supplier/payouts" }),
  });
  expect(worker.showNotification).toHaveBeenLastCalledWith(
    "Update",
    expect.objectContaining({
      tag: "gridgo-push",
      data: { href: "/supplier/payouts", notificationId: null, tree: "/supplier/" },
    }),
  );
  await worker.dispatch("push", {
    data: pushData({ title: "Odd", url: "https://evil.test" }),
  });
  expect(worker.showNotification).toHaveBeenLastCalledWith(
    "Odd",
    expect.objectContaining({ data: expect.objectContaining({ href: "/supplier/" }) }),
  );
  await worker.dispatch("push", {
    data: {
      json: () => {
        throw new Error("not json");
      },
      text: () => "Plain words",
    },
  });
  expect(worker.showNotification).toHaveBeenLastCalledWith(
    "GRIDGO",
    expect.objectContaining({ body: "Plain words" }),
  );
  await worker.dispatch("push", { data: null });
  expect(worker.showNotification).toHaveBeenLastCalledWith(
    "GRIDGO",
    expect.objectContaining({ body: "", tag: "gridgo-push" }),
  );
});

it("opens a pushed slip in a fresh window when the app is closed", async () => {
  const worker = loadWorker([]);
  await worker.dispatch("notificationclick", {
    notification: {
      close: vi.fn(),
      data: { href: "/supplier/notice?id=n7", notificationId: "n7", tree: "/supplier/" },
    },
  });
  expect(worker.openWindow).toHaveBeenCalledWith("/supplier/notice?id=n7");
});
