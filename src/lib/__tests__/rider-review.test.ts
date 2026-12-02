import { describe, expect, it } from "vitest";

import type {
  ApprovalCaseDetail,
  RiderDocument,
  RiderDocumentStatus,
  RiderListUser,
  RiderVerification,
} from "@/lib/api/types";
import {
  buildReuploadRequest,
  formatCalendarDate,
  licenseExpiry,
  pastReuploadRequests,
  presentCommissionFree,
  presentRiderStatus,
  riderDecisionState,
  canRemindRider,
  filterRiders,
  missingSummary,
  presentRiderDocumentStatus,
  riderDocumentRows,
  riderDocumentStatusOf,
  riderReviewHref,
  riderStatusCounts,
  riderStatusFilterOf,
  ridersWaitingCount,
  starterUsage,
  typedPlateNumber,
} from "@/lib/rider-review";

const NOW = new Date("2026-11-30T04:00:00.000Z");

function doc(kind: string, extra: Partial<RiderDocument> = {}): RiderDocument {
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
    ...extra,
  };
}

const ALL = ["drivers_license", "drivers_license_back", "or_cr", "motorcycle_photo", "resume"].map(
  (kind) => doc(kind),
);

const verification = (status: RiderVerification["status"], consent = true): RiderVerification => ({
  status,
  requiredDocuments: ["drivers_license", "drivers_license_back", "or_cr", "motorcycle_photo", "resume"],
  consentVersion: 1,
  consentWording: "I agree.",
  consent: consent ? { acceptedAt: "2026-11-29T10:00:00.000Z", version: 1, wording: "I agree." } : null,
});

function detail(overrides: Partial<ApprovalCaseDetail> = {}): ApprovalCaseDetail {
  return {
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
    applicant: null,
    history: [],
    riderDocuments: ALL,
    riderVerification: verification("under_review"),
    ...overrides,
  };
}

describe("rider document rows", () => {
  it("lists the six required documents in the rider app's order", () => {
    const rows = riderDocumentRows([...ALL].reverse());
    expect(rows.map((row) => row.slot.label)).toEqual([
      "Driver's license (front)",
      "Driver's license (back)",
      "Plate photo",
      "OR/CR",
      "Motorcycle photo",
      "Resume",
    ]);
  });

  it("keeps a missing required slot and shows the optional selfie only when on file", () => {
    const rows = riderDocumentRows([doc("or_cr")]);
    expect(rows).toHaveLength(6);
    expect(rows.filter((row) => row.document).map((row) => row.slot.kind)).toEqual(["or_cr"]);
    expect(riderDocumentRows([...ALL, doc("selfie")]).at(-1)?.slot.label).toBe("Selfie");
  });
});

describe("status words", () => {
  it("uses the rider app's words, never snake_case", () => {
    expect(presentRiderStatus("under_review").label).toBe("Under review");
    expect(presentRiderStatus("needs_reupload").label).toBe("Needs re-upload");
    expect(presentRiderStatus("approved").label).toBe("Approved");
    expect(presentRiderStatus("intake").label).toBe("Not sent yet");
  });
});

describe("license expiry", () => {
  it("compares against the Manila calendar day", () => {
    expect(licenseExpiry("2030-03-14", NOW)).toEqual({ label: "Mar 14, 2030", expired: false });
    // 2026-11-30 04:00Z is already Nov 30 in Manila: expiring today counts as expired.
    expect(licenseExpiry("2026-11-30", NOW)?.expired).toBe(true);
    expect(licenseExpiry(null, NOW)).toBeNull();
    expect(formatCalendarDate("bad")).toBe("—");
  });
});

