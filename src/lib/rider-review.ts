/**
 * Rider review (issue report 3D146B7C, gridgo-web#361; contract
 * `gridgo-api/docs/RIDER_ONBOARDING_API.md` and
 * `gridgo-api/docs/RIDER_COMMISSION_FREE_API.md`).
 *
 * One screen per rider for Operations and Super Admin: every document, the
 * plate, license number and expiry, the motorcycle description; Approve, or
 * Ask re-upload with a reason per document; and the commission-free dates,
 * view only. The words and document order follow the rider app, so a rider
 * and the person reviewing them name each document the same way.
 *
 * Pure rules only; the screen lives in `src/components/rider-reviews/`.
 */

import type {
  ApprovalCaseDetail,
  RiderDocumentStatus,
  RiderListUser,
  RiderStarter,
  ApprovalCaseHistoryEntry,
  ApprovalCaseQueueItem,
  RiderCommissionFree,
  RiderDocument,
  RiderDocumentKind,
  RiderReuploadRequest,
  RiderVerificationStatus,
} from "@/lib/api/types";
import type { StatusIconName, StatusTone } from "@/lib/order-state";

export const RIDER_REUPLOAD_REASON_MAX = 1000;

export type RiderDocumentSlot = {
  kind: RiderDocumentKind;
  /** The rider app's name for the document. */
  label: string;
  /** What to check before approving. */
  check: string;
  required: boolean;
};

/**
 * Rider app order: Driver's license (front, back), Plate photo, OR/CR,
 * Motorcycle photo, Resume. The plate photo came with Starter riding
 * (gridgo-web#380); a rider who sent the released bundle before it can still
 * be approved without one, so the API's `missingDocuments` and `canApprove`
 * decide what is missing whenever it sends them.
 */
export const RIDER_DOCUMENT_SLOTS: readonly RiderDocumentSlot[] = [
  {
    kind: "drivers_license",
    label: "Driver's license (front)",
    check: "Name, photo and number readable; not expired.",
    required: true,
  },
  {
    kind: "drivers_license_back",
    label: "Driver's license (back)",
    check: "All 4 corners showing and readable.",
    required: true,
  },
  {
    kind: "plate_photo",
    label: "Plate photo",
    check: "Plate readable and matches the plate number typed in.",
    required: true,
  },
  {
    kind: "or_cr",
    label: "OR/CR",
    check: "Plate number matches. Upload only; no expiry check for now.",
    required: true,
  },
  {
    kind: "motorcycle_photo",
    label: "Motorcycle photo",
    check: "Plate visible and matches the description.",
    required: true,
  },
  {
    kind: "resume",
    label: "Resume",
    check: "PDF or photo.",
    required: true,
  },
  {
    kind: "selfie",
    label: "Selfie",
    check: "Optional, from an earlier version of the rider app.",
    required: false,
  },
];

const SLOT_BY_KIND = new Map(RIDER_DOCUMENT_SLOTS.map((slot) => [slot.kind, slot]));

export function riderDocumentLabel(kind: string): string {
  return SLOT_BY_KIND.get(kind as RiderDocumentKind)?.label ?? "Document";
}

export type RiderDocumentRow = {
  slot: RiderDocumentSlot;
  document: RiderDocument | null;
};

/**
 * Every required slot, in rider-app order, with its current document or null;
 * the optional selfie only when the rider has one.
 */
export function riderDocumentRows(documents: readonly RiderDocument[] | undefined): RiderDocumentRow[] {
  const byKind = new Map((documents ?? []).map((document) => [document.kind, document]));
  return RIDER_DOCUMENT_SLOTS.filter((slot) => slot.required || byKind.has(slot.kind)).map(
    (slot) => ({ slot, document: byKind.get(slot.kind) ?? null }),
  );
}

/** A document Operations can look at: on file with a ready file. */
export function documentOnFile(row: RiderDocumentRow): boolean {
  return Boolean(row.document?.file);
}

export type PresentedStatus = { label: string; tone: StatusTone; icon: StatusIconName };

