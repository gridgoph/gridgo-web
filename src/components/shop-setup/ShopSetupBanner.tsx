"use client";

import Link from "next/link";
import { Circle, CircleCheck, Clock, BellRing, RefreshCw } from "lucide-react";
import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { isApiError } from "@/lib/api/client";
import { shopSetup } from "@/lib/api/shop-setup";
import type { ShopSetupStep } from "@/lib/api/types";
import { useSetupScope } from "./useSetupScope";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { navForRole } from "@/lib/nav";
import { cn } from "@/lib/utils";

const steps = {
  hours: {
    label: "Opening hours",
    title: "Set your opening hours",
    tag: "Needed for the map",
    body: "Clients only see you as open during these hours.",
    hint: "Ibutang ang oras sa imong tindahan.",
    action: "Set hours now · 1 min",
    path: "/supplier/shop-hours",
  },
  prices: {
    label: "Your prices",
    title: "Set your prices",
    tag: "Recommended",
    body: "Use GRIDGO market prices where available, or set your own. You can change them anytime.",
    hint: "Ibutang ang imong presyo.",
    action: "Set my prices · 2 min",
    path: "/supplier/paper-prices",
  },
  payoutQr: {
    label: "Payout QR",
    title: "Add your payout QR",
    tag: "Needed to get paid",
    body: "Upload your e-wallet or bank QR so GRIDGO can send your earnings.",
    hint: "I-upload ang imong QR.",
    action: "Upload QR · 1 min",
    path: "/supplier/payout-account",
  },
  photo: {
    label: "Shop photo",
    title: "Add a photo of your shopfront",
    tag: "Recommended",
    body: "Clients find you faster when they know what to look for.",
    hint: "Show the sign and the door.",
    action: "Add a photo · 1 min",
    // The reviewed photo editor ships independently of the checklist.
    path: navForRole("supplier", { designPreview: true }).find(
      (item) => item.id === "supplier-shop-photos" && item.ready,
    )?.href,
  },
};

export function StepIcon({ step }: { step: ShopSetupStep }) {
  if (step === "hours") return <Clock aria-hidden className="size-8" />;
  return (
    <span
      aria-hidden
      className="gg-setup-icon size-10"
      style={
        {
          backgroundImage: `var(--setup-icon, url(/shop-setup/${step}-light.svg))`,
          "--dark-icon": `url(/shop-setup/${step}-dark.svg)`,
        } as React.CSSProperties
      }
    />
  );
}

type OwnerRead = Awaited<ReturnType<typeof shopSetup>> | "unavailable" | null | undefined;
type QueueCheck = "checking" | "Jobs" | "Knocks" | "Jobs and Knocks";
type SetupRead = {
  queue?: QueueCheck;
  setup: OwnerRead;
  saving: boolean;
  failed: boolean;
  load: (snooze?: boolean) => Promise<void>;
};

const SetupContext = createContext<SetupRead | null>(null);

/** A quiet job list alone cannot rule out a pre-order or a waiting Knock. */
export function useNoWorkWaiting() {
  const setup = useContext(SetupContext)?.setup;
  return setup !== "unavailable" && setup?.jobWaiting === false;
}

// Derive the card and headline from the same result. A legacy summary
// confirms there is an open request but cannot say who should reply.
function requestNotice({ setup, queue }: SetupRead) {
  if (setup === "unavailable")
    return {
      heading: "Request status unavailable",
      title: "Could not check " + (queue ?? "requests"),
      body: queue
        ? "The board may be out of date. Check again to see your latest work."
        : "Check again or open the GRIDGO shop app to see if anyone is waiting.",
    };
  if (!setup?.jobWaiting) return;
  if ("turnUnknown" in setup && setup.turnUnknown)
    return {
      heading: "Active request",
      title: "You have an open request",
      body: "Open the GRIDGO shop app to check its status.",
    };
  return {
    heading: "Request waiting",
    title: "A request needs your reply",
    body: "Open the GRIDGO shop app to see the request and reply.",
  };
}

export function useRequestHeading() {
  const read = useContext(SetupContext);
  if (!read) return;
  return read.setup === undefined ? "Checking for work…" : requestNotice(read)?.heading;
}