describe("re-upload request", () => {
  it("sends one trimmed reason per asked document, in rider-app order", () => {
    const built = buildReuploadRequest(
      { resume: " Wrong file. ", or_cr: "The plate number can't be read." },
      { expectedVersion: 3, requestId: "req_1" },
    );
    expect(built).toEqual({
      ok: true,
      body: {
        expectedVersion: 3,
        requestId: "req_1",
        documents: [
          { kind: "or_cr", reason: "The plate number can't be read." },
          { kind: "resume", reason: "Wrong file." },
        ],
      },
    });
  });

  it("refuses an empty selection, a blank reason and an over-long one", () => {
    const ids = { expectedVersion: 1, requestId: "r" };
    expect(buildReuploadRequest({}, ids)).toEqual({ ok: false, problem: "Choose a document to ask for again." });
    expect(buildReuploadRequest({ or_cr: "  " }, ids)).toMatchObject({ ok: false, problem: expect.stringContaining("OR/CR") });
    expect(buildReuploadRequest({ or_cr: "x".repeat(1001) }, ids)).toMatchObject({
      ok: false,
      problem: expect.stringContaining("1,000"),
    });
  });
});

describe("decision state", () => {
  it("lets a complete application under review be approved", () => {
    expect(riderDecisionState(detail(), NOW)).toEqual({ kind: "decide", approveBlocker: null });
  });

  it("explains a missing document, an expired license and missing consent before Approve", () => {
    expect(
      riderDecisionState(detail({ riderDocuments: ALL.filter((d) => d.kind !== "resume") }), NOW),
    ).toEqual({ kind: "decide", approveBlocker: "Approve opens once Resume is on file." });
    expect(
      riderDecisionState(
        detail({ riderDocuments: ALL.map((d) => (d.kind === "drivers_license" ? { ...d, expiresOn: "2026-11-01" } : d)) }),
        NOW,
      ),
    ).toMatchObject({ approveBlocker: expect.stringContaining("expired") });
    expect(
      riderDecisionState(detail({ riderVerification: verification("under_review", false) }), NOW),
    ).toMatchObject({ approveBlocker: expect.stringContaining("privacy notice") });
  });

  it("offers no decision while the rider is retaking, before sending, or after approval", () => {
    expect(
      riderDecisionState(
        detail({
          riderVerification: verification("needs_reupload"),
          riderDocuments: ALL.map((d) => (d.kind === "or_cr" ? { ...d, reuploadReason: "Blurry" } : d)),
        }),
        NOW,
      ),
    ).toEqual({ kind: "waiting_on_rider", body: "Waiting for the rider to retake 1 document and send again." });
    expect(riderDecisionState(detail({ riderVerification: verification("intake") }), NOW).kind).toBe("closed");
    expect(riderDecisionState(detail({ riderVerification: verification("approved") }), NOW).kind).toBe("closed");
  });
});

describe("history", () => {
  it("lists earlier re-upload asks newest first", () => {
    const entry = (id: string, at: string, documents: unknown) => ({
      id,
      applicationRevision: 1,
      fromStatus: "pending" as const,
      toStatus: "pending" as const,
      actorUserId: "ops",
      actorKind: "approver",
      reason: null,
      requestId: id,
      snapshot: { action: "needs_reupload", documents },
      createdAt: at,
    });
    const past = pastReuploadRequests([
      entry("1", "2026-11-28T00:00:00.000Z", [{ kind: "or_cr", reason: "Blurry" }]),
      { ...entry("2", "2026-11-28T01:00:00.000Z", []), snapshot: { action: "submit" } },
      entry("3", "2026-11-29T00:00:00.000Z", [{ kind: "resume", reason: "Wrong file" }]),
    ]);
    expect(past.map((ask) => ask.documents[0].label)).toEqual(["Resume", "OR/CR"]);
  });
});

describe("commission-free", () => {
  const base = {
    enabled: true,
    timeZone: "Asia/Manila",
    totalDays: 7,
    riderCommissionBps: 10000,
  };

  it("shows the start date and the Manila end of the seventh day", () => {
    expect(
      presentCommissionFree({
        ...base,
        state: "active",
        day: 2,
        commissionFreeStartDate: "2026-11-27",
        commissionFreeEndDate: "2026-12-04T15:59:59.999Z",
      }),
    ).toEqual({ state: "Day 2 of 7", start: "Nov 27, 2026", end: "Dec 4, 2026, 11:59 PM", note: null });
  });

  it("before the first delivery shows no dates, and says when the perk is off", () => {
    const shown = presentCommissionFree({
      ...base,
      enabled: false,
      state: "before_first_delivery",
      day: 0,
      commissionFreeStartDate: null,
      commissionFreeEndDate: null,
    });
    expect(shown).toMatchObject({ state: "Starts on the first delivery", start: "Not started", end: "—" });
    expect(shown.note).toMatch(/switched off/);
  });
});

