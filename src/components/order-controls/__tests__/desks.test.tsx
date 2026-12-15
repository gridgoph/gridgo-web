// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import {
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
import { TestOperationsProvider } from "@/lib/auth/test-operations";
import { BigOrderLimits } from "../BigOrderLimits";
import { BigOrderReview } from "../BigOrderReview";
import { BigOrders } from "../BigOrders";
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
  api.getBigOrder
    .mockResolvedValueOnce({ bigOrder: row })
    .mockResolvedValue({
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
  await screen.findByText("Discard draft and reload");
  expect(screen.getByLabelText("Add internal note")).toHaveValue("Old draft");
  expect(screen.getByRole("button", { name: "Save notes" })).toBeDisabled();
  click("Discard draft and reload");
  expect(screen.getByLabelText("Shop coordination")).toHaveValue("New information");
  expect(api.updateBigOrder).toHaveBeenCalledOnce();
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
