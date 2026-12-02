// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { SignupApprovals } from "@/components/approvals/SignupApprovals";
import { isAwaitingSignupReview, isRiderStillSending } from "@/components/approvals/signup-queue";
import type { RiderListUser } from "@/lib/api/types";

vi.stubGlobal("React", React);

const listRiders = vi.hoisted(() =>
  vi.fn(async () => ({ users: [] as RiderListUser[], documentStatusCounts: null })),
);

vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  listUsers: vi.fn(async () => []),
  listRiders,
  listApprovalCases: vi.fn(async () => ({ approvalCases: [], nextCursor: null })),
  getApprovalCase: vi.fn(async () => {
    throw new Error("no case");
  }),
  getTaxonomy: vi.fn(async () => ({ categories: [], materials: [], finishes: [] })),
}));

const rider = (id: string, documentStatus: RiderListUser["documentStatus"], extra: Partial<RiderListUser> = {}) =>
  ({
    id,
    email: `${id}@example.test`,
    name: `Test Rider ${id}`,
    role: "rider",
    verificationStatus: "pending",
    documentStatus,
    approvalCaseId: `apc_${id}`,
    createdAt: "2026-11-30T00:00:00.000Z",
    ...extra,
  }) as RiderListUser;

afterEach(() => {
  cleanup();
  listRiders.mockReset();
});

it("counts only riders waiting for review as waiting, and shows everyone else's real status", async () => {
  listRiders.mockResolvedValue({
    users: [
      rider("w", "waiting_for_review"),
      rider("n", "needs_documents", {
        riderProfile: { vehicleType: "motorcycle", plateNumber: "PROFILE-COMPLETION-REQUIRED" },
      } as Partial<RiderListUser>),
      rider("s", "starter", {
        starter: {
          startedAt: "2026-11-30T00:00:00.000Z",
          active: true,
          jobsUsed: 3,
          jobsLimit: 5,
          jobsRemaining: 2,
          maxOrderTotalMinor: 150000,
          missing: [],
        },
      }),
      rider("r", "reupload_requested"),
    ],
    documentStatusCounts: null,
  });
  render(<SignupApprovals />);

  const waiting = await screen.findByRole("region", { name: "Waiting for a decision (1)" });
  expect(within(waiting).getByText("Test Rider w")).toBeInTheDocument();
  expect(within(waiting).getByText("Waiting for review")).toBeInTheDocument();

  const sending = screen.getByRole("region", { name: "Riders still sending documents (3)" });
  expect(within(sending).getByText("Needs documents")).toBeInTheDocument();
  expect(within(sending).getByText("Starter rider, 3 of 5 used")).toBeInTheDocument();
  expect(within(sending).getByText("Re-upload requested")).toBeInTheDocument();
  // The API's placeholder for an untyped plate never shows as a plate number.
  expect(within(sending).getByText("motorcycle")).toBeInTheDocument();
  expect(screen.queryByText(/PROFILE-COMPLETION-REQUIRED/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Waiting 1" })).toBeInTheDocument();
});

it("opens each rider's own review page from Review documents", async () => {
  listRiders.mockResolvedValue({
    users: [rider("w", "waiting_for_review"), rider("x", "needs_documents", { approvalCaseId: null })],
    documentStatusCounts: null,
  });
  render(<SignupApprovals />);

  const link = (await screen.findByText("Review documents")).closest("a");
  expect(link).toHaveAttribute("href", "/admin/rider-reviews/apc_w");
  expect(screen.getByRole("button", { name: "No application yet" })).toBeDisabled();
});

it("waits on a shop by its decision and on a rider only once their documents wait", () => {
  expect(isAwaitingSignupReview({ role: "supplier", verificationStatus: "pending" })).toBe(true);
  expect(isAwaitingSignupReview({ role: "rider", verificationStatus: "pending", documentStatus: "needs_documents" })).toBe(false);
  expect(isAwaitingSignupReview({ role: "rider", verificationStatus: "pending", documentStatus: "starter" })).toBe(false);
  expect(isAwaitingSignupReview({ role: "rider", verificationStatus: "pending", documentStatus: "waiting_for_review" })).toBe(true);
  // An older API with no rider status keeps the account's own state.
  expect(isAwaitingSignupReview({ role: "rider", verificationStatus: "pending" })).toBe(true);
  expect(isRiderStillSending({ role: "rider", documentStatus: "reupload_requested" })).toBe(true);
  expect(isRiderStillSending({ role: "rider", documentStatus: "waiting_for_review" })).toBe(false);
  expect(isRiderStillSending({ role: "supplier", verificationStatus: "pending" })).toBe(false);
});
