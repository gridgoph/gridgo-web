"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, CircleCheck, RotateCcw, SquarePen, Trash2 } from "lucide-react";

import { EvidencePlate } from "@/components/orders/EvidencePreview";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { StatusChip, StatusMark } from "@/components/ui/StatusChip";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { opsErrorMessage } from "@/app/ops/_lib/errors";
import {
  decideApprovalCase,
  getApprovalCase,
  getRiderCommissionFree,
  isApiError,
  newIdempotencyKey,
  requestRiderReupload,
} from "@/lib/api/client";
import type {
  ApprovalCaseDetail,
  RiderCommissionFree,
  RiderDocumentKind,
} from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import {
  RIDER_REUPLOAD_REASON_MAX,
  askedKinds,
  buildReuploadRequest,
  documentOnFile,
  licenseExpiry,
  pastReuploadRequests,
  presentCommissionFree,
  presentRiderStatus,
  riderDecisionState,
  riderDocumentLabel,
  riderDocumentRows,
  type ReuploadDrafts,
  type RiderDocumentRow,
} from "@/lib/rider-review";
import { presentVehicle } from "@/lib/vehicle";

const medium = { fontFamily: "var(--font-medium)" } as const;
const bold = { fontFamily: "var(--font-bold)" } as const;

type CommissionRead =
  | { kind: "loading" }
  | { kind: "ok"; period: RiderCommissionFree }
  | { kind: "unavailable"; body: string };

/**
 * One rider, everything Operations needs to decide (issue report 3D146B7C,
 * gridgo-web#361): every document in the rider app's order, the plate,
 * license number and expiry, the motorcycle description, and the
 * commission-free dates (view only). Approve, or Ask re-upload with a reason
 * for each document the rider must retake.
 *
 * Operations and Super Admin only. The API serves these documents to no one
 * else; this component is mounted only under `/ops` and `/admin`.
 */
