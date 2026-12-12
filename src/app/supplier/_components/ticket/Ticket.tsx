"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ExternalLink, MessageCircle } from "lucide-react";

import { AcceptWindowCard } from "@/app/supplier/_components/AcceptWindowCard";
import { ChangeRequestCard } from "@/app/supplier/_components/ChangeRequestCard";
import { PackagingChecklist } from "@/app/supplier/_components/PackagingChecklist";
import { ShopPickup } from "@/app/supplier/_components/ShopPickup";
import { SpecialInstructionsCard } from "@/app/supplier/_components/SpecialInstructionsCard";
import { SupplierCounterRead } from "@/app/supplier/_components/SupplierCounterRead";
import { SupplierForcedNotice } from "@/app/supplier/_components/SupplierForcedNotice";
import { ExpressJobCard } from "@/app/supplier/_components/express/ExpressJobCard";
import { JobActionBar } from "@/app/supplier/_components/job/JobActionBar";
import { JobDialogs } from "@/app/supplier/_components/job/JobDialogs";
import { useJobWork } from "@/app/supplier/_components/job/useShopJob";
import { HandoverTimeline } from "@/components/handover/HandoverTimeline";
import { originalColourOf } from "@/components/orders/ColourCorrectionPages";
import { JobFilesDialog } from "@/components/orders/JobFilesDialog";
import { MilestoneList } from "@/components/orders/MilestoneList";
import { OrderActions } from "@/components/orders/OrderActions";
import { OrderMeta } from "@/components/orders/OrderMeta";
import { Timeline } from "@/components/orders/Timeline";
import { OrderLabels } from "@/components/shop/OrderLabels";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { StatusChip } from "@/components/ui/StatusChip";
import { getShopMoneySchedule } from "@/lib/api/client";
import { useShopAccess } from "@/lib/auth/shop-access";
import type { Order } from "@/lib/api/types";
import { deliveryPositionLabel } from "@/lib/baskets";
import { BOARD_PATH, FROM_BOARD } from "@/lib/board-search";
import { expressStage, isExpressCounterPickup } from "@/lib/express-shop";
import { formatDateTime } from "@/lib/format";
import { instructionsReadAt } from "@/lib/order-changes";
import { orderReference } from "@/lib/order-reference";
import { shopTimelineState } from "@/lib/shop-handover";
import { canDiscuss, discussHref } from "@/lib/shop-messages";
import { shopLetJobGo } from "@/lib/supplier-actions";
import {
  drawerStatusOf,
  goesTo,
  payBoxWords,
  ticketPayOf,
  ticketSteps,
  whatToMake,
  type TicketStep,
} from "@/lib/ticket-drawer";
import { cn } from "@/lib/utils";
import { attachmentFileEvidence, showsAttachmentList } from "@/lib/artwork-attachments";
import { orderDesignLinks } from "@/lib/design-links";
import { jobFileEvidence } from "@/lib/evidence";

/** Whether Download files has anything to show: the same reads it makes. */
function hasJobFiles(job: Order): boolean {
  const evidence = jobFileEvidence(job);
  const artwork = showsAttachmentList(job) ? attachmentFileEvidence(job) : evidence.artwork;
  return artwork.length + evidence.mockups.length + orderDesignLinks(job).length > 0;
}

