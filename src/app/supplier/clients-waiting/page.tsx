"use client";

import { FileText, Ruler } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

import { useMyShopStatus } from "@/components/my-shop/useMyShopStatus";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { toast } from "@/components/ui/toast";
import { isApiError } from "@/lib/api/client";
import { getClientsWaiting } from "@/lib/api/shop-status";
import type { ClientsWaiting } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { useLiveReload } from "@/lib/live/useLiveReload";
import { useSerializedLoad } from "@/lib/live/useSerializedLoad";
import type { OpenFor } from "@/lib/my-shop-status";

const JOBS = "/supplier/jobs";
const planNames = {
  whiteprint: "Whiteprint",
  blue_ink: "Blue ink",
  blue_paper: "Blue paper",
};
const durations = { 60: "1 hour", 180: "3 hours", midnight: "Rest of day" };

function WaitingJob({ job }: { job: ClientsWaiting["clients"][number] }) {
  const { productType, paper, quantity, planType, colour, distanceMeters } = job;
  const plans = productType === "plans";
  const Icon = plans ? Ruler : FileText;
  const unit = plans ? "sheet" : "page";
  const size =
    paper === "short" ? "Short" : paper === "long" ? "Long" : paper.toUpperCase();
  const amount = `${quantity} ${unit}${quantity === 1 ? "" : "s"}`;
  const specs = plans
    ? [
        amount,
        planType ? `${size} ${planNames[planType]}` : size,
        colour === "colour" && "colour",
      ]
    : [amount, colour === "bw" ? "B&W" : "colour", size];
  return (
    <li className="rounded-card border-outline bg-surface flex items-center gap-3 border px-4 py-3">
      <span className="bg-surface-variant rounded-field grid size-11 shrink-0 place-items-center">
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-body-lg m-0 font-bold">
          {plans ? "Plans" : "Document printing"}
        </h3>
        <p className="text-body text-text-secondary m-0">
          {specs.filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="text-right">
        <div className="text-body font-bold tabular-nums">
          {distanceMeters < 1000 ? `${distanceMeters} m` : `${distanceMeters / 1000} km`}
        </div>
        <span className="text-caption text-text-secondary">
          <span className="sr-only">Needed </span>Now
        </span>
      </div>
    </li>
  );
}

function OpenShop() {
  const router = useRouter();
  const { state, busy, message, save, reload } = useMyShopStatus();
  const [choice, setChoice] = useState<OpenFor>(60);
  const options = state.kind === "ready" ? (state.status.openOptions ?? []) : [];
  const selected = options.includes(choice) ? choice : options[0];
  const saved = message?.tone === "ok";
  const open = state.kind === "ready" && state.status.isOpenNow;

  useEffect(() => {
    if (saved) {
      toast.add({
        type: "success",
        title: open ? "Your shop is open" : "Opening time saved",
      });
      router.replace(JOBS);
    }
  }, [router, saved, open]);

  return (
    <div className="flex flex-col gap-3">
      {state.kind === "loading" ? <LoadingBlock label="Loading opening times…" /> : null}
      {state.kind === "unsupported" || (state.kind === "ready" && !selected) ? (
        <p className="text-body text-text-secondary m-0">
          Timed opening is unavailable for this shop.
        </p>
      ) : null}
      {state.kind === "failed" ? (
        <ErrorState
          title="Could not load opening times"
          body="Check your connection and try again."
          action={<Button onClick={() => void reload()}>Try again</Button>}
        />
      ) : null}
      {selected ? (
        <>
          <FieldSet>
            <FieldLegend>Open for</FieldLegend>
            <RadioGroup
              aria-label="Open for"
              className="flex flex-wrap"
              disabled={busy || saved}
              value={selected}
              onValueChange={(value) => setChoice(value as OpenFor)}
            >
              {options.map((option) => (
                <FieldLabel
                  key={option}
                  className="min-h-11 cursor-pointer items-center rounded-full border px-3"
                >
                  <RadioGroupItem value={option} />
                  {durations[option]}
                </FieldLabel>
              ))}
            </RadioGroup>
          </FieldSet>
          {message?.tone === "error" ? (
            <p role="alert" className="text-error m-0">
              {message.text}
            </p>
          ) : null}
          <Button
            variant="primary"
            disabled={busy || saved}
            onClick={() => void save({ openFor: selected })}
          >
            {busy ? "Opening…" : "Open now and take jobs"}
          </Button>
        </>
      ) : null}
      <Button
        variant="ghost"
        disabled={busy || saved}
        onClick={() => router.replace(JOBS)}
      >
        Not today
      </Button>
    </div>
  );
}

function WaitingList({ staff }: { staff: boolean }) {
  const router = useRouter();
  const [list, setList] = useState<ClientsWaiting | "unavailable" | null>();
  const load = useSerializedLoad(
    useCallback(async () => {
      try {
        const next = await getClientsWaiting();
        setList(Array.isArray(next?.clients) ? next : null);
      } catch (error) {
        if (isApiError(error) && [403, 404, 405].includes(error.status)) {
          setList("unavailable");
          return;
        }
        setList(null);
      }
    }, []),
  );
  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);
  useLiveReload(["notifications", "availability", "catalog", "settings"], load);
  useEffect(() => {
    if (list === "unavailable") router.replace(JOBS);
  }, [list, router]);

  const back = <Button onClick={() => router.replace(JOBS)}>Back to Jobs</Button>;
  if (list === undefined || list === "unavailable")
    return <LoadingBlock label="Loading clients waiting…" />;
  if (!list)
    return (
      <ErrorState
        title="Could not load clients waiting"
        body="Check your connection and try again."
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void load()}>Try again</Button>
            <Button variant="ghost" onClick={() => router.replace(JOBS)}>
              Not today
            </Button>
          </div>
        }
      />
    );
  if (!list.clients.length)
    return (
      <EmptyState
        title="These clients found a shop"
        body="No clients near you are waiting to print right now."
        action={back}
      />
    );
  return (
    <>
      <div className="gg-card flex items-center gap-4" aria-live="polite">
        <span className="text-display tabular-nums">{list.count}</span>
        <div>
          <h2 className="text-h3 m-0">
            {list.count === 1
              ? "client near you wants to print"
              : "clients near you want to print"}
          </h2>
          <p className="text-body text-text-secondary m-0">
            {list.closed
              ? "You're closed. Open now and they can send to you."
              : "You're open. Clients near you can send to you."}
          </p>
        </div>
      </div>
      <ul
        aria-label="Nearby print jobs"
        className="m-0 flex list-none flex-col gap-2 p-0"
      >
        {list.clients.map((job, index) => (
          <WaitingJob key={index} job={job} />
        ))}
      </ul>
      <p className="text-caption text-text-muted m-0">
        Client names stay hidden until they send you the job. Other open shops nearby can
        take these too.
      </p>
      {!list.closed ? (
        back
      ) : staff ? (
        <>
          <p className="text-body text-text-muted m-0 text-center">
            Only the owner can open the shop
          </p>
          <Button variant="ghost" onClick={() => router.replace(JOBS)}>
            Not today
          </Button>
        </>
      ) : (
        <OpenShop />
      )}
    </>
  );
}

export default function ClientsWaitingPage() {
  const { shop, accountId, role, worker, staff } = useShopAccess();
  const scope = JSON.stringify([shop?.id, accountId, role, worker?.pinStaffId]);
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
      <WaitingList key={scope} staff={staff} />
    </div>
  );
}
