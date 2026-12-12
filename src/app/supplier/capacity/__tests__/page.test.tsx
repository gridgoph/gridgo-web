// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Order, SupplierService } from "@/lib/api/types";

const mocks = vi.hoisted(() => ({
  services: vi.fn(),
  jobs: vi.fn(),
  taxonomy: vi.fn(),
  update: vi.fn(),
}));
vi.stubGlobal("React", React);
vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  listSupplierServices: mocks.services,
  listJobs: mocks.jobs,
  getTaxonomy: mocks.taxonomy,
  updateSupplierService: mocks.update,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: vi.fn() }));

const { ApiError } = await import("@/lib/api/client");
const { default: Page } = await import("../page");

function line(
  partial: Partial<SupplierService> & Pick<SupplierService, "id">,
): SupplierService {
  return {
    supplierId: "shop",
    categoryCode: "document_printing",
    sizeMin: null,
    sizeMax: null,
    qtyMin: null,
    qtyMax: null,
    pricingBasis: "per_page",
    referenceRateMinor: 0,
    turnaroundHours: 4,
    turnaroundMinutes: 240,
    capacityDaily: 2000,
    capacityWeekly: 10000,
    equipmentNotes: "",
    state: "live",
    verifiedAt: null,
    suspendedAt: null,
    suspendReason: null,
    withdrawnAt: null,
    createdAt: "",
    updatedAt: "",
    ...partial,
  };
}

const LINES = [
  line({ id: "docs" }),
  line({ id: "plans", categoryCode: "plans", capacityDaily: null, capacityWeekly: null }),
  line({ id: "old", categoryCode: "stickers", state: "withdrawn" }),
];

beforeEach(() => {
  mocks.services.mockReset().mockResolvedValue(LINES);
  mocks.jobs
    .mockReset()
    .mockResolvedValue([
      { id: "j1", state: "production", quantity: 137 } as Order,
      { id: "j2", state: "delivered", quantity: 900 } as Order,
    ]);
  mocks.taxonomy.mockReset().mockResolvedValue({
    categories: [
      { code: "document_printing", name: "Document printing" },
      { code: "plans", name: "Plans" },
      { code: "stickers", name: "Stickers" },
    ],
    materials: [],
    finishes: [],
  });
  mocks.update.mockReset();
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("How much you can make", () => {
  it("lists each live line with its daily figure and usual time, and what is promised now", async () => {
    render(<Page />);
    const docs = await screen.findByTestId("capacity-row-docs");
    expect(within(docs).getByText("Document printing")).toBeInTheDocument();
    expect(within(docs).getByLabelText("Document printing, how many a day")).toHaveValue(
      "2000",
    );
    expect(screen.getByTestId("capacity-row-plans")).toBeInTheDocument();
    expect(screen.queryByTestId("capacity-row-old")).not.toBeInTheDocument();
    // Lines count different things, so no units added up and no "Room" verdict.
    expect(screen.getByTestId("promised-line")).toHaveTextContent(/^\d+ jobs? still in production$/);
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("Room")).not.toBeInTheDocument();
    expect(screen.queryByText("More than a day")).not.toBeInTheDocument();
    expect(screen.getByTestId("capacity-unset")).toHaveTextContent(
      "One line has no daily figure yet.",
    );
    // A day only: no weekly column, no per-line "Full" GRIDGO does not send.
    expect(screen.queryByText("A week")).not.toBeInTheDocument();
    expect(screen.queryByText("Full")).not.toBeInTheDocument();
  });

  it("saves a typed daily figure on its own, and drops a second press while it saves", async () => {
    let finish: (value: SupplierService) => void = () => undefined;
    mocks.update.mockReturnValue(
      new Promise<SupplierService>((resolve) => (finish = resolve)),
    );
    render(<Page />);
    const input = await screen.findByLabelText("Document printing, how many a day");
    fireEvent.change(input, { target: { value: "1500" } });
    const save = screen.getByRole("button", { name: "Save" });
    fireEvent.click(save);
    fireEvent.submit(input.closest("form") as HTMLFormElement);
    expect(mocks.update).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledWith("docs", { capacityDaily: 1500 });
    finish(line({ id: "docs", capacityDaily: 1500 }));
    await waitFor(() =>
      expect(screen.getByLabelText("Document printing, how many a day")).toHaveValue("1500"),
    );
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("says what is wrong before sending, and the API's refusal in plain words", async () => {
    mocks.update.mockRejectedValue(new ApiError(403, { error: "forbidden" }));
    render(<Page />);
    const input = await screen.findByLabelText("Document printing, how many a day");
    fireEvent.change(input, { target: { value: "20000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Weekly capacity is lower than daily capacity.",
    );
    expect(mocks.update).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "1800" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This line belongs to another shop account.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(input).toHaveValue("2000");
  });

  it("opens the line's full editor from Change", async () => {
    render(<Page />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Change Plans: a day, a week and usual time",
      }),
    );
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Plans");
  });

  it("invites the first live line instead of an empty table", async () => {
    mocks.services.mockResolvedValue([LINES[2]]);
    render(<Page />);
    expect(await screen.findByText("No live lines yet")).toBeInTheDocument();
    expect(screen.getByText("Open Listings").closest("a")).toHaveAttribute(
      "href",
      "/supplier/catalogue",
    );
  });
});