/** The rider's review status in the rider app's own words. */
export function presentRiderStatus(
  status: RiderVerificationStatus | string | null | undefined,
): PresentedStatus {
  switch (status) {
    case "under_review":
      return { label: "Under review", tone: "info", icon: "clock" };
    case "needs_reupload":
      return { label: "Needs re-upload", tone: "warning", icon: "triangle-alert" };
    case "approved":
      return { label: "Approved", tone: "success", icon: "circle-check" };
    case "rejected":
      return { label: "Rejected", tone: "error", icon: "circle-x" };
    case "suspended":
      return { label: "Suspended", tone: "error", icon: "ban" };
    case "intake":
      return { label: "Not sent yet", tone: "neutral", icon: "circle-dashed" };
    default:
      return { label: "Unknown", tone: "neutral", icon: "circle-help" };
  }
}

export function riderStatusOf(
  item: Pick<ApprovalCaseQueueItem, "riderVerification" | "status">,
): RiderVerificationStatus | string {
  return item.riderVerification?.status ?? item.status;
}

/** Manila calendar date `YYYY-MM-DD` of an instant. */
export function manilaDate(at: Date | string): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** "Mar 14, 2030" from a calendar date, with no time-zone shift. */
export function formatCalendarDate(value: string | null | undefined): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "—";
  const [year, month, day] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** "Dec 4, 2026, 11:59 PM" in Manila time. */
export function formatManilaDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Manila",
  }).format(date);
}

/** The license front's expiry as the reviewer needs it: date plus whether it has passed. */
export function licenseExpiry(
  expiresOn: string | null | undefined,
  now: Date,
): { label: string; expired: boolean } | null {
  if (!expiresOn) return null;
  const expired = expiresOn <= manilaDate(now);
  return { label: formatCalendarDate(expiresOn), expired };
}

/** Reasons Operations is writing, by document kind. Blank means "not asked". */
export type ReuploadDrafts = Partial<Record<RiderDocumentKind, string>>;

/** Kinds that carry a re-upload ask, in rider-app order. */
export function askedKinds(drafts: ReuploadDrafts): RiderDocumentKind[] {
  return RIDER_DOCUMENT_SLOTS.map((slot) => slot.kind).filter((kind) => kind in drafts);
}

/**
 * The `needs-reupload` body, or the first problem a person must fix before
 * sending. Every asked document needs a nonblank reason of at most 1,000
 * characters; the rider reads it word for word.
 */
export function buildReuploadRequest(
  drafts: ReuploadDrafts,
  { expectedVersion, requestId }: { expectedVersion: number; requestId: string },
): { ok: true; body: RiderReuploadRequest } | { ok: false; problem: string } {
  const kinds = askedKinds(drafts).filter((kind) => kind !== "selfie");
  if (!kinds.length) return { ok: false, problem: "Choose a document to ask for again." };
  const documents: RiderReuploadRequest["documents"] = [];
  for (const kind of kinds) {
    const reason = (drafts[kind] ?? "").trim();
    if (!reason) {
      return { ok: false, problem: `Write a reason for ${riderDocumentLabel(kind)}. The rider reads it.` };
    }
    if (reason.length > RIDER_REUPLOAD_REASON_MAX) {
      return {
        ok: false,
        problem: `Keep the reason for ${riderDocumentLabel(kind)} to ${RIDER_REUPLOAD_REASON_MAX.toLocaleString("en-US")} characters.`,
      };
    }
    documents.push({ kind, reason });
  }
  return { ok: true, body: { expectedVersion, requestId, documents } };
}

export type RiderDecisionState =
  | { kind: "decide"; approveBlocker: string | null }
  /** Documents still to come: Approve shows, disabled, beside Remind rider. */
  | { kind: "incomplete"; body: string }
  | { kind: "waiting_on_rider"; body: string }
  | { kind: "closed"; body: string };

/**
 * The same, from the API's `documentStatus` when it sends one: only Waiting
 * for review is decided here; the rest say what the rider still owes.
 */
