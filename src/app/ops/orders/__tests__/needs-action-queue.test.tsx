// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ShopAccessProvider } from "@/lib/auth/shop-access";
import type { Order } from "@/lib/api/types";

vi.stubGlobal("React", React);
const listOrders = vi.hoisted(() => vi.fn());
const listDispatchOffers = vi.hoisted(() => vi.fn());
const getSettings = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  listDispatchOffers,
  listOrders,
  getSettings,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(search.value),
}));
let reload: () => Promise<void>;
let reloadOffers: () => Promise<void>;
vi.mock("@/lib/live/useLiveReload", () => ({
  useLiveReload: (resource: string | string[], load: () => Promise<void>) => {
    if (resource === "orders") reload = load;
    if (Array.isArray(resource) && resource.includes("orders")) reloadOffers = load;
  },
}));
const { default: OpsOrdersPage } = await import("@/app/ops/orders/page");

function order(
  id: string,
  title: string,
  state: string,
  extra: Partial<Order> = {},
): Order {
  return {
    id,
    title,
    state,
    clientId: "client1",
    quantity: 1,
    totalMinor: 10000,
    timeline: [],
    createdAt: "2026-10-30T00:00:00Z",
    updatedAt: "2026-10-30T00:00:00Z",
    ...extra,
  } as Order;
}

const payment = (submittedAt: string) =>
  ({
    payments: {
      downpayment: {
        status: "pending_confirmation",
        amountMinor: 10000,
        method: "qr_manual",
        reference: "REF",
        submittedAt,
        confirmedAt: null,
        confirmedBy: null,
        confirmationSource: null,
      },
    },
  }) as Partial<Order>;

function finished(id: string, title: string, at: string): Order {
  return order(id, title, "supplier_self_qc", {
    supplierId: "shop1",
    handoverFlow: "rider_packs",
    shopHandover: {
      finished: { at, by: "shop1", supplierId: "shop1", photoFileIds: ["file_a"] },
      review: null,
    },
  } as Partial<Order>);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-31T06:00:00Z") });
  search.value = "";
  getSettings.mockResolvedValue({});
  listDispatchOffers.mockImplementation(() => new Promise(() => {}));
  listOrders.mockResolvedValue([
    order("ord_rider", "Banner", "ready_for_dispatch", {
      updatedAt: "2026-10-30T01:00:00Z",
    }),
    order("ord_art", "Stickers", "needs_qa", {
      fileCheck: pendingFile("2026-10-30T04:00:00Z"),
    }),
    order(
      "ord_pay_new",
      "Flyers",
      "initial_payment_review",
      payment("2026-10-31T05:00:00Z"),
    ),
    order("ord_late", "Posters", "production", { deadline: "2026-10-30T06:00:00Z" }),
    order(
      "ord_pay_old",
      "Menus",
      "initial_payment_review",
      payment("2026-10-30T02:00:00Z"),
    ),
    order("ord_shop", "Mugs", "production"),
    order("ord_pin", "Pin cards", "ready_for_dispatch", {
      updatedAt: "2026-10-29T01:00:00Z",
      deliveryPin: {
        change: {
          status: "pending_confirmation",
          payment: {
            submittedAt: "2026-10-31T04:00:00Z",
            proofFileId: "file_p",
            reference: "PIN",
          },
        },
      },
    } as Partial<Order>),
    finished("ord_review", "Finished hats", "2026-10-29T00:00:00Z"),
  ]);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  listOrders.mockReset();
  sessionStorage.clear();
});

function pendingFile(requestedAt: string): Order["fileCheck"] {
  return {
    status: "pending",
    requestedAt,
    waitingSeconds: 0,
    reason: null,
    reviewedAt: null,
  };
}

function titlesIn(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map(
      (row) => within(row).getAllByRole("cell")[0].querySelector("p")?.textContent ?? "",
    );
}

