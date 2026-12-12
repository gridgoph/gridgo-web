"use client";

/**
 * One shop job: its read and every step the shop can take on it.
 *
 * Shared by the full job page (`/supplier/jobs/:id`) and the ticket drawer, so
 * both press the same steps through the same code: the same refusals and
 * their words, the same photo, proof, finished-work and decline dialogs, and
 * the same dropped second press. Only the layout differs.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  attachPackingPhoto,
  attachProductionPhoto,
  declineJob,
  getOrder,
  transitionOrder,
  uploadPackingPhoto,
  uploadProductionPhoto,
} from "@/lib/api/client";
import type { Order } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { expressNeedsRegularSteps, isExpressDocumentOrder } from "@/lib/express-shop";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import {
  canRequestChange,
  changeRequestsOf,
  currentChangeRequest,
  hasSpecialInstructions,
  itemInstructions,
  type DeclineReasonId,
} from "@/lib/order-changes";
import { packagingCheck, stepRefusal } from "@/lib/packaging-readiness";
import {
  canAddProgressPhoto,
  productionPhotoMissing,
  productionProgressOf,
  progressPhotos,
} from "@/lib/production-progress";
import { shopProofFileIds } from "@/lib/payout-proofs";
import { ridersPack, shopFinishedStep } from "@/lib/shop-handover";
import { acceptWindow } from "@/lib/supplier-accept-window";
import {
  actionsForJob,
  packingPhotoOwed,
  presentSupplierJobStatus,
  productionPhotoOwed,
  shopStopNotice,
  shopWorkStopped,
  supplierWaitingOn,
  type SupplierAction,
} from "@/lib/supplier-actions";
import { useAcceptClock } from "@/lib/use-accept-clock";
import { uploadErrorMessage } from "@/lib/upload-errors";

import { useKnockOrder } from "../knocks/knockOrder";
import { PHOTO_WORDS, supplierErrorMessage, type PhotoKind } from "./job-words";

/** The job's read: loaded once, reloaded on its live ping and when its hour runs out. */
export function useSupplierJob(orderId: string) {
  const offer = useKnockOrder(orderId);
  const initialOrderId = useRef(offer?.id);
  const [job, setJob] = useState<Order | null>(offer ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!offer);

  const load = useSerializedLoad(
    useCallback(async () => {
      setLoading(true);
      setError(null);
      try {
        setJob(await getOrder(orderId));
      } catch (err) {
        setJob(null);
        if (err instanceof ApiError) {
          setError(
            err.status === 404
              ? "This job is not in your inbox. It may have been given to another supplier."
              : "Could not load this job. Retry when the API responds.",
          );
        } else {
          setError("Network error loading this job. Retry when the API is reachable.");
        }
      } finally {
        setLoading(false);
      }
    }, [orderId]),
  );

  useLiveReload("jobs", load, { matchId: orderId });

  useEffect(() => {
    if (initialOrderId.current === orderId) return;
    initialOrderId.current = undefined;
    void load();
  }, [load, orderId]);

  const now = useAcceptClock(job);
  const answerExpired = job != null && acceptWindow(job, now).kind === "expired";
  const reloadedExpiry = useRef<string | null>(null);
  useEffect(() => {
    if (!answerExpired) return;
    if (reloadedExpiry.current === orderId) return;
    reloadedExpiry.current = orderId;
    void load();
  }, [answerExpired, load, orderId]);

  return { job, setJob, error, loading, load, now };
}

