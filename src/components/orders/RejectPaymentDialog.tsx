"use client";

import { useEffect, useId, useState, type FormEvent } from "react";

import { PAYMENT_REJECTION_REASONS } from "@/app/ops/_lib/payments";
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
import { expressRejectCase } from "@/lib/express-shop";
import { formatPhp } from "@/lib/format";

export const PAYMENT_REJECTION_REASON_MAX = 2000;

export type RejectPaymentCopy = {
  title: string;
  description: string;
  confirmLabel: string;
};

const NOTHING_MOVES = "Rejecting does not cancel the order or send any money back.";

/**
 * Plain words for rejecting a payment, saying only what the API does next.
 * Express follows gridgo-api's three cases (`expressRejectCase`), never the stage.
 */
export function rejectPaymentCopy({
  order,
  installment,
  basketGroups,
  amountMinor,
}: {
  order: Pick<Order, "state" | "orderType" | "expressOrder">;
  installment?: PaymentInstallment;
  basketGroups?: number;
  amountMinor?: number | null;
}): RejectPaymentCopy {
  const amount = amountMinor != null ? formatPhp(amountMinor) : null;
  const title = amount ? `Reject the ${amount} payment?` : "Reject this payment?";
  if (basketGroups && basketGroups > 0) {
    return {
      title,
      description: `${NOTHING_MOVES} The client reads your reason and can send a new receipt for all ${basketGroups} groups.`,
      confirmLabel: "Reject payment",
    };
  }
  if (order.state === "cancelled") {
    return {
      title:
        installment === "balance"
          ? amount
            ? `Reject the ${amount} balance payment?`
            : "Reject this balance payment?"
          : title,
      description:
        "This order stays cancelled, and rejecting does not move money. It records that this transfer was not confirmed; the client reads your reason.",
      confirmLabel: installment === "balance" ? "Reject balance" : "Reject payment",
    };
  }
  if (installment === "balance") {
    return {
      title: amount
        ? `Reject the ${amount} balance payment?`
        : "Reject this balance payment?",
      description: `${NOTHING_MOVES} The client reads your reason and can send a new balance receipt.`,
      confirmLabel: "Reject balance",
    };
  }
  const express = expressRejectCase(order);
  if (express === "instant_receipt") {
    return {
      title,
      description: `${NOTHING_MOVES} The shop keeps printing, but the order cannot be handed over or dispatched until a new payment is confirmed. The shop hears when the client sends a new receipt.`,
      confirmLabel: "Reject payment",
    };
  }
  if (express === "new_pay_window") {
    return {
      title,
      description: `${NOTHING_MOVES} The client gets a new five-minute window to send a replacement receipt, and the shop is told to hold the slot.`,
      confirmLabel: "Reject payment",
    };
  }
  if (express === "other") {
    // Checkout-timed or legacy after-acceptance Express: the pay window may
    // already be closed, so promise no new receipt, window or shop notice.
    return {
      title,
      description: `${NOTHING_MOVES} The client is told the payment was not confirmed.`,
      confirmLabel: "Reject payment",
    };
  }
  return {
    title,
    description: `${NOTHING_MOVES} The client reads your reason and can send a new receipt.`,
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
                <li key={preset.id}>
                  <button
                    type="button"
                    disabled={busy}
                    className="text-body text-text-primary border-outline hover:bg-overlay-hover aria-pressed:bg-muted aria-pressed:border-foreground min-h-11 w-full rounded-[var(--radius-field)] border px-3 py-2 text-left"
                    aria-pressed={reason === preset.clientMessage}
                    onClick={() => {
                      setReason(preset.clientMessage);
                      setMissing(false);
                    }}
                  >
                    {preset.label}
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
