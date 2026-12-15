// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import {
  cleanup,
  render,
  screen,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { PartnershipPanel } from "../PartnershipPanel";
import { PartnersDesk } from "../PartnersDesk";
import { partner } from "@/test/organization-partners";
import { ApiError } from "@/lib/api/client";
import type { OrganizationAccount } from "@/lib/api/types";

vi.stubGlobal("React", React);
vi.stubGlobal("PointerEvent", MouseEvent);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  apiRequest: request,
  getFileDownloadUrl: async (id: string) => "/private/" + id,
}));
const account = {
  userId: "sample/id",
  name: "Drafting Club",
  school: "Sample College",
  currentOfficer: { id: "one" },
  approvalCase: { status: "approved" },
} as OrganizationAccount;
const path = "/ops/organization-partners/sample%2Fid";
const discount = {
  enabled: false,
  officialReceiptsReleased: false,
  status: "starting_soon",
  version: 98,
  tiers: [
    { fromMinor: 0, rateBps: 850 },
    { fromMinor: 123400, rateBps: 1100 },
  ],
};
const row = partner({
  userId: account.userId,
  logoFileId: "approved",
  logoReview: { status: "pending", fileId: "pending", submittedAt: "2026-01-01" },
  monthlyPerk: null,
});
const show = (tree: "ops" | "admin" = "admin") =>
  render(<PartnershipPanel tree={tree} organization={account} />);
const dialog = () => within(screen.getByRole("alertdialog"));
const save = async (label: string) => {
  await userEvent.type(dialog().getByLabelText("Why"), "Checked");
  await userEvent.click(dialog().getByRole("button", { name: label }));
};
const write = () =>
  JSON.parse(request.mock.calls.find(([, init]) => init?.method === "PUT")![1].body);
beforeEach(() => {
  request.mockImplementation(async (url, init) => {
    if (url === "/ops/organization-discount")
      return init
        ? { ...discount, ...JSON.parse(init.body), version: 99, status: "live" }
        : discount;
    if (url === "/ops/organization-partners")
      return { partners: [row, partner({ logoReview: null })] };
    if (url === "/ops/member-perk") return { standard: null };
    return { partner: init ? { ...row, version: 3 } : row };
  });
});
afterEach(() => {
  cleanup();
  request.mockReset();
});

it("links only pending submissions and keeps Operations in its own tree", async () => {
  render(<PartnersDesk tree="ops" />);
  expect(await screen.findByText("Logos waiting for review (1)")).toBeVisible();
  expect(screen.getByText("View logo").closest("a")).toHaveAttribute(
    "href",
    "/ops/organizations/sample%2Fid",
  );
});
it("reads the processed image separately from the published logo and approves only after load", async () => {
  show();
  const image = await screen.findByAltText("Submitted logo");
  expect(image).toHaveAttribute("src", "/private/pending");
  expect(screen.getByAltText("Drafting Club logo")).toHaveAttribute(
    "src",
    "/private/approved",
  );
  const approve = screen.getByRole("button", { name: "Approve logo" });
  expect(approve).toBeDisabled();
  Object.defineProperties(image, {
    naturalWidth: { value: 320 },
    naturalHeight: { value: 320 },
  });
  fireEvent.load(image);
  expect(screen.getByText(/320 × 320/)).toBeVisible();
  await userEvent.click(approve);
  await save("Approve logo");
  expect(request).toHaveBeenCalledWith(
    path + "/logo",
    expect.objectContaining({ method: "PUT" }),
  );
  expect(write()).toEqual({
    reason: "Checked",
    expectedVersion: 2,
    fileId: "pending",
    decision: "approved",
  });
});
it("discloses a rejection reason to the officer and reloads a stale review without replay", async () => {
  show();
  await userEvent.click(await screen.findByText("Reject"));
  expect(dialog().getByText(/officer sees/)).toBeVisible();
  request.mockRejectedValueOnce(new ApiError(409, { error: "logo_review_stale" }));
  await save("Reject logo");
  expect(await screen.findByText(/submitted logo changed/)).toBeVisible();
  expect(write().decision).toEqual("rejected");
  await waitFor(() =>
    expect(request.mock.calls.filter(([url]) => url === path)).toHaveLength(2),
  );
  expect(request.mock.calls.filter(([, init]) => init)).toHaveLength(1);
});
it("requires receipt release and a reason, and sends the settings version", async () => {
  show();
  expect(await screen.findByText("Below ₱1,234")).toBeVisible();
  expect(screen.getByText("8.5%")).toBeVisible();
  await userEvent.click(
    screen.getByRole("switch", { name: "Organization printing tiers" }),
  );
  const submit = dialog().getByText("Turn on tiers");
  expect(submit).toBeDisabled();
  await userEvent.click(dialog().getByRole("checkbox"));
  await userEvent.click(submit);
  expect(dialog().getByText(/Write why/)).toBeVisible();
  await save("Turn on tiers");
  expect(write()).toEqual({
    expectedVersion: 98,
    reason: "Checked",
    enabled: true,
    officialReceiptsReleased: true,
  });
  expect(await screen.findByText(/Tiered discount live/)).toBeVisible();
});
it("leaves first setup off until explicitly enabled and validates cap and Manila end date", async () => {
  show();
  const button = await screen.findByText("Save perk");
  await userEvent.click(button);
  expect(screen.getByRole("alert")).toHaveTextContent("positive peso cap");
  fireEvent.change(screen.getByLabelText("Budget cap (internal)"), {
    target: { value: "532.15" },
  });
  fireEvent.change(screen.getByLabelText("Ends on"), { target: { value: "2099-02-28" } });
  await userEvent.click(button);
  expect(dialog().getByRole("switch")).not.toBeChecked();
  await userEvent.click(dialog().getByRole("switch"));
  await save("Save and enable");
  expect(request).toHaveBeenCalledWith(
    path + "/monthly-perk",
    expect.objectContaining({ method: "PUT" }),
  );
  expect(write()).toEqual({
    enabled: true,
    rateBps: 1000,
    maxOrdersPerMonth: 4,
    budgetCapMinor: 53215,
    endsAt: "2099-02-28T15:59:59.999Z",
    expectedVersion: 2,
    reason: "Checked",
  });
});
it("shows reported terms, remaining budget and missing fields to Operations without writes", async () => {
  request.mockResolvedValueOnce(discount).mockResolvedValueOnce({
    partner: {
      ...row,
      monthlyPerk: {
        enabled: true,
        rateBps: 900,
        maxOrdersPerMonth: 6,
        endsAt: "2099-05-02T00:00:00Z",
        budgetCapMinor: 55000,
      },
      monthlyBudgetLeftMinor: 22000,
    },
  });
  show("ops");
  expect(await screen.findByDisplayValue("9%")).toHaveAttribute("readonly");
  expect(screen.getByDisplayValue("6 per month")).toBeVisible();
  expect(screen.getAllByDisplayValue("Not reported")).toHaveLength(2);
  expect(screen.getByText("₱220.00 left")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
  for (const control of screen.getAllByRole("switch"))
    expect(control).toHaveAttribute("aria-disabled", "true");
});
it("ends an active partnership only after confirmation", async () => {
  show();
  await userEvent.click(await screen.findByRole("switch", { name: "GRIDGO Partner" }));
  await save("End partnership");
  expect(write()).toMatchObject({
    expectedVersion: 2,
    status: "ended",
    benefits: row.benefits,
  });
});
it("keeps older organization pages available without new controls", async () => {
  request.mockRejectedValueOnce(new ApiError(404, { error: "not_found" }));
  show();
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.getByText(account.name!)).toBeVisible();
});