export function RiderReview({ tree, caseId }: { tree: "ops" | "admin"; caseId: string }) {
  const [detail, setDetail] = useState<ApprovalCaseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [commission, setCommission] = useState<CommissionRead>({ kind: "loading" });
  const [drafts, setDrafts] = useState<ReuploadDrafts>({});
  const [editing, setEditing] = useState<RiderDocumentKind | null>(null);
  const [confirm, setConfirm] = useState<"approve" | "reupload" | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // One request id per decision payload, so a retry of the same send replays.
  const requestIds = useRef(new Map<string, string>());
  const listHref = `/${tree}/rider-reviews`;

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        const next = await getApprovalCase(caseId);
        if (next.approvalCase.kind !== "rider") {
          setDetail(null);
          setError("This is not a rider application.");
          return;
        }
        setDetail(next);
        const userId = next.applicant?.id;
        if (!userId) {
          setCommission({ kind: "unavailable", body: "Not available for this rider." });
          return;
        }
        try {
          setCommission({ kind: "ok", period: await getRiderCommissionFree(userId) });
        } catch (err) {
          setCommission({
            kind: "unavailable",
            body:
              isApiError(err) && err.status === 404
                ? "Not available from this API yet."
                : "Could not load the commission-free dates.",
          });
        }
      } catch (err) {
        setDetail(null);
        setError(
          isApiError(err) && err.status === 404
            ? "This rider application was not found."
            : opsErrorMessage(err, "Could not load this rider. Check the API is running, then retry."),
        );
      } finally {
        setLoading(false);
      }
    }, [caseId]),
  );

  useLiveReload("approvals", load, { matchId: caseId });

  useEffect(() => {
    void load();
  }, [load]);

  if (loading && !detail) return <LoadingBlock label="Loading rider…" />;
  if (!detail) {
    return (
      <ErrorState
        body={error ?? "Could not load this rider."}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
            <Button variant="ghost" nativeButton={false} render={<Link href={listHref} />}>
              All riders
            </Button>
          </div>
        }
      />
    );
  }

  const now = new Date();
  const rows = riderDocumentRows(detail.riderDocuments);
  const decision = riderDecisionState(detail, now);
  const canDecide = decision.kind === "decide";
  const status = presentRiderStatus(detail.riderVerification?.status ?? detail.approvalCase.status);
  const asked = askedKinds(drafts);
  const profile = detail.riderProfile;
  const license = rows.find((row) => row.slot.kind === "drivers_license")?.document ?? null;
  const motorcycle = rows.find((row) => row.slot.kind === "motorcycle_photo")?.document ?? null;
  const expiry = licenseExpiry(license?.expiresOn, now);
  const past = pastReuploadRequests(detail.history);
  const legacyNoDocuments =
    !detail.riderDocuments?.length && detail.riderVerification?.status === "approved";
  const name = detail.applicant?.name || "Unnamed rider";

  function requestIdFor(payload: string): string {
    const known = requestIds.current.get(payload);
    if (known) return known;
    const created = newIdempotencyKey();
    requestIds.current.set(payload, created);
    return created;
  }

  async function send() {
    if (!detail || !confirm) return;
    setBusy(true);
    setActionError(null);
    try {
      if (confirm === "approve") {
        const payload = JSON.stringify(["approve", detail.approvalCase.version]);
        const next = await decideApprovalCase(detail.approvalCase.id, "approve", {
          expectedVersion: detail.approvalCase.version,
          requestId: requestIdFor(payload),
        });
        setDetail({ ...detail, ...next });
        toast.add({ type: "success", title: `${name} is approved` });
      } else {
        const built = buildReuploadRequest(drafts, {
          expectedVersion: detail.approvalCase.version,
          requestId: "",
        });
        if (!built.ok) {
          setActionError(built.problem);
          return;
        }
        const payload = JSON.stringify(["reupload", built.body.expectedVersion, built.body.documents]);
        const next = await requestRiderReupload(detail.approvalCase.id, {
          ...built.body,
          requestId: requestIdFor(payload),
        });
        setDetail({ ...detail, ...next });
        setDrafts({});
        toast.add({
          type: "success",
          title:
            built.body.documents.length === 1
              ? `Asked ${name} to retake 1 document`
              : `Asked ${name} to retake ${built.body.documents.length} documents`,
        });
      }
      setConfirm(null);
      void load();
    } catch (err) {
      setActionError(riderReviewErrorMessage(err));
      if (isApiError(err) && (err.code === "approval_case_stale" || err.code === "approval_state_conflict")) {
        void load();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 pb-2">
      <div className="flex flex-col gap-2">
        <Button variant="ghost" className="self-start" nativeButton={false} render={<Link href={listHref} />}>
          <ArrowLeft className="size-4" aria-hidden />
          All riders
        </Button>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-h3 text-text-primary m-0" style={bold}>
            {name}
          </h2>
          <StatusChip tone={status.tone} label={status.label} icon={status.icon} />
        </div>
        <p className="text-caption text-text-muted m-0">
          {detail.approvalCase.submittedAt
            ? `Sent ${formatDateTime(detail.approvalCase.submittedAt)}`
            : "Not sent yet"}
          {detail.approvalCase.decidedAt && detail.riderVerification?.status === "approved"
            ? ` · Approved ${formatDateTime(detail.approvalCase.decidedAt)}`
            : ""}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="gg-card flex flex-col gap-1" aria-labelledby="rider-details">
            <h3 id="rider-details" className="text-body text-text-primary m-0 mb-1" style={bold}>
              Rider and motorcycle
            </h3>
            <dl className="m-0 flex flex-col">
              <DetailRow label="Name" value={name} />
              <DetailRow label="Mobile" value={detail.applicant?.phone || "—"} />
              <DetailRow label="Email" value={detail.applicant?.email || "—"} />
              <DetailRow label="Vehicle" value={profile?.vehicleType ? presentVehicle(profile.vehicleType).label : "—"} />
              <DetailRow label="Plate number" value={profile?.plateNumber || "—"} />
              <DetailRow label="Driver's license number" value={profile?.licenseNumber || "—"} />
              <DetailRow
                label="License expiry"
                value={
                  expiry ? (
                    <span className="inline-flex flex-wrap items-center justify-end gap-2">
                      {expiry.label}
                      {expiry.expired ? (
                        <StatusChip tone="error" label="Expired" icon="circle-x" />
                      ) : null}
                    </span>
                  ) : (
                    "—"
                  )
                }
              />
              <DetailRow
                label="Motorcycle description"
                value={motorcycle?.description || "—"}
                last
              />
            </dl>
          </section>

          <CommissionFreeCard read={commission} />

          {past.length ? (
            <section className="gg-card flex flex-col gap-3" aria-labelledby="rider-past-asks">
              <h3 id="rider-past-asks" className="text-body text-text-primary m-0" style={bold}>
                Earlier re-upload requests
              </h3>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {past.map((ask) => (
                  <li key={ask.at} className="flex flex-col gap-1">
                    <p className="text-caption text-text-muted m-0">{formatDateTime(ask.at)}</p>
                    {ask.documents.map((item) => (
                      <p key={item.kind} className="text-body text-text-secondary m-0">
                        <span className="text-text-primary" style={medium}>
                          {item.label}:
                        </span>{" "}
                        “{item.reason}”
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <section className="flex min-w-0 flex-col gap-3" aria-labelledby="rider-documents">
          <div>
            <h3 id="rider-documents" className="text-body text-text-primary m-0" style={bold}>
              Documents
            </h3>
            <p className="text-caption text-text-muted m-0">
              Only GRIDGO Ops and Admin can see these. Open each one to check it.
            </p>
          </div>
          {legacyNoDocuments ? (
            <p className="gg-card text-body text-text-secondary m-0">
              None on file. This rider was approved before document checks.
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {rows.map((row) => (
                <DocumentCard
                  key={row.slot.kind}
                  row={row}
                  draft={drafts[row.slot.kind]}
                  canAsk={canDecide && row.slot.required && documentOnFile(row)}
                  onAsk={() => setEditing(row.slot.kind)}
                  onRemove={() =>
                    setDrafts((current) => {
                      const next = { ...current };
                      delete next[row.slot.kind];
                      return next;
                    })
                  }
                />
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="border-outline bg-background sticky bottom-0 z-10 -mx-3 flex flex-col gap-2 border-t px-3 pt-2 pb-3 md:-mx-4 md:px-4">
        {canDecide ? (
          <>
            <p className="text-caption text-text-secondary m-0" aria-live="polite">
              {asked.length
                ? `${asked.length === 1 ? "1 document" : `${asked.length} documents`} to retake. The rider reads each reason.`
                : decision.approveBlocker ?? "Every document is on file. Approve, or ask for a re-upload."}
            </p>
            <div className="flex flex-wrap gap-2">
              {asked.length ? (
                <Button
                  variant="primary"
                  className="flex-1 sm:flex-none"
                  disabled={busy}
                  onClick={() => {
                    setActionError(null);
                    setConfirm("reupload");
                  }}
                >
                  <RotateCcw className="size-4" aria-hidden />
                  Ask re-upload ({asked.length})
                </Button>
              ) : (
                <Button
                  variant="primary"
                  className="flex-1 sm:flex-none"
                  disabled={busy || Boolean(decision.approveBlocker)}
                  onClick={() => {
                    setActionError(null);
                    setConfirm("approve");
                  }}
                >
                  <CircleCheck className="size-4" aria-hidden />
                  Approve
                </Button>
              )}
            </div>
          </>
        ) : (
          <p className="text-body text-text-secondary m-0" aria-live="polite">
            {decision.body}
          </p>
        )}
      </div>

      <ReasonSheet
        kind={editing}
        initial={editing ? (drafts[editing] ?? "") : ""}
        onClose={() => setEditing(null)}
        onSave={(kind, reason) => {
          setDrafts((current) => ({ ...current, [kind]: reason }));
          setEditing(null);
        }}
      />

      <AlertDialog open={confirm !== null} onOpenChange={(next) => !next && !busy && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "approve" ? `Approve ${name}?` : `Ask ${name} to retake ${asked.length === 1 ? "1 document" : `${asked.length} documents`}?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "approve"
                ? "They can go online and take delivery jobs right away. They get a notification."
                : "They get a notification and see each reason word for word. Everything else stays as it is."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirm === "reupload" ? (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {asked.map((kind) => (
                <li key={kind} className="text-body text-text-secondary">
                  <span className="text-text-primary" style={medium}>
                    {riderDocumentLabel(kind)}:
                  </span>{" "}
                  “{(drafts[kind] ?? "").trim()}”
                </li>
              ))}
            </ul>
          ) : null}
          {actionError ? (
            <p className="text-body text-error m-0" role="alert">
              {actionError}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel variant="secondary" disabled={busy}>
              Cancel
            </AlertDialogCancel>
            <Button variant="primary" disabled={busy} onClick={() => void send()}>
              {busy ? "Sending…" : confirm === "approve" ? "Approve" : "Ask re-upload"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DetailRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: React.ReactNode;
  last?: boolean;
}) {
  return (
    <div
      className={`flex items-start justify-between gap-4 py-2.5 ${last ? "" : "border-b border-outline-subtle"}`}
    >
      <dt className="text-body text-text-secondary shrink-0">{label}</dt>
      <dd className="text-body text-text-primary m-0 min-w-0 text-right break-words" style={medium}>
        {value}
      </dd>
    </div>
  );
}

function CommissionFreeCard({ read }: { read: CommissionRead }) {
  return (
    <section className="gg-card flex flex-col gap-2" aria-labelledby="rider-commission-free">
      <p className="text-caption text-text-muted m-0 tracking-wide uppercase" style={bold}>
        Welcome perk · view only
      </p>
      <h3 id="rider-commission-free" className="text-body text-text-primary m-0" style={bold}>
        7 days commission-free
      </h3>
      {read.kind === "loading" ? (
        <p className="text-body text-text-secondary m-0">Loading…</p>
      ) : read.kind === "unavailable" ? (
        <p className="text-body text-text-secondary m-0">{read.body}</p>
      ) : (
        <CommissionFreeDates period={read.period} />
      )}
    </section>
  );
}

function CommissionFreeDates({ period }: { period: RiderCommissionFree }) {
  const shown = presentCommissionFree(period);
  return (
    <>
      <p className="text-body text-text-secondary m-0">
        Keeps 100% of the delivery fee. Starts on the day of the first delivery and runs 7 days.
      </p>
      <dl className="m-0 flex flex-col">
        <DetailRow label="Status" value={shown.state} />
        <DetailRow label="Start" value={shown.start} />
        <DetailRow label="Free until" value={shown.end} last />
      </dl>
      {shown.note ? <p className="text-caption text-text-muted m-0">{shown.note}</p> : null}
    </>
  );
}

function DocumentCard({
  row,
  draft,
  canAsk,
  onAsk,
  onRemove,
}: {
  row: RiderDocumentRow;
  draft: string | undefined;
  canAsk: boolean;
  onAsk: () => void;
  onRemove: () => void;
}) {
  const { slot, document } = row;
  const onFile = documentOnFile(row);
  const waitingRetake = Boolean(document?.reuploadReason);
  const askedNow = draft !== undefined;
  const highlight = askedNow || waitingRetake;
  return (
    <li
      className={`gg-card flex flex-col gap-3 ${highlight ? "border-warning" : ""}`}
      aria-label={slot.label}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-body text-text-primary m-0" style={bold}>
            {slot.label}
          </p>
          <p className="text-caption m-0">
            {askedNow ? (
              <StatusMark tone="warning" icon="triangle-alert" label="Re-upload asked" />
            ) : waitingRetake ? (
              <StatusMark tone="warning" icon="triangle-alert" label="Needs re-upload" />
            ) : onFile ? (
              <StatusMark tone="success" icon="circle-check" label="Added" />
            ) : (
              <StatusMark
                tone={slot.required ? "error" : "neutral"}
                icon={slot.required ? "circle-x" : "circle-dashed"}
                label={slot.required ? "Not on file" : "Not provided"}
              />
            )}
          </p>
          <p className="text-caption text-text-muted m-0 mt-0.5">{slot.check}</p>
        </div>
        {canAsk && !askedNow ? (
          <Button variant="secondary" onClick={onAsk}>
            <RotateCcw className="size-4" aria-hidden />
            Ask re-upload
          </Button>
        ) : null}
      </div>

      {document ? (
        <EvidencePlate
          fileId={document.file ? document.fileId : null}
          label={`Open ${slot.label}`}
          empty="The file is not ready yet."
          whole={slot.kind === "resume" || slot.kind === "or_cr"}
        />
      ) : null}

      {slot.kind === "drivers_license" && document?.expiresOn ? (
        <p className="text-caption text-text-secondary m-0">
          Expires {licenseExpiry(document.expiresOn, new Date())?.label}
        </p>
      ) : null}
      {slot.kind === "motorcycle_photo" && document?.description ? (
        <div>
          <p className="text-caption text-text-muted m-0">Short description</p>
          <p className="text-body text-text-primary m-0">{document.description}</p>
        </div>
      ) : null}
      {document ? (
        <p className="text-caption text-text-muted m-0">Uploaded {formatDateTime(document.uploadedAt)}</p>
      ) : null}

      {askedNow || waitingRetake ? (
        <div className="bg-surface-variant flex flex-col gap-1 rounded-field p-3">
          <p className="text-caption text-text-muted m-0 tracking-wide uppercase" style={bold}>
            From GRIDGO Ops
          </p>
          <p className="text-body text-text-primary m-0 whitespace-pre-line">
            “{askedNow ? draft : document?.reuploadReason}”
          </p>
        </div>
      ) : null}
      {askedNow ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={onAsk}>
            <SquarePen className="size-4" aria-hidden />
            Edit reason
          </Button>
          <Button variant="ghost" onClick={onRemove}>
            <Trash2 className="size-4" aria-hidden />
            Keep this document
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function ReasonSheet({
  kind,
  initial,
  onClose,
  onSave,
}: {
  kind: RiderDocumentKind | null;
  initial: string;
  onClose: () => void;
  onSave: (kind: RiderDocumentKind, reason: string) => void;
}) {
  const [reason, setReason] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    setReason(initial);
    setProblem(null);
  }, [kind, initial]);
  const label = kind ? riderDocumentLabel(kind) : "";
  const fieldId = "rider-reupload-reason";

  function save() {
    if (!kind) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setProblem("Write what is wrong. The rider reads this word for word.");
      return;
    }
    if (trimmed.length > RIDER_REUPLOAD_REASON_MAX) {
      setProblem(`Keep it to ${RIDER_REUPLOAD_REASON_MAX.toLocaleString("en-US")} characters.`);
      return;
    }
    onSave(kind, trimmed);
  }

  return (
    <Sheet open={kind !== null} onOpenChange={(next) => !next && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[85dvh] w-full max-w-xl overflow-y-auto p-4">
        <SheetHeader className="p-0">
          <SheetTitle>Ask re-upload: {label}</SheetTitle>
          <SheetDescription>
            The rider sees this under “From GRIDGO Ops” and retakes only this document.
          </SheetDescription>
        </SheetHeader>
        <Field data-invalid={problem ? true : undefined}>
          <FieldLabel htmlFor={fieldId}>Reason</FieldLabel>
          <Textarea
            id={fieldId}
            value={reason}
            rows={4}
            maxLength={RIDER_REUPLOAD_REASON_MAX}
            aria-invalid={problem ? true : undefined}
            placeholder="The photo is blurry and the plate number can't be read. Please retake in good light."
            onChange={(event) => {
              setReason(event.target.value);
              setProblem(null);
            }}
          />
          <FieldDescription>
            {reason.trim().length.toLocaleString("en-US")} / {RIDER_REUPLOAD_REASON_MAX.toLocaleString("en-US")}
          </FieldDescription>
          {problem ? <FieldError>{problem}</FieldError> : null}
        </Field>
        <SheetFooter className="flex-row flex-wrap justify-end gap-2 p-0">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={save}>
            Save reason
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function riderReviewErrorMessage(err: unknown): string {
  if (isApiError(err)) {
    switch (err.code) {
      case "approval_case_stale":
      case "approval_state_conflict":
        return "This rider's application changed while you were reviewing it. It has been reloaded; check it again.";
      case "rider_documents_incomplete":
        return "A required document is missing or not ready. Ask the rider to retake it.";
      case "document_expired":
        return "The driver's license has expired. Ask the rider to retake it.";
      case "consent_required":
        return "The rider has not agreed to the privacy notice yet.";
      case "invalid_reupload_request":
        return "Give each document a reason of up to 1,000 characters.";
      case "request_id_conflict":
        return "This request clashed with an earlier one. Close this and try again.";
      case "forbidden":
        return "Your account cannot decide rider applications.";
    }
  }
  return opsErrorMessage(err, "That did not go through. Try again.");
}
