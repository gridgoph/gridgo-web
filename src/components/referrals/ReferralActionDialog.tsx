"use client";

/**
 * Super Admin cancelling or resuming one Invite a friend referral
 * (`POST /admin/referrals/:id/cancel|resume`, contract
 * `gridgo-api/docs/INVITE_FRIEND_API.md`).
 *
 * Mirrors `RewardActionDialog` in `src/components/founding-testers/`. Both
 * actions require a written reason (1–1,000 characters) kept in the audit log.
 */

import { useEffect, useId, useState } from "react";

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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import type { StaffReferral } from "@/lib/api/referrals";
import {
  REFERRAL_REASON_MAX,
  cancelImpactText,
  personDisplayName,
} from "@/lib/referrals";

export type ReferralAction = "cancel" | "resume";

const COPY: Record<
  ReferralAction,
  { title: string; label: string; placeholder: string; confirm: string; keep: string }
> = {
  cancel: {
    title: "Cancel this referral?",
    label: "Why it is being cancelled",
    placeholder: "e.g. Same person using a second account.",
    confirm: "Cancel referral",
    keep: "Keep it",
  },
  resume: {
    title: "Resume this referral?",
    label: "Why it can go now",
    placeholder: "e.g. Monthly budget increased.",
    confirm: "Resume referral",
    keep: "Leave it paused",
  },
};

function dialogBody(action: ReferralAction, referral: StaffReferral): string {
  if (action === "cancel") {
    return cancelImpactText(referral);
  }
  const friend = personDisplayName(referral.friend);
  const inviter = personDisplayName(referral.inviter);
  return `${friend}, invited by ${inviter}. GRIDGO checks the referral rules and the monthly budget again before awarding. With no room in the budget it stays paused; if the friend's phone matches an earlier account it becomes not counted for good. Vouchers awarded now are valid 30 days from today.`;
}

export function ReferralActionDialog({
  target,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  target: { referral: StaffReferral; action: ReferralAction } | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  // Keyed on the referral ID and action, not the row object, so a live refresh
  // while the dialog is open preserves what staff have typed.
  const key = target ? `${target.referral.id}:${target.action}` : null;
  useEffect(() => {
    if (key) setReason("");
  }, [key]);

  const text = reason.trim();
  const ready = text.length > 0 && reason.length <= REFERRAL_REASON_MAX;
  const copy = target ? COPY[target.action] : COPY.cancel;

  return (
    <AlertDialog
      open={target !== null}
      onOpenChange={(next) => !next && !busy && onCancel()}
    >
      <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>
            {target ? dialogBody(target.action, target.referral) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Field data-invalid={error ? true : undefined}>
          <FieldLabel htmlFor={`${id}-reason`}>{copy.label}</FieldLabel>
          <Textarea
            id={`${id}-reason`}
            rows={3}
            maxLength={REFERRAL_REASON_MAX}
            value={reason}
            disabled={busy}
            aria-invalid={error ? true : undefined}
            placeholder={copy.placeholder}
            onChange={(change) => setReason(change.target.value)}
          />
          <FieldDescription>
            Required. Kept in the audit log. Operations and Super Admin are notified.
          </FieldDescription>
        </Field>
        {error ? (
          <p className="text-body text-error m-0" role="alert">
            {error}
          </p>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={busy} onClick={onCancel}>
            {copy.keep}
          </AlertDialogCancel>
          <AlertDialogAction
            variant={target?.action === "cancel" ? "destructive" : "primary"}
            disabled={busy || !ready}
            onClick={() => onConfirm(text)}
          >
            {busy ? "Saving…" : copy.confirm}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
