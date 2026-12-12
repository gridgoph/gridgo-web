// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ShopSummary } from "@/lib/api/types";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { readShopMoney, readShopMoneySchedule } from "@/lib/supplier-money";

const api = vi.hoisted(() => ({
  listJobs: vi.fn(),
  listIssues: vi.fn(),
  getMyShopMoney: vi.fn(),
  getShopMoneySchedule: vi.fn(),
  getMyPayoutAccount: vi.fn(),
}));

vi.stubGlobal("React", React);

class FakePointerEvent extends MouseEvent {
  constructor(type: string, params: MouseEventInit = {}) {
    super(type, params);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

// Verification has its own tests; here the shop is verified and quiet.
vi.mock("@/components/shop-verification/useShopVerification", () => ({
  useShopVerification: () => ({ state: { kind: "loading" }, reload: vi.fn() }),
}));

vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return { ...actual, ...api };
});

import SupplierPayoutsPage from "@/app/supplier/payouts/page";

/** Monday 23 Nov 2026, 10:00 Manila: a business day, before the 4 PM run. */
const MONDAY_10AM = new Date("2026-11-23T02:00:00.000Z");
/** The same day, 7:00 PM Manila: past the 6 PM deadline. */
const MONDAY_7PM = new Date("2026-11-23T11:00:00.000Z");

const SCHEDULE = readShopMoneySchedule({
  payoutTime: "16:00",
  minimumMinor: 10000,
  payDeadline: "18:00",
  reminderTime: "17:00",
  bonusRateBps: 2000,
  bonusDays: 7,
  bonusCapMinor: 50000,
});

const BALANCES = {
  owedMinor: 14400,
  owingMinor: 2300,
  netMinor: 12100,
  paidMinor: 6000,
  overdue: false,
  paused: false,
  nextPayoutAt: "2026-11-23T08:00:00.000Z",
};

function bonus(amountMinor: number) {
  return {
    amountMinor,
    firstOrderAt: "2026-11-20T02:00:00.000Z",
    days: 7,
    rateBps: 2000,
    capMinor: 50000,
  };
}

function money(overrides: Record<string, unknown> = {}) {
  return readShopMoney({
    balances: BALANCES,
    policy: { counterCashEnabled: false, version: 0 },
    history: [
      { id: "l1", kind: "entitlement", orderId: "ord_7c20aa11bb22", at: "2026-11-21T05:52:00.000Z", owedDeltaMinor: 7200, owingDeltaMinor: 0, data: {} },
      { id: "l2", kind: "payout", orderId: null, at: "2026-11-21T08:02:00.000Z", owedDeltaMinor: -6000, owingDeltaMinor: 0, data: { reference: "TX-7741" } },
      { id: "l3", kind: "recovery_due", orderId: null, at: "2026-11-21T09:00:00.000Z", owedDeltaMinor: 0, owingDeltaMinor: 2300 },
    ],
    jobs: [
      { orderId: "ord_7c20aa11bb22", createdAt: "2026-11-21T05:00:00.000Z", clientPayment: { methods: ["in_app_qr", "voucher"], settlement: "daily" }, shopPayMinor: 7200, bonus: null },
    ],
    earningsByDay: { "2026-11-21": 7200, "2026-11-20": 4000 },
    paymentMethods: { in_app_qr: 1, voucher: 1 },
    payGridgo: null,
    ...overrides,
  });
}

const OWING = {
  balances: { ...BALANCES, owedMinor: 0, owingMinor: 3800, netMinor: -3800 },
  payGridgo: {
    requestId: "pg_1",
    amountMinor: 3800,
    reference: "GG-PAY-7Q2K",
    deadlineAt: "2026-11-23T10:00:00.000Z",
    qrImageUrl: "/public/payment-qr?v=file_1",
    confirmation: "manual",
  },
};

