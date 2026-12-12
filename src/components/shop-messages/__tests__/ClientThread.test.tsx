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

import { ClientThread } from "@/components/shop-messages/ClientThread";
import * as apiClient from "@/lib/api/client";
import { ApiError } from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { PRICE_LOCKED_LINE } from "@/lib/express-price-bar";
import { parseShopChatMessage, parseShopChatThread } from "@/lib/shop-inbox";

vi.stubGlobal("React", React);
// Base UI's toggle and checkbox dispatch pointer events jsdom lacks.
vi.stubGlobal("PointerEvent", MouseEvent);

const { getShopClientChat, postShopClientChat, sendExpressPriceOffer } = vi.hoisted(
  () => ({
    getShopClientChat: vi.fn(),
    postShopClientChat: vi.fn(),
    sendExpressPriceOffer: vi.fn(),
  }),
);
vi.mock("@/lib/api/shop-chats", () => ({
  getShopClientChat,
  postShopClientChat,
  sendExpressPriceOffer,
}));

const LATER = new Date(Date.now() + 10 * 60_000).toISOString();

const line = (over: Record<string, unknown>) =>
  parseShopChatMessage({
    senderLabel: "Client",
    mine: false,
    body: "",
    createdAt: "2026-12-11T02:00:00.000Z",
    ...over,
  })!;

function chat(over: Record<string, unknown> = {}) {
  return {
    chat: parseShopChatThread({ status: "open", ...over }),
    messages: [] as ReturnType<typeof line>[],
  };
}

/** An accept-first Express job in the client's unpaid Pay window. */
const payWindowJob = {
  id: "ord_e1a2b3c4d5e6",
  state: "awaiting_initial_payment",
  orderType: "express",
  title: "Document printing, A4",
  supplierPriceMinor: 60_000,
  shopAcceptance: { status: "accepted" },
  payments: { initial: { status: "not_submitted" } },
  expressOrder: { acceptFlow: 2, payBy: LATER },
} as unknown as Order;

function renderThread(props: Partial<React.ComponentProps<typeof ClientThread>> = {}) {
  return render(
    <ClientThread
      orderId="ord_e1a2b3c4d5e6"
      job={payWindowJob}
      title="Ana"
      subtitle="E1A2B3, Document printing, A4"
      owner
      onBack={() => {}}
      {...props}
    />,
  );
}