it("interleaves the four actions by actual wait and leaves a late job out", async () => {
  render(<OpsOrdersPage />);

  const table = await screen.findByRole("table", { name: "Needs action" });
  expect(titlesIn(table)).toEqual([
    "Finished hats",
    "Banner",
    "Menus",
    "Stickers",
    "Pin cards",
    "Flyers",
  ]);
  const row = (title: string) => within(within(table).getByText(title).closest("tr")!);
  expect(row("Pin cards").getByText("Confirm payment")).toBeVisible();
  expect(row("Pin cards").queryByRole("button", { name: "Assign rider" })).toBeNull();
  expect(row("Stickers").getByRole("button", { name: "Pass" })).toBeVisible();
  expect(row("Stickers").getByRole("button", { name: "Send back" })).toBeVisible();
  expect(row("Stickers").getByRole("button", { name: "Prohibited item…" })).toBeVisible();
  expect(
    screen.getAllByRole("table").filter((entry) => within(entry).queryByText("Stickers")),
  ).toHaveLength(1);
  expect(row("Finished hats").getByRole("button", { name: "Review" })).toHaveAttribute(
    "href",
    "/ops/finished-work?order=ord_review",
  );
  expect(row("Banner").getByRole("button", { name: "Assign rider" })).toBeVisible();

  const shop = screen.getByRole("table", { name: "Orders at With the shop" });
  expect(within(shop).getByText("Posters")).toBeInTheDocument();
  expect(within(shop).getByText("Mugs")).toBeInTheDocument();
  expect(within(shop).queryByText("Banner")).not.toBeInTheDocument();
  expect(within(shop).queryByText("Finished hats")).not.toBeInTheDocument();

  expect(screen.getByRole("button", { name: /Needs action/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("button", { name: /Needs action/ })).toHaveTextContent("6");

  // One number per stage tab; a dot, named in words, marks orders that are yours.
  const stages = screen.getByRole("navigation", { name: "Order stages" });
  for (const tab of within(stages).getAllByRole("button")) {
    expect(tab.textContent).toMatch(/^\D+\d+$/);
    const dot = within(tab).queryByTestId("stage-needs-you");
    expect(Boolean(dot)).toBe(/need you$/.test(tab.getAttribute("aria-label") ?? ""));
  }
});

it("still opens a stage when the link names one", async () => {
  search.value = "stage=payment";
  render(<OpsOrdersPage />);
  const table = await screen.findByRole("table", { name: "Orders at Payment" });
  expect(within(table).getByText("Menus")).toBeInTheDocument();
  expect(within(table).getByText("Flyers")).toBeInTheDocument();
  expect(screen.queryByRole("table", { name: "Needs action" })).not.toBeInTheDocument();
});

it("puts live arrivals ahead of a full page of older work and the Payment first backlog until opened", async () => {
  const waiting = Array.from({ length: 15 }, (_, i) =>
    order(`ord_old_${i}`, `Waiting ${i}`, "ready_for_dispatch"),
  );
  const unpaid = order("ord_unpaid", "Unpaid banner", "awaiting_initial_payment", {
    fileCheck: pendingFile("2026-10-30T01:00:00Z"),
  });
  const file = order("ord_file", "Fresh artwork", "needs_qa", {
    fileCheck: pendingFile("2026-10-31T05:59:00Z"),
  });
  const proof = {
    ...unpaid,
    state: "initial_payment_review",
    ...payment("2026-10-31T05:59:40Z"),
  };
  listOrders.mockResolvedValue([...waiting, unpaid]);
  render(<OpsOrdersPage />);
  const work = await screen.findByRole("table", { name: "Needs action" });
  const backlog = screen.getByRole("heading", { name: "Payment first (1)" });
  expect(
    work.compareDocumentPosition(backlog) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  expect(
    within(screen.getByRole("table", { name: "Orders at Payment" })).getByText(/overdue/),
  ).toBeVisible();
  expect(screen.queryByText("New")).toBeNull();

  listOrders.mockResolvedValue([...waiting, unpaid, file]);
  await act(() => reload());
  expect(titlesIn(work)[0]).toBe("Fresh artwork");
  expect(within(work).getByText("New")).toBeVisible();
  listOrders.mockResolvedValue([file, ...waiting, proof]);
  await act(() => reload());
  expect(titlesIn(work).slice(0, 2)).toEqual(["Unpaid banner", "Fresh artwork"]);
  expect(within(work).getAllByText("New")).toHaveLength(2);
  expect(backlog).not.toBeInTheDocument();

  const proofRow = within(work).getByText("Unpaid banner").closest("tr")!;
  const open = within(proofRow).getByRole("button", { name: "Open" });
  expect(open).toHaveAttribute("href", "/ops/orders/ord_unpaid");
  open.addEventListener("click", (event) => event.preventDefault());
  fireEvent.click(open);
  await act(() => reload());
  expect(titlesIn(work)[0]).toBe("Fresh artwork");
  expect(within(work).getAllByText("New")).toHaveLength(1);

  fireEvent.click(within(work).getByRole("button", { name: "Pass" }));
  expect(
    screen.getByRole("dialog", { name: /Pass the file for Fresh artwork/ }),
  ).toBeVisible();
  expect(screen.queryByText("New")).toBeNull();
  expect(listOrders).toHaveBeenCalledTimes(4);
});

it("keeps the mark across tab changes and clears it in either view", async () => {
  listOrders.mockResolvedValue([]);
  render(<OpsOrdersPage />);
  await screen.findByText("Nothing needs you right now.");
  fireEvent.click(screen.getByRole("button", { name: /Quality check/ }));
  listOrders.mockResolvedValue([order("ord_file", "Fresh artwork", "needs_qa")]);
  await act(() => reload());
  expect(within(screen.getByRole("table")).getByText("New")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Needs action/ }));
  const work = screen.getByRole("table", { name: "Needs action" });
  expect(within(work).getByText("New")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Quality check/ }));
  fireEvent.click(
    within(screen.getByRole("table")).getByRole("button", { name: "Send back" }),
  );
  expect(screen.queryByText("New")).toBeNull();
});