function renderPage(shop: Partial<ShopSummary> | null = null) {
  return render(
    <ShopAccessProvider shop={shop as ShopSummary | null}>
      <SupplierPayoutsPage />
    </ShopAccessProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(MONDAY_10AM);
  api.listJobs.mockResolvedValue([]);
  api.listIssues.mockResolvedValue([]);
  api.getShopMoneySchedule.mockResolvedValue(SCHEDULE);
  api.getMyPayoutAccount.mockResolvedValue(null);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("Money for the shop Owner", () => {
  it("shows both balances, the net and the next payout rule for a positive net", async () => {
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();

    const card = await screen.findByTestId("shop-balances");
    expect(within(card).getByTestId("balance-owed")).toHaveTextContent("GRIDGO owes you");
    expect(within(card).getByTestId("balance-owed")).toHaveTextContent("₱144.00");
    expect(within(card).getByTestId("balance-owing")).toHaveTextContent("You owe GRIDGO");
    expect(within(card).getByTestId("balance-owing")).toHaveTextContent("₱23.00");
    expect(within(card).getByTestId("balance-net")).toHaveTextContent("GRIDGO pays you");
    expect(within(card).getByTestId("balance-net")).toHaveTextContent("₱121.00");
    expect(within(card).getByTestId("next-payout")).toHaveTextContent(
      "The cash-out sends what of this is ready to release, if it is ₱100.00 or more, to your payout QR. GRIDGO pays the transfer fee.",
    );
    // The net sits in the cash-out tile, under GRIDGO's own time.
    expect(within(card).getByTestId("next-cash-out")).toContainElement(
      within(card).getByTestId("balance-net"),
    );
    expect(within(card).getByTestId("next-cash-out-when")).toHaveTextContent("today, 4:00 PM");
    // Nothing owed: no Pay GRIDGO and no yellow on the card.
    expect(screen.queryByTestId("pay-gridgo-open")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();

    // How you earn is built from GRIDGO's schedule.
    expect(screen.getByTestId("how-you-earn")).toHaveTextContent(
      "GRIDGO pays you at 4:00 PM on business days, to your payout QR. ₱100.00 minimum",
    );
    expect(screen.getByTestId("how-you-earn")).toHaveTextContent(
      "Launch week: +20% on your shop pay for 7 days from your first order, up to ₱500.00.",
    );

    // Week activity: methods, days, jobs and history.
    expect(screen.getByTestId("client-payment-methods")).toHaveTextContent("Paid in app");
    expect(screen.getByTestId("client-payment-methods")).toHaveTextContent(
      "A job paid partly by voucher counts under both.",
    );
    expect(screen.getByTestId("earned-per-day")).toHaveTextContent("₱72.00");
    const jobRow = screen.getByTestId("money-job-ord_7c20aa11bb22");
    expect(jobRow).toHaveAttribute("href", "/supplier/jobs/ord_7c20aa11bb22");
    expect(jobRow).toHaveTextContent("Paid in app + voucher");
    expect(jobRow).toHaveTextContent("Paid daily");
    expect(screen.getByTestId("money-history")).toHaveTextContent("Sent to your payout QR");
    expect(screen.getByTestId("money-history")).toHaveTextContent("ref TX-7741");

    // The staged statement stays below, under its own heading.
    expect(await screen.findByTestId("staged-heading")).toHaveTextContent("Jobs paid in parts");
    expect(api.getMyShopMoney).toHaveBeenCalledWith("week");
  });

  it("reads the month when the Owner switches the period", async () => {
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    await screen.findByTestId("shop-balances");
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    await waitFor(() => expect(api.getMyShopMoney).toHaveBeenCalledWith("month"));
  });

  it("filters the history", async () => {
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    const history = await screen.findByTestId("money-history");
    await userEvent.click(screen.getByRole("button", { name: "You owe" }));
    expect(history).toHaveTextContent("Owed to GRIDGO");
    expect(history).not.toHaveTextContent("Sent to your payout QR");
  });

  it("says a net under the minimum rolls over", async () => {
    api.getMyShopMoney.mockResolvedValue(
      money({ balances: { ...BALANCES, owedMinor: 6000, owingMinor: 0, netMinor: 6000 } }),
    );
    renderPage();
    expect(await screen.findByTestId("next-payout")).toHaveTextContent(
      "Under the ₱100.00 minimum, so it waits and is added to the next one.",
    );
  });

  it("asks a shop with a negative net to pay GRIDGO before 6 PM", async () => {
    api.getMyShopMoney.mockResolvedValue(money(OWING));
    renderPage();

    const due = await screen.findByTestId("pay-gridgo-due");
    expect(due).toHaveTextContent("Pay GRIDGO ₱38.00");
    expect(due).toHaveTextContent(
      "Due today, 6:00 PM. If it is not paid by then, new orders pause until it is.",
    );
    expect(screen.getByTestId("balance-net")).toHaveTextContent("You pay GRIDGO");
    expect(screen.queryByTestId("next-payout")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Pay ₱38.00" }));
    const dialog = await screen.findByTestId("pay-gridgo-dialog");
    expect(within(dialog).getByTestId("pay-gridgo-amount")).toHaveTextContent("₱38.00");
    expect(within(dialog).getByTestId("pay-gridgo-reference")).toHaveTextContent("GG-PAY-7Q2K");
    expect(within(dialog).getByRole("img", { name: "GRIDGO's QR Ph code" })).toHaveAttribute(
      "src",
      expect.stringContaining("/public/payment-qr?v=file_1"),
    );
    expect(dialog).toHaveTextContent("Due today, 6:00 PM.");
    expect(dialog).toHaveTextContent("The GRIDGO team checks the payment arrived and confirms it.");
    expect(dialog).not.toHaveTextContent(/automatic/i);
  });

  it("copies the Pay GRIDGO reference", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    api.getMyShopMoney.mockResolvedValue(money(OWING));
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Pay ₱38.00" }));
    await userEvent.click(await screen.findByTestId("pay-gridgo-copy"));
    expect(writeText).toHaveBeenCalledWith("GG-PAY-7Q2K");
    expect(await screen.findByTestId("pay-gridgo-copy")).toHaveTextContent("Reference copied");
  });

  it("says new orders are paused after 6 PM, and what still works", async () => {
    vi.setSystemTime(MONDAY_7PM);
    api.getMyShopMoney.mockResolvedValue(
      money({ ...OWING, balances: { ...OWING.balances, overdue: true, paused: true } }),
    );
    renderPage();

    const paused = await screen.findByTestId("pay-gridgo-paused");
    expect(paused).toHaveTextContent("New orders are paused");
    expect(paused).toHaveTextContent(
      "You owe GRIDGO ₱38.00. Jobs you already accepted can still be finished. New orders come back once the GRIDGO team confirms your payment.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Pay ₱38.00" }));
    const dialog = await screen.findByTestId("pay-gridgo-dialog");
    expect(dialog).toHaveTextContent("New orders are paused until the GRIDGO team confirms this payment.");
    expect(dialog).toHaveTextContent("new orders reopen then.");
  });

  it("asks the team for the QR when GRIDGO has none on file", async () => {
    api.getMyShopMoney.mockResolvedValue(
      money({ ...OWING, payGridgo: { ...OWING.payGridgo, qrImageUrl: null } }),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Pay ₱38.00" }));
    expect(await screen.findByText("Ask the GRIDGO team in chat for the QR.")).toBeInTheDocument();
  });

  it("shows the launch bonus during launch week, per job too", async () => {
    api.getMyShopMoney.mockResolvedValue(
      money({
        jobs: [
          { orderId: "ord_aa", createdAt: "2026-11-22T05:00:00.000Z", clientPayment: { methods: ["in_app_qr"], settlement: "daily" }, shopPayMinor: 7200, bonus: bonus(1440) },
          { orderId: "ord_bb", createdAt: "2026-11-21T05:00:00.000Z", clientPayment: { methods: ["in_app_qr"], settlement: "staged" }, shopPayMinor: 7200, bonus: bonus(1440) },
        ],
      }),
    );
    renderPage();

    const card = await screen.findByTestId("launch-bonus");
    expect(within(card).getByTestId("launch-bonus-total")).toHaveTextContent("+₱28.80");
    expect(within(card).getByTestId("launch-bonus-line")).toHaveTextContent(
      "+20% on your shop pay until Fri, 27 Nov, 10:00 AM, up to ₱500.00 in all.",
    );
    expect(card).toHaveTextContent("₱28.80 of ₱500.00 · 2 jobs");
    expect(within(card).getByRole("meter")).toHaveAttribute("aria-valuenow", "28.8");
    expect(screen.getByTestId("money-job-ord_aa")).toHaveTextContent("+₱14.40 launch bonus");
    expect(screen.getByTestId("money-job-ord_bb")).toHaveTextContent("Paid in parts");
  });

  it("says when the launch bonus reached its cap", async () => {
    api.getMyShopMoney.mockResolvedValue(
      money({
        jobs: [
          { orderId: "ord_aa", createdAt: "2026-11-22T05:00:00.000Z", clientPayment: { methods: ["in_app_qr"], settlement: "daily" }, shopPayMinor: 250000, bonus: bonus(50000) },
        ],
      }),
    );
    renderPage();
    const card = await screen.findByTestId("launch-bonus");
    expect(within(card).getByTestId("launch-bonus-line")).toHaveTextContent(
      "You reached the ₱500.00 launch bonus cap. Jobs keep paying your usual shop pay.",
    );
  });

  it("draws Money as before when GRIDGO does not offer the route", async () => {
    api.getMyShopMoney.mockResolvedValue(null);
    api.getShopMoneySchedule.mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText(/You are paid in parts of your own price/)).toBeInTheDocument();
    await waitFor(() => expect(api.getMyShopMoney).toHaveBeenCalled());
    expect(screen.queryByTestId("shop-balances")).toBeNull();
    expect(screen.queryByTestId("staged-heading")).toBeNull();
    expect(screen.queryByTestId("how-you-earn")).toBeNull();
  });
});

describe("Staff, Managers and PIN workers", () => {
  it.each([
    ["Staff", { id: "shop_1", role: "staff" }],
    ["a Manager", { id: "shop_1", role: "manager" }],
    ["a PIN worker on the Owner's shop PC", { id: "shop_1", role: "owner", worker: { pinStaffId: "p1", name: "Worker", role: "staff" } }],
  ])("never reads %s's shop money or shows an amount", async (_who, shop) => {
    api.getMyShopMoney.mockResolvedValue(money(OWING));
    renderPage(shop as Partial<ShopSummary>);
    await screen.findByText(/You are paid in parts of your own price/);
    expect(api.getMyShopMoney).not.toHaveBeenCalled();
    expect(api.getShopMoneySchedule).not.toHaveBeenCalled();
    expect(api.getMyPayoutAccount).not.toHaveBeenCalled();
    expect(screen.queryByTestId("shop-balances")).toBeNull();
    expect(screen.queryByTestId("next-cash-out")).toBeNull();
    expect(screen.queryByTestId("qr-cash-out")).toBeNull();
    expect(screen.queryByText(/GRIDGO owes you/)).toBeNull();
  });
});

/** The shipped calendar fields `GET /settings` sends beside the times. */
const CALENDAR = {
  businessWeekdays: [1, 2, 3, 4, 5],
  holidays: [],
  extraBusinessDates: [],
  weeklyNettingEnabled: false,
  overduePauseEnabled: false,
  weeklyDueWeekday: 1,
  weeklyDueTime: "23:59",
};

function scheduleWith(overrides: Record<string, unknown> = {}) {
  return readShopMoneySchedule({
    payoutTime: "16:00",
    minimumMinor: 10000,
    payDeadline: "18:00",
    reminderTime: "17:00",
    bonusRateBps: 2000,
    bonusDays: 7,
    bonusCapMinor: 50000,
    ...CALENDAR,
    ...overrides,
  });
}

function job(extra: Record<string, unknown>) {
  return {
    title: "Document printing, A4",
    clientId: "client_1",
    supplierId: "shop_1",
    timeline: [],
    payoutHold: false,
    payoutMilestones: [],
    createdAt: "2026-11-23T00:00:00.000Z",
    updatedAt: "2026-11-23T01:00:00.000Z",
    ...extra,
  };
}

const EXPRESS_DONE = job({
  id: "ord_e1a2b3c4d5e6",
  state: "completed",
  orderType: "express",
  clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
  payoutMilestones: [
    { code: "delivered", label: "Express delivered", sharePercent: 100, releaseRequires: "delivery_proof", amountMinor: 7500, status: "pending", pofFileIds: [] },
  ],
});
const EXPRESS_CASH = job({
  id: "ord_c4c4c4c4c4c4",
  title: "Document printing, colour",
  state: "ready_for_dispatch",
  orderType: "express",
  fulfillmentMode: "pickup",
  clientPayment: { methods: ["counter_cash"], settlement: "daily" },
  expressOrder: { counterCollection: { amountMinor: 14400 } },
});
const REGULAR = job({
  id: "ord_7c41a90b22d8",
  title: "Flyers, A5",
  state: "production",
  clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
  supplierPriceMinor: 100000,
  payoutPlanVersion: 2,
  payoutMilestones: [
    { code: "production_started", label: "Start of production", sharePercent: 40, releaseRequires: "shop_proof", amountMinor: 40000, status: "released", pofFileIds: ["f1"], releasedAt: "2026-11-22T05:00:00.000Z" },
    { code: "delivered", label: "Delivered", sharePercent: 35, releaseRequires: "delivery_proof", amountMinor: 35000, status: "pending_pof", pofFileIds: [] },
    { code: "issue_window", label: "Issue window closed", sharePercent: 25, releaseRequires: "issue_window_closed", amountMinor: 25000, status: "pending", pofFileIds: [] },
  ],
});

describe("Money in the redesign's shape", () => {
  it("shows the next QR cash-out from GRIDGO's time with a countdown, the fee deadline and where GRIDGO pays", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.getMyPayoutAccount.mockResolvedValue({
      supplierId: "shop_1",
      provider: "gcash",
      accountName: "Sample Print Shop",
      accountNumber: "+639170004821",
      institution: null,
      qr: null,
      version: 1,
      updatedAt: "2026-11-01T00:00:00.000Z",
    });
    api.listJobs.mockResolvedValue([EXPRESS_DONE, EXPRESS_CASH, REGULAR]);
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();

    const next = await screen.findByTestId("next-cash-out");
    expect(next).toHaveTextContent("Next cash-out");
    // The figure is captioned as the balance, never as the next transfer.
    expect(next).not.toHaveTextContent("Next QR cash-out");
    expect(within(next).getByTestId("next-cash-out-when")).toHaveTextContent("today, 4:00 PM (in 6 h)");
    // GRIDGO's net, never a sum of jobs worked out on the page.
    expect(within(next).getByTestId("balance-net")).toHaveTextContent(
      "₱121.00Your balance after cash fees: GRIDGO pays you",
    );
    expect(screen.getByTestId("balance-owing")).toHaveTextContent(
      "GRIDGO fee from cash orders, settle by 6:00 PM on cash-out days",
    );
    const destination = await screen.findByTestId("payout-destination");
    await waitFor(() => expect(destination).toHaveTextContent("GCash, Sample Print Shop"));
    expect(destination).toHaveTextContent("Ending in 4821");
    expect(destination).not.toHaveTextContent("+63917");
    expect(within(destination).getByRole("link", { name: "Change" })).toHaveAttribute("href", "/supplier/payout-account");

    // Daily-paid jobs: QR in the cash-out list, counter cash with GRIDGO's figure.
    const qr = screen.getByTestId("qr-cash-out");
    expect(qr).toHaveTextContent("GRIDGO sends what you finished at 4:00 PM, Monday to Friday");
    expect(within(qr).getByTestId("money-row-ord_e1a2b3c4d5e6")).toHaveTextContent("Finished, not sent yet");
    expect(within(qr).getByTestId("money-row-ord_e1a2b3c4d5e6")).toHaveAttribute(
      "href",
      "/supplier/jobs/ord_e1a2b3c4d5e6",
    );
    const cash = screen.getByTestId("counter-cash");
    expect(within(cash).getByTestId("money-row-ord_c4c4c4c4c4c4")).toHaveTextContent("Collect ₱144.00");
    expect(cash).toHaveTextContent("anything left is due by 6:00 PM that day, or new orders pause.");

    // The staged list keeps only the staged job, its parts in the API's order.
    const staged = await screen.findByTestId("staged-jobs");
    expect(within(staged).queryByTestId("staged-job-ord_e1a2b3c4d5e6")).toBeNull();
    const regular = within(staged).getByTestId("staged-job-ord_7c41a90b22d8");
    // Open job stays a link to the job page, so a new tab still works.
    expect(within(regular).getByRole("link", { name: "Open job" })).toHaveAttribute(
      "href",
      "/supplier/jobs/ord_7c41a90b22d8",
    );
    const parts = within(regular).getByRole("list", { name: "Parts of your pay" });
    expect(within(parts).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^40% · Start of production₱400\.00Released/),
      expect.stringMatching(/^35% · Delivered₱350\.00/),
      expect.stringMatching(/^25% · Issue window closed₱250\.00/),
    ]);
  });

  it("says tomorrow once today's cut-off has passed", async () => {
    vi.setSystemTime(MONDAY_7PM);
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.getMyShopMoney.mockResolvedValue(
      money({ balances: { ...BALANCES, nextPayoutAt: "2026-11-24T08:00:00.000Z" } }),
    );
    renderPage();
    expect(await screen.findByTestId("next-cash-out-when")).toHaveTextContent("tomorrow, 4:00 PM");
  });

  it("names the Monday run on a weekend", async () => {
    // Saturday 28 Nov 2026, 10:00 Manila. An older read without nextPayoutAt.
    vi.setSystemTime(new Date("2026-11-28T02:00:00.000Z"));
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.getMyShopMoney.mockResolvedValue(money({ balances: { ...BALANCES, nextPayoutAt: null } }));
    renderPage();
    expect(await screen.findByTestId("next-cash-out-when")).toHaveTextContent("Mon, 30 Nov, 4:00 PM");
  });

  it("says weekly when GRIDGO nets cash fees weekly", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith({ weeklyNettingEnabled: true, overduePauseEnabled: true }));
    api.listJobs.mockResolvedValue([EXPRESS_CASH]);
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    const owing = await screen.findByTestId("balance-owing");
    expect(owing).toHaveTextContent("GRIDGO fee from cash orders, settle weekly by Monday 11:59 PM");
    const cash = await screen.findByTestId("counter-cash");
    expect(cash).toHaveTextContent("The fee settles weekly");
    expect(screen.getByTestId("qr-cash-out")).toHaveTextContent("once a week, Mondays at 4:00 PM");
    // No minimum on the weekly run, in the list or under the balance.
    expect(screen.getByTestId("qr-cash-out")).not.toHaveTextContent("Under ₱100.00");
    expect(screen.getByTestId("next-cash-out")).not.toHaveTextContent("₱100.00 or more");
  });

  it("says cash on counter is off when GRIDGO has it off for the shop", async () => {
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    expect(await screen.findByTestId("counter-cash")).toHaveTextContent(
      "Cash on counter is off for your shop.",
    );
  });

  it("does not promise finished jobs as a transfer when GRIDGO owes nothing", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.listJobs.mockResolvedValue([EXPRESS_DONE]);
    api.getMyShopMoney.mockResolvedValue(money(OWING));
    renderPage();
    const next = await screen.findByTestId("next-cash-out");
    await screen.findByTestId("money-row-ord_e1a2b3c4d5e6");
    // ₱75.00 of finished work exists, but GRIDGO's net is what the tile shows.
    expect(next).not.toHaveTextContent("₱75.00");
    expect(within(next).getByTestId("balance-net")).toHaveTextContent("₱38.00Your balance: You pay GRIDGO");
    expect(screen.getByTestId("balance-owed")).toHaveTextContent("₱0.00");
    expect(screen.getByTestId("money-row-ord_e1a2b3c4d5e6")).toHaveTextContent(
      "Finished, not sent yet",
    );
  });
});

