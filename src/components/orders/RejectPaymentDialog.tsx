"use client";

import { useEffect, useId, useState, type FormEvent } from "react";

import { stageOf } from "@/app/ops/_lib/pipeline";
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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { Order, PaymentInstallment } from "@/lib/api/types";
import { isExpressDocumentOrder } from "@/lib/express-shop";
import { formatPhp } from "@/lib/format";

export const PAYMENT_REJECTION_REASON_MAX = 2000;

/** Common payment-rejection reasons Operations can pick and edit before sending. */
export const PAYMENT_REJECTION_REASONS = [
  "The transfer could not be matched to this order.",
  "The amount sent does not match the order total.",
  "The receipt screenshot is unclear or cut off.",
  "The reference number does not match the receipt.",
] as const;

export type RejectPaymentCopy = {
  title: string;
  description: string;
  confirmLabel: string;
};

/**
 * Plain words for rejecting a payment, tailored to what actually happens next:
 * an Express rejection never cancels the order — it opens a fresh retry window
 * (or lets printing continue) and notifies the shop (`gridgo-api#573`).
 */
export function rejectPaymentCopy({
  order,
  installment,
  basketGroups,
  amountMinor,
}: {
  order: Pick<Order, "state" | "orderType">;
  installment?: PaymentInstallment;
  basketGroups?: number;
  amountMinor?: number | null;
}): RejectPaymentCopy {
  const amount = amountMinor != null ? formatPhp(amountMinor) : null;
  if (basketGroups && basketGroups > 0) {
    return {
      title: amount ? `Reject the ${amount} payment?` : "Reject this payment?",
      description: `Say this only when no matching transfer arrived. Rejecting does not cancel the order or send any money back; the client reads your reason and can send a new receipt for all ${basketGroups} groups.`,
      confirmLabel: "Reject payment",
    };
  }
  if (installment === "balance") {
    return {
      title: amount
        ? `Reject the ${amount} balance payment?`
        : "Reject this balance payment?",
      description:
        "Say this only when no matching transfer arrived. Rejecting does not cancel the order or send any money back; the client reads your reason and can send a new balance receipt.",
      confirmLabel: "Reject balance",
    };
  }
  if (isExpressDocumentOrder(order)) {
    const alreadyPrinting = stageOf(order) !== "payment";
    return {
      title: amount ? `Reject the ${amount} payment?` : "Reject this payment?",
      description: alreadyPrinting
        ? "This does not cancel the order or send any money back. Work continues while the client sends a new receipt, and the shop is notified."
        : "This does not cancel the order or send any money back. The client gets a new window to send a replacement receipt, and the shop is notified to hold the slot.",
      confirmLabel: "Reject payment",
    };
  }
  return {
    title: amount ? `Reject the ${amount} payment?` : "Reject this payment?",
    description:
      "Say this only when no matching transfer arrived. Rejecting does not cancel the order or send any money back; the client reads your reason and can send a new receipt.",
    confirmLabel: "Reject payment",
  };
}

type Props = {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  busy: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

/**
 * Confirmation and required reason before sending a client's payment back.
 * Shared by the order workspace, the Confirm payment sheet, and basket payments.
 */
export function RejectPaymentDialog({
  open,
  title,
  description,
  confirmLabel = "Reject payment",
  busy,
  error,
  onCancel,
  onConfirm,
}: Props) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const fieldId = useId();

  useEffect(() => {
    if (!open) return;
    setReason("");
    setMissing(false);
  }, [open]);

  const left = PAYMENT_REJECTION_REASON_MAX - reason.length;

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setMissing(true);
      return;
    }
    onConfirm(trimmed);
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) onCancel();
      }}
    >
      <AlertDialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg!">
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <AlertDialogHeader>
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>

          <div className="flex flex-col gap-2">
            <p className="text-caption text-text-secondary m-0">
              Start from a common reason
            </p>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {PAYMENT_REJECTION_REASONS.map((preset) => (
                <li key={preset}>
                  <button
                    type="button"
                    disabled={busy}
                    className="text-body text-text-primary border-outline hover:bg-overlay-hover aria-pressed:bg-muted aria-pressed:border-foreground min-h-11 w-full rounded-[var(--radius-field)] border px-3 py-2 text-left"
                    aria-pressed={reason === preset}
                    onClick={() => {
                      setReason(preset);
                      setMissing(false);
                    }}
                  >
                    {preset}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <Field data-invalid={missing ? true : undefined}>
            <FieldLabel htmlFor={fieldId}>Reason for the client</FieldLabel>
            <Textarea
              id={fieldId}
              rows={3}
              maxLength={PAYMENT_REJECTION_REASON_MAX}
              value={reason}
              disabled={busy}
              aria-invalid={missing ? true : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                setMissing(false);
              }}
              placeholder="Say what is wrong with the payment and what to correct."
            />
            {missing ? (
              <FieldError>Write the reason the client will read.</FieldError>
            ) : (
              <FieldDescription>
                {left <= 200
                  ? `${left} characters left.`
                  : "The client reads exactly what you write."}
              </FieldDescription>
            )}
          </Field>

          {error ? (
            <p className="text-body text-error m-0" role="alert">
              {error}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={onCancel}
            >
              Keep checking
            </AlertDialogCancel>
            <AlertDialogAction type="submit" variant="destructive" disabled={busy}>
              {busy ? "Rejecting…" : confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
