"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Camera, History, UsersRound, ListChecks, Package, Wallet } from "lucide-react";

import { ChangeRequestCard } from "@/app/supplier/_components/ChangeRequestCard";
import { PackagingChecklist } from "@/app/supplier/_components/PackagingChecklist";
import { correctableColourLines } from "@/app/supplier/_components/ColourCorrectionDialog";
import { originalColourOf } from "@/components/orders/ColourCorrectionPages";
import { SpecialInstructionsCard } from "@/app/supplier/_components/SpecialInstructionsCard";
import { MilestoneList } from "@/components/orders/MilestoneList";
import { OrderMeta } from "@/components/orders/OrderMeta";
import { ProgressGallery, WaitingForPhoto } from "@/components/orders/ProductionProgress";
import { Timeline } from "@/components/orders/Timeline";
import { OrderActions } from "@/components/orders/OrderActions";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonDetail } from "@/components/ui/loading";
import { ExpressChip } from "@/components/ui/ExpressChip";
import { StatusChip } from "@/components/ui/StatusChip";
import type { Order } from "@/lib/api/types";
import { EXPRESS_JOB_NOTE, isExpressOrder } from "@/lib/express";
import { isCashCounterPickup, isExpressCounterPickup, paymentLine } from "@/lib/express-shop";
import { orderReference } from "@/lib/order-reference";
import { ExpressJobCard } from "@/app/supplier/_components/express/ExpressJobCard";
import { formatDateTime, formatPhp } from "@/lib/format";
import { instructionsReadAt } from "@/lib/order-changes";
import { progressPhotoCount, progressReached } from "@/lib/production-progress";
import { shopTimelineState } from "@/lib/shop-handover";
import { AcceptWindowCard } from "@/app/supplier/_components/AcceptWindowCard";
import { SupplierCounterRead } from "@/app/supplier/_components/SupplierCounterRead";
import { ShopLeaveJob } from "@/app/supplier/_components/ShopLeaveJob";
import { SupplierForcedNotice } from "@/app/supplier/_components/SupplierForcedNotice";
import { HandoverTimeline } from "@/components/handover/HandoverTimeline";
import { ShopPickup } from "@/app/supplier/_components/ShopPickup";
import { productionPhotoOwed, shopLetJobGo } from "@/lib/supplier-actions";
import { jobActivity, relativeTime } from "@/app/supplier/_lib/job-activity";
import { deliveryPositionLabel } from "@/lib/baskets";
import { JobActionBar } from "@/app/supplier/_components/job/JobActionBar";
import { JobDialogs } from "@/app/supplier/_components/job/JobDialogs";
import { useJobWork, useSupplierJob } from "@/app/supplier/_components/job/useShopJob";

/**
 * The full job page. Its steps, their refusals and their dialogs live in
 * `useJobWork`, `JobActionBar` and `JobDialogs`, which the ticket drawer
 * shares, so a step pressed here or in the drawer runs the same code.
 */
export default function SupplierJobDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const orderId = params.id;
  const { job, setJob, error, loading, load, now } = useSupplierJob(orderId);

  if (loading && !job) {
    return <SkeletonDetail label="Loading order workspace" panels={3} />;
  }
  if (error || !job) {
    return (
      <ErrorState
        body={error ?? "Job not found."}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
            <Button variant="secondary" onClick={() => router.push("/supplier/jobs")}>
              Back to inbox
            </Button>
          </div>
        }
      />
    );
  }
  return <SupplierJob job={job} setJob={setJob} load={load} now={now} />;
}