function decisionFromDocumentStatus(
  detail: ApprovalCaseDetail,
  status: RiderDocumentStatus,
): RiderDecisionState {
  const missing = missingSummary(detail);
  switch (status) {
    case "waiting_for_review":
      return {
        kind: "decide",
        approveBlocker:
          detail.canApprove === false
            ? "GRIDGO cannot approve this yet. Reload the rider and check every document."
            : null,
      };
    // The page leads with what is missing, so these say only what comes next.
    case "needs_documents":
      return {
        kind: "incomplete",
        body: missing
          ? "Approve opens once the rider uploads everything and sends it for review."
          : "Every document is in. Approve opens once the rider sends it for review.",
      };
    case "starter": {
      const usage = detail.starter ? `Starter rider, ${starterUsage(detail.starter)}. ` : "";
      return {
        kind: "incomplete",
        body: `${usage}Approve opens once the rider sends the full set for review.`,
      };
    }
    case "reupload_requested": {
      const waiting = riderDocumentRows(detail.riderDocuments).filter(
        (row) => row.document?.reuploadReason,
      ).length;
      return {
        kind: "waiting_on_rider",
        body:
          waiting > 0
            ? `Waiting for the rider to retake ${waiting === 1 ? "1 document" : `${waiting} documents`} and send again.`
            : "The rider has retaken what you asked for. It comes back here when they send again.",
      };
    }
    case "approved":
      return {
        kind: "closed",
        body: "Approved. This rider can go online and take any job, with no Starter limit.",
      };
    case "rejected": {
      const reason = detail.approvalCase.rejectionReason?.trim();
      return {
        kind: "closed",
        body: `Rejected${reason ? `: “${reason}”` : ""}. It comes back as Waiting for review once the rider uploads new documents.`,
      };
    }
    case "suspended": {
      const reason = detail.approvalCase.suspensionReason?.trim();
      return {
        kind: "closed",
        body: `Suspended${reason ? `: “${reason}”` : ""}. Super Admin manages it under Accreditation.`,
      };
    }
  }
}

/**
 * What the reviewer can do now, mirroring the API's gates so the screen says
 * why before a refusal: approve and re-upload only while under review;
 * approval needs every required document on file, a license that has not
 * expired and the rider's consent.
 */
export function riderDecisionState(detail: ApprovalCaseDetail, now: Date): RiderDecisionState {
  if (detail.documentStatus) return decisionFromDocumentStatus(detail, detail.documentStatus);
  const status = detail.riderVerification?.status ?? detail.approvalCase.status;
  const rows = riderDocumentRows(detail.riderDocuments);
  if (status === "needs_reupload") {
    const waiting = rows.filter((row) => row.document?.reuploadReason).length;
    return {
      kind: "waiting_on_rider",
      body:
        waiting > 0
          ? `Waiting for the rider to retake ${waiting === 1 ? "1 document" : `${waiting} documents`} and send again.`
          : "The rider has retaken what you asked for. It comes back here when they send again.",
    };
  }
  if (status === "approved") {
    return { kind: "closed", body: "Approved. This rider can go online and take jobs." };
  }
  if (status === "intake") {
    return {
      kind: "closed",
      body: "The rider has not sent the application yet. It can be reviewed once they send it.",
    };
  }
  if (status === "rejected" || status === "suspended") {
    return {
      kind: "closed",
      body:
        status === "rejected"
          ? "This application was rejected. Super Admin manages it under Accreditation."
          : "This rider is suspended. Super Admin manages it under Accreditation.",
    };
  }
  if (status !== "under_review" || detail.approvalCase.status !== "pending") {
    return { kind: "closed", body: "This application cannot be decided here." };
  }

  // The released bundle predates the plate photo, so an older API's riders
  // are not held for it.
  const missing = rows.filter(
    (row) => row.slot.required && row.slot.kind !== "plate_photo" && !documentOnFile(row),
  );
  const license = rows.find((row) => row.slot.kind === "drivers_license")?.document;
  const expiry = licenseExpiry(license?.expiresOn, now);
  let approveBlocker: string | null = null;
  if (missing.length) {
    approveBlocker = `Approve opens once ${missing.map((row) => row.slot.label).join(", ")} ${missing.length === 1 ? "is" : "are"} on file.`;
  } else if (expiry?.expired) {
    approveBlocker = "The driver's license has expired. Ask the rider to retake it.";
  } else if (!license?.expiresOn) {
    approveBlocker = "The driver's license has no expiry on file. Ask the rider to retake it.";
  } else if (!detail.riderVerification?.consent) {
    approveBlocker = "The rider has not agreed to the privacy notice yet.";
  }
  return { kind: "decide", approveBlocker };
}

