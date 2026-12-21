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
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/client";
import type { HeldPayment, PlatformSettings } from "@/lib/api/types";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import { BigOrderLimits } from "../BigOrderLimits";
import { BigOrderReview } from "../BigOrderReview";
import { BigOrders } from "../BigOrders";
import { requestClosure } from "../requestSettings";
import { HeldPayments } from "../HeldPayments";
import { OrderSwitches } from "../OrderSwitches";
import { releaseText } from "../PaymentStatus";
import { useOrderDesks } from "../useOrderDesks";

const api = vi.hoisted(() => ({
  getSettings: vi.fn(),
  updateSettings: vi.fn(),
  listBigOrderLimits: vi.fn(),
  updateBigOrderLimit: vi.fn(),
  listHeldPayments: vi.fn(),
  getBigOrder: vi.fn(),
  getBigOrderRequest: vi.fn(),
  replyBigOrderRequest: vi.fn(),
  listShopHours: vi.fn(),
  listBigOrders: vi.fn(),
  updateBigOrder: vi.fn(),
  listUsers: vi.fn(async () => []),
}));
vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
// Base UI checks the scroll viewport for active animations. jsdom omits this API.
Element.prototype.getAnimations = () => [];
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  ...api,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: vi.fn() }));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => (
    <a {...props}>{children}</a>
  ),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const at = "2026-12-08T12:30:00Z";
const service = {
  serviceId: "cards",
  name: "Business cards",
  active: true,
  status: "open",
  version: 5,
  bigOrderLimit: { quantity: 1000, unit: "pcs" },
};
const row = {
  orderId: "order-1",
  invoiceNumber: "GG-01",
  order: { reviewData: true },
  client: { name: "Client A" },
  supplier: { shopName: "Shop A" },
  bigOrder: {
    status: "pending_review",
    version: 8,
    flaggedAt: at,
    assignedAdmin: null,
    shopNotes: null,
    notes: [],
    history: [],
    triggers: [
      {
        serviceId: "cards",
        serviceName: "Business cards",
        orderedQuantity: 1000,
        limitQuantity: 1000,
        limitUnit: "pcs",
      },
    ],
  },
};
const payment = {
  status: "held",
  releaseDueAt: null,
  releasedAt: null,
  releasedBy: null,
} as const;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

it.each(["bigOrders", "fixedPriceExpress", "heldPayments"])(
  "confirms just %s with its original version and an audit reason",
  async (key) => {
    const saved = vi.fn();
    const settings: PlatformSettings = {
      version: 9,
      issueWindowHours: 24,
      serviceFeeRateBps: 1000,
      deliveryFeeBands: [],
      [key]: { enabled: false },
    };
    api.updateSettings.mockResolvedValue({ ...settings, version: 10 });
    const props = { disabled: false, onSaved: saved, onConflict: vi.fn() };
    const view = render(<OrderSwitches settings={{} as PlatformSettings} {...props} />);
    expect(screen.queryByRole("switch")).toBeNull();
    view.rerender(<OrderSwitches settings={settings} {...props} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(api.updateSettings).not.toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Confirm change" })).toBeDisabled();
    type("Reason for the audit log", "  Apps ready  ");
    click("Confirm change");
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(api.updateSettings).toHaveBeenCalledWith({
      expectedVersion: 9,
      reason: "Apps ready",
      [key]: { enabled: true },
    });
  },
);

it("reloads on switch conflicts and never acknowledges a failed save", async () => {
  const onConflict = vi.fn(),
    onSaved = vi.fn();
  api.updateSettings.mockRejectedValue(
    new ApiError(409, { error: "settings_version_conflict" }),
  );
  render(
    <OrderSwitches
      settings={{ version: 2, heldPayments: { enabled: true } } as PlatformSettings}
      disabled={false}
      onSaved={onSaved}
      onConflict={onConflict}
    />,
  );
  fireEvent.click(screen.getByRole("switch"));
  await screen.findByLabelText("Reason for the audit log");
  type("Reason for the audit log", "Pause");
  click("Confirm change");
  await waitFor(() => expect(onConflict).toHaveBeenCalledOnce());
  expect(onSaved).not.toHaveBeenCalled();
});

it("keeps old governed payments visible on rollback and skips unsupported reads", async () => {
  api.getSettings.mockResolvedValueOnce({}).mockResolvedValueOnce({
    heldPayments: { enabled: false },
    bigOrders: { enabled: false },
  });
  api.listHeldPayments.mockResolvedValue({ items: [], total: 0 });
  const old = renderHook(() => useOrderDesks("ops_admin"));
  await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
  expect(old.result.current).toEqual({ heldPayments: false, bigOrders: false });
  expect(api.listHeldPayments).not.toHaveBeenCalled();
  old.unmount();
  const hook = renderHook(() => useOrderDesks("super_admin"));
  await waitFor(() => expect(hook.result.current.heldPayments).toBe(true));
  expect(hook.result.current.bigOrders).toBe(false);
});

it.each([false, true])(
  "validates per-product limits while disabled, clear=%s",
  async (clear) => {
    api.listBigOrderLimits.mockResolvedValue({ enabled: false, limits: [service] });
    api.updateBigOrderLimit.mockResolvedValue({ limit: service });
    render(<BigOrderLimits tree="admin" />);
    fireEvent.click(
      (await screen.findAllByLabelText("Edit limit for Business cards"))[0],
    );
    await screen.findByLabelText("Quantity");
    type("Reason for the audit log", "Revised");
    for (const invalid of ["0", "1000001", "1.5", ""]) {
      type("Quantity", invalid);
      expect(screen.getByRole("button", { name: "Save limit" })).toBeDisabled();
    }
    type("Quantity", "1250");
    type("Unit", "  ");
    expect(screen.getByRole("button", { name: "Save limit" })).toBeDisabled();
    type("Unit", "pcs");
    if (clear) click("Clear limit");
    click(clear ? "Confirm removal" : "Save limit");
    await waitFor(() =>
      expect(api.updateBigOrderLimit).toHaveBeenCalledWith(
        service,
        clear ? null : { quantity: 1250, unit: "pcs" },
        "Revised",
      ),
    );
  },
);

it("uses the checkout snapshot and server cursor and restarts search on page one", async () => {
  api.listBigOrderLimits.mockResolvedValue({ enabled: true, limits: [] });
  api.listBigOrders.mockResolvedValue({
    items: [row],
    counts: { open: 1, total: 1, pending_review: 1 },
    nextCursor: "cursor",
  });
  render(<BigOrders tree="ops" />);
  expect((await screen.findAllByText("1,000 pcs · limit 1,000"))[0]).toBeInTheDocument();
  expect(screen.getAllByText("GG-01")[0].closest("a")).toHaveAttribute(
    "href",
    "/ops/big-orders/order-1",
  );
  click("Next");
  await waitFor(() =>
    expect(api.listBigOrders).toHaveBeenLastCalledWith(
      expect.objectContaining({ after: "cursor", status: "open" }),
    ),
  );
  type("Order, client or shop", "cards");
  click("Search");
  await waitFor(() =>
    expect(api.listBigOrders).toHaveBeenLastCalledWith(
      expect.objectContaining({ after: undefined, q: "cards" }),
    ),
  );
});

it("saves assignment and staff notes with versions, and keeps test operations out of the directory", async () => {
  api.getBigOrder.mockResolvedValue({ bigOrder: row });
  api.updateBigOrder.mockResolvedValue({ bigOrder: row });
  render(
    <TestOperationsProvider value>
      <BigOrderReview id="order-1" tree="ops" />
    </TestOperationsProvider>,
  );
  await screen.findByText("GG-01");
  expect(api.listUsers).not.toHaveBeenCalled();
  click("Save assignment");
  await screen.findByText("Review saved.");
  expect(api.updateBigOrder).toHaveBeenCalledWith("order-1", 8, {
    action: "assign",
    assigneeId: undefined,
  });
  type("Shop coordination", "Confirmed");
  type("Add internal note", "Checked stock");
  click("Save notes");
  await waitFor(() =>
    expect(api.updateBigOrder).toHaveBeenLastCalledWith("order-1", 8, {
      action: "notes",
      shopNotes: "Confirmed",
      note: "Checked stock",
    }),
  );
});

it("requires a reason to close, then shows history without further status actions", async () => {
  const user = userEvent.setup();
  const closed = {
    ...row,
    bigOrder: {
      ...row.bigOrder,
      status: "closed",
      history: [{ from: "in_review", to: "closed", reason: "Verified", at }],
    },
  };
  api.getBigOrder
    .mockResolvedValueOnce({ bigOrder: row })
    .mockResolvedValue({ bigOrder: closed });
  api.updateBigOrder.mockResolvedValue({ bigOrder: closed });
  render(<BigOrderReview id="order-1" tree="admin" />);
  await user.click(await screen.findByLabelText("New status"));
  await user.click(await screen.findByRole("option", { name: "Closed" }));
  expect(screen.getByRole("button", { name: "Close review permanently" })).toBeDisabled();
  type("Reason (required)", "Verified");
  click("Close review permanently");
  expect(await screen.findByText(/In review → Closed · Verified/)).toBeVisible();
  expect(api.updateBigOrder).toHaveBeenCalledWith("order-1", 8, {
    action: "status",
    status: "closed",
    reason: "Verified",
  });
  expect(screen.queryByLabelText("New status")).toBeNull();
});

it("never infers a release or refund from an expired date", () => {
  const due = { ...payment, releaseDueAt: "2001-01-01T00:00:00Z" };
  expect(releaseText(payment)).toMatch(/handover/);
  expect(releaseText(due)).toMatch(/^Due/);
  expect(releaseText({ ...due, status: "disputed" })).toMatch(/paused/);
  for (const status of ["refund_pending", "refunded"] as HeldPayment["status"][])
    expect(releaseText({ ...due, status })).toBe("No release recorded");
  expect(
    releaseText({ ...due, status: "released", releasedBy: "client", releasedAt: at }),
  ).toMatch(/Client confirmed/);
  expect(
    releaseText({ ...due, status: "released", releasedBy: "timer", releasedAt: at }),
  ).toMatch(/Window expired/);
});

it("uses API payment, refund and dispute facts, scoped destinations and offset paging", async () => {
  api.listHeldPayments.mockResolvedValue({
    items: [
      {
        ...payment,
        status: "disputed",
        orderId: "A",
        supplierId: "shop/1",
        createdAt: at,
        confirmedInstallmentsMinor: 1251,
        disputes: [{ id: "D", status: "open", createdAt: at }],
        refunds: [
          {
            id: "R",
            kind: "cancellation",
            status: "approved",
            approvedMinor: 1234,
            updatedAt: at,
          },
        ],
      },
    ],
    total: 26,
  });
  render(<HeldPayments tree="admin" />);
  await screen.findAllByText("₱12.51");
  expect(screen.getAllByText(/Approved ₱12.34/)[0]).toBeInTheDocument();
  expect(screen.getAllByText("Check shop transfers")[0]).toHaveAttribute(
    "href",
    "/admin/shop-money?view=transfers&shop=shop%2F1",
  );
  expect(screen.getAllByText(/Review problem/)[0].closest("a")).toHaveAttribute(
    "href",
    "/admin/orders/A#problem",
  );
  expect(screen.getAllByText(/Approved, not yet sent/)[0].closest("a")).toHaveAttribute(
    "href",
    "/admin/refunds/R",
  );
  click("Next");
  await waitFor(() =>
    expect(api.listHeldPayments).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 25, includeReviewData: false }),
    ),
  );
});