describe("dashboard status (gridgo-web#380)", () => {
  const STARTER = {
    startedAt: "2026-11-30T00:00:00.000Z",
    active: true,
    jobsUsed: 2,
    jobsLimit: 5,
    jobsRemaining: 3,
    maxOrderTotalMinor: 150000,
    missing: [],
  };

  it("names every status in the dashboard's words, never snake_case", () => {
    const labels = (
      [
        "needs_documents",
        "starter",
        "waiting_for_review",
        "reupload_requested",
        "approved",
        "suspended",
        "rejected",
      ] as RiderDocumentStatus[]
    ).map((status) => presentRiderDocumentStatus(status, STARTER).label);
    expect(labels).toEqual([
      "Needs documents",
      "Starter rider, 2 of 5 used",
      "Waiting for review",
      "Re-upload requested",
      "Approved",
      "Suspended",
      "Rejected",
    ]);
    expect(presentRiderDocumentStatus("starter").label).toBe("Starter rider");
    expect(presentRiderDocumentStatus("something_new").label).toBe("Unknown");
    expect(starterUsage({ jobsUsed: 7, jobsLimit: 5 })).toBe("5 of 5 used");
  });

  const rider = (id: string, documentStatus?: RiderDocumentStatus, extra: Partial<RiderListUser> = {}) =>
    ({
      id,
      email: `${id}@example.test`,
      name: id,
      role: "rider",
      verificationStatus: "pending",
      documentStatus,
      approvalCaseId: `apc_${id}`,
      createdAt: `2026-11-${10 + id.length}T00:00:00.000Z`,
      ...extra,
    }) as RiderListUser;

  const riders = [
    rider("a", "needs_documents"),
    rider("bb", "waiting_for_review"),
    rider("ccc", "starter"),
    rider("dddd", "approved"),
    rider("eeeee", "rejected"),
    rider("ffffff", "waiting_for_review"),
    rider("ggggggg", "reupload_requested"),
  ];

  it("counts only Waiting for review as waiting, from the API's whole-list counts when sent", () => {
    expect(ridersWaitingCount(riders)).toBe(2);
    expect(ridersWaitingCount(riders, { waiting_for_review: 9 })).toBe(9);
    const counts = riderStatusCounts(riders);
    expect(counts).toMatchObject({
      all: 7,
      waiting_for_review: 2,
      starter: 1,
      needs_documents: 1,
      reupload_requested: 1,
      approved: 1,
      rejected: 1,
      suspended: 0,
    });
    expect(riderStatusCounts(riders, { needs_documents: 4 }).needs_documents).toBe(4);
  });

  it("filters by status and puts riders waiting for review first", () => {
    expect(filterRiders(riders, "starter").map((row) => row.id)).toEqual(["ccc"]);
    expect(filterRiders(riders, "needs_documents").map((row) => row.id)).toEqual(["a"]);
    expect(filterRiders(riders, "approved").map((row) => row.id)).toEqual(["dddd"]);
    expect(filterRiders(riders, "rejected").map((row) => row.id)).toEqual(["eeeee"]);
    // Waiting first, newest sign-up first within it.
    expect(filterRiders(riders, "all").slice(0, 2).map((row) => row.id)).toEqual(["ffffff", "bb"]);
    expect(riderStatusFilterOf("starter")).toBe("starter");
    expect(riderStatusFilterOf("nonsense")).toBe("all");
  });

  it("never guesses waiting on an API without documentStatus", () => {
    expect(riderDocumentStatusOf(rider("x", undefined))).toBeNull();
    expect(riderDocumentStatusOf(rider("x", undefined, { verificationStatus: "approved" }))).toBe("approved");
    expect(riderDocumentStatusOf(rider("x", undefined, { accountStatus: "suspended" }))).toBe("suspended");
    expect(ridersWaitingCount([rider("x", undefined)])).toBe(0);
  });

  it("links each rider to their own review page, or nowhere without a case", () => {
    expect(riderReviewHref("ops", rider("a", "needs_documents"))).toBe("/ops/rider-reviews/apc_a");
    expect(riderReviewHref("admin", rider("a", "needs_documents", { approvalCaseId: null }))).toBeNull();
  });

  it("leads with what is missing, and says when nothing is uploaded yet", () => {
    expect(
      missingSummary({
        riderDocuments: [],
        missingDocuments: ["payout_qr", "drivers_license", "plate_number", "resume"],
      }),
    ).toBe(
      "No documents uploaded yet. Missing: Driver's license (front), Plate number, Resume, Payout QR.",
    );
    expect(missingSummary({ riderDocuments: ALL, missingDocuments: ["plate_photo"] })).toBe(
      "Missing: Plate photo.",
    );
    expect(missingSummary({ riderDocuments: ALL, missingDocuments: [] })).toBeNull();
    // An older API: the required slots with no ready file, never the plate photo.
    expect(missingSummary({ riderDocuments: ALL.filter((d) => d.kind !== "resume") })).toBe(
      "Missing: Resume.",
    );
  });

  it("offers Remind rider only while the rider owes something", () => {
    const owes = { riderDocuments: [], missingDocuments: ["resume"] };
    expect(canRemindRider({ ...owes, documentStatus: "needs_documents" })).toBe(true);
    expect(canRemindRider({ ...owes, documentStatus: "starter" })).toBe(true);
    expect(canRemindRider({ ...owes, documentStatus: "reupload_requested" })).toBe(true);
    expect(canRemindRider({ ...owes, documentStatus: "rejected" })).toBe(true);
    expect(canRemindRider({ ...owes, documentStatus: "waiting_for_review" })).toBe(false);
    expect(canRemindRider({ ...owes, documentStatus: "approved" })).toBe(false);
    expect(canRemindRider({ riderDocuments: ALL, missingDocuments: [], documentStatus: "starter" })).toBe(false);
    expect(canRemindRider({ ...owes })).toBe(false);
  });

  it("decides only Waiting for review; the rest say what the rider still owes", () => {
    const withStatus = (documentStatus: RiderDocumentStatus, extra: Partial<ApprovalCaseDetail> = {}) =>
      riderDecisionState(detail({ documentStatus, missingDocuments: [], canApprove: true, ...extra }), NOW);

    expect(withStatus("waiting_for_review")).toEqual({ kind: "decide", approveBlocker: null });
    expect(
      withStatus("needs_documents", { riderDocuments: [], missingDocuments: ["drivers_license", "resume"], canApprove: false }),
    ).toEqual({
      kind: "incomplete",
      body: "Approve opens once the rider uploads everything and sends it for review.",
    });
    expect(
      withStatus("starter", { starter: STARTER, missingDocuments: ["or_cr"], canApprove: false }),
    ).toEqual({
      kind: "incomplete",
      body: "Starter rider, 2 of 5 used. Approve opens once the rider sends the full set for review.",
    });
    expect(withStatus("reupload_requested").kind).toBe("waiting_on_rider");
    expect(withStatus("approved")).toMatchObject({ kind: "closed", body: expect.stringContaining("no Starter limit") });
    expect(
      withStatus("rejected", {
        approvalCase: { ...detail().approvalCase, status: "rejected", rejectionReason: "License is not theirs." },
      }),
    ).toMatchObject({ kind: "closed", body: expect.stringContaining("“License is not theirs.”") });
    expect(withStatus("suspended").kind).toBe("closed");
  });
});

it("never shows the API's plate placeholder as a plate number", () => {
  expect(typedPlateNumber("PROFILE-COMPLETION-REQUIRED")).toBeNull();
  expect(typedPlateNumber("  ")).toBeNull();
  expect(typedPlateNumber(" TEST 123 ")).toBe("TEST 123");
});
