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

// Base UI's checkbox dispatches a PointerEvent on click. jsdom does not implement it.
class FakePointerEvent extends MouseEvent {
  constructor(type: string, init?: PointerEventInit) {
    super(type, init);
  }
}
vi.stubGlobal("PointerEvent", FakePointerEvent);

const toasts = vi.hoisted(() => ({ add: vi.fn() }));
vi.mock("@/components/ui/toast", async () => ({
  ...(await vi.importActual<typeof import("@/components/ui/toast")>("@/components/ui/toast")),
  toast: toasts,
}));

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
  remindRider: vi.fn(),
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
  await user.click(screen.getByRole("button", { name: "Send re-upload request (1)" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(within(dialog).getByText(/The plate number can't be read/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole("button", { name: "Send request" }));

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

// ---- gridgo-web#380: the API's documentStatus, missing list, Starter jobs, payout QR ----

const waitingForReview: ApprovalCaseDetail = {
  ...underReview,
  riderDocuments: [
    "drivers_license",
    "drivers_license_back",
    "plate_photo",
    "or_cr",
    "motorcycle_photo",
    "resume",
  ].map(doc),
  documentStatus: "waiting_for_review",
  missingDocuments: [],
  canApprove: true,
  starter: {
    startedAt: "2026-11-30T00:00:00.000Z",
    active: true,
    jobsUsed: 2,
    jobsLimit: 5,
    jobsRemaining: 3,
    maxOrderTotalMinor: 150000,
    missing: [],
  },
  riderPayoutAccount: {
    accountName: "Sample Rider",
    holder: "mine",
    version: 1,
    updatedAt: "2026-11-30T00:00:00.000Z",
    qr: {
      fileId: "file_payout_qr",
      originalFilename: "qr.png",
      detectedContentType: "image/png",
      size: 100,
      readyAt: "2026-11-30T00:00:00.000Z",
    },
  },
};

const nothingUploaded: ApprovalCaseDetail = {
  ...underReview,
  approvalCase: { ...underReview.approvalCase, submittedAt: null },
  riderDocuments: [],
  riderVerification: { ...underReview.riderVerification!, status: "intake", consent: null },
  riderProfile: { vehicleType: "motorcycle", plateNumber: "", licenseNumber: "" },
  documentStatus: "needs_documents",
  missingDocuments: [
    "drivers_license",
    "drivers_license_back",
    "plate_photo",
    "plate_number",
    "payout_qr",
    "or_cr",
    "motorcycle_photo",
    "resume",
  ],
  canApprove: false,
  starter: {
    startedAt: null,
    active: false,
    jobsUsed: 0,
    jobsLimit: 5,
    jobsRemaining: 5,
    maxOrderTotalMinor: 150000,
    missing: [],
  },
  riderPayoutAccount: null,
};

it("with nothing uploaded, says what is missing, keeps Approve disabled and reminds the rider", async () => {
  const user = userEvent.setup();
  api.getApprovalCase.mockResolvedValue(nothingUploaded);
  api.remindRider.mockResolvedValue({ ok: true, replayed: false });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(await screen.findByTestId("rider-missing")).toHaveTextContent(
    "No documents uploaded yet. Missing: Driver's license (front), Driver's license (back), Plate number, Plate photo, OR/CR, Motorcycle photo, Resume, Payout QR.",
  );
  expect(screen.getByText("Needs documents")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Payout QR" })).toBeInTheDocument();
  expect(screen.getByText("Not added yet.")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Remind rider" }));
  expect(api.remindRider).toHaveBeenCalledWith("apc_rider", { requestId: expect.any(String) });
  await vi.waitFor(() =>
    expect(toasts.add).toHaveBeenCalledWith(
      expect.objectContaining({ type: "success", title: "Reminder sent to Sample Rider" }),
    ),
  );
});

it("shows a Starter's jobs used and offers the reminder for what is still missing", async () => {
  api.getApprovalCase.mockResolvedValue({
    ...waitingForReview,
    documentStatus: "starter",
    canApprove: false,
    missingDocuments: ["or_cr", "resume"],
    riderDocuments: waitingForReview.riderDocuments!.filter(
      (d) => d.kind !== "or_cr" && d.kind !== "resume",
    ),
  });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(await screen.findByText("Starter rider, 2 of 5 used")).toBeInTheDocument();
  expect(screen.getByText("2 of 5 used")).toBeInTheDocument();
  expect(screen.getByTestId("rider-missing")).toHaveTextContent("Missing: OR/CR, Resume.");
  expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Remind rider" })).toBeEnabled();
  const orcr = screen.getByRole("listitem", { name: "OR/CR" });
  expect(within(orcr).getByText("Missing")).toBeInTheDocument();
});

it("with everything in, offers Approve, Request re-upload and Reject, and shows the payout QR", async () => {
  api.getApprovalCase.mockResolvedValue(waitingForReview);
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(await screen.findByText("Waiting for review")).toBeInTheDocument();
  expect(screen.queryByTestId("rider-missing")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Request re-upload" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Remind rider" })).not.toBeInTheDocument();
  expect(screen.getByRole("listitem", { name: "Plate photo" })).toBeInTheDocument();
  expect(screen.getByText("The rider's own account")).toBeInTheDocument();
  expect(await screen.findByRole("button", { name: /^Open Payout QR/ })).toBeInTheDocument();
});

it("requests a re-upload of the chosen documents with one note", async () => {
  const user = userEvent.setup();
  api.getApprovalCase.mockResolvedValue(waitingForReview);
  api.requestRiderReupload.mockResolvedValue({ ...waitingForReview, documentStatus: "reupload_requested" });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  await user.click(await screen.findByRole("button", { name: "Request re-upload" }));
  await user.click(screen.getByRole("checkbox", { name: "Plate photo" }));
  await user.click(screen.getByRole("checkbox", { name: "Resume" }));
  await user.type(screen.getByLabelText("Note for the rider"), "Please retake in good light.");
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "Send re-upload request (2)" }));
  await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Send request" }));

  expect(api.requestRiderReupload).toHaveBeenCalledWith("apc_rider", {
    expectedVersion: 3,
    requestId: expect.any(String),
    documents: [
      { kind: "plate_photo", reason: "Please retake in good light." },
      { kind: "resume", reason: "Please retake in good light." },
    ],
  });
});

it("rejects with the reason the rider reads", async () => {
  const user = userEvent.setup();
  api.getApprovalCase.mockResolvedValue(waitingForReview);
  api.decideApprovalCase.mockResolvedValue({
    ...waitingForReview,
    approvalCase: { ...waitingForReview.approvalCase, status: "rejected", version: 4 },
    documentStatus: "rejected",
  });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  await user.click(await screen.findByRole("button", { name: "Reject" }));
  const dialog = await screen.findByRole("alertdialog");
  const confirm = within(dialog).getByRole("button", { name: "Reject" });
  expect(confirm).toBeDisabled();
  await user.type(within(dialog).getByLabelText("Reason (the rider reads it)"), "  The license is not theirs. ");
  await user.click(confirm);

  expect(api.decideApprovalCase).toHaveBeenCalledWith("apc_rider", "reject", {
    expectedVersion: 3,
    requestId: expect.any(String),
    reason: "The license is not theirs.",
  });
});

it("says why a rejected rider is out and still lets staff remind them", async () => {
  api.getApprovalCase.mockResolvedValue({
    ...waitingForReview,
    approvalCase: { ...waitingForReview.approvalCase, status: "rejected", rejectionReason: "Expired license." },
    documentStatus: "rejected",
    canApprove: false,
    missingDocuments: ["drivers_license"],
  });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(await screen.findByText(/Rejected: “Expired license.”/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remind rider" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
});

it("approved: no decision, no reminder, no Starter limit", async () => {
  api.getApprovalCase.mockResolvedValue({
    ...waitingForReview,
    approvalCase: { ...waitingForReview.approvalCase, status: "approved" },
    documentStatus: "approved",
    starter: { ...waitingForReview.starter!, jobsRemaining: null },
  });
  render(<RiderReview tree="ops" caseId="apc_rider" />);

  expect(await screen.findByText(/no Starter limit/)).toBeInTheDocument();
  expect(screen.getByText("2 · no limit after approval")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Remind rider" })).not.toBeInTheDocument();
});
