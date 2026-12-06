// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RiderPayout, RiderPayoutList } from "@/lib/api/types";

const api = vi.hoisted(() => ({
  listRiderPayouts: vi.fn(),
  requestRiderPayoutRun: vi.fn(),
  markRiderPayoutPaid: vi.fn(),
  markRiderPayoutFailed: vi.fn(),
  uploadPayoutReceipt: vi.fn(),
  getFileDownloadUrl: vi.fn(),
  getShopMoneyDesk: vi.fn(),
  listUsers: vi.fn(),
}));

const nav = vi.hoisted(() => ({ params: new URLSearchParams(), replace: vi.fn() }));

vi.stubGlobal("React", React);

// Base UI's checkbox dispatches a PointerEvent on click. jsdom does not implement it.
class FakePointerEvent extends MouseEvent {
  constructor(type: string, init?: PointerEventInit) {
    super(type, init);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);
URL.createObjectURL = vi.fn(() => "blob:receipt");
URL.revokeObjectURL = vi.fn();

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
  useSearchParams: () => nav.params,
  usePathname: () => "/ops/shop-money",
}));

vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "ops_1" } }),
}));

vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, ...api };
});

import { ShopMoneyDesk } from "@/components/shop-money/ShopMoneyDesk";
import { ApiError } from "@/lib/api/client";
import { TestOperationsProvider } from "@/lib/auth/test-operations";

const todayManila = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

function payout(over: Partial<RiderPayout> = {}): RiderPayout {
  return {
    id: "rpo_1",
    status: "pending",
    date: todayManila,
    cutoffAt: `${todayManila}T08:00:00.000Z`,
    createdAt: `${todayManila}T08:00:01.000Z`,
    simulated: false,
    rider: { id: "usr_rider_a", name: "Test Rider A" },
    deliveryCount: 2,
    amountMinor: 17800,
    orders: [
      { orderId: "ord_3ff0128e105a", completedAt: `${todayManila}T03:00:00.000Z`, amountMinor: 8000, commissionFree: false, onHold: false },
      { orderId: "ord_aaaa0000bbbb", completedAt: `${todayManila}T05:00:00.000Z`, amountMinor: 9800, commissionFree: true, onHold: false },
    ],
    payoutAccount: {
      accountName: "Test Rider A Wallet",
      holder: "family",
      version: 1,
      qr: { fileId: "qr_rider_a", originalFilename: "qr.png", detectedContentType: "image/png", size: 100, readyAt: null },
    },
    blockedReason: null,
    paidAt: null,
    reference: null,
    receiptFileId: null,
    failedAt: null,
    failureCode: null,
    failureMessage: null,
    failureReason: null,
    decidedBy: null,
    ...over,
  };
}

function list(payouts: RiderPayout[], over: Partial<RiderPayoutList> = {}): RiderPayoutList {
  return {
    payouts,
    nextOffset: null,
    date: todayManila,
    cutoffAt: `${todayManila}T08:00:00.000Z`,
    payoutTime: "16:00",
    timeZone: "Asia/Manila",
    nextCutoffAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...over,
  };
}

function at(query: string) {
  nav.params = new URLSearchParams(query);
}

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  nav.replace.mockReset();
  at("tab=riders");
  api.getFileDownloadUrl.mockResolvedValue("https://files.test/qr.png");
  api.listRiderPayouts.mockResolvedValue(list([payout()]));
  api.getShopMoneyDesk.mockResolvedValue({ shops: [], runs: [], transfers: [] });
  api.listUsers.mockResolvedValue([]);
});
afterEach(cleanup);

describe("Daily payouts: Shops and Riders tabs", () => {
  it("opens on Shops and never reads rider payouts there", async () => {
    at("");
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    expect(await screen.findByRole("tab", { name: "Shops", selected: true })).toBeInTheDocument();
    await waitFor(() => expect(api.getShopMoneyDesk).toHaveBeenCalled());
    expect(api.listRiderPayouts).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("tab", { name: "Riders" }));
    expect(nav.replace).toHaveBeenCalledWith("/ops/shop-money?tab=riders", { scroll: false });
  });

  it("on Riders, reads only rider payouts, To pay first", async () => {
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    expect(await screen.findByRole("tab", { name: "Riders", selected: true })).toBeInTheDocument();
    expect(await screen.findByText("₱178.00 to pay 1 rider for 2 deliveries")).toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenCalledWith({ status: "pending", limit: 50 });
    expect(api.getShopMoneyDesk).not.toHaveBeenCalled();
    const riders = screen.getByRole("region", { name: "Riders" });
    expect(within(riders).getByText("Test Rider A")).toBeInTheDocument();
    expect(within(riders).getByText(/2 deliveries ·/)).toBeInTheDocument();
  });
});

