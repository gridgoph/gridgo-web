// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/client";
import type { ReferralsPage, StaffReferral } from "@/lib/api/referrals";
import type { TesterBudget } from "@/lib/api/types";

const { live, nav, api } = vi.hoisted(() => ({
  live: { reload: null as null | (() => Promise<void> | void) },
  nav: { replace: vi.fn(), params: new URLSearchParams() },
  api: {
    listReferrals: vi.fn(),
    cancelReferral: vi.fn(),
    resumeReferral: vi.fn(),
  },
}));

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => nav.params,
}));
vi.mock("@/lib/live/useLiveReload", () => ({
  useLiveReload: (_keys: unknown, reload: () => Promise<void> | void) => {
    live.reload = reload;
  },
}));
vi.mock("@/lib/api/referrals", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/referrals")>(
    "@/lib/api/referrals",
  );
  return { ...actual, ...api };
});

import { ReferralsDesk } from "@/components/referrals/ReferralsDesk";

const budget: TesterBudget = {
  month: "2026-12",
  timezone: "Asia/Manila",
  limitMinor: 6000,
  usedMinor: 3000,
  remainingMinor: 3000,
  resumePolicy: "super_admin_per_reward",
};

const rewardedRow: StaffReferral = {
  id: "ref_rewarded",
  source: "link",
  status: "rewarded",
  reason: null,
  inviter: { id: "usr_ana", name: "Ana Inviter", email: "ana@example.invalid" },
  friend: { id: "usr_ben", name: "Ben Friend", email: "ben@example.invalid" },
  downloadedAt: "2026-12-01T02:00:00.000Z",
  firstOrderId: "ord_first",
  firstOrderAt: "2026-12-02T03:00:00.000Z",
  rewardedAt: "2026-12-02T03:05:00.000Z",
  amountMinor: 1500,
  vouchers: {
    inviter: {
      id: "vch_inviter",
      status: "used",
      issuedAt: "2026-12-02T03:05:00.000Z",
      expiresAt: "2027-01-01T03:05:00.000Z",
    },
    friend: {
      id: "vch_friend",
      status: "available",
      issuedAt: "2026-12-02T03:05:00.000Z",
      expiresAt: "2027-01-01T03:05:00.000Z",
    },
    legacyRewardId: null,
  },
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};

const pausedRow: StaffReferral = {
  id: "ref_paused",
  source: "link",
  status: "paused",
  reason: "monthly_budget",
  inviter: { id: "usr_ana", name: "Ana Inviter", email: "ana@example.invalid" },
  friend: { id: "usr_cara", name: "Cara Waiting", email: "cara@example.invalid" },
  downloadedAt: "2026-12-04T01:00:00.000Z",
  firstOrderId: "ord_second",
  firstOrderAt: "2026-12-05T02:00:00.000Z",
  rewardedAt: null,
  amountMinor: null,
  vouchers: { inviter: null, friend: null, legacyRewardId: null },
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};

const countedRow: StaffReferral = {
  id: "ref_counted",
  source: "mapped",
  status: "counted",
  reason: null,
  inviter: { id: "usr_dan", name: "Dan Referrer", email: "dan@example.invalid" },
  friend: { id: "usr_eva", name: "Eva Signed", email: "eva@example.invalid" },
  downloadedAt: "2026-12-06T04:00:00.000Z",
  firstOrderId: null,
  firstOrderAt: null,
  rewardedAt: null,
  amountMinor: null,
  vouchers: { inviter: null, friend: null, legacyRewardId: null },
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};

const notCountedRow: StaffReferral = {
  id: "ref_blocked",
  source: "link",
  status: "not_counted",
  reason: "same_phone",
  inviter: { id: "usr_dan", name: "Dan Referrer", email: "dan@example.invalid" },
  friend: { id: "usr_fay", name: "Fay Samephone", email: "fay@example.invalid" },
  downloadedAt: "2026-12-07T04:00:00.000Z",
  firstOrderId: "ord_third",
  firstOrderAt: "2026-12-08T04:00:00.000Z",
  rewardedAt: null,
  amountMinor: null,
  vouchers: { inviter: null, friend: null, legacyRewardId: null },
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};

