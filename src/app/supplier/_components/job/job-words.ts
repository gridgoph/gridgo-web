/**
 * The words a shop job's actions use, shared by the full job page
 * (`/supplier/jobs/:id`) and the ticket drawer, so a refused step reads the
 * same wherever it was pressed. Pure: no React.
 */
import { ApiError } from "@/lib/api/client";
import { shopChangeErrorMessage } from "@/lib/order-changes";
import { PRODUCTION_PHOTO_COPY } from "@/lib/production-progress";
import { CLAIM_HOLD_PACKING_REASON } from "@/lib/supplier-actions";

/** The two shop photos a job takes before packing, each with its own words. */
export type PhotoKind = "progress" | "packing";

export const PHOTO_WORDS: Record<
  PhotoKind,
  { title: string; hint: string; sent: string; fileLabel: string }
> = {
  progress: {
    title: "Progress photo",
    hint: PRODUCTION_PHOTO_COPY.supplierHint,
    sent: "Photo sent. The client can see it on their order.",
    fileLabel: "Progress photo file",
  },
  packing: {
    title: "Packing photo",
    hint: "Show the finished prints packed and ready for the rider. The client sees it and is told their order is packed.",
    sent: "Packing photo sent. The client has been told their order is packed.",
    fileLabel: "Packing photo file",
  },
};

export const PACKING_PHOTO_TOO_LATE =
  "This job has moved on, so it no longer takes a packing photo. The page now shows where it stands.";

/** GRIDGO's refusal of a shop step, in the shop's words. */
export function supplierErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) {
    return "Network error while updating. Try again.";
  }
  const changeCopy = shopChangeErrorMessage(err);
  if (changeCopy) return changeCopy;
  switch (err.code) {
    case "transition_not_allowed":
      return "That step is no longer available for this job. Refresh to see where it stands.";
    case "production_photo_required":
      return PRODUCTION_PHOTO_COPY.supplierRefused;
    case "production_photo_upload_not_allowed":
      return PRODUCTION_PHOTO_COPY.supplierTooLate;
    case "packing_photo_upload_not_allowed":
      return PACKING_PHOTO_TOO_LATE;
    case "claim_hold_active":
      return CLAIM_HOLD_PACKING_REASON;
    case "verification_not_approved":
    case "supplier_not_approved":
      return "Your account is still waiting for approval, so it cannot be given work yet. Operations will be in touch.";
    case "payment_method_not_allowed":
      return "Only digital payment exists on this platform now.";
    default:
      return err.kind === "validation"
        ? "Check the details you entered and try again."
        : "Could not update this job. Try again.";
  }
}