it("starts a verified partner on version zero without enabling a discount or perk", async () => {
  request
    .mockResolvedValueOnce(discount)
    .mockRejectedValueOnce(
      new ApiError(404, { error: "organization_partner_not_found" }),
    );
  show();
  await userEvent.click(await screen.findByRole("switch", { name: "GRIDGO Partner" }));
  await userEvent.type(screen.getByLabelText("Short name"), "DC");
  await userEvent.click(screen.getByRole("button", { name: "Make partner" }));
  await save("Make partner");
  expect(write()).toMatchObject({
    expectedVersion: 0,
    status: "active",
    label: "DC",
    reason: "Checked",
  });
  expect(request.mock.calls.filter(([, init]) => init).map(([url]) => url)).toEqual([
    path,
  ]);
});

it("refreshes conflicted global settings before a retry and keeps receipt release when disabling tiers", async () => {
  show();
  const toggle = () =>
    screen.getByRole("switch", { name: "Organization printing tiers" });
  await screen.findByText("Below ₱1,234");
  await userEvent.click(toggle());
  await userEvent.click(dialog().getByRole("checkbox"));
  request
    .mockRejectedValueOnce(new ApiError(409, { error: "settings_version_conflict" }))
    .mockResolvedValueOnce({
      ...discount,
      enabled: true,
      status: "live",
      officialReceiptsReleased: true,
      version: 103,
    });
  await save("Turn on tiers");
  expect(await screen.findByText(/Settings changed/)).toBeVisible();
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(toggle()).toBeChecked();
  await userEvent.click(toggle());
  await save("Turn off tiers");
  expect(JSON.parse(request.mock.calls.at(-1)![1].body)).toEqual({
    enabled: false,
    officialReceiptsReleased: true,
    expectedVersion: 103,
    reason: "Checked",
  });
});

it("can turn off a monthly perk without rewriting the stored instant or using its nested version", async () => {
  const endsAt = "2099-01-20T08:12:34.000Z";
  request
    .mockResolvedValueOnce(discount)
    .mockResolvedValueOnce({
      partner: {
        ...row,
        monthlyPerk: {
          rateBps: 1000,
          maxOrdersPerMonth: 4,
          enabled: true,
          budgetCapMinor: 34567,
          endsAt,
          version: 1,
        },
      },
    });
  show();
  await userEvent.click(await screen.findByText("Save perk"));
  await userEvent.click(dialog().getByRole("switch"));
  await save("Save with perk off");
  expect(write()).toMatchObject({
    enabled: false,
    expectedVersion: 2,
    endsAt,
    budgetCapMinor: 34567,
  });
});