describe("Daily payouts for a test operations login", () => {
  function renderTestOperations() {
    return render(
      <TestOperationsProvider value>
        <ShopMoneyDesk base="/ops" superAdmin={false} />
      </TestOperationsProvider>,
    );
  }

  it("opens on Riders without the Shops tab, and never reads the shops desk", async () => {
    at("");
    api.listRiderPayouts.mockResolvedValue(list([payout({ simulated: true })]));
    renderTestOperations();
    expect(await screen.findByRole("tab", { name: "Riders", selected: true })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Shops" })).not.toBeInTheDocument();
    expect(await screen.findByText("Test Rider A")).toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenCalledWith({ status: "pending", limit: 50, includeReviewData: true });
    expect(screen.queryByRole("switch", { name: "Show test orders" })).not.toBeInTheDocument();
    expect(api.getShopMoneyDesk).not.toHaveBeenCalled();
    expect(api.listUsers).not.toHaveBeenCalled();
  });

  it("stays on Riders when the address asks for Shops", async () => {
    at("tab=shops&view=transfers");
    api.listRiderPayouts.mockResolvedValue(list([payout({ simulated: true })]));
    renderTestOperations();
    expect(await screen.findByRole("tab", { name: "Riders", selected: true })).toBeInTheDocument();
    await screen.findByText("Test Rider A");
    expect(api.getShopMoneyDesk).not.toHaveBeenCalled();
  });

  it("marks a test payout paid or failed, saying it is a test payout to the API", async () => {
    // Opened from the rail, with no tab in the address.
    at("payout=rpo_1");
    api.listRiderPayouts.mockResolvedValue(list([payout({ simulated: true })]));
    api.uploadPayoutReceipt.mockResolvedValue({ fileId: "file_receipt" });
    api.markRiderPayoutPaid.mockResolvedValue({ payout: payout({ simulated: true, status: "paid" }), replayed: false });
    renderTestOperations();
    const slip = await screen.findByTestId("rider-payout-slip");
    expect(within(slip).getByText("Test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark failed" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Mark as paid" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.type(within(dialog).getByLabelText("Amount you sent (₱)"), "178");
    await userEvent.type(within(dialog).getByLabelText("Transfer reference"), "TEST-1");
    await userEvent.upload(
      within(dialog).getByLabelText("Proof of transfer"),
      new File(["png"], "receipt.png", { type: "image/png" }),
    );
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /I sent ₱178\.00 to Test Rider A Wallet once/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark as paid" }));
    await waitFor(() => expect(api.markRiderPayoutPaid).toHaveBeenCalledTimes(1));
    expect(api.markRiderPayoutPaid.mock.calls[0][0]).toMatchObject({ id: "rpo_1", simulated: true });
  });
});

describe("Riders: filters and paging", () => {
  it("sends the filter to the server and keeps it in the URL", async () => {
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    await screen.findByText("Test Rider A");
    await userEvent.click(screen.getByRole("tab", { name: "Paid" }));
    expect(nav.replace).toHaveBeenCalledWith("/ops/shop-money?tab=riders&status=paid", { scroll: false });
  });

  it("reads Failed from the URL and explains an empty filter", async () => {
    at("tab=riders&status=failed");
    api.listRiderPayouts.mockResolvedValue(list([]));
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    expect(await screen.findByText("No failed payout")).toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenCalledWith({ status: "failed", limit: 50 });
  });

  it("drops a slow answer for a filter that was left", async () => {
    at("tab=riders&status=paid");
    let releasePaid!: (v: RiderPayoutList) => void;
    let releaseFailed!: (v: RiderPayoutList) => void;
    api.listRiderPayouts
      .mockReturnValueOnce(new Promise<RiderPayoutList>((r) => (releasePaid = r)))
      .mockReturnValueOnce(new Promise<RiderPayoutList>((r) => (releaseFailed = r)));
    const view = render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    at("tab=riders&status=failed");
    view.rerender(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    releasePaid(list([payout({ status: "paid", reference: "R1", paidAt: `${todayManila}T09:00:00.000Z` })]));
    await waitFor(() => expect(api.listRiderPayouts).toHaveBeenCalledTimes(2));
    // The paid answer arrived while Failed is on screen: it never shows.
    expect(screen.queryByText("Test Rider A")).toBeNull();
    releaseFailed(list([]));
    expect(await screen.findByText("No failed payout")).toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenLastCalledWith({ status: "failed", limit: 50 });
  });

  it("follows nextOffset into the same list", async () => {
    api.listRiderPayouts
      .mockResolvedValueOnce(list([payout()], { nextOffset: 50 }))
      .mockResolvedValueOnce(list([payout({ id: "rpo_2", rider: { id: "usr_rider_b", name: "Test Rider B" } })]));
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Show more payouts" }));
    expect(await screen.findByText("Test Rider B")).toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenLastCalledWith({ status: "pending", limit: 50, offset: 50 });
    expect(screen.queryByRole("button", { name: "Show more payouts" })).toBeNull();
  });

  it("sends includeReviewData when Show test orders is switched on", async () => {
    api.listRiderPayouts.mockImplementation(async (query?: { includeReviewData?: boolean }) =>
      query?.includeReviewData
        ? list([payout(), payout({ id: "rpo_test", simulated: true, rider: { id: "usr_r_test", name: "Review Rider" } })])
        : list([payout()]),
    );
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    await screen.findByText("Test Rider A");
    expect(screen.queryByText("Review Rider")).not.toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenLastCalledWith({ status: "pending", limit: 50 });

    const toggle = screen.getByRole("switch", { name: "Show test orders" });
    await userEvent.click(toggle);
    expect(await screen.findByText("Review Rider")).toBeInTheDocument();
    expect(api.listRiderPayouts).toHaveBeenLastCalledWith({
      status: "pending",
      limit: 50,
      includeReviewData: true,
    });
    // Clean up localStorage preference so later tests start off.
    await userEvent.click(toggle);
  });

  it("says plainly when the server has no rider payouts yet", async () => {
    api.listRiderPayouts.mockRejectedValue(new ApiError(404, { error: "not_found" }));
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    expect(await screen.findByText("Rider payouts are not on this server yet")).toBeInTheDocument();
  });
});

describe("Riders: a payout to pay", () => {
  beforeEach(() => at("tab=riders&payout=rpo_1"));

  it("shows the QR, the account name, whose it is, and every delivery", async () => {
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    const slip = await screen.findByTestId("rider-payout-slip");
    expect(within(slip).getByTestId("rider-payout-amount")).toHaveTextContent("₱178.00");
    expect(within(slip).getByText("Test Rider A Wallet")).toBeInTheDocument();
    expect(within(slip).getByText("A family member's account")).toBeInTheDocument();
    expect(await within(slip).findByRole("img", { name: /Test Rider A's payout QR/ })).toBeInTheDocument();
    const deliveries = screen.getByRole("list", { name: "What this pays for" });
    expect(within(deliveries).getByRole("link", { name: "Order 3FF0-128E-105A" })).toHaveAttribute(
      "href",
      "/ops/orders/ord_3ff0128e105a",
    );
    expect(within(deliveries).getByText("Commission-free")).toBeInTheDocument();
  });

  it("marks paid with the exact amount, reference and proof, and reuses the upload on a retry", async () => {
    api.uploadPayoutReceipt.mockResolvedValue({ fileId: "file_receipt" });
    api.markRiderPayoutPaid
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce({ payout: payout({ status: "paid" }), replayed: false });
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Mark as paid" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Mark ₱178.00 to Test Rider A as paid?")).toBeInTheDocument();
    expect(within(dialog).getByText(/GRIDGO does not send this money/)).toBeInTheDocument();

    // Nothing is filled in: each missing piece is named, and nothing is sent.
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark as paid" }));
    expect(within(dialog).getByText("Type the amount you sent, from the receipt.")).toBeInTheDocument();
    expect(within(dialog).getByText("Add the receipt screenshot.")).toBeInTheDocument();
    expect(api.uploadPayoutReceipt).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByLabelText("Amount you sent (₱)"), "178");
    await userEvent.type(within(dialog).getByLabelText("Transfer reference"), " TRANSFER-123 ");
    await userEvent.upload(
      within(dialog).getByLabelText("Proof of transfer"),
      new File(["png"], "receipt.png", { type: "image/png" }),
    );
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /I sent ₱178\.00 to Test Rider A Wallet once/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark as paid" }));
    expect(await within(dialog).findByText(/connection dropped/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Mark as paid" }));
    await waitFor(() => expect(api.markRiderPayoutPaid).toHaveBeenCalledTimes(2));
    expect(api.uploadPayoutReceipt).toHaveBeenCalledTimes(1);
    const [first, second] = api.markRiderPayoutPaid.mock.calls;
    expect(first[0]).toMatchObject({ id: "rpo_1", simulated: false });
    expect(first[1]).toEqual({ amountMinor: 17800, reference: "TRANSFER-123", receiptFileId: "file_receipt" });
    expect(second[1]).toEqual(first[1]);
    expect(await screen.findByText(/Marked paid: ₱178\.00 to Test Rider A/)).toBeInTheDocument();
  });

  it("marks failed only with a reason and the no-money tick", async () => {
    api.markRiderPayoutFailed.mockResolvedValue({ payout: payout({ status: "failed" }), replayed: false });
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Mark failed" }));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark failed" }));
    expect(within(dialog).getByText("Write what happened.")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("What happened"), "Wallet rejected the QR");
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark failed" }));
    expect(within(dialog).getByText("Tick that no money was sent.")).toBeInTheDocument();
    expect(api.markRiderPayoutFailed).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("checkbox", { name: /no money was sent/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Mark failed" }));
    await waitFor(() => expect(api.markRiderPayoutFailed).toHaveBeenCalledTimes(1));
    expect(api.markRiderPayoutFailed.mock.calls[0][1]).toBe("Wallet rejected the QR");
    expect(await screen.findByText(/Marked failed\. Test Rider A's ₱178\.00 stays to be paid/)).toBeInTheDocument();
  });

  it("will not mark a payout paid while a rider dispute holds it", async () => {
    api.listRiderPayouts.mockResolvedValue(
      list([
        payout({
          blockedReason: "rider_dispute_open",
          orders: [{ ...payout().orders[0], onHold: true }],
          deliveryCount: 1,
          amountMinor: 8000,
        }),
      ]),
    );
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    const slip = await screen.findByTestId("rider-payout-slip");
    expect(within(slip).getByRole("alert")).toHaveTextContent(/open dispute where the rider may be at fault/);
    expect(within(slip).getByRole("button", { name: "Mark as paid" })).toBeDisabled();
    expect(within(slip).getByRole("button", { name: "Mark failed" })).toBeEnabled();
    expect(within(screen.getByRole("list", { name: "What this pays for" })).getByText("On hold")).toBeInTheDocument();
  });
});

describe("Riders: recorded payouts", () => {
  it("shows the reference, time and proof of a paid payout, with no actions", async () => {
    at("tab=riders&status=paid&payout=rpo_1");
    api.getFileDownloadUrl.mockResolvedValue("https://files.test/receipt.png");
    api.listRiderPayouts.mockResolvedValue(
      list([
        payout({
          status: "paid",
          paidAt: `${todayManila}T09:00:00.000Z`,
          reference: "TRANSFER-123",
          receiptFileId: "file_receipt",
        }),
      ]),
    );
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    const slip = await screen.findByTestId("rider-payout-slip");
    expect(within(slip).getAllByText("TRANSFER-123").length).toBeGreaterThan(0);
    expect(within(slip).getByText("Proof of transfer")).toBeInTheDocument();
    expect(within(slip).queryByRole("button", { name: "Mark as paid" })).toBeNull();
  });

  it("explains a payout that failed for want of a QR", async () => {
    at("tab=riders&status=failed&payout=rpo_1");
    api.listRiderPayouts.mockResolvedValue(
      list([
        payout({
          status: "failed",
          payoutAccount: null,
          failedAt: `${todayManila}T08:00:01.000Z`,
          failureCode: "missing_payout_qr",
          failureMessage: "We couldn't pay you today. Check your payout QR.",
        }),
      ]),
    );
    render(<ShopMoneyDesk base="/ops" superAdmin={false} />);
    const slip = await screen.findByTestId("rider-payout-slip");
    expect(within(slip).getByText("No payout QR")).toBeInTheDocument();
    expect(within(slip).getByText(/no usable payout QR at the payout time/)).toBeInTheDocument();
    expect(within(slip).getByText("We couldn't pay you today. Check your payout QR.")).toBeInTheDocument();
  });
});