it("restores unopened arrivals for this account on return and forgets work that left", async () => {
  const page = (accountId: string) => (
    <ShopAccessProvider accountId={accountId} shop={null}>
      <OpsOrdersPage />
    </ShopAccessProvider>
  );
  listOrders.mockResolvedValue([]);
  const first = render(page("staff-a"));
  await screen.findByText("Nothing needs you right now.");
  listOrders.mockResolvedValue([
    finished("ord_ready", "New batch", "2026-10-31T05:59:00Z"),
  ]);
  await act(() => reload());
  expect(within(screen.getByRole("table")).getByText("New")).toBeVisible();
  first.unmount();

  const other = render(page("staff-b"));
  expect(within(await screen.findByRole("table")).queryByText("New")).toBeNull();
  other.unmount();

  render(page("staff-a"));
  expect(within(await screen.findByRole("table")).getByText("New")).toBeVisible();
  listOrders.mockResolvedValue([order("ord_ready", "New batch", "production")]);
  await act(() => reload());
  expect(screen.queryByText("New")).toBeNull();
  expect(sessionStorage.length).toBe(0);
});

it("remembers Open when navigation immediately unmounts the queue", async () => {
  const page = (
    <ShopAccessProvider accountId="staff-a" shop={null}>
      <OpsOrdersPage />
    </ShopAccessProvider>
  );
  listOrders.mockResolvedValue([]);
  const first = render(
    <div
      onClick={(event) => {
        event.preventDefault();
        first.unmount();
      }}
    >
      {page}
    </div>,
  );
  await screen.findByText("Nothing needs you right now.");
  listOrders.mockResolvedValue([order("ord_art", "Fresh art", "needs_qa")]);
  await act(() => reload());
  const work = within(screen.getByRole("table", { name: "Needs action" }));
  expect(work.getByText("New")).toBeVisible();
  fireEvent.click(work.getByRole("button", { name: "Open" }));
  expect(screen.queryByRole("table")).toBeNull();
  render(page);
  expect(within(await screen.findByRole("table")).queryByText("New")).toBeNull();
});

it("keeps an after-hours dispatch out of arrivals even when offers reopen", async () => {
  const previous = order("ord_older", "Older batch", "production");
  const night = order("ord_night", "Night banner", "ready_for_dispatch", {
    updatedAt: "2026-10-31T05:59:00Z",
  });
  listOrders.mockResolvedValue([previous]);
  listDispatchOffers.mockResolvedValue([]);
  render(<OpsOrdersPage />);
  await screen.findByText("Nothing needs you right now.");
  listOrders.mockResolvedValue([previous, night]);
  await act(() => reload());
  expect(screen.queryByText("New order: Night banner.")).toBeNull();
  expect(screen.queryByText("New")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /With the shop/ }));
  expect(titlesIn(screen.getByRole("table"))).toEqual(["Older batch", "Night banner"]);
  listDispatchOffers.mockResolvedValue([night]);
  await act(() => reloadOffers());
  fireEvent.click(screen.getByRole("button", { name: /Needs action/ }));
  const work = within(screen.getByRole("table", { name: "Needs action" }));
  expect(work.getByText("Night banner")).toBeVisible();
  expect(work.queryByText("New")).toBeNull();
});

it("stops promoting a fresh dispatch when the shop closes", async () => {
  const previous = order("ord_older", "Older batch", "production");
  const ready = order("ord_ready", "Ready banner", "ready_for_dispatch", {
    updatedAt: "2026-10-31T05:59:00Z",
  });
  listOrders.mockResolvedValue([previous]);
  listDispatchOffers.mockResolvedValue([ready]);
  render(<OpsOrdersPage />);
  await screen.findByText("Nothing needs you right now.");
  listOrders.mockResolvedValue([previous, ready]);
  await act(() => reload());
  expect(
    within(screen.getByRole("table", { name: "Needs action" })).getByText("New"),
  ).toBeVisible();
  listDispatchOffers.mockResolvedValue([]);
  await act(() => reloadOffers());
  expect(screen.queryByText("New")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /With the shop/ }));
  expect(titlesIn(screen.getByRole("table"))).toEqual(["Older batch", "Ready banner"]);
});

it("shows Pick-up as a muted caption on the mobile card and desktop artwork row", async () => {
  listOrders.mockResolvedValue([
    order("ord_pickup", "Pickup files", "needs_qa", {
      requestFulfillment: { fulfillmentMode: "pickup", dropoff: null },
    }),
  ]);
  render(<OpsOrdersPage />);
  const section = await screen.findByRole("region", { name: "Needs action" });
  const captions = within(section).getAllByText(/Pick-up/);
  expect(captions).toHaveLength(2);
  for (const caption of captions)
    expect(caption).toHaveClass("text-caption", "text-text-muted");
});

it("names the Payment first region after its heading and keeps the table caption", async () => {
  listOrders.mockResolvedValue([
    order("ord_wait", "Waiting", "awaiting_initial_payment"),
  ]);
  render(<OpsOrdersPage />);
  const heading = await screen.findByRole("heading", { name: "Payment first (1)" });
  const section = heading.closest("section")!;
  expect(section).toHaveAccessibleName("Payment first");
  expect(within(section).getByRole("table", { name: "Orders at Payment" })).toBeVisible();
});