function pageOf(
  referrals: StaffReferral[],
  overrides: Partial<ReferralsPage> = {},
): ReferralsPage {
  return {
    serverTime: "2026-12-10T04:00:00.000Z",
    enabled: true,
    total: referrals.length,
    referrals,
    budget,
    ...overrides,
  };
}

const rowFor = async (name: string) =>
  within(
    (await within(await screen.findByRole("table")).findByText(name)).closest("tr")!,
  );

beforeEach(() => {
  nav.params = new URLSearchParams();
  api.listReferrals.mockResolvedValue(
    pageOf([rewardedRow, pausedRow, countedRow, notCountedRow]),
  );
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("ReferralsDesk", () => {
  it("renders inviter, friend, dates, voucher statuses for both sides, and monthly budget", async () => {
    render(<ReferralsDesk tree="admin" />);

    const rewarded = await rowFor("Ben Friend");
    expect(rewarded.getByRole("link", { name: "Ben Friend" })).toHaveAttribute(
      "href",
      "/admin/founding-testers/usr_ben",
    );
    expect(rewarded.getByRole("link", { name: "Ana Inviter" })).toHaveAttribute(
      "href",
      "/admin/founding-testers/usr_ana",
    );
    expect(rewarded.getByRole("link", { name: "View order" })).toHaveAttribute(
      "href",
      "/admin/orders/ord_first",
    );
    expect(rewarded.getByText("Rewarded")).toBeVisible();
    expect(rewarded.getByText("Used")).toBeVisible();
    expect(rewarded.getByText("Available")).toBeVisible();

    const counted = await rowFor("Eva Signed");
    expect(counted.getByText("Mapped from form")).toBeVisible();
    expect(counted.getByText("Counted")).toBeVisible();
    expect(counted.getAllByText("Waiting for first order")).toHaveLength(2);

    const notCounted = await rowFor("Fay Samephone");
    expect(notCounted.getByText("Not counted")).toBeVisible();
    expect(notCounted.getByText(/Same phone as an earlier account/)).toBeVisible();

    expect(screen.getByText("₱30.00 of ₱60.00")).toBeVisible();
  });

  it("filters by status and by inviterId and supports paging", async () => {
    api.listReferrals
      .mockResolvedValueOnce(pageOf([rewardedRow], { total: 150 }))
      .mockResolvedValueOnce(pageOf([pausedRow], { total: 1 }))
      .mockResolvedValueOnce(pageOf([countedRow], { total: 1 }))
      .mockResolvedValueOnce(pageOf([rewardedRow], { total: 150 }))
      .mockResolvedValueOnce(pageOf([pausedRow], { total: 150 }));

    render(<ReferralsDesk tree="admin" />);
    await rowFor("Ben Friend");
    expect(api.listReferrals).toHaveBeenLastCalledWith({
      status: undefined,
      inviterId: undefined,
      clientId: undefined,
      offset: 0,
      limit: 100,
    });
    expect(screen.getByText("Referrals 1–1 of 150")).toBeVisible();

    // Filter by status.
    fireEvent.click(screen.getByRole("button", { name: "Paused" }));
    await waitFor(() =>
      expect(api.listReferrals).toHaveBeenCalledWith({
        status: "paused",
        inviterId: undefined,
        clientId: undefined,
        offset: 0,
        limit: 100,
      }),
    );

    // Filter by inviter ID via the form.
    fireEvent.change(screen.getByLabelText("Filter by inviter ID"), {
      target: { value: "usr_dan" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    await waitFor(() =>
      expect(api.listReferrals).toHaveBeenCalledWith({
        status: "paused",
        inviterId: "usr_dan",
        clientId: undefined,
        offset: 0,
        limit: 100,
      }),
    );

    // Clear inviter filter and test Next page.
    fireEvent.click(screen.getByRole("button", { name: "Clear inviter" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Next" })).toBeEnabled());

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(api.listReferrals).toHaveBeenCalledWith({
        status: "paused",
        inviterId: undefined,
        clientId: undefined,
        offset: 100,
        limit: 100,
      }),
    );
  });

  it("keeps Operations read-only with no Cancel or Resume actions", async () => {
    render(<ReferralsDesk tree="ops" />);
    await rowFor("Ben Friend");

    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
    expect(
      screen.getByText("Only Super Admin can cancel or resume a referral."),
    ).toBeVisible();
  });

  it("cancels only after a confirmation with a reason and explains what the client loses", async () => {
    api.cancelReferral.mockResolvedValue({
      referral: {
        ...rewardedRow,
        status: "cancelled",
        cancelledAt: "2026-12-10T05:00:00.000Z",
        cancelledBy: "usr_admin",
        cancelReason: "Same household",
        vouchers: {
          ...rewardedRow.vouchers,
          friend: { ...rewardedRow.vouchers.friend!, status: "void" },
        },
      },
      budget,
    });

    render(<ReferralsDesk tree="admin" />);
    const rewarded = await rowFor("Ben Friend");
    expect(rewarded.queryByRole("button", { name: "Resume" })).toBeNull();
    fireEvent.click(rewarded.getByRole("button", { name: "Cancel" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    expect(
      dialog.getByText(/Ben Friend's unused voucher \(₱15\.00\) will be voided/),
    ).toBeVisible();
    expect(
      dialog.getByText(/Ana Inviter's voucher was already used on an order/),
    ).toBeVisible();

    const confirm = dialog.getByRole("button", { name: "Cancel referral" });
    // Without a reason (or whitespace only), submit stays disabled and API is not called.
    expect(confirm).toBeDisabled();
    fireEvent.change(dialog.getByLabelText("Why it is being cancelled"), {
      target: { value: "   " },
    });
    expect(confirm).toBeDisabled();
    expect(api.cancelReferral).not.toHaveBeenCalled();

    // With a reason, calls POST /admin/referrals/:id/cancel with trimmed text.
    fireEvent.change(dialog.getByLabelText("Why it is being cancelled"), {
      target: { value: "  Same household  " },
    });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(api.cancelReferral).toHaveBeenCalledWith(
        "ref_rewarded",
        "Same household",
      ),
    );
    expect(await screen.findByText("Referral cancelled.")).toBeVisible();
  });

  it("explains a cancel refusal when a voucher is held by a pending checkout", async () => {
    api.cancelReferral.mockRejectedValue(
      new ApiError(409, { error: "voucher_payment_reconciliation_required" }),
    );
    render(<ReferralsDesk tree="admin" />);
    fireEvent.click((await rowFor("Ben Friend")).getByRole("button", { name: "Cancel" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.change(dialog.getByLabelText("Why it is being cancelled"), {
      target: { value: "Duplicate account" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Cancel referral" }));

    expect(
      await dialog.findByText(/on a checkout waiting for payment review/),
    ).toBeVisible();
  });

  it("tells Super Admin nothing changed when an unmapped error fails cancel", async () => {
    api.cancelReferral.mockRejectedValue(new ApiError(500, { error: "server_error" }));
    render(<ReferralsDesk tree="admin" />);
    fireEvent.click((await rowFor("Ben Friend")).getByRole("button", { name: "Cancel" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.change(dialog.getByLabelText("Why it is being cancelled"), {
      target: { value: "Duplicate account" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Cancel referral" }));

    expect(await dialog.findByText(/Nothing was changed\./)).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "Keep it" }));
    expect((await rowFor("Ben Friend")).getByText("Rewarded")).toBeVisible();
  });

  it("resumes a paused referral with a reason and reports the server outcome", async () => {
    api.resumeReferral.mockResolvedValue({
      referral: {
        ...pausedRow,
        status: "rewarded",
        reason: null,
        rewardedAt: "2026-12-10T06:00:00.000Z",
        amountMinor: 1500,
      },
      budget,
    });
    render(<ReferralsDesk tree="admin" />);

    const blocked = await rowFor("Fay Samephone");
    expect(blocked.queryByRole("button", { name: "Cancel" })).toBeNull();
    expect(blocked.queryByRole("button", { name: "Resume" })).toBeNull();

    const paused = await rowFor("Cara Waiting");
    fireEvent.click(paused.getByRole("button", { name: "Resume" }));

    const dialog = within(await screen.findByRole("alertdialog"));
    const confirm = dialog.getByRole("button", { name: "Resume referral" });
    expect(confirm).toBeDisabled();
    fireEvent.change(dialog.getByLabelText("Why it can go now"), {
      target: { value: "Budget topped up" },
    });
    fireEvent.click(confirm);

    await waitFor(() =>
      expect(api.resumeReferral).toHaveBeenCalledWith("ref_paused", "Budget topped up"),
    );
    expect(
      await screen.findByText("Referral resumed and vouchers awarded."),
    ).toBeVisible();
  });

  it("stays neutral when resume leaves a referral paused and points to the budget card", async () => {
    api.resumeReferral.mockResolvedValue({ referral: pausedRow, budget });
    render(<ReferralsDesk tree="admin" />);

    fireEvent.click((await rowFor("Cara Waiting")).getByRole("button", { name: "Resume" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    fireEvent.change(dialog.getByLabelText("Why it can go now"), {
      target: { value: "Rechecking after budget review" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Resume referral" }));

    expect(
      await screen.findByText(
        "Still paused. Nothing was awarded yet. Check the monthly budget above or the friend's first paid order.",
      ),
    ).toBeVisible();
  });

  it("shows program off cleanly when enabled is false and empty", async () => {
    api.listReferrals.mockResolvedValue(pageOf([], { enabled: false, total: 0 }));
    render(<ReferralsDesk tree="admin" />);

    expect(await screen.findByText("Invite a friend is off")).toBeVisible();
    expect(
      screen.getByText(/New invite links are not counted and no vouchers are awarded/),
    ).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows program off banner while still allowing review and cancel of mapped rows, with Resume hidden", async () => {
    api.listReferrals.mockResolvedValue(
      pageOf([pausedRow, countedRow], { enabled: false }),
    );
    render(<ReferralsDesk tree="admin" />);

    expect(await screen.findByText("Invite a friend is off")).toBeVisible();
    const paused = await rowFor("Cara Waiting");
    expect(paused.getByRole("button", { name: "Cancel" })).toBeVisible();
    expect(paused.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("says referrals are not available yet when the server answers 404", async () => {
    api.listReferrals.mockRejectedValue(new ApiError(404, { error: "not_found" }));
    render(<ReferralsDesk tree="ops" />);

    expect(await screen.findByText("Referrals are not available yet")).toBeVisible();
    expect(
      screen.getByText(/This GRIDGO API does not have Invite a friend referrals yet/),
    ).toBeVisible();
    expect(screen.queryByText("Invite a friend is off")).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("shows an error state with retry when loading fails", async () => {
    api.listReferrals
      .mockRejectedValueOnce(new ApiError(500, { error: "server_error" }))
      .mockResolvedValueOnce(pageOf([rewardedRow]));

    render(<ReferralsDesk tree="admin" />);
    expect(await screen.findByText(/API failed processing this request/i)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await rowFor("Ben Friend")).toBeTruthy();
  });

  it("closes an open confirmation dialog if a live reload changes the referral state", async () => {
    render(<ReferralsDesk tree="admin" />);
    fireEvent.click((await rowFor("Cara Waiting")).getByRole("button", { name: "Resume" }));
    expect(await screen.findByRole("alertdialog")).toBeVisible();

    api.listReferrals.mockResolvedValue(
      pageOf([{ ...pausedRow, status: "cancelled", cancelReason: "Other admin" }]),
    );
    await act(async () => {
      await live.reload?.();
    });

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(
      screen.getByText(/That referral changed while you were confirming/),
    ).toBeVisible();
  });
});
