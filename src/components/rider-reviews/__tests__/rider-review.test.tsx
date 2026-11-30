// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { RiderReview } from "@/components/rider-reviews/RiderReview";
import type {
  ApprovalCaseDetail,
  RiderCommissionFree,
  RiderDocument,
} from "@/lib/api/types";

vi.stubGlobal("React", React);

function doc(kind: string): RiderDocument {
  return {
    id: `rdoc_${kind}`,
    kind,
    fileId: `file_${kind}`,
    expiresOn: kind === "drivers_license" ? "2030-03-14" : null,
    description: kind === "motorcycle_photo" ? "Blue step-through, with top box" : null,
    reuploadReason: null,
    uploadedAt: "2026-11-29T10:00:00.000Z",
    file: {
      fileId: `file_${kind}`,
      purpose: "rider_verification_document",
      originalFilename: `${kind}.jpg`,
      declaredContentType: "image/jpeg",
      detectedContentType: "image/jpeg",
      size: 1000,
      ownerId: "user_rider",
      state: "ready",
      createdAt: "2026-11-29T10:00:00.000Z",
      readyAt: "2026-11-29T10:00:00.000Z",
      deleteRequestedAt: null,
      deletedAt: null,
      references: [],
    },
  };
}

const underReview: ApprovalCaseDetail = {
  approvalCase: {
    id: "apc_rider",
    kind: "rider",
    status: "pending",
    version: 3,
    applicationRevision: 1,
    submittedAt: "2026-11-29T10:00:00.000Z",
    decidedAt: null,
    rejectionReason: null,
    suspensionReason: null,
    updatedAt: "2026-11-29T10:00:00.000Z",
  },
  applicant: {
    id: "user_rider",
    name: "Sample Rider",
    email: "rider@example.test",
    phone: "0900 000 0000",
  } as ApprovalCaseDetail["applicant"],
  history: [],
  riderProfile: { vehicleType: "motorcycle", plateNumber: "000 AAA", licenseNumber: "X00-00-000000" },
  riderDocuments: ["drivers_license", "drivers_license_back", "or_cr", "motorcycle_photo", "resume"].map(doc),
  riderVerification: {
    status: "under_review",
    requiredDocuments: [],
    consentVersion: 1,
    consentWording: "I agree.",
    consent: { acceptedAt: "2026-11-29T10:00:00.000Z", version: 1, wording: "I agree." },
  },
};

const period: RiderCommissionFree = {
  enabled: true,
  state: "before_first_delivery",
  commissionFreeStartDate: null,
  commissionFreeEndDate: null,
  timeZone: "Asia/Manila",
  totalDays: 7,
  day: 0,
  riderCommissionBps: 8000,
};

const api = vi.hoisted(() => ({
  getApprovalCase: vi.fn(),
  getRiderCommissionFree: vi.fn(),
  requestRiderReupload: vi.fn(),
  decideApprovalCase: vi.fn(),
  getFile: vi.fn(),
  getFileDownloadUrl: vi.fn(async () => "https://files.example.test/signed"),
}));

vi.mock("@/lib/api/client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/api/client")>("@/lib/api/client")),
  ...api,
}));

beforeEach(() => {
  api.getApprovalCase.mockResolvedValue(underReview);
  api.getRiderCommissionFree.mockResolvedValue(period);
  api.getFile.mockImplementation(async (fileId: string) => ({
    ...doc(fileId.replace("file_", "")).file,
  }));
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

it("shows the plate, license number and expiry, the description and every document", async () => {
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(await screen.findByRole("heading", { name: "Sample Rider" })).toBeInTheDocument();
  expect(screen.getByText("000 AAA")).toBeInTheDocument();
  expect(screen.getByText("X00-00-000000")).toBeInTheDocument();
  expect(screen.getByText("Mar 14, 2030")).toBeInTheDocument();
  expect(screen.getAllByText("Blue step-through, with top box").length).toBeGreaterThan(0);
  for (const label of [
    "Driver's license (front)",
    "Driver's license (back)",
    "OR/CR",
    "Motorcycle photo",
    "Resume",
  ]) {
    expect(screen.getByRole("listitem", { name: label })).toBeInTheDocument();
  }
  expect(await screen.findByText("Starts on the first delivery")).toBeInTheDocument();
  expect(api.getRiderCommissionFree).toHaveBeenCalledWith("user_rider");
  expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
});

it("asks a re-upload of one document with the reason the rider reads", async () => {
  const user = userEvent.setup();
  api.requestRiderReupload.mockResolvedValue({
    ...underReview,
    approvalCase: { ...underReview.approvalCase, version: 4 },
    riderVerification: { ...underReview.riderVerification!, status: "needs_reupload" },
  });
  render(<RiderReview tree="admin" caseId="apc_rider" />);

  const card = await screen.findByRole("listitem", { name: "OR/CR" });
  await user.click(within(card).getByRole("button", { name: "Ask re-upload" }));
  await user.type(
    await screen.findByLabelText("Reason"),
    "The plate number can't be read. Please retake in good light.",
  );
  await user.click(screen.getByRole("button", { name: "Save reason" }));

  // Approve gives way to the one request while a document is asked for.
  expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Ask re-upload (1)" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(within(dialog).getByText(/The plate number can't be read/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Ask re-upload" }));

  expect(api.requestRiderReupload).toHaveBeenCalledWith("apc_rider", {
    expectedVersion: 3,
    requestId: expect.any(String),
    documents: [
      { kind: "or_cr", reason: "The plate number can't be read. Please retake in good light." },
    ],
  });
});

it("approves with the version on screen", async () => {
  const user = userEvent.setup();
  api.decideApprovalCase.mockResolvedValue({
    ...underReview,
    approvalCase: { ...underReview.approvalCase, status: "approved", version: 4 },
    riderVerification: { ...underReview.riderVerification!, status: "approved" },
  });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  await user.click(await screen.findByRole("button", { name: "Approve" }));
  const dialog = await screen.findByRole("alertdialog");
  await user.click(within(dialog).getByRole("button", { name: "Approve" }));

  expect(api.decideApprovalCase).toHaveBeenCalledWith("apc_rider", "approve", {
    expectedVersion: 3,
    requestId: expect.any(String),
  });
});

it("offers no decision while the rider is retaking a document", async () => {
  api.getApprovalCase.mockResolvedValue({
    ...underReview,
    riderVerification: { ...underReview.riderVerification!, status: "needs_reupload" },
    riderDocuments: underReview.riderDocuments!.map((d) =>
      d.kind === "or_cr" ? { ...d, reuploadReason: "Blurry photo." } : d,
    ),
  });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(
    await screen.findByText("Waiting for the rider to retake 1 document and send again."),
  ).toBeInTheDocument();
  expect(screen.getByText("“Blurry photo.”")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ask re-upload" })).not.toBeInTheDocument();
});

it("never mounts in the shop tree", () => {
  const root = join(process.cwd(), "src/app/supplier");
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  for (const file of walk(root).filter((path) => /\.(ts|tsx)$/.test(path))) {
    const text = readFileSync(file, "utf8");
    expect(text, file).not.toMatch(/rider-reviews|rider-review"/);
  }
});
