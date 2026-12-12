// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ShopBoard, phoneStartLane } from "@/components/shop/ShopBoard";
import type { Order } from "@/lib/api/types";
import { boardColumns } from "@/lib/shop-board";
import { DONE_LANE_LIMIT, boardSummary, filterColumns } from "@/lib/shop-board-ticket";
import { BOARD_FIXTURE_LANES, boardFixtures } from "@/test/board-fixtures";

vi.stubGlobal("React", React);

vi.mock("next/link", () => ({
  default: ({
    href,
    prefetch,
    children,
    ...rest
  }: {
    href: string;
    prefetch?: boolean;
    children: React.ReactNode;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} data-prefetch={prefetch} {...rest}>
      {children}
    </a>
  ),
}));

const NOW = new Date(2026, 11, 11, 12, 0, 0);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function renderBoard(
  orders: Order[],
  options: {
    showMoney?: boolean;
    query?: string;
    onOpenTicket?: (id: string) => void;
  } = {},
) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  const columns = boardColumns(orders, NOW);
  return render(
    <ShopBoard
      columns={filterColumns(columns, options.query ?? "")}
      summary={boardSummary(columns, NOW)}
      showMoney={options.showMoney ?? true}
      now={NOW}
      searching={Boolean(options.query)}
      onOpenTicket={options.onOpenTicket}
    />,
  );
}

function lane(id: string): HTMLElement {
  return screen.getByTestId(`board-lane-${id}`);
}

function ticketIds(id: string): string[] {
  return within(lane(id))
    .queryAllByTestId("board-ticket")
    .map((ticket) => ticket.getAttribute("data-order-id") ?? "");
}

describe("ShopBoard", () => {
  it("draws the five lanes with their counts and every ticket in its lane", () => {
    renderBoard(boardFixtures(NOW));
    const names = screen
      .getAllByRole("heading", { level: 2 })
      .map((heading) => heading.textContent);
    expect(names).toEqual(["New", "Printing", "GRIDGO checks", "Ready", "Done"]);
    for (const [id, expected] of Object.entries(BOARD_FIXTURE_LANES)) {
      expect(ticketIds(id).sort()).toEqual([...expected].sort());
      expect(
        within(lane(id)).getByLabelText(
          `${expected.length} ${expected.length === 1 ? "ticket" : "tickets"}`,
        ),
      ).toBeInTheDocument();
    }
    expect(screen.queryByText("Brochures, tri-fold")).toBeNull();
  });

  it("shows the counts and the label key", () => {
    renderBoard(boardFixtures(NOW));
    const board = screen.getByTestId("shop-board");
    expect(board).toHaveTextContent("6need you");
    expect(board).toHaveTextContent("4due today");
    expect(board).toHaveTextContent("9on the board");
    const legend = screen.getByRole("list", { name: "Label key" });
    for (const word of [
      "Express",
      "Regular",
      "Big order",
      "QR · GRIDGO pays you",
      "Cash on counter",
    ]) {
      expect(within(legend).getByText(word)).toBeInTheDocument();
    }
  });

  it("marks the shop's move with the ink edge and the words Your move", () => {
    renderBoard(boardFixtures(NOW));
    const moves = screen
      .getAllByTestId("board-ticket")
      .filter((ticket) => ticket.getAttribute("data-your-move") === "true");
    expect(moves).toHaveLength(6);
    for (const ticket of moves) {
      expect(ticket.className).toContain("gg-shop-ticket-move");
      expect(within(ticket).getByText("Your move")).toBeInTheDocument();
    }
    const checking = within(lane("checks")).getByTestId("board-ticket");
    expect(checking.className).not.toContain("gg-shop-ticket-move");
    expect(within(checking).queryByText("Your move")).toBeNull();
    expect(checking).toHaveTextContent("GRIDGO is checking your photos");
  });

  it("draws a ticket's labels, quantity, reference, key line and next step", () => {
    renderBoard(boardFixtures(NOW));
    const express = screen
      .getAllByTestId("board-ticket")
      .find((ticket) => ticket.getAttribute("data-order-id") === "ord_e1a2b3c4d5e6")!;
    expect(within(express).getByText("Express")).toBeInTheDocument();
    expect(within(express).getByText("QR · GRIDGO pays you")).toBeInTheDocument();
    expect(express).toHaveTextContent("25pages");
    expect(express).toHaveTextContent("E1A2-B3C4-D5E6");
    expect(within(express).getByTestId("ticket-clock")).toHaveTextContent(
      "Accept in 0:45",
    );
    expect(express).toHaveAttribute("href", "/supplier/jobs/ord_e1a2b3c4d5e6");

    const regular = screen
      .getAllByTestId("board-ticket")
      .find((ticket) => ticket.getAttribute("data-order-id") === "ord_7c41a90b22d8")!;
    expect(within(regular).getByText("Regular")).toBeInTheDocument();
    expect(within(regular).getByTestId("ticket-clock")).toHaveTextContent(
      "Answer in 52 min",
    );

    const tarp = screen
      .getAllByTestId("board-ticket")
      .find((ticket) => ticket.getAttribute("data-order-id") === "ord_c6a4e2d0f981")!;
    expect(tarp).toHaveTextContent("Next: Start production");

    const counter = within(lane("ready"))
      .getAllByTestId("board-ticket")
      .find((ticket) => ticket.getAttribute("data-order-id") === "ord_d2b9f6e0a347")!;
    expect(within(counter).getByText("Cash on counter")).toBeInTheDocument();
    expect(counter).toHaveTextContent("Type the code the client shows");

    const big = screen
      .getAllByTestId("board-ticket")
      .find((ticket) => ticket.getAttribute("data-order-id") === "ord_91d0c3e7b544")!;
    expect(within(big).getByText("Big order")).toBeInTheDocument();
  });

  it("shows the Owner what each job pays", () => {
    renderBoard(boardFixtures(NOW), { showMoney: true });
    expect(screen.getAllByTestId("ticket-earnings")).toHaveLength(11);
    expect(screen.getAllByTestId("ticket-earnings")[0]).toHaveTextContent("₱");
  });

  it("never shows Staff money, even when an order carries a price", () => {
    renderBoard(boardFixtures(NOW), { showMoney: false });
    expect(screen.queryByTestId("ticket-earnings")).toBeNull();
    expect(screen.getByTestId("shop-board")).not.toHaveTextContent("₱");
  });

  it("says Nothing here in an empty lane, and No match when a search emptied it", () => {
    renderBoard([]);
    for (const id of Object.keys(BOARD_FIXTURE_LANES)) {
      expect(within(lane(id)).getByText("Nothing here")).toBeInTheDocument();
    }
    cleanup();
    renderBoard(boardFixtures(NOW), { query: "tarpaulin" });
    expect(ticketIds("printing")).toEqual(["ord_c6a4e2d0f981"]);
    expect(within(lane("new")).getByText("No match")).toBeInTheDocument();
    // The counts stay over the whole board.
    expect(screen.getByTestId("shop-board")).toHaveTextContent("9on the board");
  });

  it("draws at most the Done limit and sends the rest to All jobs", () => {
    const now = NOW;
    const done = Array.from(
      { length: DONE_LANE_LIMIT + 4 },
      (_, index) =>
        ({
          id: `ord_done${index}`,
          state: "completed",
          title: `Finished job ${index}`,
          supplierId: "shop_1",
          riderId: null,
          timeline: [],
          createdAt: now.toISOString(),
        }) as unknown as Order,
    );
    renderBoard(done);
    expect(ticketIds("done")).toHaveLength(DONE_LANE_LIMIT);
    expect(
      within(lane("done")).getByLabelText(`${DONE_LANE_LIMIT + 4} tickets`),
    ).toBeInTheDocument();
    expect(
      within(lane("done")).getByRole("link", { name: "4 more in All jobs" }),
    ).toHaveAttribute("href", "/supplier/jobs");
  });

  it("hands a plain click to the drawer hook, and leaves a new-tab click to the link", () => {
    const onOpenTicket = vi.fn();
    renderBoard(boardFixtures(NOW), { onOpenTicket });
    const ticket = within(lane("checks")).getByTestId("board-ticket");
    expect(ticket).toHaveAttribute("data-prefetch", "false");
    // Record whether the ticket kept the link's navigation, then stop jsdom
    // from trying to navigate.
    const kept: boolean[] = [];
    const record = (event: MouseEvent) => {
      kept.push(!event.defaultPrevented);
      event.preventDefault();
    };
    document.addEventListener("click", record);
    fireEvent.click(ticket);
    expect(onOpenTicket).toHaveBeenCalledWith("ord_0f7d3c9a8b26");
    onOpenTicket.mockClear();
    fireEvent.click(ticket, { ctrlKey: true });
    document.removeEventListener("click", record);
    expect(kept).toEqual([false, true]);
    expect(onOpenTicket).not.toHaveBeenCalled();
  });
});

