// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Order } from "@/lib/api/types";
import { escrowStages } from "@/test/payout-plans";

const m = vi.hoisted(() => ({
  getOrder: vi.fn(),
  transition: vi.fn(),
  accept: vi.fn(),
  decline: vi.fn(),
  schedule: vi.fn(),
  pickup: vi.fn(),
  push: vi.fn(),
  pathname: "/supplier/board",
}));

vi.stubGlobal("React", React);
class FakePointerEvent extends MouseEvent {}
vi.stubGlobal("PointerEvent", FakePointerEvent);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: m.push }),
  usePathname: () => m.pathname,
  useParams: () => ({}),
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("@/lib/api/client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client");
  return {
    ...actual,
    getOrder: m.getOrder,
    transitionOrder: m.transition,
    acceptExpressJob: m.accept,
    declineJob: m.decline,
    getShopMoneySchedule: m.schedule,
    enterExpressPickupCode: m.pickup,
  };
});

import { ApiError } from "@/lib/api/client";
import type { ShopSummary } from "@/lib/api/types";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { TicketDrawerProvider, useTicketDrawer } from "../TicketDrawer";

function base(over: Partial<Order>): Order {
  return {
    id: "ord_3ff0128e105a",
    clientId: "c1",
    supplierId: "user_supplier",
    riderId: null,
    state: "production",
    title: "Document printing",
    deadline: null,
    address: "",
    deliveryFeeMinor: 0,
    totalMinor: 0,
    paymentMethod: null,
    paymentStatus: "paid",
    promisedDate: null,
    artworkName: null,
    createdAt: "2026-12-11T01:00:00.000Z",
    updatedAt: "2026-12-11T01:00:00.000Z",
    timeline: [],
    ...over,
  } as Order;
}

function expressOffer(): Order {
  return base({
    state: "supplier_assigned",
    title: "Document printing, A4",
    orderType: "express",
    fulfillmentMode: "pickup",
    paymentClassification: "in_app",
    clientPayment: { methods: ["in_app_qr"], settlement: "daily" },
    supplierPriceMinor: 7_500,
    shopAcceptance: {
      supplierId: "user_supplier",
      assignedAt: new Date(Date.now() - 15_000).toISOString(),
      deadlineAt: new Date(Date.now() + 45_000).toISOString(),
      workingMinutes: 1,
      status: "pending",
    },
    expressOrder: {
      acceptBy: new Date(Date.now() + 45_000).toISOString(),
      printSettings: [
        { fileId: "file_a", pages: { printed: 25, total: 25 }, copies: 1, paper: "a4", colour: "bw", sides: "one" },
      ],
    },
  });
}

function regularStaged(): Order {
  return base({
    id: "ord_regular_1",
    state: "supplier_assigned",
    title: "Event lanyards with ID",
    quantity: 300,
    unit: "piece",
    size: "ID size",
    supplierSubtotalMinor: 1_650_000,
    readyBy: "2026-12-12T07:00:00.000Z",
    clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
    payoutPlanVersion: 2,
    payoutMilestones: escrowStages(),
  });
}

function handoverReview(): Order {
  return base({
    id: "ord_review_1",
    state: "supplier_self_qc",
    title: "Acrylic award plaques",
    handoverFlow: "rider_packs",
    shopHandover: {
      finished: {
        at: "2026-12-11T05:05:00.000Z",
        by: "user_supplier",
        supplierId: "user_supplier",
        photoFileIds: ["file_f1"],
      },
      review: null,
    },
    clientPayment: { methods: ["in_app_qr"], settlement: "staged" },
    payoutPlanVersion: 2,
    payoutMilestones: escrowStages(),
    actions: [
      {
        id: "act_1",
        action: "finished_photos_sent",
        at: "2026-12-11T05:05:00.000Z",
        actor: { userId: "u_ana", name: "Ana", role: "staff" },
      },
    ],
  } as Partial<Order>);
}

function readyExpressCash(): Order {
  return base({
    id: "ord_cash_1",
    state: "ready_for_dispatch",
    title: "Document printing, colour",
    orderType: "express",
    fulfillmentMode: "pickup",
    paymentClassification: "cash",
    clientPayment: { methods: ["counter_cash"], settlement: "daily" },
    supplierPriceMinor: 9_600,
    expressOrder: {
      status: "ready",
      printSettings: [
        { fileId: "file_c", pages: { printed: 12, total: 12 }, copies: 1, paper: "a4", colour: "colour", sides: "one" },
      ],
      counterCollection: { amountMinor: 11_520 },
    },
  });
}