it("labels simulated outcomes and omits real money workflows for test operations", async () => {
  api.listHeldPayments.mockResolvedValue({
    items: [
      {
        ...payment,
        status: "refunded",
        simulated: true,
        orderId: "T",
        createdAt: at,
        confirmedInstallmentsMinor: 100,
        refunds: [],
        disputes: [],
      },
    ],
    total: 1,
  });
  render(
    <TestOperationsProvider value>
      <HeldPayments tree="ops" />
    </TestOperationsProvider>,
  );
  await screen.findAllByText("Simulated");
  expect(api.listHeldPayments).toHaveBeenCalledWith(
    expect.objectContaining({ includeReviewData: true }),
  );
  expect(screen.queryByText("Check daily transfers")).toBeNull();
  expect(screen.queryByText("Show test orders")).toBeNull();
});
it("hides unsupported lists", async () => {
  const missing = new ApiError(404, { error: "not_found" });
  api.listHeldPayments.mockRejectedValue(missing);
  api.listBigOrders.mockRejectedValue(missing);
  render(
    <>
      <BigOrders tree="admin" />
      <HeldPayments tree="admin" />
    </>,
  );
  await waitFor(() =>
    expect(screen.getAllByText("Currently unavailable")).toHaveLength(2),
  );
  expect(screen.queryByRole("table")).toBeNull();
});

it("keeps the original version on a stale review, reloads and requires a fresh decision", async () => {
  api.getBigOrder.mockResolvedValueOnce({ bigOrder: row }).mockResolvedValue({
    bigOrder: {
      ...row,
      bigOrder: {
        ...row.bigOrder,
        status: "in_review",
        version: 9,
        shopNotes: "New information",
      },
    },
  });
  api.updateBigOrder.mockRejectedValueOnce(
    new ApiError(409, { error: "big_order_version_conflict" }),
  );
  render(<BigOrderReview tree="ops" id="order-1" />);
  await screen.findByLabelText("Add internal note");
  type("Add internal note", "Old draft");
  click("Save notes");
  await screen.findByText("Show latest");
  expect(screen.getByText(/Your notes are kept\./)).toBeVisible();
  expect(screen.getByLabelText("Add internal note")).toHaveValue("Old draft");
  expect(screen.getByRole("button", { name: "Save notes" })).toBeDisabled();
  click("Show latest");
  // The other person's Shop coordination arrives; the typed note stays.
  expect(screen.getByLabelText("Shop coordination")).toHaveValue("New information");
  expect(screen.getByLabelText("Add internal note")).toHaveValue("Old draft");
  expect(api.updateBigOrder).toHaveBeenCalledOnce();
  api.updateBigOrder.mockResolvedValue({ bigOrder: row });
  click("Save notes");
  await waitFor(() =>
    expect(api.updateBigOrder).toHaveBeenLastCalledWith("order-1", 9, {
      action: "notes",
      note: "Old draft",
      shopNotes: undefined,
    }),
  );
});