function LaneSteps({ steps }: { steps: TicketStep[] }) {
  if (!steps.length) return null;
  return (
    <ol
      className="m-0 mt-3 grid list-none gap-1 p-0"
      style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
      aria-label="Where this ticket is"
    >
      {steps.map((step) => (
        <li
          key={step.id}
          className="flex min-w-0 flex-col gap-1.5"
          aria-current={step.at === "now" ? "step" : undefined}
          data-step={step.at}
        >
          <span
            aria-hidden
            className={cn(
              "h-1 rounded-full",
              step.at === "done" && "bg-text-primary",
              step.at === "now" && "bg-action-yellow",
              step.at === "next" && "bg-outline",
            )}
          />
          <span
            className={cn(
              "text-caption leading-tight break-words",
              step.at === "next" ? "text-text-muted" : "text-text-primary",
            )}
            style={{ fontFamily: step.at === "now" ? "var(--font-bold)" : undefined }}
          >
            {step.name}
            <span className="sr-only">
              {step.at === "done" ? ", done" : step.at === "now" ? ", now" : ", still to come"}
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-baseline gap-3 py-1.5">
      <dt className="text-body text-text-muted">{term}</dt>
      <dd className="text-body text-text-primary m-0 min-w-0">{children}</dd>
    </div>
  );
}

function PayBox({ job, stopped, onAddProof, addDisabled }: {
  job: Order;
  stopped: boolean;
  onAddProof: (code: string) => void;
  addDisabled: boolean;
}) {
  const access = useShopAccess();
  // Money is the Owner's, as on the Money page (`useShopMoney`): GRIDGO
  // refuses its settings to Staff, Managers and a PIN worker on a shared PC.
  const owner = !access.staff && access.role === "owner" && !access.worker;
  const pay = ticketPayOf(job, { staff: !owner });
  const [payoutTime, setPayoutTime] = useState<string | null>(null);
  const daily = pay.kind === "daily" && owner;
  useEffect(() => {
    if (!daily) return;
    let live = true;
    void getShopMoneySchedule().then((schedule) => {
      if (live) setPayoutTime(schedule?.payoutTime ?? null);
    });
    return () => {
      live = false;
    };
  }, [daily]);
  const words = payBoxWords(pay, { payoutTime, owner });
  if (!words) return null;
  return (
    <section
      className="border-outline flex flex-col gap-2 rounded-card border px-4 py-3"
      aria-labelledby="ticket-pay-heading"
    >
      <h3
        id="ticket-pay-heading"
        className="text-body-lg text-text-primary m-0"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {words.title}
      </h3>
      {words.body ? (
        <p className="text-caption text-text-secondary m-0 max-w-prose">{words.body}</p>
      ) : null}
      {(pay.kind === "staged" || pay.kind === "rider_cash") && job.payoutMilestones?.length ? (
        <MilestoneList
          order={job}
          onAddProof={stopped ? undefined : (milestone) => onAddProof(milestone.code)}
          addDisabled={addDisabled}
        />
      ) : null}
    </section>
  );
}

export function Ticket({
  closeButton,
  job,
  setJob,
  load,
  now,
  onChange,
  onClose,
}: {
  closeButton: ReactNode;
  job: Order;
  setJob: (order: Order) => void;
  load: () => Promise<void>;
  now: Date;
  onChange?: () => void;
  onClose: () => void;
}) {
  const work = useJobWork({
    job,
    setJob,
    load,
    now,
    // Declined: the job leaves this shop, and the drawer with it.
    onDeclined: () => {
      onChange?.();
      onClose();
    },
  });
  const {
    shopStaff,
    status,
    expressDoc,
    expressRegular,
    stopped,
    stop,
    answer,
    check,
    finished,
    notes,
    needsTick,
    changeAllowed,
    changeRequest,
    earlierChanges,
    acting,
  } = work;
  const pathname = usePathname();
  const reference = orderReference(job.id);
  const position = deliveryPositionLabel(job);
  const steps = ticketSteps(job, now);
  const fullPage = `/supplier/jobs/${encodeURIComponent(job.id)}`;
  // From the Board, the full page keeps the Board as its place in the rail.
  const fullPageLink = pathname === BOARD_PATH ? `${fullPage}?${FROM_BOARD}` : fullPage;
  // The Express card says where an Express job stands in its own words; the
  // order's status chip would say it again, in the regular flow's words.
  const expressCardShown = expressDoc && expressStage(job) !== null;
  const chip = drawerStatusOf(job, status);
  const readyBy = job.readyBy || job.deadline;
  const showsSteps = !expressDoc || expressRegular;

  return (
    <div className="flex h-full min-h-0 flex-col" data-ticket-id={job.id}>
      <header className="border-b border-outline-subtle px-5 pt-4 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <OrderLabels order={job} />
            <span className="gg-shop-num text-caption text-text-muted">
              {reference ? `#${reference}` : null}
            </span>
          </div>
          {closeButton}
        </div>
        {/* Type and colour stay off the merged primitives (AGENTS.md). */}
        <SheetTitle className="m-0 mt-1">
          <span className="text-h2 text-text-primary block">{job.title}</span>
        </SheetTitle>
        {/* The ticket number already sits by the labels: said once on screen. */}
        <SheetDescription className={cn("m-0 mt-0.5", !position && "sr-only")}>
          <span className="text-caption text-text-muted">
            {position ? `${position} · ` : ""}Order {reference ?? job.id}
          </span>
        </SheetDescription>
        <LaneSteps steps={steps} />
      </header>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-4 px-5 py-4">
          {expressCardShown ? null : (
            <div className="flex">
              <StatusChip tone={chip.tone} label={chip.label} icon={chip.icon} />
            </div>
          )}

          {expressDoc ? (
            <ExpressJobCard
              order={job}
              showMoney={!shopStaff}
              shortcuts={false}
              stacked
              // The drawer's one yellow step: the card's, unless the regular
              // steps below still finish the job.
              lead={!expressRegular}
              showDetailsLink={false}
              onChanged={(next) => {
                if (next) {
                  setJob(next);
                  void load().catch(() => undefined);
                  return;
                }
                // Declined: the job leaves this shop, and the drawer with it.
                onChange?.();
                onClose();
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

          {check && !stopped ? <PackagingChecklist check={check} finished={finished} /> : null}

          {notes.length ? (
            <SpecialInstructionsCard
              notes={notes}
              readAt={instructionsReadAt(job)}
              offer={job.state === "supplier_assigned" && !shopLetJobGo(job) && !stopped}
              onRequestChange={changeAllowed && !needsTick ? () => work.setChangeOpen(true) : undefined}
            />
          ) : null}

          {changeRequest ? (
            <ChangeRequestCard
              request={changeRequest}
              earlier={earlierChanges}
              originalColour={originalColourOf(job, changeRequest.lineItemId)}
            />
          ) : null}

          <dl className="m-0" aria-label="The job">
            <Fact term="What to make">{whatToMake(job)}</Fact>
            <Fact term="Ready by">{readyBy ? formatDateTime(readyBy) : "Not set yet"}</Fact>
            <Fact term="Goes to">{goesTo(job)}</Fact>
            <Fact term="Files">
              {expressDoc ? (
                <Link href={`${fullPage}/files`} className="text-text-primary underline">
                  Open files
                </Link>
              ) : (
                hasJobFiles(job) ? (
                  <JobFilesDialog order={job} />
                ) : (
                  "No files on this job"
                )
              )}
            </Fact>
          </dl>

          <PayBox
            job={job}
            stopped={stopped}
            onAddProof={work.openProof}
            addDisabled={acting !== null}
          />

          {/* A counter pickup has no rider: the client's code is the hand-over. */}
          {isExpressCounterPickup(job) ? null : <HandoverTimeline order={job} audience="shop" />}
          <ShopPickup order={job} stopped={stopped} onJobChanged={() => void load()} />

          <Collapsible>
            <CollapsibleTrigger
              render={
                <Button variant="ghost" className="group -ml-2 w-fit">
                  <ChevronDown
                    data-icon="inline-start"
                    aria-hidden
                    className="transition-transform group-data-[panel-open]:rotate-180"
                  />
                  Full spec
                </Button>
              }
            />
            <CollapsibleContent className="pt-2">
              <OrderMeta order={job} showMoney={false} fromJobDetails />
            </CollapsibleContent>
          </Collapsible>

          <section className="flex flex-col gap-2" aria-labelledby="ticket-history-heading">
            <h3 id="ticket-history-heading" className="text-h3 text-text-primary m-0">
              What happened
            </h3>
            {job.actions?.length ? <OrderActions actions={job.actions} /> : null}
            <Timeline
              entries={job.timeline}
              newestFirst
              presentState={(state) => shopTimelineState(job, state)}
            />
          </section>

          {/*
            The Owner's cancel and later ready-by forms stay on the full page:
            they are long forms, not a ticket's step.
          */}
          {shopStaff ? null : (
            <div className="flex flex-col items-start gap-2">
              <Link href={fullPageLink} className="text-body text-text-primary min-h-11 underline">
                Cancel or ask for a later ready-by
              </Link>
              <Link
                href={`/supplier/report?orderId=${encodeURIComponent(job.id)}&title=${encodeURIComponent(job.title)}`}
                className="text-body text-text-primary min-h-11 underline"
              >
                Report a problem
              </Link>
            </div>
          )}
        </div>
      </ScrollArea>

      <footer className="border-t border-outline-subtle">
        <ScrollArea viewportClassName="max-h-[45dvh]">
          <div className="flex flex-col gap-3 px-5 py-3">
            {showsSteps ? <JobActionBar work={work} showFiles={false} compact /> : null}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {/* The order's client chat, when GRIDGO says it exists for this shop. */}
              {canDiscuss(job) ? (
                <Link
                  href={discussHref(job.id)}
                  className={buttonVariants({ variant: "secondary" })}
                  // Messages may already be the page underneath: close either way.
                  onClick={onClose}
                >
                  <MessageCircle data-icon="inline-start" aria-hidden />
                  Discuss
                </Link>
              ) : null}
              <Link
                href={fullPageLink}
                className="text-body text-text-primary inline-flex min-h-11 w-fit items-center gap-1.5 underline"
              >
                <ExternalLink className="size-4" aria-hidden />
                Open full page
              </Link>
            </div>
          </div>
        </ScrollArea>
      </footer>

      <JobDialogs work={work} />
    </div>
  );
}
