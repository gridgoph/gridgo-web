"use client";

/**
 * A shop job's step buttons and the lines that explain them: the one yellow
 * step, the others, why a step is held, the special-instructions tick before
 * Accept, and GRIDGO's refusal with the photo it asks for. Shared by the full
 * job page and the ticket drawer (`useJobWork` owns the state).
 */
import { Camera, Check, Package, Scale, X } from "lucide-react";

import { Confirmation } from "@/components/refunds/dialogs";
import { Button } from "@/components/ui/button";
import { JobFilesDialog } from "@/components/orders/JobFilesDialog";
import { formatDateTime, formatPhp } from "@/lib/format";
import { PRODUCTION_PHOTO_COPY } from "@/lib/production-progress";
import { DO_NOT_PACK_YET } from "@/lib/shop-handover";
import { cn } from "@/lib/utils";

import type { JobWork } from "./useShopJob";

export function JobActionBar({
  work,
  showFiles = true,
  compact = false,
}: {
  work: JobWork;
  /** The page keeps Download files with the steps; the drawer shows it under Files. */
  showFiles?: boolean;
  /** In the drawer: buttons share a row at every width. */
  compact?: boolean;
}) {
  const {
    acting,
    actionError,
    actions,
    answer,
    blocked,
    changeAllowed,
    changeOpen,
    check,
    colourLine,
    confirmedDate,
    confirmedMinor,
    declineOpen,
    expressDoc,
    expressRegular,
    filedNote,
    heldByChecklist,
    instructionsRead,
    job,
    needsTick,
    photoOpen,
    photoOpenState,
    photoRefused,
    primary,
    proofStage,
    riderPacks,
    secondary,
    stop,
    tickMissing,
    waiting,
  } = work;
  const buttonWidth = compact ? "min-w-40" : "w-full sm:w-auto sm:min-w-40";

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn("flex flex-col gap-3", compact ? "flex-row flex-wrap" : "sm:flex-row sm:flex-wrap")}
        role="group"
        aria-label="Job actions"
      >
        {primary ? (
          <Button
            variant="primary"
            size="lg"
            className={buttonWidth}
            disabled={acting !== null || Boolean(primary.blockedReason)}
            aria-describedby={
              primary.blockedReason
                ? heldByChecklist
                  ? "packaging-hold-reason"
                  : "primary-blocked-reason"
                : undefined
            }
            onClick={() => void work.runAction(primary)}
          >
            {primary.kind === "accept" ? <Check data-icon="inline-start" aria-hidden /> : null}
            {acting === primary.kind
              ? primary.kind === "accept"
                ? "Accepting…"
                : "Working…"
              : primary.label}
          </Button>
        ) : null}
        {secondary.map((action) => (
          <Button
            key={action.kind}
            variant={action.destructive ? "danger" : "secondary"}
            size="lg"
            className={buttonWidth}
            disabled={acting !== null || Boolean(action.blockedReason)}
            aria-describedby={
              action.blockedReason
                ? heldByChecklist
                  ? "packaging-hold-reason"
                  : "packing-blocked-reason"
                : undefined
            }
            onClick={() => void work.runAction(action)}
          >
            {action.destructive ? <X data-icon="inline-start" aria-hidden /> : null}
            {action.label}
          </Button>
        ))}
        {showFiles ? <JobFilesDialog order={job} /> : null}
      </div>
      {(!expressDoc || expressRegular) &&
      !primary &&
      !secondary.length &&
      !stop &&
      answer.kind !== "expired" ? (
        <p className="text-body text-text-secondary m-0">
          {waiting ??
            "Nothing for you to do on this job right now. The timeline below shows where it has got to."}
        </p>
      ) : null}
      {/*
        With the checklist on the page, its row carries GRIDGO's reason
        (and the way to Operations); here it is only pointed to, so the
        sentence is not said twice. An older API has no checklist, so the
        reason stays under the button.
      */}
      {heldByChecklist && !actionError ? (
        <p className="text-body text-text-secondary m-0 flex max-w-prose items-start gap-2">
          <Scale className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          Waiting on Operations. The list below says why.
        </p>
      ) : null}
      {blocked?.blockedReason && !heldByChecklist ? (
        <p
          id={blocked === primary ? "primary-blocked-reason" : "packing-blocked-reason"}
          className="text-body text-text-primary m-0 flex max-w-prose items-start gap-2"
        >
          <Scale className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          {blocked.blockedReason}
        </p>
      ) : null}
      {primary && waiting ? <p className="text-caption text-text-muted m-0">{waiting}</p> : null}
      {actions.some((action) => action.kind === "ready_for_pickup") && riderPacks ? (
        <p className="text-body text-text-secondary m-0 max-w-prose">{DO_NOT_PACK_YET}</p>
      ) : null}
      {actions.some((action) => action.kind === "add_progress_photo") && !check ? (
        <p className="text-caption text-text-muted m-0 max-w-prose">
          {PRODUCTION_PHOTO_COPY.supplierRule}
        </p>
      ) : null}
      {needsTick ? (
        <div className="flex max-w-prose flex-col gap-1">
          <Confirmation
            id="special-instructions-read"
            checked={instructionsRead}
            disabled={acting !== null}
            onChange={(next) => {
              work.setInstructionsRead(next);
              work.setTickMissing(false);
              work.setActionError(null);
            }}
          >
            I&rsquo;ve read the special instructions
            <span className="text-caption text-text-muted block">
              GRIDGO records when you ticked it. Your shop makes the job with them.
            </span>
          </Confirmation>
          {tickMissing && !instructionsRead ? (
            <p className="text-body text-error m-0" role="alert">
              Tick that you read the special instructions to accept.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-x-4">
            {changeAllowed ? (
              <Button variant="link" className="px-0" onClick={() => work.setChangeOpen(true)}>
                They cost more? Request a change
              </Button>
            ) : null}
            <Button
              variant="link"
              className="px-0"
              onClick={() => work.openDecline("special_instructions")}
            >
              Not possible? Decline this job
            </Button>
          </div>
        </div>
      ) : null}
      {primary?.kind === "accept" ? (
        <div className="flex max-w-prose flex-col gap-1">
          <p className="text-body text-text-secondary m-0">
            Your shop commits to this job at the price already on your board, by the date GRIDGO
            already promised the client.
          </p>
          <p className="text-caption text-text-muted m-0">
            {confirmedMinor !== undefined
              ? `Price: ${formatPhp(confirmedMinor)}`
              : "Price already set on your board"}
          </p>
          {confirmedDate ? (
            <p className="text-caption text-text-muted m-0">
              Date: {formatDateTime(confirmedDate)}
            </p>
          ) : null}
        </div>
      ) : null}
      {filedNote ? <p className="text-body text-text-secondary m-0">{filedNote}</p> : null}
      {actionError &&
      !declineOpen &&
      proofStage === null &&
      !photoOpen &&
      !changeOpen &&
      colourLine == null ? (
        <div className="flex flex-col items-start gap-2" role="alert">
          <p className="text-body text-error m-0">{actionError}</p>
          {photoRefused === "progress" &&
          photoOpenState &&
          primary?.kind !== "add_progress_photo" ? (
            <Button variant="secondary" onClick={() => work.openPhoto("progress")}>
              <Camera size={16} strokeWidth={1.75} aria-hidden />
              Add a progress photo
            </Button>
          ) : null}
          {photoRefused === "packing" &&
          photoOpenState &&
          primary?.kind !== "add_packing_photo" ? (
            <Button variant="secondary" onClick={() => work.openPhoto("packing")}>
              <Package size={16} strokeWidth={1.75} aria-hidden />
              Add a packing photo
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