beforeEach(() => {
  getShopClientChat.mockReset();
  postShopClientChat.mockReset();
  sendExpressPriceOffer.mockReset();
  vi.spyOn(apiClient, "getSettings").mockResolvedValue({
    expressPriceLoweringEnabled: true,
  } as never);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("client chat pane", () => {
  it("shows the masked conversation: the client, a teammate by first name, GRIDGO's own lines centred", async () => {
    getShopClientChat.mockResolvedValue({
      ...chat(),
      messages: [
        line({ id: "1", body: "Call me at [number hidden]" }),
        line({
          id: "2",
          senderLabel: "Print shop",
          senderFirstName: "Jen",
          body: "Glossy is fine",
        }),
        line({ id: "3", senderLabel: "Print shop", mine: true, body: "Ready by 3" }),
        line({
          id: "4",
          senderLabel: "GRIDGO",
          systemEvent: "accepted",
          body: "The shop accepted the order.",
        }),
      ],
    });
    renderThread();
    const log = await screen.findByRole("log", { name: "Chat with the client" });
    expect(within(log).getByText("Call me at [number hidden]")).toBeInTheDocument();
    expect(within(log).getByText("Jen")).toBeInTheDocument();
    // The shop is one side: a teammate's reply sits right, in a quieter tint than yours.
    const teammate = within(log)
      .getByText("Glossy is fine")
      .closest("[data-testid=chat-bubble]");
    expect(teammate).toHaveAttribute("data-side", "team");
    expect(teammate).toHaveClass("self-end");
    expect(teammate).not.toHaveClass("bg-action-yellow");
    const client = within(log)
      .getByText("Call me at [number hidden]")
      .closest("[data-testid=chat-bubble]");
    expect(client).toHaveAttribute("data-side", "theirs");
    expect(client).toHaveClass("self-start");
    const mine = within(log).getByText("Ready by 3").closest("[data-testid=chat-bubble]");
    expect(mine).toHaveAttribute("data-mine", "true");
    expect(within(log).getByTestId("chat-system")).toHaveTextContent(
      "The shop accepted the order.",
    );
  });

  it("sends a message and shows it at once", async () => {
    getShopClientChat.mockResolvedValue(chat());
    postShopClientChat.mockResolvedValue({
      chat: parseShopChatThread({ status: "open" }),
      message: line({ id: "new", senderLabel: "Print shop", mine: true, body: "On it" }),
    });
    renderThread();
    const box = await screen.findByLabelText("Message the client");
    fireEvent.change(box, { target: { value: "On it" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(postShopClientChat).toHaveBeenCalledWith("ord_e1a2b3c4d5e6", "On it", []),
    );
    expect(await screen.findByText("On it")).toBeInTheDocument();
    expect(box).toHaveValue("");
  });

  it("keeps the draft and says why when the chat closed before sending", async () => {
    getShopClientChat.mockResolvedValue(chat());
    postShopClientChat.mockRejectedValue(
      new ApiError(409, { error: "client_shop_chat_read_only" }),
    );
    renderThread();
    const box = await screen.findByLabelText("Message the client");
    fireEvent.change(box, { target: { value: "Hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /closed before this was sent/,
    );
    expect(box).toHaveValue("Hello");
  });

  it("has no composer once the chat is read only", async () => {
    getShopClientChat.mockResolvedValue(chat({ status: "read_only" }));
    renderThread();
    expect(await screen.findByText(/This chat is closed/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Message the client")).toBeNull();
  });

  it("says so and retries when the chat cannot load", async () => {
    getShopClientChat.mockRejectedValueOnce(new ApiError(500, { error: "unavailable" }));
    getShopClientChat.mockResolvedValue(chat());
    renderThread();
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByLabelText("Message the client")).toBeInTheDocument();
  });
});

describe("price bar", () => {
  it("is never offered to Staff, and Staff read a price line without the figure", async () => {
    getShopClientChat.mockResolvedValue({
      ...chat(),
      messages: [
        line({
          id: "p",
          senderLabel: "Print shop",
          senderFirstName: "Jen",
          systemEvent: "price_lowered",
          priceChange: { id: "c", newPrintingMinor: 50_000 },
        }),
      ],
    });
    renderThread({ owner: false });
    expect(await screen.findByTestId("chat-system")).toHaveTextContent(
      "Jen lowered the price. It applies at once.",
    );
    expect(screen.queryByText(/₱/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Change price" })).toBeNull();
  });

  it("is not offered where GRIDGO takes no new price", async () => {
    getShopClientChat.mockResolvedValue(chat());
    renderThread({ job: { ...payWindowJob, orderType: "standard" } as Order });
    await screen.findByLabelText("Message the client");
    expect(screen.queryByRole("button", { name: "Change price" })).toBeNull();
  });

  it("is not offered with GRIDGO's switch off outside a price talk", async () => {
    vi.spyOn(apiClient, "getSettings").mockResolvedValue({
      expressPriceLoweringEnabled: false,
    } as never);
    getShopClientChat.mockResolvedValue(chat());
    renderThread();
    await screen.findByLabelText("Message the client");
    await waitFor(() => expect(apiClient.getSettings).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Change price" })).toBeNull();
  });

  it("lowers the price after one question, and the change applies at once", async () => {
    getShopClientChat.mockResolvedValue(chat());
    sendExpressPriceOffer.mockResolvedValue(undefined);
    const onJobChanged = vi.fn();
    renderThread({ onJobChanged });
    fireEvent.click(await screen.findByRole("button", { name: "Change price" }));
    const bar = screen.getByTestId("price-bar");
    expect(bar).toHaveTextContent(/applies at once/);
    fireEvent.change(within(bar).getByLabelText("New total printing price, in pesos"), {
      target: { value: "500" },
    });
    fireEvent.click(within(bar).getByRole("button", { name: "Send new price" }));
    expect(
      await screen.findByText("Lower your price from ₱600.00 to ₱500.00?"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lower to ₱500.00" }));
    await waitFor(() =>
      expect(sendExpressPriceOffer).toHaveBeenCalledWith("ord_e1a2b3c4d5e6", {
        printingMinor: 50_000,
      }),
    );
    await waitFor(() => expect(onJobChanged).toHaveBeenCalled());
    expect(screen.queryByTestId("price-bar")).toBeNull();
  });

  it("refuses a higher price in the Pay window before asking GRIDGO", async () => {
    getShopClientChat.mockResolvedValue(chat());
    renderThread();
    fireEvent.click(await screen.findByRole("button", { name: "Change price" }));
    const bar = screen.getByTestId("price-bar");
    fireEvent.change(within(bar).getByLabelText("New total printing price, in pesos"), {
      target: { value: "700" },
    });
    fireEvent.click(within(bar).getByRole("button", { name: "Send new price" }));
    expect(
      await within(bar).findByText("Type a price below ₱600.00, the price now."),
    ).toBeInTheDocument();
    expect(sendExpressPriceOffer).not.toHaveBeenCalled();
  });

  it("locks when GRIDGO answers that the client started paying", async () => {
    getShopClientChat.mockResolvedValue(chat());
    sendExpressPriceOffer.mockRejectedValue(
      new ApiError(409, { error: "express_price_payment_started" }),
    );
    renderThread();
    fireEvent.click(await screen.findByRole("button", { name: "Change price" }));
    const bar = screen.getByTestId("price-bar");
    fireEvent.change(within(bar).getByLabelText("New total printing price, in pesos"), {
      target: { value: "550" },
    });
    fireEvent.click(within(bar).getByRole("button", { name: "Send new price" }));
    fireEvent.click(await screen.findByRole("button", { name: "Lower to ₱550.00" }));
    expect(await screen.findByTestId("price-locked")).toHaveTextContent(
      PRICE_LOCKED_LINE,
    );
    expect(screen.queryByRole("button", { name: "Change price" })).toBeNull();
  });

  it("shows the lock when the read already says the client is paying", async () => {
    getShopClientChat.mockResolvedValue(chat());
    renderThread({
      job: {
        ...payWindowJob,
        payments: { initial: { status: "submitted" } },
      } as unknown as Order,
    });
    expect(await screen.findByTestId("price-locked")).toHaveTextContent(
      PRICE_LOCKED_LINE,
    );
    expect(screen.queryByRole("button", { name: "Change price" })).toBeNull();
  });

  it("inside a price talk, asks why a higher card costs more and for the notes tick", async () => {
    vi.spyOn(apiClient, "getSettings").mockResolvedValue({
      expressPriceLoweringEnabled: false,
    } as never);
    getShopClientChat.mockResolvedValue(
      chat({
        priceDiscussion: {
          status: "discussing",
          deadlineAt: LATER,
          listedPrintingMinor: 60_000,
        },
      }),
    );
    sendExpressPriceOffer.mockResolvedValue(undefined);
    const talking = {
      ...payWindowJob,
      state: "supplier_assigned",
      shopAcceptance: { status: "discussing" },
      payments: undefined,
      productionItems: [{ id: "li_1", specialInstructions: "Bind on the left" }],
    } as unknown as Order;
    renderThread({ job: talking });
    fireEvent.click(await screen.findByRole("button", { name: "Change price" }));
    const bar = screen.getByTestId("price-bar");
    expect(bar).toHaveTextContent(/waits for the client to Agree|taps Agree/);
    fireEvent.change(within(bar).getByLabelText("New total printing price, in pesos"), {
      target: { value: "650" },
    });
    fireEvent.click(within(bar).getByRole("button", { name: "Send new price" }));
    expect(await within(bar).findByText("Pick why it costs more.")).toBeInTheDocument();
    expect(sendExpressPriceOffer).not.toHaveBeenCalled();
    fireEvent.click(within(bar).getByRole("button", { name: "Special paper" }));
    fireEvent.click(within(bar).getByRole("button", { name: "Send new price" }));
    expect(sendExpressPriceOffer).not.toHaveBeenCalled();
    fireEvent.click(
      within(bar).getByRole("checkbox", { name: /I read the client's notes/ }),
    );
    fireEvent.click(within(bar).getByRole("button", { name: "Send new price" }));
    await waitFor(() =>
      expect(sendExpressPriceOffer).toHaveBeenCalledWith("ord_e1a2b3c4d5e6", {
        printingMinor: 65_000,
        reason: "special_paper",
        specialInstructionsRead: true,
      }),
    );
  });
});
