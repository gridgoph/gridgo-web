import type { RiderDocumentStatus, User } from "@/lib/api/types";

type SignupPerson = Pick<User, "verificationStatus"> & {
  role?: User["role"];
  documentStatus?: RiderDocumentStatus;
};

/**
 * A shop or rider sign-up still waiting for a decision. Shared by the
 * approvals queue and the rail's count, so the badge and the page's
 * "waiting" list never disagree. A rider waits only once the API says their
 * documents are Waiting for review (gridgo-web#380); a rider who still owes
 * documents is not waiting on anyone at GRIDGO.
 */
export function isAwaitingSignupReview(user: SignupPerson): boolean {
  if (user.role === "rider" && user.documentStatus) {
    return user.documentStatus === "waiting_for_review";
  }
  return (
    user.verificationStatus === "pending" ||
    user.verificationStatus === "unverified" ||
    !user.verificationStatus
  );
}

const STILL_SENDING: ReadonlySet<RiderDocumentStatus> = new Set([
  "needs_documents",
  "starter",
  "reupload_requested",
]);

/** A rider whose next step is the rider's own: uploading or retaking documents. */
export function isRiderStillSending(user: SignupPerson): boolean {
  return user.role === "rider" && Boolean(user.documentStatus && STILL_SENDING.has(user.documentStatus));
}
