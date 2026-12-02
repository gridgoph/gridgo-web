// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RiderReviewsList } from "@/components/rider-reviews/RiderReviewsList";
import type { RiderList, RiderListUser } from "@/lib/api/types";

vi.stubGlobal("React", React);

const nav = vi.hoisted(() => ({ search: new URLSearchParams(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace }),
  usePathname: () => "/ops/rider-reviews",
  useSearchParams: () => nav.search,
}));
vi.mock("@/lib/live/useLiveReload", () => ({ useLiveReload: () => {} }));

const api = vi.hoisted(() => ({ listRiders: vi.fn() }));
vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  ...api,
}));

const rider = (
  id: string,
  documentStatus: RiderListUser["documentStatus"],
  extra: Partial<RiderListUser> = {},
): RiderListUser => ({
  id,
  email: `${id}@example.test`,
  name: `Test Rider ${id}`,
  role: "rider",
  verificationStatus: "pending",
  documentStatus,
  approvalCaseId: `apc_${id}`,
  createdAt: "2026-11-30T00:00:00.000Z",
  ...extra,
});

const LIST: RiderList = {
  users: [
    rider("a", "needs_documents"),
    rider("b", "waiting_for_review"),
    rider("c", "starter", {
      starter: {
        startedAt: "2026-11-30T00:00:00.000Z",
        active: true,
        jobsUsed: 1,
        jobsLimit: 5,
        jobsRemaining: 4,
        maxOrderTotalMinor: 150000,
        missing: [],
      },
    }),
    rider("d", "approved"),
    rider("e", "needs_documents", { approvalCaseId: null }),
  ],
  documentStatusCounts: {
    needs_documents: 2,
    starter: 1,
    waiting_for_review: 1,
    reupload_requested: 0,
    approved: 1,
    suspended: 0,
    rejected: 0,
  },
};

beforeEach(() => {
  nav.search = new URLSearchParams();
  api.listRiders.mockResolvedValue(LIST);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("lists every rider with their real status and counts only Waiting for review as waiting", async () => {
  render(<RiderReviewsList tree="ops" />);

  expect(await screen.findByText("1 rider waits for your review.")).toBeInTheDocument();
  const table = screen.getByRole("table");
  expect(within(table).getAllByText("Needs documents")).toHaveLength(2);
  expect(within(table).getByText("Waiting for review")).toBeInTheDocument();
  expect(within(table).getByText("Starter rider, 1 of 5 used")).toBeInTheDocument();
  expect(within(table).getByText("Approved")).toBeInTheDocument();

  const group = screen.getByRole("group", { name: "Show riders" });
  for (const [label, count] of [
    ["All", "5"],
    ["Waiting for review", "1"],
    ["Starter", "1"],
    ["Needs documents", "2"],
    ["Approved", "1"],
  ]) {
    expect(within(group).getByRole("button", { name: `${label} ${count}` })).toBeInTheDocument();
  }
  // Empty states with no riders stay out of the way.
  expect(within(group).queryByRole("button", { name: /Suspended/ })).not.toBeInTheDocument();
});

it("opens each rider's own review page, and says when a rider has no application", async () => {
  render(<RiderReviewsList tree="admin" />);
  await screen.findByText("1 rider waits for your review.");

  // Row actions are links drawn as buttons.
  const links = screen.getAllByLabelText("Review documents");
  expect(links.map((link) => link.getAttribute("href"))).toContain("/admin/rider-reviews/apc_b");
  expect(links.map((link) => link.getAttribute("href"))).toContain("/admin/rider-reviews/apc_a");
  expect(screen.getAllByLabelText("No application yet")[0]).toBeDisabled();
});

it("filters by status from the address", async () => {
  nav.search = new URLSearchParams("show=starter");
  render(<RiderReviewsList tree="ops" />);

  expect((await screen.findAllByText("Starter rider, 1 of 5 used")).length).toBeGreaterThan(0);
  expect(screen.queryAllByText("Test Rider b")).toHaveLength(0);
  expect(screen.queryAllByText("Test Rider a")).toHaveLength(0);
});

it("keeps the filter in the address", async () => {
  const user = userEvent.setup();
  render(<RiderReviewsList tree="ops" />);
  const group = await screen.findByRole("group", { name: "Show riders" });
  await user.click(within(group).getByRole("button", { name: "Needs documents 2" }));
  expect(nav.replace).toHaveBeenCalledWith("/ops/rider-reviews?show=needs_documents", {
    scroll: false,
  });
});

it("offers all riders back from an empty filter", async () => {
  nav.search = new URLSearchParams("show=rejected");
  render(<RiderReviewsList tree="ops" />);
  expect(await screen.findByText("No riders: Rejected")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Show all riders" })).toBeInTheDocument();
});
