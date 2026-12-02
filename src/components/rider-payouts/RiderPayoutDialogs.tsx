"use client";

/**
 * The two outcomes Operations records on a rider payout. Neither sends money:
 * the person has already sent (or failed to send) it from the wallet outside
 * GRIDGO. Each dialog restates the rider, the amount and where it went, keeps
 * its button disabled while the request is in flight (and behind a ref, so a
 * double click cannot record twice), and leans on the API's replay rule for a
 * retry after a dropped connection.
 */

import { useEffect, useRef, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ErrorLine, Restate, useOnce } from "@/components/shop-money/TransferDialogs";
import { markRiderPayoutFailed, markRiderPayoutPaid, uploadPayoutReceipt } from "@/lib/api/client";
import type { RiderPayout } from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import { deliveriesWords, riderPaidBlockers, riderPayoutErrorMessage } from "@/lib/rider-payouts";
import { uploadErrorMessage } from "@/lib/upload-errors";

const RECEIPT_MAX_BYTES = 15 * 1024 * 1024;

function destination(payout: RiderPayout): string {
  return payout.payoutAccount?.accountName?.trim() || "No payout QR on file";
}

// ---------------------------------------------------------------------------
// Mark as paid
// ---------------------------------------------------------------------------

export function MarkRiderPaidDialog({
  open,
  payout,
  riderName,
  onClose,
  onRecorded,
}: {
  open: boolean;
  payout: RiderPayout;
  riderName: string;
  onClose: () => void;
  onRecorded: (message: string) => Promise<void> | void;
}) {
  const { busy, run: once } = useOnce();
  const amount = payout.amountMinor;
  const [typed, setTyped] = useState("");
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptProblem, setReceiptProblem] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  // An uploaded receipt is kept for a retry so a dropped connection never
  // uploads the same screenshot twice.
  const uploaded = useRef<{ file: File; id: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    setTyped("");
    setReference("");
    setReceipt(null);
    setReceiptProblem(null);
    setConfirmed(false);
    setError(null);
    setTried(false);
  }, [open]);

  useEffect(() => {
    if (!receipt) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(receipt);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [receipt]);

  const blockers = riderPaidBlockers(amount, { typedAmount: typed, reference, hasReceipt: Boolean(receipt), confirmed });
  const amountWrong = tried && blockers.some((b) => b.includes("amount"));

  function pickReceipt(file: File | undefined) {
    setReceiptProblem(null);
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      setReceiptProblem("Use a JPEG, PNG or WebP screenshot of the receipt.");
      return;
    }
    if (file.size > RECEIPT_MAX_BYTES) {
      setReceiptProblem("That screenshot is over 15 MB. A plain phone screenshot is enough.");
      return;
    }
    setReceipt(file);
  }

  function record() {
    setTried(true);
    if (blockers.length || !receipt) return;
    void once(async () => {
      setError(null);
      let receiptFileId = uploaded.current?.file === receipt ? uploaded.current.id : null;
      if (!receiptFileId) {
        try {
          const stored = await uploadPayoutReceipt(receipt);
          uploaded.current = { file: receipt, id: stored.fileId };
          receiptFileId = stored.fileId;
        } catch (err) {
          setError(uploadErrorMessage(err, { what: "the receipt", notSent: "was not uploaded and nothing was recorded" }));
          return;
        }
      }
      try {
        const { replayed } = await markRiderPayoutPaid(payout, {
          amountMinor: amount,
          reference: reference.trim(),
          receiptFileId,
        });
        await onRecorded(
          replayed
            ? `Already recorded: ${formatPhp(amount)} to ${riderName}. Nothing was recorded twice.`
            : `Marked paid: ${formatPhp(amount)} to ${riderName}. The rider is told with the reference.`,
        );
      } catch (err) {
        setError(riderPayoutErrorMessage(err, "The payout was not marked paid. Try again."));
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : null)}>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg!">
        <AlertDialogHeader>
          <AlertDialogTitle>
            Mark {formatPhp(amount)} to {riderName} as paid?
          </AlertDialogTitle>
          <AlertDialogDescription>
            GRIDGO does not send this money. Send it from the wallet first, once, then record it here. The rider sees it
            under Paid with the reference, and it cannot be undone here.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <Restate
          rows={[
            { label: "Rider", value: riderName },
            { label: "Amount", value: `${formatPhp(amount)} for ${deliveriesWords(payout.deliveryCount)}` },
            { label: "To", value: destination(payout) },
          ]}
        />

        <FieldGroup>
          <Field data-invalid={amountWrong ? true : undefined}>
            <FieldLabel htmlFor="rider-paid-amount">Amount you sent (₱)</FieldLabel>
            <Input
              id="rider-paid-amount"
              inputMode="decimal"
              autoComplete="off"
              className="max-w-48 tabular-nums"
              value={typed}
              disabled={busy}
              placeholder={(amount / 100).toFixed(2)}
              aria-invalid={amountWrong ? true : undefined}
              onChange={(e) => setTyped(e.target.value)}
            />
            <FieldDescription>Type it from the receipt, not from this screen. It must be {formatPhp(amount)}.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="rider-paid-reference">Transfer reference</FieldLabel>
            <Input
              id="rider-paid-reference"
              value={reference}
              maxLength={80}
              autoComplete="off"
              disabled={busy}
              placeholder="As printed on the receipt"
              onChange={(e) => setReference(e.target.value)}
            />
            <FieldDescription>The rider sees it with the payout.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="rider-paid-receipt">Proof of transfer</FieldLabel>
            <input
              id="rider-paid-receipt"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="text-caption text-text-secondary file:mr-3 file:min-h-11 file:rounded-field file:border file:border-outline file:bg-surface file:px-3 file:py-1.5 file:text-caption file:text-text-primary"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                pickReceipt(file);
              }}
            />
            {preview && receipt ? (
              <div className="flex items-start gap-3">
                <div className="w-28 shrink-0 overflow-hidden rounded-card border border-outline bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, never uploaded until Mark as paid */}
                  <img src={preview} alt={`Receipt ${receipt.name}`} className="block h-auto w-full" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-body text-text-primary m-0 truncate">{receipt.name}</p>
                  <button
                    type="button"
                    className="text-caption text-text-secondary min-h-11 underline-offset-2 hover:underline"
                    disabled={busy}
                    onClick={() => setReceipt(null)}
                  >
                    Remove this screenshot
                  </button>
                </div>
              </div>
            ) : null}
            <FieldDescription>
              {receiptProblem ? (
                <span className="text-error">{receiptProblem}</span>
              ) : (
                "A screenshot of the wallet's confirmation after you send. Required."
              )}
            </FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Checkbox
              id="rider-paid-confirmed"
              checked={confirmed}
              disabled={busy}
              onCheckedChange={(checked) => setConfirmed(Boolean(checked))}
            />
            <FieldLabel htmlFor="rider-paid-confirmed" className="font-normal">
              I sent {formatPhp(amount)} to {destination(payout)} once.
            </FieldLabel>
          </Field>
        </FieldGroup>

        {tried && blockers.length ? (
          <ul className="text-body text-error m-0 flex list-disc flex-col gap-1 pl-5" role="alert">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        ) : null}
        <ErrorLine error={error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Not yet</AlertDialogCancel>
          <AlertDialogAction
            variant="primary"
            disabled={busy}
            onClick={(event) => {
              // Keep the dialog open on a refused press; it shows what is missing.
              event.preventDefault();
              record();
            }}
          >
            {busy ? "Recording…" : "Mark as paid"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------------------------------------------------------------------------
// Mark failed
// ---------------------------------------------------------------------------

export function MarkRiderFailedDialog({
  open,
  payout,
  riderName,
  onClose,
  onRecorded,
}: {
  open: boolean;
  payout: RiderPayout;
  riderName: string;
  onClose: () => void;
  onRecorded: (message: string) => Promise<void> | void;
}) {
  const { busy, run: once } = useOnce();
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    if (!open) return;
    setReason("");
    setChecked(false);
    setError(null);
    setTried(false);
  }, [open]);
  const amount = formatPhp(payout.amountMinor);
  const problem = !reason.trim() ? "Write what happened." : !checked ? "Tick that no money was sent." : null;

  function submit() {
    setTried(true);
    if (problem) return;
    void once(async () => {
      setError(null);
      try {
        const { replayed } = await markRiderPayoutFailed(payout, reason.trim());
        await onRecorded(
          replayed
            ? `Already recorded as failed. Nothing was recorded twice.`
            : `Marked failed. ${riderName}'s ${amount} stays to be paid and joins the next day's run.`,
        );
      } catch (err) {
        setError(riderPayoutErrorMessage(err, "Nothing was changed. Try again."));
      }
    });
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => (!next && !busy ? onClose() : null)}>
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Mark {amount} to {riderName} as failed?</AlertDialogTitle>
          <AlertDialogDescription>
            Only once you know no money left the wallet. The deliveries stay to be paid and join the next day&rsquo;s
            run, and the rider is told: &ldquo;We couldn&rsquo;t pay you today. Check your payout QR.&rdquo; If you are not
            sure whether it went through, leave it in To pay until you know.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Restate
          rows={[
            { label: "Rider", value: riderName },
            { label: "Amount", value: `${amount} for ${deliveriesWords(payout.deliveryCount)}` },
            { label: "To", value: destination(payout) },
          ]}
        />
        <FieldGroup>
          <Field data-invalid={tried && !reason.trim() ? true : undefined}>
            <FieldLabel htmlFor="rider-failed-reason">What happened</FieldLabel>
            <Textarea
              id="rider-failed-reason"
              rows={2}
              maxLength={2000}
              value={reason}
              disabled={busy}
              placeholder="e.g. The wallet rejected the QR as expired"
              aria-invalid={tried && !reason.trim() ? true : undefined}
              onChange={(e) => setReason(e.target.value)}
            />
            <FieldDescription>For GRIDGO&rsquo;s team only; kept on the audit trail with your name and the time.</FieldDescription>
          </Field>
          <Field orientation="horizontal">
            <Checkbox id="rider-failed-checked" checked={checked} disabled={busy} onCheckedChange={(c) => setChecked(Boolean(c))} />
            <FieldLabel htmlFor="rider-failed-checked" className="font-normal">
              I checked: no money was sent for this payout.
            </FieldLabel>
          </Field>
        </FieldGroup>
        {tried && problem ? (
          <p className="text-body text-error m-0" role="alert">
            {problem}
          </p>
        ) : null}
        <ErrorLine error={error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Back</AlertDialogCancel>
          <AlertDialogAction
            variant="danger"
            disabled={busy}
            onClick={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {busy ? "Saving…" : "Mark failed"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
