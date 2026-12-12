// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SupplierChatPage from "@/app/supplier/chat/page";
import * as apiClient from "@/lib/api/client";
import type { Order, ShopSummary } from "@/lib/api/types";
import { ShopAccessProvider } from "@/lib/auth/shop-access";
import { parseShopChatThread, parseShopInbox } from "@/lib/shop-inbox";

vi.stubGlobal("React", React);

const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query.value),
  usePathname: () => "/supplier/chat",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const api = vi.hoisted(() => ({
  listShopChats: vi.fn(),
  getShopClientChat: vi.fn(),
  getSupportChatMe: vi.fn(),
  getPickupChat: vi.fn(),
}));

vi.mock("@/lib/api/shop-chats", () => ({
  listShopChats: api.listShopChats,
  shopChatsUnread: vi.fn(async () => 0),
  getShopClientChat: api.getShopClientChat,
  postShopClientChat: vi.fn(),
  sendExpressPriceOffer: vi.fn(),
}));
vi.mock("@/lib/api/support-chat-party", () => ({
  getSupportChatMe: api.getSupportChatMe,
  getSupportChatThread: vi.fn(async () => ({ thread: null, messages: [] })),
  openSupportChatThread: vi.fn(),
  sendSupportChatMessage: vi.fn(),
  markSupportChatRead: vi.fn(async () => ({ thread: null, unreadCount: 0 })),
  deleteSupportChatThread: vi.fn(),
}));
vi.mock("@/lib/api/support-chat", () => ({
  openSupportChatStream: () => ({ close: vi.fn() }),
}));
vi.mock("@/lib/api/supplier-pickup", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/supplier-pickup")>()),
  getPickupChat: api.getPickupChat,
}));

const EXPRESS_ID = "ord_e1a2b3c4d5e6";
const RIDER_ID = "ord_5e2f7a8c0d13";

const jobs = [
  {
    id: EXPRESS_ID,
    state: "production",
    orderType: "express",
    title: "Document printing, A4",
    supplierPriceMinor: 7_500,
    readyBy: new Date(Date.now() + 30 * 60_000).toISOString(),
    clientShopChat: { status: "open" },
    expressOrder: { acceptFlow: 2, status: "printing" },
    updatedAt: new Date().toISOString(),
  },
  {
    id: RIDER_ID,
    state: "ready_for_dispatch",
    title: "Plans, A1 whiteprint",
    supplierPriceMinor: 60_000,
    pickupChat: { status: "open", riderFirstName: "Mia", unread: 1 },
    updatedAt: new Date().toISOString(),
  },
] as unknown as Order[];

const inbox = parseShopInbox({
  threads: [
    {
      orderId: EXPRESS_ID,
      orderNumber: EXPRESS_ID,
      clientFirstName: "Ana",
      chat: { status: "open" },
      unread: 1,
      needsReply: true,
      unansweredSince: new Date(Date.now() - 4 * 60_000).toISOString(),
      lastMessage: {
        id: "m",
        senderLabel: "Client",
        body: "Glossy please",
        createdAt: new Date().toISOString(),
      },
    },
  ],
  unreadCount: 1,
});

const staffShop = { id: "shop_1", name: "Shop", role: "staff" } as unknown as ShopSummary;

function renderPage(shop: ShopSummary | null = null) {
  return render(
    <ShopAccessProvider shop={shop}>
      <SupplierChatPage />
    </ShopAccessProvider>,
  );
}

beforeEach(() => {
  query.value = "";
  window.history.replaceState(null, "", "/supplier/chat");
  vi.spyOn(apiClient, "listJobs").mockResolvedValue(jobs);
  vi.spyOn(apiClient, "getSettings").mockResolvedValue({
    expressPriceLoweringEnabled: true,
  } as never);
  api.listShopChats.mockResolvedValue(inbox);
  api.getShopClientChat.mockResolvedValue({
    chat: parseShopChatThread({ status: "open" }),
    messages: [],
  });
  api.getSupportChatMe.mockResolvedValue({
    thread: null,
    threads: [],
    messages: [],
    unreadCount: 0,
  });
  api.getPickupChat.mockResolvedValue({ chat: null, messages: [] });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Messages: Clients", () => {
  it("lists GRIDGO's client chats with the unread count and how long the client waited", async () => {
    renderPage();
    const row = await screen.findByRole("button", { name: /^Ana, / });
    expect(row).toHaveAccessibleName(/Glossy please/);
    expect(row).toHaveAccessibleName(/1 unread/);
    expect(within(row).getByText("No reply yet, 4 min")).toBeInTheDocument();
  });

  it("opens the chat, keeps it in the address, and shows the ticket beside it", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Ana, / }));
    await waitFor(() => expect(api.getShopClientChat).toHaveBeenCalledWith(EXPRESS_ID));
    expect(new URLSearchParams(window.location.search).get("order")).toBe(EXPRESS_ID);
    expect(await screen.findByLabelText("Message the client")).toBeInTheDocument();
    const ticket = screen.getByRole("complementary", { name: "The ticket" });
    expect(
      within(ticket).getByRole("heading", { name: "The ticket" }),
    ).toBeInTheDocument();
    expect(within(ticket).getByText(/Document printing/)).toBeInTheDocument();
  });

  it("opens a Discuss link straight into that order's chat, even one the inbox does not list", async () => {
    api.listShopChats.mockResolvedValue({
      threads: [],
      unreadCount: 0,
      nextOffset: null,
    });
    query.value = `order=${RIDER_ID}`;
    renderPage();
    await waitFor(() => expect(api.getShopClientChat).toHaveBeenCalledWith(RIDER_ID));
    expect(await screen.findByRole("button", { name: /^Client, / })).toHaveAttribute(
      "aria-current",
      "true",
    );
  });

  it("says so and retries when the client list cannot load", async () => {
    api.listShopChats.mockRejectedValueOnce(new Error("offline"));
    renderPage();
    expect(
      await screen.findByText("Client chats could not be loaded."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole("button", { name: "Retry" })[0]!);
    expect(await screen.findByRole("button", { name: /^Ana, / })).toBeInTheDocument();
  });
});