it("gives way on Shop coordination only when someone else rewrote it", async () => {
  const latest = {
    ...row,
    bigOrder: { ...row.bigOrder, version: 9, shopNotes: "Their text" },
  };
  api.getBigOrder.mockResolvedValueOnce({ bigOrder: row }).mockResolvedValue({
    bigOrder: latest,
  });
  api.updateBigOrder.mockRejectedValueOnce(
    new ApiError(409, { error: "big_order_version_conflict" }),
  );
  render(<BigOrderReview tree="ops" id="order-1" />);
  await screen.findByLabelText("Shop coordination");
  type("Shop coordination", "My text");
  type("Add internal note", "My note");
  click("Save notes");
  await screen.findByText("Show latest");
  expect(screen.getByText(/someone else's text, which replaces yours/)).toBeVisible();
  click("Show latest");
  expect(screen.getByLabelText("Shop coordination")).toHaveValue("Their text");
  expect(screen.getByLabelText("Add internal note")).toHaveValue("My note");
});

it("restores offset zero on a status filter, and never calls a no-cash outcome a transfer", async () => {
  const user = userEvent.setup();
  api.listHeldPayments.mockResolvedValue({
    items: [
      {
        ...payment,
        status: "refunded",
        orderId: "Z",
        createdAt: at,
        confirmedInstallmentsMinor: 0,
        disputes: [],
        refunds: [
          {
            id: "RC",
            kind: "complaint",
            status: "paid",
            approvedMinor: 0,
            paidAt: null,
            updatedAt: at,
          },
        ],
      },
    ],
    total: 42,
  });
  render(<HeldPayments tree="ops" />);
  await screen.findAllByText("Complaint · Completed");
  expect(screen.queryByText(/Paid to the client/)).toBeNull();
  click("Next");
  await screen.findAllByText("Complaint · Completed");
  await user.click(screen.getByLabelText("Payment status"));
  await user.click(await screen.findByRole("option", { name: "Disputed" }));
  await waitFor(() =>
    expect(api.listHeldPayments).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 0, status: "disputed" }),
    ),
  );
});

it("lets test operations read the product limits without edit controls", async () => {
  api.listBigOrderLimits.mockResolvedValue({ enabled: true, limits: [service] });
  render(
    <TestOperationsProvider value>
      <BigOrderLimits tree="ops" />
    </TestOperationsProvider>,
  );
  await screen.findAllByText("Business cards");
  expect(screen.queryByText("Edit limit")).toBeNull();
  expect(screen.queryByText("New order rules")).toBeNull();
});

const switches = {
  newOrderFlow: { enabled: true },
  bigOrders: { enabled: true },
  hubPickupEnabled: true,
};
const intake = {
  ...row,
  orderId: null,
  order: null,
  invoiceNumber: null,
  supplier: null,
  orderState: "discussing",
  requestId: "req/1",
  requestVersion: 3,
  bigOrder: { ...row.bigOrder, assignedAdmin: { id: "staff", name: "Staff A" } },
};
const request = {
  date: "2099-11-03",
  need: "For the event",
  selection: null,
  destinations: [{ addressId: "addr", label: "Work" }],
  job: {
    quantity: 1000,
    specs: { box: "matte" },
    service: {
      name: "Business cards",
      quantityUnit: "pcs",
      express: null,
      controls: [
        {
          key: "box",
          label: "Print options",
          options: [{ id: "matte", label: "Matte finish" }],
        },
      ],
    },
    files: [
      {
        file: {
          fileId: "f1",
          originalFilename: "front.pdf",
          downloadUrl: "https://files.invalid/front",
        },
      },
    ],
    links: [{ url: "https://www.canva.com/design/example", formatCode: "canva_link" }],
  },
};
const deal = {
  id: intake.requestId,
  version: 3,
  status: "discussing",
  fileChecked: true,
  expiresAt: "2099-11-01T00:00:00Z",
  events: [
    {
      id: "msg",
      kind: "message",
      mine: false,
      counterMinor: 200000,
      date: request.date,
      sentAt: at,
    },
  ],
};
function mockIntake() {
  api.getSettings.mockResolvedValue(switches);
  api.getBigOrder.mockResolvedValue({ bigOrder: intake });
  api.getBigOrderRequest.mockResolvedValue({ request, deal });
  api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);
  api.replyBigOrderRequest.mockResolvedValue({ deal });
  api.listBigOrderLimits.mockResolvedValue({ enabled: true, limits: [service] });
  api.listBigOrders.mockResolvedValue({
    items: [intake, row],
    counts: { total: 2, open: 2, pending_review: 1 },
  });
}

it.each([
  {},
  { ...switches, newOrderFlow: { enabled: false } },
  { ...switches, bigOrders: { enabled: false } },
])(
  "keeps placed orders and hides requests without both switches %j",
  async (settings) => {
    mockIntake();
    api.getSettings.mockResolvedValue(settings);
    render(<BigOrders tree="admin" />);
    expect((await screen.findAllByText("GG-01"))[0]).toBeVisible();
    expect(screen.queryByText("Request · req/1")).toBeNull();
    render(<BigOrderReview tree="admin" id={intake.requestId} />);
    await screen.findByText("Currently unavailable");
    expect(api.getBigOrderRequest).not.toHaveBeenCalled();
  },
);

it("uses one mixed queue with distinct request links and the existing inclusive limit controls", async () => {
  mockIntake();
  render(<BigOrders tree="ops" />);
  expect((await screen.findAllByText("Request · req/1"))[0].closest("a")).toHaveAttribute(
    "href",
    "/ops/big-orders/req%2F1",
  );
  expect(screen.getAllByText("In discussion")[0]).toBeVisible();
  expect(screen.getAllByText("GG-01")[0].closest("a")).toHaveAttribute(
    "href",
    "/ops/big-orders/order-1",
  );
  cleanup();
  render(<BigOrderLimits tree="ops" />);
  await screen.findByText(/checked again when quoted/);
  expect(screen.getAllByLabelText("Edit limit for Business cards")[0]).toBeEnabled();
});

it("handles a missing request route without exposing unsupported controls", async () => {
  mockIntake();
  api.getBigOrderRequest.mockRejectedValue(new ApiError(404, {}));
  render(<BigOrderReview tree="ops" id={intake.requestId} />);
  await waitFor(() => expect(api.getBigOrderRequest).toHaveBeenCalled());
  await screen.findByText("Currently unavailable");
  expect(screen.queryByLabelText("Message to client")).toBeNull();
});