describe("a phone opens on work (pre-release QA N5)", () => {
  const withoutNew = () =>
    boardFixtures(NOW).filter(
      (order) => !(BOARD_FIXTURE_LANES.new as readonly string[]).includes(order.id),
    );

  it("starts at the first lane with tickets when New is empty", () => {
    expect(phoneStartLane(boardColumns(withoutNew(), NOW))).toBe("printing");
    expect(phoneStartLane(boardColumns(boardFixtures(NOW), NOW))).toBeNull();
    expect(phoneStartLane(boardColumns([], NOW))).toBeNull();
  });

  function stubPhone(matches: boolean) {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  }

  // The lanes scroll sideways in the board's ScrollArea viewport.
  const strip = () =>
    lane("printing").closest<HTMLElement>("[data-slot='scroll-area-viewport']")!;

  it("scrolls the lanes to it on a phone, and leaves a PC's board where it is", () => {
    // jsdom has no layout: give each lane a place across the strip.
    const offset = vi
      .spyOn(HTMLElement.prototype, "offsetLeft", "get")
      .mockImplementation(function (this: HTMLElement) {
        const order = ["new", "printing", "checks", "ready", "done"];
        const index = order.indexOf(this.getAttribute("data-lane") ?? "");
        return index < 0 ? 0 : index * 300;
      });
    try {
      stubPhone(true);
      renderBoard(withoutNew());
      expect(strip().scrollLeft).toBe(300);
      cleanup();
      stubPhone(false);
      renderBoard(withoutNew());
      expect(strip().scrollLeft).toBe(0);
      cleanup();

      // A first read that failed leaves an empty board; the retry still places it (review N-f).
      stubPhone(true);
      const props = (orders: Order[]) => {
        const columns = boardColumns(orders, NOW);
        return {
          columns,
          summary: boardSummary(columns, NOW),
          showMoney: true,
          now: NOW,
        };
      };
      const { rerender } = render(<ShopBoard {...props([])} />);
      expect(strip().scrollLeft).toBe(0);
      rerender(<ShopBoard {...props(withoutNew())} />);
      expect(strip().scrollLeft).toBe(300);
    } finally {
      offset.mockRestore();
      vi.unstubAllGlobals();
      vi.stubGlobal("React", React);
    }
  });
});