export type PastReuploadRequest = {
  at: string;
  documents: { kind: string; label: string; reason: string }[];
};

/** Earlier re-upload asks from the case history, newest first. */
export function pastReuploadRequests(
  history: readonly ApprovalCaseHistoryEntry[] | undefined,
): PastReuploadRequest[] {
  const out: PastReuploadRequest[] = [];
  for (const entry of history ?? []) {
    const snapshot = entry.snapshot as { action?: unknown; documents?: unknown };
    if (snapshot?.action !== "needs_reupload" || !Array.isArray(snapshot.documents)) continue;
    const documents = snapshot.documents
      .filter(
        (item): item is { kind: string; reason: string } =>
          Boolean(item) &&
          typeof (item as { kind?: unknown }).kind === "string" &&
          typeof (item as { reason?: unknown }).reason === "string",
      )
      .map((item) => ({ kind: item.kind, label: riderDocumentLabel(item.kind), reason: item.reason }));
    if (documents.length) out.push({ at: entry.createdAt, documents });
  }
  return out.reverse();
}

export type PresentedCommissionFree = {
  /** Short state line under "7 days commission-free". */
  state: string;
  start: string;
  end: string;
  note: string | null;
};

/** The rider's commission-free period for the view-only card. */
export function presentCommissionFree(period: RiderCommissionFree): PresentedCommissionFree {
  const days = period.totalDays || 7;
  const start = period.commissionFreeStartDate
    ? formatCalendarDate(period.commissionFreeStartDate)
    : "Not started";
  const end = period.commissionFreeEndDate
    ? formatManilaDateTime(period.commissionFreeEndDate)
    : "—";
  const note = period.enabled
    ? null
    : "The welcome perk is switched off in settings, so new deliveries earn the normal rate.";
  switch (period.state) {
    case "active":
      return { state: `Day ${period.day} of ${days}`, start, end, note };
    case "ended":
      return { state: "Ended", start, end, note };
    default:
      return {
        state: "Starts on the first delivery",
        start,
        end,
        note,
      };
  }
}


// ---------------------------------------------------------------------------
// Dashboard status (gridgo-web#380, contract "Operations and Super Admin
// review" in gridgo-api docs/RIDER_ONBOARDING_API.md)
// ---------------------------------------------------------------------------

/** Every status, in the order a reviewer works through them. */
export const RIDER_DOCUMENT_STATUSES: readonly RiderDocumentStatus[] = [
  "waiting_for_review",
  "starter",
  "needs_documents",
  "reupload_requested",
  "approved",
  "rejected",
  "suspended",
];

const STATUS_RANK = new Map(RIDER_DOCUMENT_STATUSES.map((status, index) => [status, index]));

/**
 * A rider's status in the dashboard's words. A Starter carries their jobs
 * used: "Starter rider, 2 of 5 used".
 */