it("shows artwork, specs and proposal, separates queue edits and unlocks quoting after assignment and file check", async () => {
  mockIntake();
  api.getBigOrderRequest.mockResolvedValue({
    request: { ...request, destinations: undefined },
    deal: { ...deal, fileChecked: false },
  });
  api.updateBigOrder.mockResolvedValue({ bigOrder: intake });
  render(<BigOrderReview tree="ops" id={intake.requestId} />);
  await screen.findByText("For the event");
  expect(screen.getByText("Matte finish")).toBeVisible();
  expect(screen.getByText("front.pdf")).toHaveAttribute(
    "href",
    "https://files.invalid/front",
  );
  expect(screen.getByRole("link", { name: /Canva/ })).toBeVisible();
  expect(screen.getByText(/Client proposal · ₱2,000.00/)).toBeVisible();
  expect(screen.queryByText("Order workspace")).toBeNull();
  expect(screen.queryByLabelText("Shop")).toBeNull();
  expect(api.listShopHours).not.toHaveBeenCalled();
  expect(screen.getByText(/Closing ends the request/)).toBeVisible();
  api.getBigOrderRequest.mockResolvedValue({
    request,
    deal: { ...deal, fileChecked: false },
  });
  click("Save assignment");
  await screen.findByText("Check the files before quoting.");
  expect(api.updateBigOrder).toHaveBeenCalledWith("req/1", 8, {
    action: "assign",
    assigneeId: undefined,
  });
  api.getBigOrderRequest.mockResolvedValue({ request, deal: { ...deal, version: 4 } });
  click("Mark files checked");
  await screen.findByLabelText("Shop");
  expect(api.replyBigOrderRequest).toHaveBeenCalledWith(
    "req/1",
    3,
    { action: "check" },
    expect.any(String),
  );
});

it("reuses a retry key, sends only client text, and refreshes an agreement on conflict", async () => {
  mockIntake();
  api.replyBigOrderRequest
    .mockRejectedValueOnce(new Error())
    .mockRejectedValueOnce(new ApiError(409, { error: "request_version_conflict" }));
  render(<BigOrderReview tree="admin" id={intake.requestId} />);
  await screen.findByLabelText("Message to client");
  type("Message to client", "  Confirm delivery  ");
  click("Send message");
  await screen.findByText(/Could not save/);
  api.getBigOrderRequest.mockResolvedValue({
    request,
    deal: { ...deal, status: "agreed", version: 4, agreedMinor: 236700, readyAt: at },
  });
  click("Send message");
  await screen.findByText(/₱2,367.00/);
  expect(screen.getByText(/Agreed · awaiting checkout/)).toBeVisible();
  expect(screen.queryByText("Send quote")).toBeNull();
  expect(screen.queryByText("Order workspace")).toBeNull();
  expect(api.replyBigOrderRequest.mock.calls[0]).toEqual([
    "req/1",
    3,
    { action: "message", text: "Confirm delivery" },
    expect.any(String),
  ]);
  expect(api.replyBigOrderRequest.mock.calls[1]).toEqual(
    api.replyBigOrderRequest.mock.calls[0],
  );
});

it.each(["listed", "cost", "schedule"])(
  "confirms fulfilment, keeps client totals out of the %s offer and uses Manila time",
  async (mode) => {
    mockIntake();
    const user = userEvent.setup();
    const choose = async (label: string, name: string) => {
      await user.click(await screen.findByLabelText(label));
      await user.click(await screen.findByRole("option", { name }));
    };
    if (mode === "schedule")
      api.getBigOrderRequest.mockResolvedValue({
        request: { ...request, selection: { supplierId: "shop", addressId: "addr" } },
        deal,
      });
    render(<BigOrderReview tree="ops" id={intake.requestId} />);
    await screen.findByLabelText("Shop");
    if (mode !== "schedule") {
      await choose("Shop", "Shop A");
      await choose(
        "Destination",
        mode === "listed" ? "Pickup at GRIDGO Office" : "Delivery · Work",
      );
    } else await choose("Shop rate", "Keep previous rate and change time");
    type("Ready by (Manila)", "2099-11-03T14:00");
    if (mode === "cost") {
      await choose("Shop rate", "Confirmed shop cost");
      const label = "Shop cost per listed unit or pack (₱)";
      for (const bad of ["0", "-1", "1.234", "1,2"]) {
        type(label, bad);
        expect(screen.getByRole("checkbox")).toHaveAttribute("aria-disabled", "true");
      }
      type(label, "95.50");
    }
    const submit = mode === "schedule" ? "Send new time" : "Send quote";
    expect(screen.getByRole("button", { name: submit })).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    type("Note to client (optional)", "  Ready after lunch  ");
    expect(screen.getByRole("button", { name: submit })).toBeDisabled();
    await user.click(screen.getByRole("checkbox"));
    click(submit);
    await waitFor(() =>
      expect(api.replyBigOrderRequest).toHaveBeenCalledWith(
        "req/1",
        3,
        {
          action: mode === "schedule" ? "schedule" : "offer",
          supplierId: "shop",
          addressId: mode === "listed" ? null : "addr",
          readyAt: "2099-11-03T06:00:00.000Z",
          shopConfirmed: true,
          note: "Ready after lunch",
          ...(mode === "cost" ? { unitMinor: 9550 } : {}),
        },
        expect.any(String),
      ),
    );
  },
);

it.each(["expired", "declined"])(
  "drops private artwork and reply actions for %s requests",
  async (status) => {
    mockIntake();
    api.getBigOrderRequest.mockResolvedValue({ request, deal: { ...deal, status } });
    render(<BigOrderReview tree="ops" id={intake.requestId} />);
    await screen.findByText("For the event");
    expect(screen.queryByText("front.pdf")).toBeNull();
    expect(screen.queryByLabelText("Message to client")).toBeNull();
    expect(api.listShopHours).not.toHaveBeenCalled();
  },
);

it("follows the request to the placed order even after the original queue entry disappears", async () => {
  mockIntake();
  api.getBigOrder.mockRejectedValue(new ApiError(404, { error: "big_order_not_found" }));
  api.getBigOrderRequest.mockResolvedValue({
    deal: { ...deal, orderId: "order/2", status: "agreed" },
  });
  render(<BigOrderReview tree="admin" id={intake.requestId} />);
  expect(await screen.findByText("Order workspace")).toHaveAttribute(
    "href",
    "/admin/orders/order%2F2",
  );
  expect(screen.getByText("Continue review")).toHaveAttribute(
    "href",
    "/admin/big-orders/order%2F2",
  );
  expect(screen.queryByText(/paid/i)).toBeNull();
});

