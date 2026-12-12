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
import { X } from "lucide-react";

import { useSupplierJob } from "@/app/supplier/_components/job/useShopJob";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/icon-button";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonDetail } from "@/components/ui/loading";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";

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
  const panel = useRef<HTMLDivElement>(null);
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
        (every control inside keeps the global one). Left to the default, focus
        would land on Close, open its tooltip, and the first Escape would only
        hide the tooltip.
      */}
      <SheetContent
        ref={panel}
        initialFocus={panel}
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
          <Button variant="ghost" size="icon" aria-label="Close" className="-mt-1.5 -mr-2 shrink-0" />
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

  // Start the action code alongside the order read. Keep the sheet, its
  // loading state and the full-page escape hatch available even on a slow link.
  const [content, setContent] = useState<typeof import("./Ticket") | null>(null);
  const [chunkFailed, setChunkFailed] = useState(false);
  const loadContent = useCallback(() => {
    setChunkFailed(false);
    void import("./Ticket").then(setContent, () => setChunkFailed(true));
  }, []);
  useEffect(loadContent, [loadContent]);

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

  if ((loading && !job) || (job && !content && !chunkFailed)) {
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
  if (error || !job || !content) {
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
            body={
              error ??
              (chunkFailed
                ? "Could not load this job. Retry when the API responds."
                : "Job not found.")
            }
            action={
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    if (chunkFailed) loadContent();
                    void load();
                  }}
                >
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
    <content.Ticket
      closeButton={<CloseButton />}
      job={job}
      setJob={setJob}
      load={load}
      now={now}
      onChange={onChange}
      onClose={onClose}
    />
  );
}