describe("Messages: Riders", () => {
  it("lists the rider chat and opens it with the ticket beside it", async () => {
    renderPage();
    const row = await screen.findByRole("button", { name: /^Mia, your rider/ });
    expect(row).toHaveAccessibleName(/1 unread/);
    fireEvent.click(row);
    expect(new URLSearchParams(window.location.search).get("rider")).toBe(RIDER_ID);
    await waitFor(() => expect(api.getPickupChat).toHaveBeenCalledWith(RIDER_ID));
    const ticket = screen.getByRole("complementary", { name: "The ticket" });
    expect(within(ticket).getByText(/Plans, A1 whiteprint/)).toBeInTheDocument();
  });

  it("draws the rider chat with the same bubbles and composer as the other chats", async () => {
    const at = new Date().toISOString();
    api.getPickupChat.mockResolvedValue({
      chat: { status: "open", riderFirstName: "Mia", unread: 0 },
      messages: [
        {
          id: "r1",
          senderRole: "rider",
          body: "Outside now",
          createdAt: at,
          mine: false,
        },
        {
          id: "r2",
          senderRole: "supplier",
          body: "Side door",
          createdAt: at,
          mine: false,
        },
        { id: "r3", senderRole: "supplier", body: "Coming", createdAt: at, mine: true },
      ],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Mia, your rider/ }));
    const log = await screen.findByRole("log", { name: "Messages with the rider" });
    await within(log).findByText("Outside now");
    const sides = within(log)
      .getAllByTestId("chat-bubble")
      .map((bubble) => bubble.getAttribute("data-side"));
    expect(sides).toEqual(["theirs", "team", "mine"]);
    // One head for the pane, no second "Message Mia" header inside it.
    expect(screen.queryByRole("heading", { name: /Message Mia/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Send" })).toHaveTextContent("Send");
    expect(screen.getByLabelText("Message Mia").tagName).toBe("TEXTAREA");
    expect(screen.getByLabelText("Message Mia")).toHaveClass("resize-none");
  });

  it("reads the jobs again once the rider's unread messages are opened", async () => {
    api.getPickupChat.mockResolvedValue({
      chat: { status: "open", riderFirstName: "Mia", unread: 0 },
      messages: [],
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Mia, your rider/ }));
    const reads = vi.mocked(apiClient.listJobs).mock.calls.length;
    await waitFor(() => expect(api.getPickupChat).toHaveBeenCalledWith(RIDER_ID));
    await waitFor(() =>
      expect(vi.mocked(apiClient.listJobs).mock.calls.length).toBeGreaterThan(reads),
    );
  });
});

describe("Messages: who sees what", () => {
  it("shows the Owner Clients, GRIDGO and Riders", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Clients" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "GRIDGO" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Riders" })).toBeInTheDocument();
    expect(
      screen.getByText("Your clients, riders and GRIDGO in one place."),
    ).toBeInTheDocument();
  });

  it("never shows Staff GRIDGO's chat, nor asks GRIDGO for it, nor shows money", async () => {
    query.value = "thread=thread-1";
    renderPage(staffShop);
    expect(await screen.findByRole("heading", { name: "Clients" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "GRIDGO" })).toBeNull();
    expect(
      screen.getByText("Your shop's clients and riders in one place."),
    ).toBeInTheDocument();
    expect(api.getSupportChatMe).not.toHaveBeenCalled();
    expect(
      screen.getByRole("heading", { name: "Pick a conversation" }),
    ).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /^Ana, / }));
    await screen.findByLabelText("Message the client");
    expect(screen.queryByText(/₱/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Change price" })).toBeNull();
  });
});