it("shows Express shop pickup and page costs, then explains an ineligible shop without sending again", async () => {
  mockIntake();
  const user = userEvent.setup();
  api.getSettings.mockResolvedValue({ ...switches, hubPickupEnabled: false });
  api.getBigOrderRequest.mockResolvedValue({
    request: {
      ...request,
      destinations: [],
      selection: { supplierId: "shop", addressId: null },
      job: {
        ...request.job,
        service: {
          ...request.job.service,
          express: "documents",
          name: "Documents",
          quantityUnit: "copies",
        },
      },
    },
    deal: {
      ...deal,
      events: [
        {
          id: "last",
          kind: "schedule",
          readyAt: at,
          pickup: "shop",
          status: "open",
          totalMinor: 50000,
        },
      ],
    },
  });
  api.replyBigOrderRequest.mockRejectedValueOnce(
    new ApiError(409, { error: "shop_ineligible" }),
  );
  render(<BigOrderReview tree="admin" id={intake.requestId} />);
  expect(await screen.findByText("Pickup at shop")).toBeVisible();
  expect(screen.getByText(/New ready time · Awaiting client/)).toBeVisible();
  expect(screen.getByText("Pickup · Shop")).toBeVisible();
  await user.click(screen.getByLabelText("Shop rate"));
  await user.click(await screen.findByRole("option", { name: "Confirmed shop cost" }));
  type("Shop cost per printed page or sheet (₱)", "2.75");
  type("Ready by (Manila)", "2020-12-25T15:00");
  expect(screen.getByText("Choose a future time.")).toBeVisible();
  type("Ready by (Manila)", "2099-11-03T15:00");
  await user.click(screen.getByRole("checkbox"));
  click("Send quote");
  await screen.findByText(/This shop cannot fulfil/);
  expect(api.replyBigOrderRequest).toHaveBeenCalledOnce();
  expect(api.replyBigOrderRequest).toHaveBeenCalledWith(
    "req/1",
    3,
    expect.objectContaining({ addressId: null, unitMinor: 275 }),
    expect.any(String),
  );
});

it("does not invent a delivery address or office pickup and removes unsafe file links", async () => {
  mockIntake();
  api.getSettings.mockResolvedValue({ ...switches, hubPickupEnabled: false });
  api.getBigOrderRequest.mockResolvedValue({
    request: { ...request, destinations: [] },
    deal,
  });
  render(<BigOrderReview tree="admin" id={intake.requestId} />);
  await screen.findByText(/Ask the client to save a delivery address/);
  expect(screen.getByRole("button", { name: "Send quote" })).toBeDisabled();
  api.getBigOrderRequest.mockResolvedValue({
    request: {
      ...request,
      job: {
        ...request.job,
        files: [{ file: { fileId: "bad", downloadUrl: "javascript:bad()" } }],
      },
    },
    deal: { ...deal, fileChecked: false },
  });
  click("Refresh request");
  await screen.findByText(/File unavailable/);
  expect(screen.getByRole("button", { name: "Mark files checked" })).toBeDisabled();
});

it("uses the queue version to close an intake and warns that it ends the client request", async () => {
  mockIntake();
  const user = userEvent.setup();
  const closed = {
    ...intake,
    bigOrder: { ...intake.bigOrder, status: "closed", version: 9 },
  };
  api.updateBigOrder.mockResolvedValue({ bigOrder: closed });
  render(<BigOrderReview tree="ops" id={intake.requestId} />);
  await user.click(await screen.findByLabelText("New status"));
  await user.click(await screen.findByRole("option", { name: "Closed" }));
  expect(screen.getByRole("button", { name: "Close client request" })).toBeDisabled();
  type("Reason (required)", "Client withdrew");
  api.getBigOrder.mockResolvedValue({ bigOrder: closed });
  api.getBigOrderRequest.mockResolvedValue({
    request,
    deal: { ...deal, status: "declined" },
  });
  click("Close client request");
  await screen.findByText("Declined or cancelled");
  expect(api.updateBigOrder).toHaveBeenCalledWith("req/1", 8, {
    action: "status",
    status: "closed",
    reason: "Client withdrew",
  });
  expect(screen.queryByText("Send quote")).toBeNull();
});

it.each(["intake", "handoff", "queue"])(
  "waits for slow settings on the %s without a false empty state or duplicate read",
  async (screenName) => {
    mockIntake();
    let finish!: (settings: typeof switches) => void;
    api.getSettings.mockReturnValueOnce(
      new Promise<typeof switches>((resolve) => {
        finish = resolve;
      }),
    );
    if (screenName === "handoff") {
      api.getBigOrder.mockRejectedValue(new ApiError(404, {}));
      api.getBigOrderRequest.mockResolvedValue({ deal: { ...deal, orderId: "order-1" } });
    }
    if (screenName === "queue") {
      api.listBigOrders.mockResolvedValue({
        items: [intake],
        counts: { total: 1, open: 1, pending_review: 1 },
      });
      render(<BigOrders tree="ops" />);
    } else render(<BigOrderReview tree="ops" id={intake.requestId} />);
    await waitFor(() => expect(api.getSettings).toHaveBeenCalledOnce());
    expect(screen.getByText("Loading…")).toBeVisible();
    expect(screen.queryByText("Currently unavailable")).toBeNull();
    expect(screen.queryByText("No matching big orders")).toBeNull();
    expect(api.getBigOrderRequest).not.toHaveBeenCalled();
    await act(async () => finish(switches));
    if (screenName === "queue") {
      expect((await screen.findAllByText("Request · req/1"))[0]).toBeVisible();
      expect(api.listBigOrders).toHaveBeenCalledOnce();
    } else {
      expect(
        await screen.findByText(
          screenName === "handoff" ? "Order placed" : "For the event",
        ),
      ).toBeVisible();
      expect(api.getBigOrder).toHaveBeenCalledOnce();
      expect(api.getBigOrderRequest).toHaveBeenCalledOnce();
    }
  },
);

it.each(["queue", "intake"])(
  "retries a failed settings read from the %s",
  async (screenName) => {
    mockIntake();
    api.getSettings.mockRejectedValueOnce(new Error("network"));
    render(
      screenName === "queue" ? (
        <BigOrders tree="admin" />
      ) : (
        <BigOrderReview tree="admin" id={intake.requestId} />
      ),
    );
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(screen.queryByText("Currently unavailable")).toBeNull();
    expect(api.getBigOrderRequest).not.toHaveBeenCalled();
    click("Refresh");
    if (screenName === "queue") {
      expect((await screen.findAllByText("Request · req/1"))[0]).toBeVisible();
      expect(screen.getAllByText("GG-01")[0]).toBeVisible();
    } else {
      await screen.findByText("For the event");
      expect(api.getBigOrder).toHaveBeenCalledTimes(2);
    }
    expect(api.getSettings).toHaveBeenCalledTimes(2);
  },
);

it("preserves drafts on a transient live settings error and honours an explicit rollback", async () => {
  mockIntake();
  render(<BigOrderReview tree="ops" id={intake.requestId} />);
  await screen.findByLabelText("Note to client (optional)");
  type("Message to client", "Draft reply");
  type("Note to client (optional)", "Draft quote");
  const refresh = vi
    .mocked(useLiveReload)
    .mock.calls.find(([keys]) => keys.includes("notifications"))![1];
  api.getSettings.mockRejectedValueOnce(new ApiError(503, {}));
  await act(async () => {
    await refresh();
  });
  expect(api.getSettings).toHaveBeenCalledTimes(2);
  expect(screen.getByLabelText("Message to client")).toHaveValue("Draft reply");
  expect(screen.getByLabelText("Note to client (optional)")).toHaveValue("Draft quote");
  api.getSettings.mockResolvedValueOnce({
    ...switches,
    newOrderFlow: { enabled: false },
  });
  await act(async () => {
    await refresh();
  });
  expect(screen.getByText("Currently unavailable")).toBeVisible();
  expect(screen.queryByLabelText("Message to client")).toBeNull();
  expect(api.getBigOrderRequest).toHaveBeenCalledTimes(2);
});

