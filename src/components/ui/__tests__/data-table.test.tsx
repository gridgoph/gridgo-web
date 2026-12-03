// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Ban } from "lucide-react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DataTable,
  DataTableRowAction,
  type DataTableColumn,
} from "@/components/ui/data-table";
import { TooltipProvider } from "@/components/ui/tooltip";

vi.stubGlobal("React", React);

type Row = { id: string; title: string; amountMinor: number; zone: string };

const ROWS: Row[] = [
  { id: "a", title: "Banner run", amountMinor: 300, zone: "Davao North" },
  { id: "b", title: "Sticker pack", amountMinor: 100, zone: "Davao East" },
  { id: "c", title: "Card box", amountMinor: 200, zone: "Davao North" },
];

const COLUMNS: DataTableColumn<Row>[] = [
  {
    id: "title",
    header: "Order",
    primary: true,
    sortValue: (r) => r.title,
    cell: (r) => <span>{r.title}</span>,
  },
  {
    id: "amount",
    header: "Expected",
    sortValue: (r) => r.amountMinor,
    cell: (r) => <span>{r.amountMinor}</span>,
  },
  {
    id: "zone",
    header: "Zone",
    sortValue: (r) => r.zone,
    cell: (r) => <span>{r.zone}</span>,
  },
];

/** The desktop table; the same rows also render as cards for <768px. */
function tableBodyText(): string[] {
  const table = screen.getByRole("table");
  return within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.textContent ?? "");
}

afterEach(cleanup);