export function presentRiderDocumentStatus(
  status: RiderDocumentStatus | string | null | undefined,
  starter?: Pick<RiderStarter, "jobsUsed" | "jobsLimit"> | null,
): PresentedStatus {
  switch (status) {
    case "needs_documents":
      return { label: "Needs documents", tone: "warning", icon: "circle-dashed" };
    case "starter":
      return {
        label: starter ? `Starter rider, ${starterUsage(starter)}` : "Starter rider",
        tone: "info",
        icon: "circle-dot",
      };
    case "waiting_for_review":
      return { label: "Waiting for review", tone: "info", icon: "clock" };
    case "reupload_requested":
      return { label: "Re-upload requested", tone: "warning", icon: "triangle-alert" };
    case "approved":
      return { label: "Approved", tone: "success", icon: "circle-check" };
    case "rejected":
      return { label: "Rejected", tone: "error", icon: "circle-x" };
    case "suspended":
      return { label: "Suspended", tone: "error", icon: "ban" };
    default:
      return { label: "Unknown", tone: "neutral", icon: "circle-help" };
  }
}

/** "2 of 5 used". */
export function starterUsage(starter: Pick<RiderStarter, "jobsUsed" | "jobsLimit">): string {
  const limit = starter.jobsLimit || 5;
  return `${Math.min(starter.jobsUsed, limit)} of ${limit} used`;
}

/** Filter chips on the riders list: All first, then each status. */
export type RiderStatusFilter = "all" | RiderDocumentStatus;

export const RIDER_STATUS_FILTERS: readonly RiderStatusFilter[] = ["all", ...RIDER_DOCUMENT_STATUSES];

export const RIDER_FILTER_LABEL: Record<RiderStatusFilter, string> = {
  all: "All",
  waiting_for_review: "Waiting for review",
  starter: "Starter",
  needs_documents: "Needs documents",
  reupload_requested: "Re-upload requested",
  approved: "Approved",
  rejected: "Rejected",
  suspended: "Suspended",
};

export function riderStatusFilterOf(value: string | null | undefined): RiderStatusFilter {
  return RIDER_STATUS_FILTERS.includes(value as RiderStatusFilter)
    ? (value as RiderStatusFilter)
    : "all";
}

/**
 * The rider's dashboard status. An older API without `documentStatus` gives
 * only the account's decision: approved, rejected and suspended stay, and
 * anything else is unknown rather than guessed as waiting.
 */
export function riderDocumentStatusOf(
  rider: Pick<RiderListUser, "documentStatus" | "verificationStatus" | "accountStatus">,
): RiderDocumentStatus | null {
  if (rider.documentStatus) return rider.documentStatus;
  if (rider.accountStatus === "suspended") return "suspended";
  switch (rider.verificationStatus) {
    case "approved":
    case "rejected":
    case "suspended":
      return rider.verificationStatus;
    default:
      return null;
  }
}

/** Riders by status, over the list the page has; the API's counts win when present. */
export function riderStatusCounts(
  riders: readonly RiderListUser[],
  apiCounts?: Partial<Record<RiderDocumentStatus, number>> | null,
): Record<RiderStatusFilter, number> {
  const counts = Object.fromEntries(RIDER_STATUS_FILTERS.map((key) => [key, 0])) as Record<
    RiderStatusFilter,
    number
  >;
  for (const rider of riders) {
    const status = riderDocumentStatusOf(rider);
    if (status) counts[status] += 1;
  }
  if (apiCounts) {
    for (const status of RIDER_DOCUMENT_STATUSES) {
      if (typeof apiCounts[status] === "number") counts[status] = apiCounts[status] ?? 0;
    }
  }
  counts.all = riders.length;
  return counts;
}

/**
 * The rail's and the Waiting count's number: riders whose complete bundle
 * waits on Operations. Never riders who still owe documents.
 */
export function ridersWaitingCount(
  riders: readonly RiderListUser[],
  apiCounts?: Partial<Record<RiderDocumentStatus, number>> | null,
): number {
  if (typeof apiCounts?.waiting_for_review === "number") return apiCounts.waiting_for_review;
  return riders.filter((rider) => riderDocumentStatusOf(rider) === "waiting_for_review").length;
}

/** Riders in a filter: waiting for review first, then by status, then newest sign-up first. */
export function filterRiders(
  riders: readonly RiderListUser[],
  filter: RiderStatusFilter,
): RiderListUser[] {
  const rank = (rider: RiderListUser) => {
    const status = riderDocumentStatusOf(rider);
    return status ? (STATUS_RANK.get(status) ?? 99) : 99;
  };
  return riders
    .filter((rider) => filter === "all" || riderDocumentStatusOf(rider) === filter)
    .slice()
    .sort(
      (a, b) => rank(a) - rank(b) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
    );
}