it("revalidates a confirmed ready time that passed while the quote was idle", async () => {
  mockIntake();
  api.getBigOrderRequest.mockResolvedValue({
    request: { ...request, selection: { supplierId: "shop", addressId: "addr" } },
    deal,
  });
  render(<BigOrderReview tree="ops" id={intake.requestId} />);
  await screen.findByLabelText("Ready by (Manila)");
  type("Ready by (Manila)", "2099-10-10T12:00");
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getByRole("button", { name: "Send quote" })).toBeEnabled();
  const now = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2099-10-10T04:00:00Z"));
  try {
    click("Send quote");
    expect(api.replyBigOrderRequest).not.toHaveBeenCalled();
    expect(screen.getByText("Choose a future time.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Send quote" })).toBeDisabled();
    type("Ready by (Manila)", "2099-10-10T13:00");
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.queryByText("Choose a future time.")).toBeNull();
  } finally {
    now.mockRestore();
  }
});

// Real server shapes from gridgo-api PR #697 (src/big-orders.js queueSummary/queueDetail,
// src/order-flow.js deal/routeOrderFlow, tests/order-flow-postgres.test.js).
const bannerAt = "2026-12-08T12:30:00Z";
const pr697QueueRow = {
  orderId: null,
  requestId: "ofr_banner_1",
  requestVersion: 1,
  invoiceNumber: null,
  orderState: "waiting" as const,
  orderType: "regular",
  fulfillmentMode: null,
  createdAt: bannerAt,
  totalMinor: null,
  lineCount: 0,
  client: { id: "client-1", name: "Client A", email: "client@example.test" },
  supplier: null,
  bigOrder: {
    version: 1,
    status: "pending_review" as const,
    flaggedAt: bannerAt,
    updatedAt: bannerAt,
    triggers: [
      {
        serviceId: "ap_tarpaulins_banners",
        serviceName: "Tarpaulins & outdoor banners",
        orderedQuantity: 10,
        limitQuantity: 10,
        limitUnit: "pcs",
      },
    ],
    assignedAdmin: { id: "staff-1", name: "Staff A" },
    assignedAt: bannerAt,
    noteCount: 0,
    shopNotes: null,
    decision: null,
    notes: [],
    history: [],
  },
  lines: [],
  order: null,
  request: {
    serviceId: "listing_tarpaulin_ft",
    specs: { box: "opt_1" },
    quantity: 10,
    measurement: { width: 4000, height: 6000, unit: "ft" },
    sizeOverrideFileIds: ["art"],
    target: "admin",
    date: "2099-11-03",
    need: "Event banners",
  },
};
const pr697RequestDetail = {
  deal: {
    id: pr697QueueRow.requestId,
    version: 1,
    supplierId: null,
    status: "discussing" as const,
    priceMode: "negotiable",
    fileChecked: true,
    readyAt: null,
    agreedMinor: null,
    expiresAt: "2099-11-01T00:00:00Z",
    events: [
      {
        id: "off_1",
        kind: "price" as const,
        status: "open" as const,
        totalMinor: 200000,
        readyAt: "2099-11-03T06:00:00.000Z",
        deliveryAddress: null,
        pickup: "office" as const,
        note: "Ready after lunch",
      },
    ],
  },
  request: {
    job: {
      service: {
        name: "Outdoor banner",
        express: null,
        quantityUnit: "pcs",
        controls: [
          {
            key: "box",
            label: "Finish",
            options: [{ id: "opt_1", label: "Standard" }],
          },
        ],
      },
      quantity: 10,
      specs: { box: "opt_1" },
      files: [
        {
          file: {
            fileId: "art",
            originalFilename: "banner.pdf",
            downloadUrl: "https://files.invalid/art?X-Amz-Signature=sig",
            detected: { pageCount: 1 },
          },
        },
      ],
      links: [],
    },
    date: "2099-11-03",
    need: "Event banners",
    fulfillmentMode: null,
    selection: null,
    destinations: [{ addressId: "addr_1", label: "Work" }],
  },
};
const pr697CancelledQueueRow = {
  ...pr697QueueRow,
  requestVersion: 2,
  orderState: "declined" as const,
  bigOrder: {
    ...pr697QueueRow.bigOrder,
    version: 2,
    status: "closed" as const,
    decision: null,
  },
};
const pr697CancelledRequestDetail = {
  deal: {
    ...pr697RequestDetail.deal,
    version: 2,
    status: "declined" as const,
    events: pr697RequestDetail.deal.events.map((event) => ({
      ...event,
      status: "superseded" as const,
    })),
  },
  request: {
    ...pr697RequestDetail.request,
    destinations: undefined,
    job: {
      ...pr697RequestDetail.request.job,
      files: [],
      links: [],
    },
  },
};

const switchMatrix: Array<
  [string, { newOrderFlow: boolean; oneOrderFlow: boolean; bigOrders: boolean }, boolean]
> = [
  ["none", { newOrderFlow: false, oneOrderFlow: false, bigOrders: false }, false],
  [
    "bigOrders (production)",
    { newOrderFlow: false, oneOrderFlow: false, bigOrders: true },
    false,
  ],
  ["oneOrderFlow", { newOrderFlow: false, oneOrderFlow: true, bigOrders: false }, false],
  [
    "oneOrderFlow,bigOrders",
    { newOrderFlow: false, oneOrderFlow: true, bigOrders: true },
    true,
  ],
  ["newOrderFlow", { newOrderFlow: true, oneOrderFlow: false, bigOrders: false }, false],
  [
    "newOrderFlow,bigOrders",
    { newOrderFlow: true, oneOrderFlow: false, bigOrders: true },
    true,
  ],
  [
    "newOrderFlow,oneOrderFlow",
    { newOrderFlow: true, oneOrderFlow: true, bigOrders: false },
    false,
  ],
  [
    "newOrderFlow,oneOrderFlow,bigOrders",
    { newOrderFlow: true, oneOrderFlow: true, bigOrders: true },
    true,
  ],
];