describe("Money says what its figures are (QA W2, W3, N1)", () => {
  const OFFER_ID = "ord_0ffe70ffe701";
  const CASH_ID = "ord_ca5hca5hca5h";
  /** A Regular offer the client paid for and the shop has not answered yet. */
  const OFFER = job({
    id: OFFER_ID,
    title: "Flyers, A5",
    state: "supplier_assigned",
    clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
    shopAcceptance: {
      supplierId: "shop_1",
      assignedAt: "2026-11-23T01:30:00.000Z",
      deadlineAt: "2026-11-23T02:30:00.000Z",
      workingMinutes: 60,
      status: "pending",
    },
  });
  /** Counter cash, handed over and collected. */
  const CASH_COLLECTED = job({
    id: CASH_ID,
    title: "Document printing, colour",
    state: "completed",
    orderType: "express",
    fulfillmentMode: "pickup",
    clientPayment: { methods: ["counter_cash"], settlement: "daily" },
    expressOrder: { status: "picked_up", pickedUpAt: "2026-11-23T01:00:00.000Z" },
  });
  const offerHistory = [
    { id: "e1", kind: "entitlement", orderId: OFFER_ID, at: "2026-11-23T01:30:00.000Z", owedDeltaMinor: 100000, owingDeltaMinor: 0, data: {} },
    { id: "e2", kind: "bonus_award", orderId: OFFER_ID, at: "2026-11-23T01:30:00.000Z", owedDeltaMinor: 20000, owingDeltaMinor: 0, data: { waiveCounterFee: true } },
  ];

  it("says how much of GRIDGO owes you waits on offers not accepted yet, and that the cash-out leaves it out", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.listJobs.mockResolvedValue([EXPRESS_DONE, OFFER]);
    api.getMyShopMoney.mockResolvedValue(
      money({
        balances: { ...BALANCES, owedMinor: 127500, owingMinor: 0, netMinor: 127500 },
        history: offerHistory,
      }),
    );
    renderPage();
    const owed = await screen.findByTestId("balance-owed");
    await waitFor(() =>
      expect(owed).toHaveTextContent(
        "Your shop pay on paid orders, not sent yet. ₱1,200.00 of it is on 1 offer you have not accepted yet.",
      ),
    );
    expect(owed).not.toHaveTextContent("accepted jobs");
    const balance = screen.getByTestId("next-payout");
    expect(balance).toHaveTextContent(
      "Pay on offers you have not accepted yet is counted here, but the cash-out does not send it.",
    );
    expect(balance).not.toHaveTextContent("are not in it");
  });

  it("says nothing about offers when none are waiting", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.listJobs.mockResolvedValue([EXPRESS_DONE]);
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    await screen.findByTestId("money-row-ord_e1a2b3c4d5e6");
    expect(screen.getByTestId("balance-owed")).toHaveTextContent(
      "Your shop pay on paid orders, not sent yet.",
    );
    expect(screen.getByTestId("balance-owed")).not.toHaveTextContent("offer");
    expect(screen.getByTestId("next-payout")).not.toHaveTextContent(/offers/i);
  });

  it("titles the QR list and How you earn with the daily rhythm when GRIDGO pays daily", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    const qr = await screen.findByTestId("qr-cash-out");
    expect(within(qr).getByRole("heading", { level: 2 })).toHaveTextContent("QR orders: daily cash-out");
    expect(screen.getByTestId("how-you-earn")).toHaveTextContent("Express jobs are paid daily");
  });

  it("titles the QR list and How you earn with the Monday run under weekly netting, never daily", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith({ weeklyNettingEnabled: true, overduePauseEnabled: true }));
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    const qr = await screen.findByTestId("qr-cash-out");
    expect(within(qr).getByRole("heading", { level: 2 })).toHaveTextContent("QR orders: weekly cash-out");
    expect(qr).toHaveTextContent("once a week, Mondays at 4:00 PM");
    const how = screen.getByTestId("how-you-earn");
    expect(how).toHaveTextContent("GRIDGO pays you once a week, Mondays at 4:00 PM");
    expect(how).not.toHaveTextContent(/daily|business days/);
  });

  it("says a collected job's counter fee was waived for launch week", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.listJobs.mockResolvedValue([CASH_COLLECTED]);
    api.getMyShopMoney.mockResolvedValue(
      money({
        history: [
          { id: "b1", kind: "bonus_award", orderId: CASH_ID, at: "2026-11-23T00:00:00.000Z", owedDeltaMinor: 600, owingDeltaMinor: 0, data: { waiveCounterFee: true } },
        ],
      }),
    );
    renderPage();
    const row = await screen.findByTestId(`money-row-${CASH_ID}`);
    expect(row).toHaveTextContent("Collected");
    expect(row).toHaveTextContent("No GRIDGO fee: waived for launch week");
    expect(row).not.toHaveTextContent("The fee is in You owe GRIDGO");
  });

  it("keeps the fee words when GRIDGO charged it, by the schedule's rhythm", async () => {
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith());
    api.listJobs.mockResolvedValue([CASH_COLLECTED]);
    api.getMyShopMoney.mockResolvedValue(money());
    renderPage();
    expect(await screen.findByTestId(`money-row-${CASH_ID}`)).toHaveTextContent(
      "The fee is in You owe GRIDGO",
    );
    cleanup();
    api.getShopMoneySchedule.mockResolvedValue(scheduleWith({ weeklyNettingEnabled: true }));
    renderPage();
    expect(await screen.findByTestId(`money-row-${CASH_ID}`)).toHaveTextContent(
      "The fee settles at the Monday cash-out",
    );
  });
});