function Opener({ id, onChange }: { id: string; onChange?: () => void }) {
  const { openTicket } = useTicketDrawer();
  return (
    <button type="button" onClick={() => openTicket(id, { onChange })}>
      Open {id}
    </button>
  );
}

async function openDrawer(
  order: Order,
  { shop = null, onChange }: { shop?: Partial<ShopSummary> | null; onChange?: () => void } = {},
) {
  m.getOrder.mockResolvedValue(order);
  const user = userEvent.setup();
  render(
    <ShopAccessProvider shop={shop as ShopSummary | null}>
      <TicketDrawerProvider>
        <Opener id={order.id} onChange={onChange} />
      </TicketDrawerProvider>
    </ShopAccessProvider>,
  );
  await user.click(screen.getByRole("button", { name: `Open ${order.id}` }));
  const drawer = await screen.findByRole("dialog");
  // The first open also loads the ticket action module.
  await within(drawer).findByRole("heading", { name: order.title }, { timeout: 4500 });
  return { user, drawer };
}

function step(drawer: HTMLElement, name: string) {
  return within(within(drawer).getByRole("list", { name: "Where this ticket is" }))
    .getByText(name)
    .closest("li");
}

beforeEach(() => {
  m.schedule.mockResolvedValue({ payoutTime: "16:00", payDeadline: "18:00" });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ticket drawer", () => {
  it("starts the read immediately and lets the shop close before it finishes", async () => {
    const order = regularStaged();
    let finish!: (order: Order) => void;
    m.getOrder.mockReturnValueOnce(
      new Promise<Order>((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    render(
      <TicketDrawerProvider>
        <Opener id={order.id} />
      </TicketDrawerProvider>,
    );
    expect(m.getOrder).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: `Open ${order.id}` }));
    expect(m.getOrder).toHaveBeenCalledExactlyOnceWith(order.id);
    expect(screen.getByRole("heading", { name: "Loading the ticket" })).toBeVisible();
    await user.keyboard("{Escape}");
    finish(order);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens an Express offer with its labels, clock and pay box, and accepts once", async () => {
    let finish: (value: unknown) => void = () => undefined;
    m.accept.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { user, drawer } = await openDrawer(expressOffer());

    const header = within(drawer).getByRole("heading", { name: "Document printing, A4" }).closest("header")!;
    expect(within(header).getByText("Express")).toBeVisible();
    expect(within(header).getByText("QR · GRIDGO pays you")).toBeVisible();
    expect(step(drawer, "New")).toHaveAttribute("aria-current", "step");
    expect(within(drawer).queryByText("GRIDGO checks")).not.toBeInTheDocument();
    expect(within(drawer).getByRole("timer")).toBeInTheDocument();
    expect(
      await within(drawer).findByText(
        "₱75.00 goes out in the daily cash-out at 4:00 PM, set by GRIDGO, once the order is done.",
      ),
    ).toBeVisible();

    // The drawer's one yellow step is the card's Accept, with no shortcut.
    const accept = within(drawer).getByRole("button", { name: /Accept/ });
    expect(accept).not.toHaveAttribute("aria-keyshortcuts");
    await user.dblClick(accept);
    expect(m.accept).toHaveBeenCalledTimes(1);
    expect(m.accept).toHaveBeenCalledWith("ord_3ff0128e105a", false);
    finish(undefined);
  });

  it("opens a Regular staged offer, drops a second press and keeps the 409 words", async () => {
    let refuse: (error: unknown) => void = () => undefined;
    m.transition.mockReturnValue(new Promise((_, reject) => (refuse = reject)));
    const { user, drawer } = await openDrawer(regularStaged());

    expect(within(drawer).getByText("Regular")).toBeVisible();
    expect(within(drawer).getByText("300 pieces · ID size")).toBeVisible();
    expect(within(drawer).getByText("A GRIDGO rider collects it from your shop")).toBeVisible();
    expect(within(drawer).getByRole("heading", { name: "GRIDGO pays you in parts · ₱16,500.00" })).toBeVisible();
    expect(
      within(drawer).getByText(
        "3 parts of your own price, each released by Operations once they have seen the proof for that stage.",
      ),
    ).toBeVisible();
    expect(m.schedule).not.toHaveBeenCalled();

    const actions = within(drawer).getByRole("group", { name: "Job actions" });
    const accept = within(actions).getByRole("button", { name: "Accept job" });
    await user.click(accept);
    await user.click(accept);
    expect(m.transition).toHaveBeenCalledTimes(1);
    expect(m.transition).toHaveBeenCalledWith("ord_regular_1", "payment_authorized", {
      note: "Accepted",
    });

    refuse(new ApiError(409, { error: "transition_not_allowed" }));
    expect(
      await within(drawer).findByText(
        "That step is no longer available for this job. Refresh to see where it stands.",
      ),
    ).toBeVisible();
    // Opened from the Board, the full page keeps the Board as its place.
    expect(within(drawer).getByRole("link", { name: "Open full page" })).toHaveAttribute(
      "href",
      "/supplier/jobs/ord_regular_1?from=board",
    );
  });

  it("puts a job GRIDGO is reviewing in GRIDGO checks, with who did what", async () => {
    const { drawer } = await openDrawer(handoverReview());

    expect(step(drawer, "GRIDGO checks")).toHaveAttribute("aria-current", "step");
    expect(step(drawer, "Printing")).toHaveAttribute("data-step", "done");
    expect(within(drawer).getByRole("heading", { name: "What happened" })).toBeVisible();
    expect(within(drawer).getByText("Ana · Staff")).toBeVisible();
    expect(within(drawer).queryByRole("button", { name: /Send finished work/ })).not.toBeInTheDocument();
  });

  it("keeps an approved job in GRIDGO checks with the checks step done and Ready next (QA X3)", async () => {
    const approved = handoverReview();
    approved.shopHandover = {
      ...approved.shopHandover!,
      review: { at: "2026-12-11T05:30:00.000Z", by: "ops_1", decision: "approved", note: "" },
    } as Order["shopHandover"];
    const { drawer } = await openDrawer(approved);

    expect(step(drawer, "GRIDGO checks")).toHaveAttribute("data-step", "done");
    expect(step(drawer, "Printing")).toHaveAttribute("data-step", "done");
    expect(step(drawer, "Ready")).toHaveAttribute("data-step", "next");
    expect(within(drawer).getByRole("button", { name: /Ready for rider pickup/ })).toBeVisible();
  });

  it("tells a cash-on-delivery shop the rider pays it in cash at pickup, never GRIDGO (QA X2)", async () => {
    const cash = base({
      id: "ord_cash_1",
      state: "supplier_assigned",
      title: "Flyers",
      quantity: 200,
      unit: "pack100",
      supplierSubtotalMinor: 40_000,
      clientPayment: { methods: ["cash_to_rider"], settlement: "staged" },
      payoutPlanVersion: 3,
      payoutMilestones: [
        { code: "cash_shop", label: "Cash paid at shop", sharePercent: 100, amountMinor: 40_000, status: "pending_pof", pofFileIds: [], releasedAt: null, releasedBy: null, releaseRequires: "cash_shop_receipt" },
      ],
    } as Partial<Order>);
    const { drawer } = await openDrawer(cash);

    expect(within(drawer).getByRole("heading", { name: "The rider pays you in cash · ₱400.00" })).toBeVisible();
    expect(within(drawer).getByText("The GRIDGO rider pays you ₱400.00 in cash at pickup.")).toBeVisible();
    expect(within(drawer).queryByText(/GRIDGO pays you/)).not.toBeInTheDocument();
    // The plan's own stage list stays, as before the fix.
    expect(within(drawer).getByText("Cash paid at shop")).toBeVisible();
    // QA X4: the ticket's unit words, never the raw code.
    expect(within(drawer).getByText(/200 packs of 100/)).toBeVisible();
    expect(within(drawer).queryByText(/pack100/)).not.toBeInTheDocument();
  });

  it("opens a ready Express cash ticket with GRIDGO's amount and the counter code", async () => {
    const { user, drawer } = await openDrawer(readyExpressCash());

    expect(within(drawer).getByText("Cash on counter")).toBeVisible();
    expect(step(drawer, "Ready")).toHaveAttribute("aria-current", "step");
    expect(within(drawer).getByRole("heading", { name: "Cash on counter · ₱96.00" })).toBeVisible();
    expect(
      within(drawer).getByText(
        "The client pays ₱115.20 at your counter. You keep ₱96.00. GRIDGO's fee is settled with Pay GRIDGO on your Money page.",
      ),
    ).toBeVisible();

    // The code and the cash tick sit in the drawer itself: no second sheet.
    expect(within(drawer).queryByRole("button", { name: /Type code/ })).not.toBeInTheDocument();
    expect(within(drawer).getByRole("heading", { name: "Type the client’s code" })).toBeVisible();
    expect(screen.getAllByRole("dialog", { hidden: true })).toHaveLength(1);
    // A counter pickup has no rider, so no rider words anywhere (P1, S4, S5).
    expect(within(drawer).getByText(/Client picks up · Cash at your counter/)).toBeVisible();
    expect(within(drawer).queryByText(/rider/i)).not.toBeInTheDocument();
    expect(within(drawer).queryByRole("list", { name: "Handover steps" })).not.toBeInTheDocument();

    m.pickup.mockResolvedValue(undefined);
    const handOver = within(drawer).getByRole("button", { name: /Code matches. Hand it over/ });
    // The boxes take the code straight away (review N-c).
    await waitFor(() =>
      expect(within(drawer).getByLabelText("Client's code, 6 numbers")).toHaveFocus(),
    );
    await user.type(within(drawer).getByLabelText("Client's code, 6 numbers"), "012345");
    expect(handOver).toBeDisabled();
    await user.click(within(drawer).getByRole("checkbox", { name: /Collect/ }));
    await user.click(handOver);
    await waitFor(() =>
      expect(m.pickup).toHaveBeenCalledWith("ord_cash_1", "012345", { cashReceived: true }),
    );
    expect(m.pickup).toHaveBeenCalledTimes(1);
  });

  it("shows an Express ticket in Express's own words: no second status, no GRIDGO checks, no repeated print line", async () => {
    // The API projects the rider-packs flow on Express orders too.
    const offer = { ...expressOffer(), handoverFlow: "rider_packs" } as Order;
    const { drawer } = await openDrawer(offer);

    expect(within(drawer).queryByText("GRIDGO checks")).not.toBeInTheDocument();
    expect(
      within(within(drawer).getByRole("list", { name: "Where this ticket is" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(4);
    // The card's chip is the one status; the regular flow's chip is gone.
    expect(within(drawer).getByText("New Express job · do this first")).toBeVisible();
    expect(within(drawer).queryByText("Awaiting supplier decision")).not.toBeInTheDocument();
    // The print line is said once, under What to make.
    expect(within(drawer).getAllByText("25 pages · B&W · A4 · 1 side · 1 copy")).toHaveLength(1);
  });

  it("says the payment is not chosen yet on an accept-first offer", async () => {
    const offer = base({
      ...expressOffer(),
      paymentMethod: "qr_manual",
      payments: {
        downpayment: {
          amountMinor: 9_000,
          method: "qr_manual",
          status: "not_submitted",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
          confirmedBy: null,
          confirmationSource: null,
        },
      },
      expressOrder: { ...expressOffer().expressOrder, acceptFlow: 2 },
    });
    const { drawer } = await openDrawer(offer);

    const header = within(drawer).getByRole("heading", { name: "Document printing, A4" }).closest("header")!;
    expect(within(header).getByText("Payment not chosen yet")).toBeVisible();
    expect(within(drawer).queryByText("QR · GRIDGO pays you")).not.toBeInTheDocument();
    expect(within(drawer).getByText(/Client picks up · Payment not chosen yet/)).toBeVisible();
    expect(within(drawer).queryByText(/Paid in app/)).not.toBeInTheDocument();
    expect(within(drawer).getByRole("heading", { name: "How you get paid" })).toBeVisible();
    expect(
      within(drawer).getByText(
        "The client chooses how to pay after you accept. This box shows how you get paid once they have.",
      ),
    ).toBeVisible();
    // What the shop earns is said once, on the offer card.
    expect(within(drawer).getAllByText("₱75.00")).toHaveLength(1);
    expect(m.schedule).not.toHaveBeenCalled();
  });

  it("keeps the price on an accepted job while the client is still choosing how to pay", async () => {
    const accepted = base({
      ...expressOffer(),
      state: "awaiting_initial_payment",
      paymentMethod: "qr_manual",
      shopAcceptance: { ...expressOffer().shopAcceptance!, status: "accepted" },
      payments: {
        downpayment: {
          amountMinor: 9_000,
          method: "qr_manual",
          status: "not_submitted",
          reference: null,
          submittedAt: null,
          confirmedAt: null,
          confirmedBy: null,
          confirmationSource: null,
        },
      },
      expressOrder: { ...expressOffer().expressOrder, acceptBy: null, acceptFlow: 2 },
    });
    const { drawer } = await openDrawer(accepted);

    expect(within(drawer).getByRole("heading", { name: "How you get paid · ₱75.00" })).toBeVisible();
    expect(within(drawer).getAllByText(/₱75\.00/)).toHaveLength(1);
    expect(within(drawer).getByText(/You accepted\. The client is choosing how to pay now/)).toBeVisible();
    expect(within(drawer).queryByText(/after you accept/)).not.toBeInTheDocument();
    // QA X1: Express is paid in full, so no downpayment chip.
    expect(within(drawer).getByText("Waiting for the client's payment")).toBeVisible();
    expect(within(drawer).queryByText(/downpayment/i)).not.toBeInTheDocument();
  });

  it("links the full page without Board context when opened anywhere but the Board", async () => {
    m.pathname = "/supplier/dashboard";
    try {
      const { drawer } = await openDrawer(regularStaged());
      expect(within(drawer).getByRole("link", { name: "Open full page" })).toHaveAttribute(
        "href",
        "/supplier/jobs/ord_regular_1",
      );
    } finally {
      m.pathname = "/supplier/board";
    }
  });

  it("offers Discuss into Messages only where the order's client chat exists", async () => {
    const { drawer } = await openDrawer(
      base({ ...regularStaged(), clientShopChat: { status: "open" } } as Partial<Order>),
    );
    expect(within(drawer).getByRole("link", { name: "Discuss" })).toHaveAttribute(
      "href",
      "/supplier/chat?order=ord_regular_1",
    );
    cleanup();
    const { drawer: without } = await openDrawer(regularStaged());
    expect(within(without).queryByRole("link", { name: "Discuss" })).not.toBeInTheDocument();
  });

  it("closes with Escape and with Close", async () => {
    const { user } = await openDrawer(regularStaged());
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await user.click(screen.getByRole("button", { name: "Open ord_regular_1" }));
    const drawer = await screen.findByRole("dialog");
    await user.click(await within(drawer).findByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("closes and refreshes the list underneath when a Regular job is declined", async () => {
    const onChange = vi.fn();
    m.decline.mockResolvedValue(undefined);
    const { user, drawer } = await openDrawer(regularStaged(), { onChange });

    const actions = within(drawer).getByRole("group", { name: "Job actions" });
    await user.click(within(actions).getByRole("button", { name: "Decline" }));
    const confirm = await screen.findByRole("alertdialog");
    await user.click(within(confirm).getAllByRole("radio")[0]);
    await user.click(within(confirm).getByRole("button", { name: "Confirm decline" }));

    await waitFor(() => expect(m.decline).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByTestId("ticket-drawer")).not.toBeInTheDocument());
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/This job is not in your inbox/)).not.toBeInTheDocument();
  });

  it.each([
    ["Staff", { id: "shop_1", role: "staff" }],
    ["a Manager", { id: "shop_1", role: "manager" }],
    [
      "a PIN worker on the Owner's shop PC",
      { id: "shop_1", role: "owner", worker: { pinStaffId: "p1", name: "Worker", role: "staff" } },
    ],
  ])("never asks GRIDGO's Owner-only settings for %s, and shows no price", async (_who, shop) => {
    const { drawer } = await openDrawer(expressOffer(), { shop: shop as Partial<ShopSummary> });
    expect(
      within(drawer).getByText("Your price goes out in GRIDGO's daily cash-out once the order is done."),
    ).toBeVisible();
    expect(within(drawer).getByRole("heading", { name: "GRIDGO pays you by QR" })).toBeVisible();
    expect(m.schedule).not.toHaveBeenCalled();
  });
});
