import { afterEach, expect, it, vi } from "vitest";
import {
  getBigOrder,
  getBigOrderRequest,
  replyBigOrderRequest,
  listBigOrderLimits,
  listBigOrders,
  listHeldPayments,
  updateBigOrder,
  updateBigOrderLimit,
} from "../client";
import type { Notification } from "../types";
import { notificationHref } from "@/lib/live/notificationHref";
import { navForRole } from "@/lib/nav";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("sends scoped queries, encoded ids, explicit clearing and versioned actions", async () => {
  const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
    async () => new Response("{}"),
  );
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("window", { location: { pathname: "/ops/big-orders" } });
  await listBigOrderLimits();
  await updateBigOrderLimit(
    {
      serviceId: "ap/a",
      version: 7,
      name: "Example",
      active: true,
      status: "open",
      bigOrderLimit: null,
    },
    null,
    "Remove",
  );
  await listBigOrders({
    status: "open",
    assignedTo: "me",
    serviceId: "ap/a",
    q: "Q & A",
    after: "x|y",
    includeReviewData: true,
  });
  await getBigOrder("o/1");
  await updateBigOrder("o/1", 2, { action: "assign", assigneeId: null });
  await updateBigOrder("o/1", 3, { action: "notes", shopNotes: null, note: "Called" });
  await updateBigOrder("o/1", 4, { action: "status", status: "closed", reason: "Done" });
  await listHeldPayments({
    status: "disputed",
    limit: 25,
    offset: 25,
    includeReviewData: false,
  });
  await listHeldPayments({ limit: 25, offset: 0, includeReviewData: true });
  const calls = fetch.mock.calls;
  const url = (n: number) => new URL(calls[n][0], "https://portal.invalid");
  expect(
    calls.every(
      ([, opts]) => new Headers(opts.headers).get("X-GRIDGO-Role") === "ops_admin",
    ),
  ).toBe(true);
  expect(url(0).pathname).toMatch(/\/ops\/big-order-limits$/);
  expect(url(1).pathname).toMatch(/\/ops\/big-order-limits\/ap%2Fa$/);
  expect(calls[1][1].method).toBe("PATCH");
  expect(Object.fromEntries(url(2).searchParams)).toEqual({
    status: "open",
    assignedTo: "me",
    serviceId: "ap/a",
    q: "Q & A",
    after: "x|y",
    limit: "25",
    includeReviewData: "1",
  });
  expect(url(3).pathname).toMatch(/\/ops\/big-orders\/o%2F1$/);
  for (const [i, name] of ["assign", "notes", "status"].entries()) {
    expect(url(i + 4).pathname).toBe(url(3).pathname + "/" + name);
    expect(calls[i + 4][1].method).toBe("POST");
  }
  expect(
    calls
      .filter(([, init]) => init.body)
      .map(([, init]) => JSON.parse(String(init.body))),
  ).toEqual([
    { expectedVersion: 7, bigOrderLimit: null, reason: "Remove" },
    { expectedVersion: 2, assigneeId: null },
    { expectedVersion: 3, note: "Called", shopNotes: null },
    { expectedVersion: 4, status: "closed", reason: "Done" },
  ]);
  expect(url(7).pathname).toMatch(/\/ops\/held-payments$/);
  expect(Object.fromEntries(url(7).searchParams)).toEqual({
    status: "disputed",
    limit: "25",
    offset: "25",
  });
  expect(Object.fromEntries(url(8).searchParams)).toEqual({
    limit: "25",
    offset: "0",
    includeReviewData: "1",
  });
});

it.each([
  ["admin", "super_admin"],
  ["ops", "ops_admin"],
] as const)(
  "keeps %s notices in their tree and hides unsupported desks",
  (tree, role) => {
    const href = (type: string) =>
      notificationHref(role, { type, orderId: "id/1" } as Notification);
    expect(href("ops_big_order_queued")).toBe(`/${tree}/big-orders/id%2F1`);
    expect(href("big_order_limit_updated")).toBe(
      tree === "admin" ? "/admin/catalogue/big-order-limits" : "/ops/big-orders/limits",
    );
    const hidden = navForRole(role, {
      orderDesks: { bigOrders: false, heldPayments: false },
    });
    expect(hidden.some((i) => ["big-orders", "held-payments"].includes(i.icon))).toBe(
      false,
    );
  },
);

it.each(["ops", "admin"])(
  "uses the %s role for versioned, idempotent request replies",
  async (tree) => {
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response("{}"),
    );
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", { location: { pathname: "/" + tree + "/big-orders" } });
    await getBigOrderRequest("r/a");
    await replyBigOrderRequest("r/a", 5, { action: "message", text: "Ready?" }, "key");
    const [[read], [post, init]] = fetch.mock.calls;
    expect(read).toMatch(/\/ops\/order-flow\/requests\/r%2Fa$/);
    expect(post).toBe(read + "/reply");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("Idempotency-Key")).toBe("key");
    expect(new Headers(init.headers).get("X-GRIDGO-Role")).toBe(
      tree === "ops" ? "ops_admin" : "super_admin",
    );
    expect(JSON.parse(String(init.body))).toEqual({
      expectedVersion: 5,
      action: "message",
      text: "Ready?",
    });
  },
);

it.each([
  ["admin", "super_admin"],
  ["ops", "ops_admin"],
] as const)(
  "routes intake alerts to a request and shared updates to the %s queue",
  (tree, role) => {
    const href = (type: string, orderId?: string | null, orderFlowRequestId?: string) =>
      notificationHref(role, { type, orderId, orderFlowRequestId } as Notification);
    const queue = `/${tree}/big-orders`;
    expect(href("ops_big_order_queued", null, "req/1")).toBe(queue + "/req%2F1");
    expect(href("ops_big_order_queued", "order/2", "req/1")).toBe(queue + "/order%2F2");
    expect(href("ops_big_order_queued")).toBe(queue);
    expect(href("order_flow_update", null, "shop/1")).toBe(queue);
    expect(href("order_flow_update")).toBe(queue);
  },
);