/** The heading and banner share one check for the current membership. */
export function ShopSetupCheck({
  enabled,
  queue,
  children,
}: {
  enabled: boolean;
  queue?: QueueCheck;
  children: ReactNode;
}) {
  const { key, shopId, blocked } = useSetupScope(true);
  return shopId && !blocked ? (
    <SetupReader key={key} shopId={enabled ? shopId : undefined} queue={queue}>
      {children}
    </SetupReader>
  ) : (
    children
  );
}

function SetupReader({
  shopId,
  queue,
  children,
}: {
  shopId?: string;
  queue?: QueueCheck;
  children: ReactNode;
}) {
  const [setup, setSetup] = useState<OwnerRead>();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const active = useRef<AbortController | null>(null);
  const writing = useRef<{ refresh: boolean } | null>(null);
  const load = useCallback(
    async function load(snooze = false): Promise<void> {
      if (!shopId) return;
      // A notification can arrive after the server has computed the snooze
      // response. Coalesce those refreshes without interrupting the write.
      if (writing.current) {
        if (!snooze) writing.current.refresh = true;
        return;
      }
      active.current?.abort();
      const request = new AbortController();
      active.current = request;
      const write = snooze ? { refresh: false } : null;
      if (write) {
        writing.current = write;
        setSaving(true);
      } else {
        setSetup(undefined);
      }
      try {
        const next = await shopSetup(shopId, request.signal, snooze);
        if (request.signal.aborted) return;
        if (!write?.refresh) setSetup(next);
        if (snooze || !("show" in next) || !next.show) setFailed(false);
      } catch (error) {
        if (request.signal.aborted) return;
        if (
          isApiError(error) &&
          ([401, 403].includes(error.status) ||
            (error.status === 404 && error.code === "not_found"))
        ) {
          setSetup(null);
          return;
        }
        if (!snooze) setSetup("unavailable");
        setFailed(snooze);
      } finally {
        if (write && writing.current === write) {
          writing.current = null;
          setSaving(false);
        }
      }
      if (write?.refresh) await load();
    },
    [shopId],
  );

  useLiveReload(
    ["jobs", "orders", "notifications", "catalog", "payouts", "settings"],
    () => load(),
  );
  useEffect(() => {
    if (!shopId) {
      // Re-enabling a reader must start in the pending state, including
      // when a queue failed during a snooze request.
      setSetup(undefined);
      writing.current = null;
      setSaving(false);
      return;
    }
    void load();
    function foreground() {
      if (document.visibilityState === "visible") void load();
    }
    document.addEventListener("visibilitychange", foreground);
    window.addEventListener("online", foreground);
    return () => {
      active.current?.abort();
      document.removeEventListener("visibilitychange", foreground);
      window.removeEventListener("online", foreground);
    };
  }, [load, shopId]);
  const snoozedUntil =
    setup && setup !== "unavailable" && "snoozedUntil" in setup
      ? setup.snoozedUntil
      : null;
  useEffect(() => {
    if (!snoozedUntil) return;
    const delay = Date.parse(snoozedUntil) - Date.now();
    const timer = setTimeout(() => void load(), Math.max(delay, 1000));
    return () => clearTimeout(timer);
  }, [load, snoozedUntil]);

  const result = queue === "checking" ? undefined : queue ? "unavailable" : setup;
  return (
    <SetupContext.Provider
      value={shopId || queue ? { setup: result, queue, saving, failed, load } : null}
    >
      {children}
    </SetupContext.Provider>
  );
}