it.each(switchMatrix)(
  "applies the shared large-order request condition across list, review, limits and switches for %s",
  async (_label, flags, open) => {
    const settings: PlatformSettings = {
      version: 12,
      issueWindowHours: 24,
      serviceFeeRateBps: 1000,
      deliveryFeeBands: [],
      hubPickupEnabled: true,
      newOrderFlow: { enabled: flags.newOrderFlow },
      oneOrderFlow: { enabled: flags.oneOrderFlow },
      bigOrders: { enabled: flags.bigOrders },
    };

    api.getSettings.mockResolvedValue(settings);
    api.listBigOrders.mockResolvedValue({
      items: [pr697QueueRow, row],
      counts: { total: 2, open: 2, pending_review: 2 },
    });
    api.listBigOrderLimits.mockResolvedValue({
      enabled: flags.bigOrders,
      limits: [service],
    });
    api.getBigOrder.mockResolvedValue({ bigOrder: pr697QueueRow });
    api.getBigOrderRequest.mockResolvedValue(pr697RequestDetail);
    api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);

    render(<BigOrders tree="ops" />);
    expect((await screen.findAllByText("GG-01"))[0]).toBeVisible();
    if (open) {
      expect(screen.getAllByText("Request · banner_1")[0]).toBeVisible();
      expect(screen.getByText(/Review requests before checkout/)).toBeVisible();
    } else {
      expect(screen.queryByText("Request · banner_1")).toBeNull();
      expect(screen.getByText(/At or above the product limit at checkout/)).toBeVisible();
    }
    cleanup();

    render(<BigOrderReview tree="ops" id={pr697QueueRow.requestId} />);
    if (open) {
      expect(await screen.findByText("Event banners")).toBeVisible();
      expect(api.getBigOrderRequest).toHaveBeenCalledWith(pr697QueueRow.requestId);
    } else {
      expect(await screen.findByText("Currently unavailable")).toBeVisible();
      expect(api.getBigOrderRequest).not.toHaveBeenCalled();
    }
    cleanup();

    render(<BigOrderLimits tree="admin" />);
    if (open) {
      expect(
        await screen.findByText(/clients can request a quote before checkout/),
      ).toBeVisible();
    } else {
      expect(
        await screen.findByText(
          flags.bigOrders
            ? /The queue is on\. When on, it includes orders/
            : /The queue is off\. When on, it includes orders/,
        ),
      ).toBeVisible();
    }
    cleanup();

    render(
      <OrderSwitches
        settings={settings}
        disabled={false}
        onSaved={vi.fn()}
        onConflict={vi.fn()}
      />,
    );
    const hasFlow = flags.newOrderFlow || flags.oneOrderFlow;
    if (hasFlow) {
      expect(
        screen.getByText(
          /clients can request a quote before checkout.*hides the queue and open requests without cancelling them/,
        ),
      ).toBeVisible();
    } else {
      expect(
        screen.getByText(
          /clients see a notice and staff receive the order for review\. Turning this off hides the queue\./,
        ),
      ).toBeVisible();
    }
    fireEvent.click(screen.getByRole("switch"));
    if (flags.bigOrders) {
      expect(
        await screen.findByText(
          hasFlow
            ? /open large-order requests will be hidden without being cancelled, and their deadlines keep running/
            : /The notice and queue will be hidden\. Express pricing keeps its own switch\./,
        ),
      ).toBeVisible();
    } else {
      expect(await screen.findByText(/Turn on Big order queue\?/)).toBeVisible();
    }
  },
);

it("shows a client-cancelled request accurately in the list and review under oneOrderFlow", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listBigOrderLimits.mockResolvedValue({ enabled: true, limits: [service] });
  api.listBigOrders.mockResolvedValue({
    items: [pr697CancelledQueueRow],
    counts: { total: 1, open: 0, pending_review: 0 },
  });
  api.getBigOrder.mockResolvedValue({ bigOrder: pr697CancelledQueueRow });
  api.getBigOrderRequest.mockResolvedValue(pr697CancelledRequestDetail);

  render(<BigOrders tree="ops" />);
  expect((await screen.findAllByText("Request · banner_1"))[0]).toBeVisible();
  expect(screen.getAllByText("Cancelled by client")[0]).toBeVisible();
  expect(screen.queryByText("Declined or cancelled")).toBeNull();
  expect(screen.getAllByText("Closed")[0]).toBeVisible();
  cleanup();

  api.listUsers.mockClear();
  render(<BigOrderReview tree="ops" id={pr697CancelledQueueRow.requestId} />);
  expect(await screen.findByText("Event banners")).toBeVisible();
  // A closed review hides the assignee list, so it never reads the directory.
  expect(api.listUsers).not.toHaveBeenCalled();
  expect(screen.getByText("Cancelled by client")).toBeVisible();
  expect(screen.queryByText("Declined or cancelled")).toBeNull();
  expect(
    screen.getByText("The client cancelled this request. No work is needed."),
  ).toBeVisible();
  // Notes stay open on a closed review; assignment and status do not.
  expect(screen.getByLabelText("Add internal note")).toBeEnabled();
  expect(screen.queryByLabelText("New status")).toBeNull();
  expect(screen.getByText(/Quote · No longer open/)).toBeVisible();
  expect(screen.queryByText("banner.pdf")).toBeNull();
  expect(screen.queryByLabelText("Message to client")).toBeNull();
  expect(screen.queryByLabelText("Shop")).toBeNull();
  expect(screen.queryByRole("button", { name: "Save assignment" })).toBeNull();
});

it("keeps an unsaved staff note when the client cancels, and still saves it", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);
  api.getBigOrder
    .mockResolvedValueOnce({ bigOrder: pr697QueueRow })
    .mockResolvedValue({ bigOrder: pr697CancelledQueueRow });
  api.getBigOrderRequest
    .mockResolvedValueOnce(pr697RequestDetail)
    .mockResolvedValue(pr697CancelledRequestDetail);
  api.updateBigOrder.mockResolvedValue({ bigOrder: pr697CancelledQueueRow });

  render(<BigOrderReview tree="ops" id={pr697QueueRow.requestId} />);
  await screen.findByLabelText("Add internal note");
  type("Add internal note", "Client phoned: wants it in January");
  // The client cancels and the live update reloads the page.
  click("Refresh request");

  expect(
    await screen.findByText("The client cancelled this request. No work is needed."),
  ).toBeVisible();
  expect(screen.getByLabelText("Add internal note")).toHaveValue(
    "Client phoned: wants it in January",
  );
  expect(screen.getByText(/Your notes are kept\./)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save assignment" })).toBeNull();
  click("Show latest");
  click("Save notes");
  await waitFor(() =>
    expect(api.updateBigOrder).toHaveBeenCalledWith(pr697QueueRow.requestId, 2, {
      action: "notes",
      note: "Client phoned: wants it in January",
      shopNotes: undefined,
    }),
  );
});

