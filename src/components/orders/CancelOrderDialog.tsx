"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import Link from "next/link";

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
import {
  CANCELLATION_REASON_MAX,
  cancellationReasonProblem,
  type CancelRefusal,
  type CancelRefusalAction,
} from "@/lib/order-cancel";

type Props = {
  open: boolean;
  description: string;
  busy: boolean;
  /** False once a reloaded order no longer allows cancelling; keeps refusal and link visible. */
  canSubmit?: boolean;
  refusal?: CancelRefusal | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
  onResolveAction?: (action: CancelRefusalAction) => void;
};

/**
 * Confirmation and required client-visible reason before Operations or Super
 * Admin cancels an unpaid order (`POST /orders/:id/transition` with
 * `{ state: "cancelled", reason }`).
 *
 * Follows the same AlertDialog structure as RejectPaymentDialog: clear title,
 * destructive primary action on the right, Escape or Keep order closing without
 * sending while idle, and server refusals rendered inline with their resolving
 * link.
 */
export function CancelOrderDialog({
  open,
  description,
  busy,
  canSubmit = true,
  refusal,
  onCancel,
  onConfirm,
  onResolveAction,
}: Props) {
  const [reason, setReason] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const fieldId = useId();

  useEffect(() => {
    if (!open) return;
    setReason("");
    setValidationError(null);
  }, [open]);

  const left = CANCELLATION_REASON_MAX - reason.length;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !canSubmit) return;
    const problem = cancellationReasonProblem(reason);
    if (problem) {
      setValidationError(problem);
      return;
    }
    onConfirm(reason.trim());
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
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>

          <Field data-invalid={validationError ? true : undefined}>
            <FieldLabel htmlFor={fieldId}>Reason for cancelling</FieldLabel>
            <Textarea
              id={fieldId}
              rows={3}
              maxLength={CANCELLATION_REASON_MAX}
              value={reason}
              disabled={busy}
              aria-invalid={validationError ? true : undefined}
              onChange={(event) => {
                setReason(event.target.value);
                setValidationError(null);
              }}
              placeholder="Say why this order is being cancelled (for example, payment never arrived)."
            />
            {validationError ? (
              <FieldError>{validationError}</FieldError>
            ) : (
              <FieldDescription>
                {left <= 200
                  ? `The client will see this reason. ${left} characters left.`
                  : "The client will see this reason."}
              </FieldDescription>
            )}
          </Field>

          {refusal ? (
            <div className="flex flex-col gap-2" role="alert">
              <p className="text-body text-error m-0">{refusal.message}</p>
              {refusal.action ? (
                <div>
                  <Link
                    href={refusal.action.href}
                    className="text-body text-text-primary inline-flex min-h-11 items-center underline underline-offset-2"
                    onClick={(event) => {
                      if (
                        onResolveAction &&
                        refusal.action?.section &&
                        event.button === 0 &&
                        !event.metaKey &&
                        !event.ctrlKey &&
                        !event.shiftKey &&
                        !event.altKey
                      ) {
                        event.preventDefault();
                      }
                      onResolveAction?.(refusal.action!);
                    }}
                  >
                    {refusal.action.label}
                  </Link>
                </div>
              ) : null}
            </div>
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
            <AlertDialogAction
              type="submit"
              variant="destructive"
              disabled={busy || !canSubmit}
            >
              {busy ? "Cancelling…" : "Cancel this order"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
