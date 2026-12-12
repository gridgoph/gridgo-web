"use client";

/**
 * The ticket drawer (shop redesign, plan PR 7): a job opened in a panel on the
 * right, so the board or list underneath stays where it was. It closes with
 * Close, Escape or a click outside.
 *
 * Every step in it is the job page's own: `useJobWork` (accept, decline,
 * photos, proof, finished work, packing), `JobActionBar` and `JobDialogs`, and
 * for Express the same `ExpressJobCard` (accept, decline, ready, the counter
 * code). Nothing here talks to the API except through them, so every refusal
 * reads the same and a second press is dropped the same way. The full page
 * (`/supplier/jobs/:id`) stays for notifications and links, and the drawer
 * links to it.
 *
 * Open it from anywhere in the supplier tree with `useTicketDrawer()
 * .openTicket(id)`; `TicketDrawerProvider` sits in the supplier layout.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ExternalLink, X } from "lucide-react";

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
import { useJobWork, useSupplierJob } from "@/app/supplier/_components/job/useShopJob";
import { HandoverTimeline } from "@/components/handover/HandoverTimeline";
import { originalColourOf } from "@/components/orders/ColourCorrectionPages";
import { JobFilesDialog } from "@/components/orders/JobFilesDialog";
import { MilestoneList } from "@/components/orders/MilestoneList";
import { OrderActions } from "@/components/orders/OrderActions";
import { OrderMeta } from "@/components/orders/OrderMeta";
import { Timeline } from "@/components/orders/Timeline";
import { OrderLabels } from "@/components/shop/OrderLabels";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/icon-button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonDetail } from "@/components/ui/loading";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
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

/* -------------------------------------------------------------------------- */
/* Opening it                                                                  */

export type OpenTicketOptions = {
  /** Called when a step in the drawer changed the job, so the list can reread. */
  onChange?: () => void;
};

export type TicketDrawerApi = {
  /** Open a job in the drawer. Outside a provider it opens the full page. */
  openTicket: (orderId: string, options?: OpenTicketOptions) => void;
  closeTicket: () => void;
  /** The job open in the drawer, if any. */
  openId: string | null;
};

const TicketDrawerContext = createContext<TicketDrawerApi | null>(null);

/**
 * `openTicket(id)` for any shop screen. Without the provider (a test, or a
 * page outside the supplier layout) it opens the job's full page instead, so
 * a ticket always opens somewhere.
 */
export function useTicketDrawer(): TicketDrawerApi {
  return useContext(TicketDrawerContext) ?? FULL_PAGE;
}

/**
 * Without a provider. Never needs the app router mounted, so a screen that
 * calls `useTicketDrawer` renders in a test as it does in the app.
 */
const FULL_PAGE: TicketDrawerApi = {
  openTicket: (orderId: string) => {
    window.location.assign(`/supplier/jobs/${encodeURIComponent(orderId)}`);
  },
  closeTicket: () => undefined,
  openId: null,
};