export function ShopSetupBanner({
  children,
  onRefresh,
}: {
  children: ReactNode;
  onRefresh?: () => void;
}) {
  const read = useContext(SetupContext);
  const [skipPrices, setSkipPrices] = useState(false);
  if (!read) return children;
  const { setup, saving, failed, load } = read;
  if (setup === undefined) return <p role="status">Checking requests…</p>;
  const notice = requestNotice(read);
  if (notice)
    return (
      <section className="gg-card flex shrink-0 flex-wrap items-center gap-3 p-4">
        <span className="bg-action-yellow text-action-yellow-on grid size-12 place-items-center rounded-2xl">
          <BellRing aria-hidden />
        </span>
        <div role="status" className="min-w-0 flex-1 basis-52">
          <h3 className="text-h3 m-0">{notice.title}</h3>
          <p className="text-body text-text-secondary m-0">{notice.body}</p>
        </div>
        <Button
          className="w-full sm:w-auto"
          onClick={() => {
            void load();
            onRefresh?.();
          }}
        >
          <RefreshCw aria-hidden />
          Check again
        </Button>
      </section>
    );
  if (
    !setup ||
    setup === "unavailable" ||
    !("show" in setup) ||
    !setup.show ||
    setup.jobWaiting !== false ||
    setup.complete ||
    setup.snoozedUntil ||
    !setup.current
  )
    return children;
  // This is a local shortcut. Only the server can tick a step or snooze it.
  const next =
    setup.current === "prices"
      ? setup.steps.find(
          ({ key, done }) => !done && (key === "payoutQr" || key === "photo"),
        )?.key
      : undefined;
  const selected = skipPrices && next ? next : setup.current;
  const number =
    selected === setup.current && setup.currentNumber != null
      ? setup.currentNumber
      : setup.steps.findIndex((item) => item.key === selected) + 1;
  const step = steps[selected];
  return (
    <section
      className="gg-card flex shrink-0 flex-col gap-3 p-4"
      aria-labelledby="shop-setup-heading"
    >
      <div className="text-body text-text-secondary flex items-center gap-3">
        {number} of {setup.total} · shop setup
        <span aria-hidden className="flex flex-1 gap-1">
          {setup.steps.map(({ key }, index) => (
            <span
              key={key}
              className={cn(
                "h-1 flex-1 rounded-full",
                index < number ? "bg-action-yellow" : "bg-border",
              )}
            />
          ))}
        </span>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="bg-surface-variant grid size-14 shrink-0 place-items-center rounded-2xl">
          <StepIcon step={selected} />
        </div>
        <div className="flex flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h2 id="shop-setup-heading" className="text-h2 m-0">
              {step.title}
            </h2>
            <strong
              className={cn(
                "rounded-full px-2 py-0.5 text-xs uppercase",
                selected === "payoutQr"
                  ? "bg-destructive/10 text-destructive"
                  : "bg-action-yellow/25",
              )}
            >
              {step.tag}
            </strong>
          </div>
          <p className="text-body text-text-secondary m-0">{step.body}</p>
          <p className="text-caption text-text-muted m-0">{step.hint}</p>
        </div>
        <div className="grid">
          {step.path ? (
            <Link
              className={buttonVariants({ variant: "primary", size: "lg" })}
              href={`${step.path}?setup=${selected}`}
            >
              {step.action}
            </Link>
          ) : (
            <p className="text-caption text-text-secondary m-0 max-w-52">
              Photo uploads aren’t available here yet. You can finish this step later.
            </p>
          )}
          {next && (
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => setSkipPrices(!skipPrices)}
            >
              {skipPrices
                ? "Back to prices"
                : next === "payoutQr"
                  ? "Next: payout QR"
                  : "Next: shop photo"}
            </Button>
          )}
          <Button
            variant="ghost"
            className="underline underline-offset-2"
            disabled={saving}
            onClick={() => {
              setSkipPrices(false);
              void load(true);
            }}
          >
            {saving ? "Saving…" : "Remind me later"}
          </Button>
        </div>
      </div>
      {failed && (
        <p role="alert" className="text-body m-0">
          Could not save your reminder. Try again.
        </p>
      )}
      <ul
        aria-label={`${setup.completed} of ${setup.total} done`}
        className="border-border text-caption m-0 grid list-none gap-2 border-t p-0 pt-3 sm:flex sm:flex-wrap sm:gap-x-5"
      >
        {setup.steps.map(({ key, done }) => {
          const current = selected === key;
          const Icon = done ? CircleCheck : Circle;
          return (
            <li
              key={key}
              className="flex items-center gap-2"
              aria-current={current ? "step" : undefined}
            >
              <Icon
                aria-hidden
                className={cn(
                  "size-4",
                  done
                    ? "gg-sign-success"
                    : current
                      ? "text-action-yellow"
                      : "text-text-muted",
                )}
              />
              {done && <span className="sr-only">Done </span>}
              {current ? <strong>{steps[key].label}</strong> : steps[key].label}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