/** The review page for this rider, or null when the rider has no case yet. */
export function riderReviewHref(
  tree: "ops" | "admin",
  rider: Pick<RiderListUser, "approvalCaseId">,
): string | null {
  return rider.approvalCaseId
    ? `/${tree}/rider-reviews/${encodeURIComponent(rider.approvalCaseId)}`
    : null;
}

const MISSING_LABEL: Record<string, string> = {
  drivers_license: "Driver's license (front)",
  drivers_license_back: "Driver's license (back)",
  plate_photo: "Plate photo",
  plate_number: "Plate number",
  payout_qr: "Payout QR",
  or_cr: "OR/CR",
  motorcycle_photo: "Motorcycle photo",
  resume: "Resume",
};

/** A missing item as the rider app names it. */
export function missingItemLabel(kind: string): string {
  return MISSING_LABEL[kind] ?? riderDocumentLabel(kind);
}

/**
 * What is still missing, in rider-app order, from the API's list. An older
 * API without `missingDocuments` falls back to the required slots with no
 * ready file.
 */
export function missingItems(detail: Pick<ApprovalCaseDetail, "missingDocuments" | "riderDocuments">): string[] {
  if (Array.isArray(detail.missingDocuments)) {
    const order = [
      "drivers_license",
      "drivers_license_back",
      "plate_number",
      "plate_photo",
      "or_cr",
      "motorcycle_photo",
      "resume",
      "payout_qr",
    ];
    const unique = [...new Set(detail.missingDocuments)];
    return unique.sort((a, b) => {
      const left = order.indexOf(a);
      const right = order.indexOf(b);
      return (left < 0 ? 99 : left) - (right < 0 ? 99 : right);
    });
  }
  return riderDocumentRows(detail.riderDocuments)
    .filter((row) => row.slot.required && row.slot.kind !== "plate_photo" && !documentOnFile(row))
    .map((row) => row.slot.kind);
}

/**
 * The missing line the review page leads with: "No documents uploaded yet.
 * Missing: …" when nothing is on file, else "Missing: …"; null when nothing is.
 */
export function missingSummary(
  detail: Pick<ApprovalCaseDetail, "missingDocuments" | "riderDocuments">,
): string | null {
  const missing = missingItems(detail).map(missingItemLabel);
  if (!missing.length) return null;
  const list = `Missing: ${missing.join(", ")}.`;
  return detail.riderDocuments?.length ? list : `No documents uploaded yet. ${list}`;
}

/** Statuses whose rider can still be sent "Please upload your documents". */
const REMINDABLE: ReadonlySet<RiderDocumentStatus> = new Set([
  "needs_documents",
  "starter",
  "reupload_requested",
  "rejected",
]);

/** Whether Remind rider is on offer, mirroring `409 rider_reminder_not_available`. */
export function canRemindRider(
  detail: Pick<ApprovalCaseDetail, "documentStatus" | "missingDocuments" | "riderDocuments">,
): boolean {
  if (!detail.documentStatus || !REMINDABLE.has(detail.documentStatus)) return false;
  return missingItems(detail).length > 0;
}

/**
 * The plate number as typed, or null. The API stores a placeholder for a
 * sign-up that never typed one, and counts it as missing.
 */
export function typedPlateNumber(plate: string | null | undefined): string | null {
  const trimmed = plate?.trim();
  return trimmed && trimmed !== "PROFILE-COMPLETION-REQUIRED" ? trimmed : null;
}

/** The holder of the rider's payout account, in plain words. */
export function payoutHolderLabel(holder: string | null | undefined): string {
  switch (holder) {
    case "mine":
      return "The rider's own account";
    case "family":
      return "A family member's account";
    case "other":
      return "Someone else's account";
    default:
      return "—";
  }
}
