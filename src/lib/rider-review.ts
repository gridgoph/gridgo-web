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

/** Rider app order: Driver's license (front, back), OR/CR, Motorcycle photo, Resume. */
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

/**
 * Waiting riders: under review first (Operations owes the next step), then
 * those waiting on the rider's re-upload; oldest sent first within each, which
 * is the API's own order.
 */
export function sortWaitingRiders(items: readonly ApprovalCaseQueueItem[]): ApprovalCaseQueueItem[] {
  const rank = (item: ApprovalCaseQueueItem) =>
    riderStatusOf(item) === "under_review" ? 0 : riderStatusOf(item) === "needs_reupload" ? 1 : 2;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item }) => item);
}

/** The rail's number: riders whose documents wait on Operations. */
export function ridersWaitingForReview(items: readonly ApprovalCaseQueueItem[]): number {
  return items.filter((item) => riderStatusOf(item) === "under_review").length;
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
  | { kind: "waiting_on_rider"; body: string }
  | { kind: "closed"; body: string };

/**
 * What the reviewer can do now, mirroring the API's gates so the screen says
 * why before a refusal: approve and re-upload only while under review;
 * approval needs every required document on file, a license that has not
 * expired and the rider's consent.
 */
export function riderDecisionState(detail: ApprovalCaseDetail, now: Date): RiderDecisionState {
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

  const missing = rows.filter((row) => row.slot.required && !documentOnFile(row));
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