it("names a staff close apart from a client cancel, and stays vague for an older server", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  const staffClosed = {
    ...pr697CancelledQueueRow,
    requestId: "ofr_banner_2",
    bigOrder: {
      ...pr697CancelledQueueRow.bigOrder,
      decision: { action: "closed" as const, reason: "Too large", at, actor: null },
    },
  };
  // A server from before `decision`, whose list rows carry no history either.
  const olderBigOrder: Record<string, unknown> = { ...pr697CancelledQueueRow.bigOrder };
  delete olderBigOrder.decision;
  delete olderBigOrder.history;
  const older = {
    ...pr697CancelledQueueRow,
    requestId: "ofr_banner_3",
    bigOrder: olderBigOrder,
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listBigOrderLimits.mockResolvedValue({ enabled: true, limits: [service] });
  api.listBigOrders.mockResolvedValue({
    items: [pr697CancelledQueueRow, staffClosed, older],
    counts: { total: 3, open: 0, pending_review: 0 },
  });
  render(<BigOrders tree="ops" />);
  expect((await screen.findAllByText("Cancelled by client"))[0]).toBeVisible();
  expect(screen.getAllByText("Closed by GRIDGO")[0]).toBeVisible();
  expect(screen.getAllByText("Declined or cancelled")[0]).toBeVisible();

  expect(requestClosure(pr697QueueRow)).toBeNull();
  expect(requestClosure(pr697CancelledQueueRow)).toBe("client");
  expect(requestClosure(staffClosed)).toBe("staff");
  expect(requestClosure(older)).toBeNull();
  // The review page also has the history, which settles an older server's row.
  expect(requestClosure({ ...older, bigOrder: { ...older.bigOrder, history: [] } })).toBe(
    "client",
  );
  expect(
    requestClosure({
      ...older,
      bigOrder: {
        ...older.bigOrder,
        history: [{ to: "closed" }],
      },
    }),
  ).toBe("staff");
  // A placed order is never a cancelled request, whatever its state reads.
  expect(
    requestClosure({ orderId: "order-1", orderState: "declined", bigOrder: {} }),
  ).toBeNull();
});

it("recovers from a server refusal when a client cancels while a reply form is open", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);
  api.getBigOrder
    .mockResolvedValueOnce({ bigOrder: pr697QueueRow })
    .mockResolvedValue({ bigOrder: pr697CancelledQueueRow });
  api.getBigOrderRequest
    .mockResolvedValueOnce(pr697RequestDetail)
    .mockResolvedValue(pr697CancelledRequestDetail);
  api.replyBigOrderRequest.mockRejectedValueOnce(
    new ApiError(409, { error: "request_version_conflict" }),
  );

  render(<BigOrderReview tree="ops" id={pr697QueueRow.requestId} />);
  await screen.findByLabelText("Message to client");
  type("Message to client", "Checking with print shops now");
  click("Send message");

  expect(
    await screen.findByText("This request changed. Review the latest status."),
  ).toBeVisible();
  expect(await screen.findByText("Cancelled by client")).toBeVisible();
  expect(
    screen.getByText("The client cancelled this request. No work is needed."),
  ).toBeVisible();
  expect(screen.queryByText(/before trying again/i)).toBeNull();
  expect(screen.queryByLabelText("Message to client")).toBeNull();
  expect(screen.queryByText("banner.pdf")).toBeNull();
});

it("recovers from a request_version_conflict refusal by reloading and letting staff resend at the new version", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  const counteredDetail = {
    ...pr697RequestDetail,
    deal: {
      ...pr697RequestDetail.deal,
      version: 2,
      events: [
        ...pr697RequestDetail.deal.events,
        {
          id: "msg_counter",
          kind: "message" as const,
          mine: false,
          counterMinor: 190000,
          date: "2099-11-03",
          sentAt: bannerAt,
        },
      ],
    },
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);
  api.getBigOrder.mockResolvedValue({ bigOrder: pr697QueueRow });
  api.getBigOrderRequest
    .mockResolvedValueOnce(pr697RequestDetail)
    .mockResolvedValue(counteredDetail);
  api.replyBigOrderRequest
    .mockRejectedValueOnce(new ApiError(409, { error: "request_version_conflict" }))
    .mockResolvedValueOnce({ deal: { ...counteredDetail.deal, version: 3 } });

  render(<BigOrderReview tree="ops" id={pr697QueueRow.requestId} />);
  await screen.findByLabelText("Message to client");
  type("Message to client", "We can match that timeline");
  click("Send message");

  expect(
    await screen.findByText("This request changed. Review the latest status."),
  ).toBeVisible();
  expect(await screen.findByText(/Client proposal · ₱1,900\.00/)).toBeVisible();
  expect(screen.getByLabelText("Message to client")).toHaveValue(
    "We can match that timeline",
  );

  click("Send message");
  await waitFor(() => expect(api.replyBigOrderRequest).toHaveBeenCalledTimes(2));
  expect(api.replyBigOrderRequest.mock.calls[0][1]).toBe(1);
  expect(api.replyBigOrderRequest.mock.calls[1][1]).toBe(2);
  expect(api.replyBigOrderRequest.mock.calls[1][3]).not.toBe(
    api.replyBigOrderRequest.mock.calls[0][3],
  );
  await waitFor(() => expect(screen.getByLabelText("Message to client")).toHaveValue(""));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("does not tell staff to save again when a queue action collides with a client cancel", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);
  api.getBigOrder
    .mockResolvedValueOnce({ bigOrder: pr697QueueRow })
    .mockResolvedValue({ bigOrder: pr697CancelledQueueRow });
  api.getBigOrderRequest
    .mockResolvedValueOnce(pr697RequestDetail)
    .mockResolvedValue(pr697CancelledRequestDetail);
  api.updateBigOrder.mockRejectedValueOnce(
    new ApiError(409, { error: "big_order_version_conflict", version: 2 }),
  );

  render(<BigOrderReview tree="ops" id={pr697QueueRow.requestId} />);
  await screen.findByRole("button", { name: "Save assignment" });
  click("Save assignment");

  expect(
    await screen.findByText("This review changed. Check the latest status."),
  ).toBeVisible();
  expect(
    await screen.findByText("The client cancelled this request. No work is needed."),
  ).toBeVisible();
  expect(screen.queryByText(/before saving/i)).toBeNull();
  expect(screen.queryByRole("button", { name: "Save assignment" })).toBeNull();
});

it("explains request_closed refusal and reloads into the closed state", async () => {
  const oneFlowSettings = {
    newOrderFlow: { enabled: false },
    oneOrderFlow: { enabled: true },
    bigOrders: { enabled: true },
    hubPickupEnabled: true,
  };
  api.getSettings.mockResolvedValue(oneFlowSettings);
  api.listShopHours.mockResolvedValue([{ supplierId: "shop", shopName: "Shop A" }]);
  api.getBigOrder
    .mockResolvedValueOnce({ bigOrder: pr697QueueRow })
    .mockResolvedValue({ bigOrder: pr697CancelledQueueRow });
  api.getBigOrderRequest
    .mockResolvedValueOnce(pr697RequestDetail)
    .mockResolvedValue(pr697CancelledRequestDetail);
  api.replyBigOrderRequest.mockRejectedValueOnce(
    new ApiError(409, { error: "request_closed" }),
  );

  render(<BigOrderReview tree="ops" id={pr697QueueRow.requestId} />);
  await screen.findByLabelText("Message to client");
  type("Message to client", "Following up");
  click("Send message");

  expect(
    await screen.findByText("This request is closed and can no longer be updated."),
  ).toBeVisible();
  expect(await screen.findByText("Cancelled by client")).toBeVisible();
  expect(screen.queryByLabelText("Message to client")).toBeNull();
});