describe("DataTable", () => {
  it("sorts by a column when its header is activated", async () => {
    const user = userEvent.setup();
    render(
      <DataTable columns={COLUMNS} data={ROWS} getRowId={(r) => r.id} caption="Orders" />,
    );

    const table = screen.getByRole("table");
    await user.click(within(table).getByRole("button", { name: /Expected/ }));
    expect(tableBodyText().map((t) => t.match(/\d+/)?.[0])).toEqual([
      "100",
      "200",
      "300",
    ]);

    await user.click(within(table).getByRole("button", { name: /Expected/ }));
    expect(tableBodyText().map((t) => t.match(/\d+/)?.[0])).toEqual([
      "300",
      "200",
      "100",
    ]);
  });

  it("filters across every column's text", async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        getRowId={(r) => r.id}
        filterPlaceholder="Filter orders…"
      />,
    );

    await user.type(screen.getByPlaceholderText("Filter orders…"), "sticker");
    expect(tableBodyText()).toHaveLength(1);
    expect(tableBodyText()[0]).toContain("Sticker pack");
  });

  it("tells a filtered-to-nothing table apart from an empty queue", async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        columns={COLUMNS}
        data={ROWS}
        getRowId={(r) => r.id}
        filterPlaceholder="Filter orders…"
        empty={<p>No orders yet</p>}
      />,
    );

    await user.type(screen.getByPlaceholderText("Filter orders…"), "zzzz");
    expect(screen.getAllByText(/No rows match what you searched for/).length).toBeGreaterThan(0);
    expect(screen.queryByText("No orders yet")).not.toBeInTheDocument();
  });

  it("hands an empty data set back to the page's own empty state", () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={[]}
        getRowId={(r) => r.id}
        empty={<p>No orders yet</p>}
      />,
    );
    expect(screen.getByText("No orders yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("paginates rather than growing without limit", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({
      id: `row-${i}`,
      title: `Order ${i}`,
      amountMinor: i,
      zone: "Davao North",
    }));
    render(
      <DataTable columns={COLUMNS} data={many} getRowId={(r) => r.id} pageSize={5} />,
    );

    expect(tableBodyText()).toHaveLength(5);
    expect(screen.getByText(/1–5/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });

  it("holds the table's layout while loading instead of showing nothing", () => {
    render(
      <DataTable columns={COLUMNS} data={[]} getRowId={(r) => r.id} loading empty={<p>No orders yet</p>} />,
    );
    expect(screen.queryByText("No orders yet")).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("keeps row actions reachable on both the table and the mobile card", () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={[ROWS[0]]}
        getRowId={(r) => r.id}
        rowActions={(r) => <button type="button">Review {r.title}</button>}
      />,
    );
    // One in the table row, one on the card rendered for narrow viewports.
    expect(screen.getAllByRole("button", { name: "Review Banner run" })).toHaveLength(2);
  });

  it("centers the Actions header and cells", () => {
    render(
      <DataTable
        columns={COLUMNS}
        data={[ROWS[0]]}
        getRowId={(r) => r.id}
        rowActions={() => <button type="button">Review</button>}
      />,
    );
    const header = screen.getByRole("columnheader", { name: "Actions" });
    expect(header).toHaveClass("text-center");
    expect(header.className).not.toMatch(/text-right/);
    const actionCell = within(screen.getByRole("table"))
      .getAllByRole("cell")
      .at(-1);
    expect(actionCell).toHaveClass("text-center");
    expect(actionCell?.className).not.toMatch(/text-right/);
  });

  it("names icon row actions and wires a tooltip trigger on each", () => {
    render(
      <TooltipProvider>
        <DataTable
          columns={COLUMNS}
          data={[ROWS[0]]}
          getRowId={(r) => r.id}
          rowActions={() => (
            <DataTableRowAction label="Suspend" icon={Ban} variant="danger" />
          )}
        />
      </TooltipProvider>,
    );

    const buttons = screen.getAllByRole("button", { name: "Suspend" });
    expect(buttons).toHaveLength(2);
    // Mobile card is labeled; desktop is icon-only. Both keep the danger treatment.
    expect(buttons[0]).toHaveTextContent("Suspend");
    expect(buttons[1]).not.toHaveTextContent("Suspend");
    expect(buttons[1].className).toMatch(/border-destructive/);
    for (const button of buttons) {
      expect(button).toHaveAttribute("data-slot", "tooltip-trigger");
    }
  });

  it("shows the verb on desktop when a screen asks for labeled row actions", () => {
    render(
      <TooltipProvider>
        <DataTable
          columns={COLUMNS}
          data={[ROWS[0]]}
          getRowId={(r) => r.id}
          rowActionsDensity="labeled"
          rowActions={() => (
            <DataTableRowAction label="Suspend" icon={Ban} variant="danger" />
          )}
        />
      </TooltipProvider>,
    );

    const buttons = screen.getAllByRole("button", { name: "Suspend" });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      expect(button).toHaveTextContent("Suspend");
    }
  });

  it("lets a card's labelled actions wrap inside the card on a phone", () => {
    // jsdom has no layout, so this pins the classes that make the group wrap:
    // a shrink-0 group without a width cap is as wide as all of its labels,
    // and at 390px the fourth action (Open) ran off the card.
    render(
      <TooltipProvider>
        <DataTable
          columns={COLUMNS}
          data={[ROWS[0]]}
          getRowId={(r) => r.id}
          rowActionsDensity="labeled"
          rowActions={() => (
            <>
              <DataTableRowAction label="Pass" icon={Ban} variant="default" />
              <DataTableRowAction label="Send back" icon={Ban} />
              <DataTableRowAction label="Prohibited item…" icon={Ban} variant="danger" />
              <DataTableRowAction label="Open" icon={Ban} href="/ops/orders/ord_1" />
            </>
          )}
        />
      </TooltipProvider>,
    );

    const group = screen.getByTestId("card-row-actions");
    expect(group).toHaveClass("flex-wrap", "max-w-full", "min-w-0");
    for (const name of ["Pass", "Send back", "Prohibited item…", "Open"]) {
      expect(within(group).getByRole("button", { name })).toBeVisible();
    }
  });

  it("keeps each variant's text colour on a labelled action (D-02)", () => {
    // The small size's text-caption makes tailwind-merge drop the variant's
    // colour from the button, so the label carries it: a filled Pass is never
    // dark text on a dark fill, and a danger action reads as danger.
    render(
      <TooltipProvider>
        <DataTable
          columns={COLUMNS}
          data={[ROWS[0]]}
          getRowId={(r) => r.id}
          rowActionsDensity="labeled"
          rowActions={() => (
            <>
              <DataTableRowAction label="Pass" icon={Ban} variant="default" />
              <DataTableRowAction label="Reject" icon={Ban} variant="danger" />
            </>
          )}
        />
      </TooltipProvider>,
    );

    for (const button of screen.getAllByRole("button", { name: "Pass" })) {
      expect(button.className).toMatch(/bg-primary/);
      expect(within(button).getByText("Pass")).toHaveClass("text-primary-foreground");
    }
    for (const button of screen.getAllByRole("button", { name: "Reject" })) {
      expect(within(button).getByText("Reject")).toHaveClass("text-destructive");
    }
  });
});
