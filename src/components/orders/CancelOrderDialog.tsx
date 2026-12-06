"use client";

import { useEffect, useId, useState, type FormEvent } from "react";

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
import type { Order } from "@/lib/api/types";
import { prohibitedItemHold } from "@/lib/prohibited-item";

const CANCEL_REASON_MAX = 2000;

/**
 * Whether Operations / Super Admin can cancel this order before quality check
 * through `POST /orders/:id/transition` (`state: "cancelled"`).
 *
 * Matches `gridgo-api`'s `TRANSITIONS` table: `initial_payment_review` allows
 * staff cancellation; `awaiting_initial_payment`, `awaiting_downpayment` and
 * `downpayment_review` have no cancel transition yet (`409 transition_not_allowed`).
 * Cash orders use their own `/ops/cash/orders/:id/cancel-unpaid` route, and a
 * prohibited-item hold cancels through the Prohibited item panel.
 */
export function canCancelAtPayment(
  order: Pick<Order, "state" | "cash" | "fileCheck">,
): boolean {
  return (
    order.state === "initial_payment_review" && !order.cash && !prohibitedItemHold(order)
  );
}

type Props = {
  open: boolean;
  busy: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
};

/** Confirmation and required client-visible reason before cancelling an order. */
export function CancelOrderDialog({ open, busy, error, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const fieldId = useId();

  useEffect(() => {
    if (!open) return;
    setReason("");
    setMissing(false);
  }, [open]);

  const left = CANCEL_REASON_MAX - reason.length;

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
            <AlertDialogTitle>Cancel this order?</AlertDialogTitle>
            <AlertDialogDescription>
              The client is told your reason and the order stops here. Cancelling does not
              move money; any refund is handled separately.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <Field data-invalid={missing ? true : undefined}>
            <FieldLabel htmlFor={fieldId}>Reason for the client</FieldLabel>
            <Textarea
              id={fieldId}
              rows={3}
              maxLength={CANCEL_REASON_MAX}
              value={reason}
              disabled={busy}
              aria-invalid={missing ? true : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                setMissing(false);
              }}
              placeholder="Say why this order is being cancelled."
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
              Keep order
            </AlertDialogCancel>
            <AlertDialogAction type="submit" variant="destructive" disabled={busy}>
              {busy ? "Cancelling…" : "Cancel order"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