export function TicketDrawerProvider({ children }: { children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const onChange = useRef<(() => void) | undefined>(undefined);
  const pathname = usePathname();

  const openTicket = useCallback((orderId: string, options?: OpenTicketOptions) => {
    onChange.current = options?.onChange;
    setOpenId(orderId);
  }, []);
  const closeTicket = useCallback(() => setOpenId(null), []);

  // Going to another page (Open full page, Open files, the rail) closes it.
  const shownOn = useRef(pathname);
  useEffect(() => {
    if (shownOn.current === pathname) return;
    shownOn.current = pathname;
    setOpenId(null);
  }, [pathname]);

  const value = useMemo<TicketDrawerApi>(
    () => ({ openTicket, closeTicket, openId }),
    [openTicket, closeTicket, openId],
  );

  return (
    <TicketDrawerContext.Provider value={value}>
      {children}
      <TicketDrawer
        orderId={openId}
        onClose={closeTicket}
        onChange={() => onChange.current?.()}
      />
    </TicketDrawerContext.Provider>
  );
}

/** The sheet itself; open while `orderId` is set. */
export function TicketDrawer({
  orderId,
  onClose,
  onChange,
}: {
  orderId: string | null;
  onClose: () => void;
  onChange?: () => void;
}) {
  return (
    <Sheet
      open={orderId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/*
        The panel itself takes focus on open so a screen reader starts at the
        ticket; it is a container, not a control, so it draws no focus ring
        (every control inside keeps the global one).
      */}
      <SheetContent
        side="right"
        showCloseButton={false}
        className="border-outline-subtle w-full outline-none focus-visible:outline-none gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]"
        data-testid="ticket-drawer"
      >
        {orderId ? (
          // A new id is a new ticket: nothing carries over from the last one.
          <TicketBody key={orderId} orderId={orderId} onChange={onChange} onClose={onClose} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/* -------------------------------------------------------------------------- */
/* Reading the job                                                             */

/** Close, Escape or a click outside all close the drawer; this is the visible one. */
function CloseButton() {
  return (
    <WithTooltip label="Close (Esc)">
      <SheetClose
        render={
          <Button variant="ghost" size="icon" aria-label="Close" className="-mt-1.5 -mr-2" />
        }
      >
        <X aria-hidden />
      </SheetClose>
    </WithTooltip>
  );
}

function TicketBody({
  orderId,
  onChange,
  onClose,
}: {
  orderId: string;
  onChange?: () => void;
  onClose: () => void;
}) {
  const { job, setJob, error, loading, load, now } = useSupplierJob(orderId);

  // A step that moved the job tells the screen underneath; the first read does not.
  const seen = useRef<string | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const stamp = job ? `${job.state}|${job.updatedAt ?? ""}` : null;
  useEffect(() => {
    if (stamp === null) return;
    if (seen.current !== null && seen.current !== stamp) changeRef.current?.();
    seen.current = stamp;
  }, [stamp]);

  if (loading && !job) {
    return (
      <>
        <div className="flex items-center justify-between gap-3 border-b border-outline-subtle px-5 py-3">
          <SheetTitle className="m-0">
            <span className="text-h3 text-text-primary">Loading the ticket</span>
          </SheetTitle>
          <CloseButton />
        </div>
        <SheetDescription className="sr-only">The job is loading.</SheetDescription>
        <div className="p-5">
          <SkeletonDetail label="Loading the ticket" panels={2} />
        </div>
      </>
    );
  }
  if (error || !job) {
    return (
      <>
        <div className="flex items-center justify-between gap-3 border-b border-outline-subtle px-5 py-3">
          <SheetTitle className="m-0">
            <span className="text-h3 text-text-primary">Ticket</span>
          </SheetTitle>
          <CloseButton />
        </div>
        <SheetDescription className="sr-only">The job could not be loaded.</SheetDescription>
        <div className="p-5">
          <ErrorState
            body={error ?? "Job not found."}
            action={
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => void load()}>
                  Retry
                </Button>
                <Button
                  variant="secondary"
                  nativeButton={false}
                  render={<Link href={`/supplier/jobs/${encodeURIComponent(orderId)}`} />}
                >
                  Open full page
                </Button>
              </div>
            }
          />
        </div>
      </>
    );
  }
  return (
    <Ticket job={job} setJob={setJob} load={load} now={now} onChange={onChange} onClose={onClose} />
  );
}

/* -------------------------------------------------------------------------- */
/* The ticket                                                                  */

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

function Ticket({
  job,
  setJob,
  load,
  now,
  onChange,
  onClose,
}: {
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
          <CloseButton />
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
              <Link
                href={fullPageLink}
                className="text-body text-text-primary inline-flex min-h-11 w-fit items-center gap-1.5 underline"
              >
                <ExternalLink className="size-4" aria-hidden />
                Open full page
              </Link>
          </div>
        </ScrollArea>
      </footer>

      <JobDialogs work={work} />
    </div>
  );
}