/** Everything the job's steps need, once the job is loaded. */
export function useJobWork({
  job,
  setJob,
  load,
  now,
  onDeclined,
}: {
  job: Order;
  setJob: (order: Order) => void;
  load: () => Promise<void>;
  now: Date;
  /**
   * After a decline goes through. The page rereads the job and shows where it
   * stands; the drawer closes and refreshes the list underneath instead.
   */
  onDeclined?: () => void;
}) {
  const { staff: shopStaff } = useShopAccess();
  const [acting, setActing] = useState<string | null>(null);
  // A second press while a step is on its way is dropped, even before the
  // disabled button has painted.
  const actingRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // The decline dialog, opened on a reason when "Not possible?" opened it.
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineReason, setDeclineReason] = useState<DeclineReasonId | null>(null);
  const [declineError, setDeclineError] = useState<string | null>(null);
  // Always starts unticked: a box ticked for the shop records nothing it did.
  const [instructionsRead, setInstructionsRead] = useState(false);
  const [tickMissing, setTickMissing] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  /** The colour-priced line being corrected; null when the dialog is shut. */
  const [colourLine, setColourLine] = useState<string | null>(null);
  // The payout stage whose proof photos are being added, if any.
  const [proofStage, setProofStage] = useState<string | null>(null);
  const [filedNote, setFiledNote] = useState<string | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [photoKind, setPhotoKind] = useState<PhotoKind>("progress");
  const [photoFileId, setPhotoFileId] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  // The API refused to pack for want of a photo: the error offers that upload.
  const [photoRefused, setPhotoRefused] = useState<PhotoKind | null>(null);
  // Rider-packs: the finished, unpacked work, sent for GRIDGO's review.
  const [finishedOpen, setFinishedOpen] = useState(false);
  // An Express job handed over at the counter: the thank-you and delete reminder.
  const [handedOver, setHandedOver] = useState<Order | null>(null);

  function begin(kind: string): boolean {
    if (actingRef.current) return false;
    actingRef.current = true;
    setActing(kind);
    return true;
  }

  function finish() {
    actingRef.current = false;
    setActing(null);
  }

  function openPhoto(kind: PhotoKind = "progress") {
    setActionError(null);
    setPhotoRefused(null);
    setPhotoKind(kind);
    setPhotoError(null);
    setPhotoFileId(null);
    setPhotoFileName(null);
    setPhotoOpen(true);
  }

  function closePhoto() {
    setPhotoOpen(false);
    setPhotoFileId(null);
    setPhotoFileName(null);
    setPhotoError(null);
    if (photoInput.current) photoInput.current.value = "";
    finish();
  }

  function openDecline(reason: DeclineReasonId | null) {
    setDeclineError(null);
    setDeclineReason(reason);
    setDeclineOpen(true);
  }

  function openProof(stage: string) {
    setActionError(null);
    setFiledNote(null);
    setProofStage(stage);
  }

  async function runAction(action: SupplierAction) {
    if (actingRef.current) return;
    if (action.kind === "add_progress_photo") {
      openPhoto("progress");
      return;
    }
    if (action.kind === "add_packing_photo") {
      openPhoto("packing");
      return;
    }
    if (action.kind === "send_finished_photos") {
      if (action.blockedReason) return;
      setActionError(null);
      setFiledNote(null);
      setFinishedOpen(true);
      return;
    }
    if (action.kind === "add_proof" || action.targetState === null) {
      setActionError(null);
      setFiledNote(null);
      setProofStage(action.milestoneCode ?? null);
      return;
    }
    if (action.blockedReason) return;
    // A payout proof is not a packing gate. A missing progress or packing
    // photo still is, and those replace this action before it is offered.
    if (
      action.kind === "ready_for_pickup" &&
      (productionPhotoOwed(job) || packingPhotoOwed(job))
    ) {
      return;
    }
    if (action.kind === "decline") {
      openDecline(null);
      return;
    }
    // GRIDGO refuses the acceptance until the shop ticks that it read the notes.
    const needsTick = action.kind === "accept" && hasSpecialInstructions(job);
    if (needsTick && !instructionsRead) {
      setTickMissing(true);
      return;
    }
    if (!begin(action.kind)) return;
    setActionError(null);
    setPhotoRefused(null);
    try {
      const note =
        action.kind === "accept"
          ? "Accepted"
          : action.kind === "ready_for_pickup"
            ? ridersPack(job)
              ? "Ready for rider pickup. Packing materials prepared; nothing packed until the rider checks the items."
              : "Packaging ready — packed and staged for joint pickup checks with the rider"
            : action.label;
      setJob(
        await transitionOrder(
          job.id,
          action.targetState,
          // The tick is recorded with the time, against the notes as they stand.
          needsTick ? { note, specialInstructionsRead: true } : { note },
        ),
      );
    } catch (err) {
      // GRIDGO's own sentence for a refused step, even when the checklist
      // said it would pass: the step is checked again when pressed.
      const refusal = stepRefusal(err);
      setActionError(refusal?.message ?? supplierErrorMessage(err));
      const owed = refusal?.missing.map((item) => item.kind) ?? [];
      const code = err instanceof ApiError ? err.code : "";
      setPhotoRefused(
        owed.includes("production_photo") || code === "production_photo_required"
          ? "progress"
          : owed.includes("packing_photo") || code === "packing_photo_required"
            ? "packing"
            : null,
      );
      await load().catch(() => undefined);
    } finally {
      finish();
    }
  }

  async function decline(reason: string) {
    if (!begin("decline")) return;
    setDeclineError(null);
    try {
      await declineJob(job.id, reason);
      setDeclineOpen(false);
      if (onDeclined) {
        onDeclined();
        return;
      }
      await load().catch(() => undefined);
    } catch (err) {
      setDeclineError(supplierErrorMessage(err));
      await load().catch(() => undefined);
    } finally {
      finish();
    }
  }

  async function onPhotoFile(file: File | undefined) {
    if (!file) return;
    if (!begin("add_progress_photo")) return;
    setPhotoError(null);
    setPhotoFileId(null);
    setPhotoFileName(file.name);
    try {
      const stored =
        photoKind === "packing"
          ? await uploadPackingPhoto(file)
          : await uploadProductionPhoto(file);
      setPhotoFileId(stored.fileId);
    } catch (err) {
      setPhotoError(uploadErrorMessage(err, { what: "this photo" }));
    } finally {
      finish();
    }
  }

  async function sendPhoto() {
    if (!photoFileId) return;
    if (!begin("add_progress_photo")) return;
    setPhotoError(null);
    try {
      if (photoKind === "packing") await attachPackingPhoto(photoFileId, job.id);
      else await attachProductionPhoto(photoFileId, job.id);
      setJob(await getOrder(job.id));
      setFiledNote(PHOTO_WORDS[photoKind].sent);
      closePhoto();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "production_photo_upload_not_allowed" ||
          err.code === "packing_photo_upload_not_allowed")
      ) {
        // The job moved on while the dialog was open. Show where it is now.
        closePhoto();
        setActionError(supplierErrorMessage(err));
        await load();
        return;
      }
      setPhotoError(supplierErrorMessage(err));
      finish();
    }
  }

  // ---- What the job shows, read once for either layout ----

  const status = presentSupplierJobStatus(job, now);
  // An Express document job is worked from its own card (accept, ready,
  // code). While the API still gates it like a regular job (an API before
  // gridgo-api#419), the regular steps stay too, minus accept and decline,
  // which the card owns, so the shop can always finish the job.
  const expressDoc = isExpressDocumentOrder(job);
  const expressRegular = expressDoc && expressNeedsRegularSteps(job);
  const actions = !expressDoc
    ? actionsForJob(job, now)
    : expressRegular
      ? actionsForJob(job, now).filter((a) => a.kind !== "accept" && a.kind !== "decline")
      : [];
  const stopped = shopWorkStopped(job, now);
  const stop = shopStopNotice(job);
  const answer = acceptWindow(job, now);
  const proofMilestone =
    job.payoutMilestones?.find((milestone) => milestone.code === proofStage) ?? null;
  const primary = actions.find((a) => a.primary);
  const secondary = actions.filter((a) => !a.primary);
  const waiting = supplierWaitingOn(job.state, job);
  const confirmedMinor = job.supplierSubtotalMinor ?? job.supplierPriceMinor;
  const confirmedDate = job.readyBy ?? job.promisedDate ?? job.deadline;
  const progress = productionProgressOf(job);
  // A shop proof photo is also a progress photo; it is shown once, under
  // Your payout, where it counts.
  const proofIds = shopProofFileIds(job);
  const allPhotos = progressPhotos(job);
  const photos = allPhotos.filter((photo) => !proofIds.has(photo.fileId));
  const proofPhotos = allPhotos.length - photos.length;
  const photoMissing = productionPhotoMissing(job);
  const photoOpenState = canAddProgressPhoto(job) && !stopped;
  const check = packagingCheck(job);
  const riderPacks = ridersPack(job);
  const finished = shopFinishedStep(job);
  const blocked = actions.find((action) => action.blockedReason) ?? null;
  const heldByChecklist = Boolean(blocked?.blockedReason && check);
  const packingPhotos = (job.packingProgress?.photos ?? []).filter((photo) => photo?.fileId);
  const packingOwed = packingPhotoOwed(job);
  const notes = itemInstructions(job);
  const needsTick = primary?.kind === "accept" && hasSpecialInstructions(job);
  // Price changes, leaving a job and deadline requests are the Owner's
  // (gridgo-api docs/SHOP_TEAM_API.md); Staff never see those controls.
  const changeAllowed = !shopStaff && canRequestChange(job) && !stopped;
  const changeRequest = currentChangeRequest(job);
  const earlierChanges = changeRequestsOf(job).filter((row) => row.id !== changeRequest?.id);

  return {
    job,
    setJob,
    load,
    now,
    shopStaff,
    // state
    acting,
    actionError,
    setActionError,
    declineOpen,
    setDeclineOpen,
    declineReason,
    declineError,
    instructionsRead,
    setInstructionsRead,
    tickMissing,
    setTickMissing,
    changeOpen,
    setChangeOpen,
    colourLine,
    setColourLine,
    proofStage,
    setProofStage,
    filedNote,
    setFiledNote,
    photoOpen,
    photoKind,
    photoFileName,
    photoFileId,
    photoError,
    photoInput,
    photoRefused,
    finishedOpen,
    setFinishedOpen,
    handedOver,
    setHandedOver,
    // steps
    runAction,
    openPhoto,
    closePhoto,
    openDecline,
    openProof,
    decline,
    onPhotoFile,
    sendPhoto,
    // reads
    status,
    expressDoc,
    expressRegular,
    actions,
    stopped,
    stop,
    answer,
    proofMilestone,
    primary,
    secondary,
    waiting,
    confirmedMinor,
    confirmedDate,
    progress,
    photos,
    proofPhotos,
    photoMissing,
    photoOpenState,
    check,
    riderPacks,
    finished,
    blocked,
    heldByChecklist,
    packingPhotos,
    packingOwed,
    notes,
    needsTick,
    changeAllowed,
    changeRequest,
    earlierChanges,
  };
}

export type JobWork = ReturnType<typeof useJobWork>;
