// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { boardFixtures } from "@/test/board-fixtures";

vi.stubGlobal("React", React);
class FakePointerEvent extends MouseEvent {}
vi.stubGlobal("PointerEvent", FakePointerEvent);

const m = vi.hoisted(() => ({
  listJobs: vi.fn(),
  openTicket: vi.fn(),
  search: "",
}));

vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  listShopKnocks: async () => ({ count: 0, knocks: [] }),
  listJobs: m.listJobs,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/supplier/board",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(m.search),
}));
vi.mock("@/app/supplier/_components/ticket/TicketDrawer", () => ({
  useTicketDrawer: () => ({ openTicket: m.openTicket, closeTicket: vi.fn(), openId: null }),
}));

import SupplierBoardPage from "@/app/supplier/board/page";

const ID = "ord_e1a2b3c4d5e6";

beforeEach(() => {
  m.search = "";
  m.listJobs.mockResolvedValue(boardFixtures(new Date()));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("opens a Board ticket in the drawer, keeping its link to the job page", async () => {
  render(<SupplierBoardPage />);
  await screen.findAllByRole("link", { name: /Document printing, A4/ });
  const ticket = document.querySelector<HTMLAnchorElement>(`a[href="/supplier/jobs/${ID}"]`)!;
  expect(ticket).toBeInTheDocument();
  await userEvent.click(ticket);
  expect(m.openTicket).toHaveBeenCalledWith(ID, { onChange: expect.any(Function) });
});

it("opens a Table row in the drawer", async () => {
  m.search = "view=table";
  render(<SupplierBoardPage />);
  const table = await screen.findByRole("table");
  const title = within(table)
    .getAllByRole("link")
    .find((link) => link.getAttribute("href") === `/supplier/jobs/${ID}`)!;
  expect(title).toHaveTextContent("Document printing, A4");
  const row = title.closest("tr")!;
  // Anywhere on the row opens the drawer.
  await userEvent.click(within(row).getByTestId("row-lane"));
  expect(m.openTicket).toHaveBeenCalledWith(ID, { onChange: expect.any(Function) });
  m.openTicket.mockClear();
  // So does the title, while staying a real link for a new tab.
  await userEvent.click(title);
  expect(m.openTicket).toHaveBeenCalledWith(ID, { onChange: expect.any(Function) });
});
