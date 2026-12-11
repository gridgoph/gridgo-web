"use client";

/**
 * Every dialog a shop job's steps open: payout proof, progress or packing
 * photo, finished work for GRIDGO's review, the Express thank-you, decline,
 * colour correction and change request. Shared by the full job page and the
 * ticket drawer. In the drawer they render inside the sheet, so a click in a
 * dialog never counts as a click outside the drawer.
 */
import { ColourCorrectionDialog } from "@/app/supplier/_components/ColourCorrectionDialog";
import { DeclineJobDialog } from "@/app/supplier/_components/DeclineJobDialog";
import { FinishedWorkDialog } from "@/app/supplier/_components/FinishedWorkDialog";
import { ProofUploadDialog } from "@/app/supplier/_components/ProofUploadDialog";
import { RequestChangeDialog } from "@/app/supplier/_components/RequestChangeDialog";
import { ExpressDonePanel } from "@/app/supplier/_components/express/ExpressDonePanel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TakePhotoButton } from "@/components/ui/TakePhotoButton";
import { shopProofWords } from "@/lib/supplier-actions";

import { PHOTO_WORDS } from "./job-words";
import type { JobWork } from "./useShopJob";

export function JobDialogs({ work }: { work: JobWork }) {
  const {
    acting,
    declineError,
    declineOpen,
    declineReason,
    finished,
    finishedOpen,
    handedOver,
    job,
    load,
    photoError,
    photoFileId,
    photoFileName,
    photoInput,
    photoKind,
    photoOpen,
    progress,
    proofMilestone,
    riderPacks,
    shopStaff,
  } = work;
  const photoWords = PHOTO_WORDS[photoKind];

  return (
    <>
      <ProofUploadDialog
        open={proofMilestone !== null}
        order={job}
        milestone={proofMilestone}
        words={proofMilestone ? shopProofWords(proofMilestone) : null}
        countsAsProgress={Boolean(progress && !riderPacks)}
        onOrder={work.setJob}
        onClose={(note) => {
          work.setProofStage(null);
          if (note) work.setFiledNote(note);
        }}
      />

      <Dialog
        open={photoOpen}
        onOpenChange={(open) => {
          if (!open) work.closePhoto();
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{photoWords.title}</DialogTitle>
            <DialogDescription>{photoWords.hint}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <p className="text-caption text-text-muted m-0">
              JPEG, PNG, or WebP. It does not release any part of your payout.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={acting !== null}
                onClick={() => photoInput.current?.click()}
              >
                Choose photo
              </Button>
              <TakePhotoButton
                disabled={acting !== null}
                inputLabel="Take a progress photo"
                onFile={(file) => void work.onPhotoFile(file)}
              />
              <span className="text-caption text-text-secondary min-w-0 basis-full truncate sm:basis-auto">
                {photoFileName ?? "No photo chosen"}
              </span>
            </div>
            <input
              ref={photoInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-label={photoWords.fileLabel}
              disabled={acting !== null}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                void work.onPhotoFile(file);
              }}
            />
          </div>
          {photoError ? (
            <p className="text-body text-error m-0" role="alert">
              {photoError}
            </p>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" disabled={acting !== null} onClick={work.closePhoto}>
              Not yet
            </Button>
            <Button
              variant="primary"
              disabled={acting !== null || !photoFileId}
              onClick={() => void work.sendPhoto()}
            >
              {acting === "add_progress_photo" && photoFileId ? "Sending…" : "Send photo"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {riderPacks ? (
        <FinishedWorkDialog
          job={job}
          open={finishedOpen}
          sendBack={finished?.stage === "to_send" ? finished.sendBack : null}
          onClose={() => work.setFinishedOpen(false)}
          onSent={(order) => {
            work.setFinishedOpen(false);
            work.setJob(order);
            work.setFiledNote("Sent for review.");
            void load().catch(() => undefined);
          }}
          onMovedOn={(message) => {
            work.setFinishedOpen(false);
            work.setActionError(message);
            void load().catch(() => undefined);
          }}
        />
      ) : null}

      <ExpressDonePanel
        order={handedOver}
        open={handedOver !== null}
        showMoney={!shopStaff}
        onClose={() => work.setHandedOver(null)}
      />

      <DeclineJobDialog
        open={declineOpen}
        initialReason={declineReason}
        busy={acting === "decline"}
        error={declineError}
        onCancel={() => work.setDeclineOpen(false)}
        onDecline={(reason) => void work.decline(reason)}
      />

      <ColourCorrectionDialog
        job={job}
        lineItemId={work.colourLine}
        open={work.colourLine != null}
        onClose={() => work.setColourLine(null)}
        onSent={async (message) => {
          work.setColourLine(null);
          work.setFiledNote(message);
          await load().catch(() => undefined);
        }}
      />

      <RequestChangeDialog
        job={job}
        open={work.changeOpen}
        onClose={() => work.setChangeOpen(false)}
        onSent={async (message) => {
          work.setChangeOpen(false);
          work.setFiledNote(message);
          await load().catch(() => undefined);
        }}
      />
    </>
  );
}