function SupplierJob({
  job,
  setJob,
  load,
  now,
}: {
  job: Order;
  setJob: (order: Order) => void;
  load: () => Promise<void>;
  now: Date;
}) {
  const router = useRouter();
  const work = useJobWork({ job, setJob, load, now });
  const {
    shopStaff,
    status,
    expressDoc,
    expressRegular,
    stopped,
    stop,
    answer,
    progress,
    photos,
    proofPhotos,
    photoMissing,
    photoOpenState,
    check,
    riderPacks,
    finished,
    packingPhotos,
    packingOwed,
    notes,
    needsTick,
    changeAllowed,
    changeRequest,
    earlierChanges,
    acting,
    confirmedMinor,
  } = work;
  const activity = jobActivity(job);

  return (
    <div className="flex w-full flex-col gap-3">
      <header className="gg-card flex flex-col gap-3 p-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-h2 text-text-primary m-0">{job.title}</h2>
            <p className="text-caption text-text-muted m-0 mt-1">
              {deliveryPositionLabel(job) ? `${deliveryPositionLabel(job)} · ` : ""}
              Order {orderReference(job.id) ?? job.id}
              {expressDoc && paymentLine(job) ? ` · ${paymentLine(job)}` : ""}
            </p>
            {expressDoc ? (
              <div className="mt-2">
                <ExpressChip />
              </div>
            ) : isExpressOrder(job) ? (
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                <ExpressChip />
                <span className="text-caption text-text-secondary">{EXPRESS_JOB_NOTE}</span>
              </div>
            ) : null}
            {confirmedMinor !== undefined ? (
              <p className="text-caption text-text-muted m-0 mt-1">
                You earn {formatPhp(confirmedMinor)} on this job
              </p>
            ) : null}
          </div>
          <StatusChip tone={status.tone} label={status.label} icon={status.icon} />
        </div>

        {/*
          What just happened, at the top.

          The state chip says where the job stands; it does not say what moved
          it there or when. That was only readable by scrolling to the bottom
          of the timeline, which is the wrong end of a growing list for the one
          question a shop opens this page with.
        */}
        {activity.at !== null ? (
          <div className="border-outline-subtle bg-surface-variant rounded-field flex flex-wrap items-baseline gap-x-2 gap-y-1 border px-3 py-2">
            <span className="text-overline text-text-muted uppercase">Latest</span>
            <span
              className="text-body text-text-primary"
              style={{ fontFamily: "var(--font-medium)" }}
            >
              {activity.what}
            </span>
            <span className="text-caption text-text-muted">
              {relativeTime(activity.at)}
              {activity.who ? ` · ${activity.who}` : ""}
              {activity.iso ? ` · ${formatDateTime(activity.iso)}` : ""}
            </span>
          </div>
        ) : null}

        {expressDoc ? (
          <ExpressJobCard
            order={job}
            showMoney={!shopStaff}
            // The regular step leads while it is the one that can finish the job.
            shortcuts={!expressRegular}
            showDetailsLink={false}
            onChanged={(next) => {
              if (next) setJob(next);
              else router.push("/supplier/dashboard");
              void load().catch(() => undefined);
            }}
            onHandedOver={(order) => {
              setJob(order);
              work.setHandedOver(order);
            }}
          />
        ) : answer.kind !== "none" ? (
          <AcceptWindowCard order={job} now={now} />
        ) : null}
        {stop ? (
          <section className="border-outline-subtle bg-surface-variant flex flex-col gap-1 rounded-field border px-3 py-2">
            <p className="text-body text-text-primary m-0" style={{ fontFamily: "var(--font-medium)" }}>
              {stop.title}
            </p>
            <p className="text-body text-text-secondary m-0 max-w-prose">{stop.body}</p>
          </section>
        ) : null}
        <SupplierCounterRead order={job} />
        <SupplierForcedNotice order={job} />
        {/* A counter pickup has no rider: the client's code is the hand-over. */}
        {isExpressCounterPickup(job) ? null : <HandoverTimeline order={job} audience="shop" />}
        <ShopPickup order={job} stopped={stopped} onJobChanged={() => void load()} />
        {shopStaff ? null : (
          <>
            <ShopLeaveJob order={job} onChanged={() => void load()} />
            <Link
              href={`/supplier/report?orderId=${encodeURIComponent(job.id)}&title=${encodeURIComponent(job.title)}`}
              className="text-body text-text-primary min-h-11 underline"
            >
              Report a problem
            </Link>
          </>
        )}

        <div className="border-t border-outline-subtle pt-3">
          <JobActionBar work={work} />
        </div>
      </header>

      {/*
        Two explicit columns rather than one auto-flowing grid. Spec, payout and
        timeline flowing in sequence put the timeline under the spec and left
        the whole right column empty below the payout — a screen of nothing
        beside the thing a shop scrolls to read.
      */}
      <div className="grid w-full gap-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          {check && !stopped ? <PackagingChecklist check={check} finished={finished} /> : null}

          {/*
            The client's own words come before the docket: they are the part of
            the job nobody picked from a list. On an offer the tick sits with
            Accept above; once accepted the card says when it was ticked.
          */}
          {notes.length ? (
            <SpecialInstructionsCard
              notes={notes}
              readAt={instructionsReadAt(job)}
              offer={job.state === "supplier_assigned" && !shopLetJobGo(job) && !stopped}
              onRequestChange={
                changeAllowed && !needsTick ? () => work.setChangeOpen(true) : undefined
              }
            />
          ) : null}

          {changeRequest ? (
            <ChangeRequestCard
              request={changeRequest}
              earlier={earlierChanges}
              originalColour={originalColourOf(job, changeRequest.lineItemId)}
            />
          ) : null}

          <section className="gg-card p-3" aria-labelledby="spec-heading">
            <h3
              id="spec-heading"
              className="text-h3 text-text-primary m-0 mb-3 flex items-center gap-2"
            >
              <ListChecks size={18} strokeWidth={1.75} aria-hidden />
              Spec
            </h3>
            <OrderMeta order={job} showMoney={false} fromJobDetails />
            {changeAllowed && !needsTick
              ? correctableColourLines(job).map(({ item }) => (
                  <div
                    key={item.id}
                    className="border-outline-subtle mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                  >
                    <p className="text-body text-text-secondary m-0 max-w-prose">
                      {correctableColourLines(job).length > 1 ? `${item.itemName}: a` : "A"} page
                      clearly in another colour tier? Ask the client to approve the corrected
                      price before you print it.
                    </p>
                    <Button variant="secondary" onClick={() => work.setColourLine(item.id)}>
                      Correct the colour price
                    </Button>
                  </div>
                ))
              : null}
          </section>

          {/*
            A rider-packs job owes no progress photo, so the empty frame that
            asks for one is not drawn; any photo it has is still shown.
          */}
          {progress && progressReached(job) && (!riderPacks || !photoMissing) ? (
            <section className="gg-card p-3" aria-labelledby="progress-heading">
              <h3
                id="progress-heading"
                className="text-h3 text-text-primary m-0 mb-1 flex items-center gap-2"
              >
                <Camera size={18} strokeWidth={1.75} aria-hidden />
                Progress photos
              </h3>
              <p className="text-caption text-text-muted m-0 mb-3 max-w-prose">
                {photoMissing
                  ? "The client sees these on their order."
                  : photos.length === 0 && proofPhotos > 0
                    ? "The client sees your photos on their order."
                    : `${progressPhotoCount(photos.length)} on this job. The client sees these on their order.`}
                {proofPhotos > 0
                  ? ` Your ${proofPhotos === 1 ? "proof photo is" : `${proofPhotos} proof photos are`} under Your payout, not repeated here.`
                  : ""}
              </p>
              {photoMissing ? (
                <WaitingForPhoto
                  tone={photoOpenState ? "attention" : "neutral"}
                  body={
                    photoOpenState
                      ? "Once one photo of this job on your floor is here, the packing photo comes next."
                      : "This job left production without a progress photo."
                  }
                />
              ) : (
                <ProgressGallery
                  photos={photos}
                  onAdd={photoOpenState ? () => work.openPhoto("progress") : undefined}
                  addDisabled={acting !== null}
                />
              )}
            </section>
          ) : null}

          {job.packingProgress && (packingPhotos.length || packingOwed) ? (
            <section className="gg-card p-3" aria-labelledby="packing-heading">
              <h3
                id="packing-heading"
                className="text-h3 text-text-primary m-0 mb-1 flex items-center gap-2"
              >
                <Package size={18} strokeWidth={1.75} aria-hidden />
                Packing photos
              </h3>
              <p className="text-caption text-text-muted m-0 mb-3 max-w-prose">
                The finished prints, packed for the rider. The client sees these on their
                order.
              </p>
              {packingPhotos.length ? (
                <ProgressGallery
                  photos={packingPhotos}
                  label="Packing photo"
                  addLabel="Add another packing photo"
                  onAdd={photoOpenState ? () => work.openPhoto("packing") : undefined}
                  addDisabled={acting !== null}
                />
              ) : (
                <WaitingForPhoto
                  tone={productionPhotoOwed(job) ? "neutral" : "attention"}
                  title="No packing photo yet"
                  body="Once the job is packed, add one photo of it here before you mark it ready for pickup."
                />
              )}
            </section>
          ) : null}

          <section className="gg-card p-3" aria-labelledby="timeline-heading">
            <h3
              id="timeline-heading"
              className="text-h3 text-text-primary m-0 mb-1 flex items-center gap-2"
            >
              <History size={18} strokeWidth={1.75} aria-hidden />
              Timeline
            </h3>
            <p className="text-caption text-text-muted m-0 mb-3">Most recent first.</p>
            <Timeline
              entries={job.timeline}
              newestFirst
              presentState={(state) => shopTimelineState(job, state)}
            />
          </section>

          {job.actions?.length ? (
            <section className="gg-card p-3" aria-labelledby="who-heading">
              <h3
                id="who-heading"
                className="text-h3 text-text-primary m-0 mb-1 flex items-center gap-2"
              >
                <UsersRound size={18} strokeWidth={1.75} aria-hidden />
                Who did what
              </h3>
              <OrderActions actions={job.actions} />
            </section>
          ) : null}
        </div>

        {job.payoutMilestones?.length ? (
          <section
            className="gg-card p-3 lg:sticky lg:top-3"
            aria-labelledby="payout-heading"
          >
            <h3
              id="payout-heading"
              className="text-h3 text-text-primary m-0 flex items-center gap-2"
            >
              <Wallet size={18} strokeWidth={1.75} aria-hidden />
              Your payout
            </h3>
            <p className="text-body text-text-secondary m-0 mt-1 mb-1 max-w-prose">
              {/*
                Counted, not asserted. Orders placed under the escrow plan have
                three stages and older ones four, so a hardcoded count is wrong
                on one of them.
              */}
              {isCashCounterPickup(job)
                ? "The client pays you in cash at your counter, so GRIDGO sends no payout for this job."
                : job.payoutMilestones.length === 1
                ? "One release of your own price, paid by Operations once they have seen the proof."
                : `${job.payoutMilestones.length} parts of your own price, each released by Operations once they have seen the proof for that stage.`}
            </p>
            <p className="text-caption text-text-muted m-0 mb-3 max-w-prose">
              {stopped
                ? "Proof stays as it was filed. Nothing more is added while this job is stopped."
                : "Add as many proof photos as you like to your own stages, even after a part is paid. The client sees your photos on their order too."}
            </p>
            <MilestoneList
              order={job}
              onAddProof={
                stopped
                  ? undefined
                  : (milestone) => work.openProof(milestone.code)
              }
              addDisabled={acting !== null}
            />
          </section>
        ) : null}
      </div>

      <JobDialogs work={work} />
    </div>
  );
}
