"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowLeft, FileText } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { acceptShopKnock, declineShopKnock, isApiError } from "@/lib/api/client";
import type { ShopKnock } from "@/lib/api/types";
import { useShopAccess } from "@/lib/auth/shop-access";
import { formatPhp } from "@/lib/format";
import { ActionLabel, OfferCard } from "../express/ExpressJobCard";
import { jobFacts, KnockClock } from "./KnockCards";
import { rememberKnockOrder } from "./knockOrder";
import { useKnocks } from "./useKnocks";

const answered = "Someone on your team already answered.";
const withdrawn = "This client found another shop";
const expired = "Time to answer ran out. The client can try another shop.";
const missing = "This request is no longer available.";
const jobUrl = (id: string) => `/supplier/jobs/${encodeURIComponent(id)}`;

function refusal(err: unknown) {
  if (isApiError(err)) {
    switch (err.code) {
      case "knock_price_changed":
        return "GRIDGO couldn’t confirm your list price. You can’t take this job.";
      case "shop_new_jobs_paused":
        return "New jobs are paused for your shop.";
      case "express_shop_unavailable":
      case "supplier_not_approved":
        return "Your shop can’t take this Express job right now.";
    }
  }
  return "Could not confirm your answer. Check your connection and reload before trying again.";
}

type Result = { message: string; orderId?: string };

function closedResult(
  knock: ShopKnock | undefined,
  now: number,
  error?: string,
): Result | undefined {
  if (!knock) return { message: error ?? missing };
  if (knock.status === "withdrawn") return { message: withdrawn };
  if (
    knock.status === "expired" ||
    (knock.status === "waiting" && Date.parse(knock.expiresAt) <= now)
  ) {
    return { message: expired };
  }
  if (knock.status !== "waiting") return { message: answered, orderId: knock.orderId };
}

export function KnockPanel({ id }: { id: string }) {
  const router = useRouter();
  const access = useShopAccess();
  const { knock, loading, error, now, reload } = useKnocks(id);
  const [result, setResult] = useState<Result>();
  const [failed, setFailed] = useState<string>();
  const [pending, setPending] = useState<"accept" | "decline">();
  const lock = useRef(false);

  async function answer(action: "accept" | "decline") {
    if (lock.current || !knock) return;
    if (Date.parse(knock.expiresAt) <= Date.now()) {
      setResult({ message: expired });
      return;
    }
    lock.current = true;
    setPending(action);
    setFailed(undefined);
    try {
      if (action === "accept") {
        const { orderId, order } = await acceptShopKnock(id);
        rememberKnockOrder(access, order);
        setResult({ message: "Confirm the Express job now.", orderId });
        router.replace(jobUrl(orderId));
      } else {
        await declineShopKnock(id);
        setResult({ message: "The client knows you can’t take it today." });
      }
    } catch (err) {
      if (isApiError(err)) {
        switch (err.code) {
          case "knock_already_answered":
            setResult({ message: answered, orderId: err.detail<string>("orderId") });
            return;
          case "knock_expired":
            setResult({ message: expired });
            return;
          case "knock_withdrawn":
            setResult({ message: withdrawn });
            return;
          case "knock_unavailable":
            setResult({ message: missing });
            return;
        }
        if (
          err.status === 404 ||
          (err.status === 403 && err.code !== "supplier_not_approved")
        ) {
          setResult({ message: missing });
          return;
        }
      }
      setFailed(refusal(err));
    } finally {
      lock.current = false;
      setPending(undefined);
    }
  }

  if (loading) return <LoadingBlock label="Loading the job…" />;
  const closed = result ?? (pending ? undefined : closedResult(knock, now, error));
  const facts = knock && jobFacts(knock);
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
      <Link
        className={buttonVariants({ variant: "ghost", className: "self-start" })}
        href="/supplier/jobs"
      >
        <ArrowLeft data-icon="inline-start" aria-hidden />
        All jobs
      </Link>
      {closed ? (
        <section className="gg-card flex flex-col items-start gap-4">
          <h2 className="text-h3 m-0" role="status">
            {closed.message}
          </h2>
          {closed.orderId ? (
            <Link
              className={buttonVariants({ variant: "primary" })}
              href={jobUrl(closed.orderId)}
            >
              Open the job
            </Link>
          ) : null}
          {error && !result ? (
            <Button onClick={() => void reload()}>Try again</Button>
          ) : null}
        </section>
      ) : knock && facts ? (
        <OfferCard stage="knock" stacked label="Express knock">
          <div className="flex items-center gap-3">
            <span
              className="bg-surface-variant text-text-primary flex size-12 shrink-0 items-center justify-center rounded-card"
              aria-hidden
            >
              <FileText className="size-6" />
            </span>
            <div>
              <h2 className="text-h2 text-text-primary m-0">Can you take this job?</h2>
              <p className="text-body text-text-secondary m-0">
                You’re closed. The client asked you directly.
              </p>
            </div>
          </div>
          <dl className="divide-outline text-body m-0 divide-y">
            {[
              ["Job", facts.product],
              ["Size and qty", facts.sizes.join("\n")],
              ["Get it", facts.method],
              ["Needed", "Now"],
              [
                "Your price",
                <span key="price">
                  <span className="gg-shop-num">{formatPhp(knock.listPriceMinor)}</span>{" "}
                  <span className="text-text-secondary">· from your list</span>
                </span>,
              ],
            ].map(([label, value]) => (
              <div key={String(label)} className="flex justify-between gap-3 py-3">
                <dt className="text-text-secondary shrink-0">{label}</dt>
                <dd className="text-text-primary m-0 text-right whitespace-pre-line">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap items-center gap-4">
            <KnockClock knock={knock} now={now} />
            <p className="text-body text-text-secondary m-0 min-w-40 flex-1">
              Client name and file show once you say yes. Answer in{" "}
              {Math.round(
                (Date.parse(knock.expiresAt) - Date.parse(knock.createdAt)) / 60000,
              )}{" "}
              min or the client is told you&apos;re unavailable.
            </p>
          </div>
          {failed ? (
            <div
              role="alert"
              className="text-error text-body flex flex-wrap items-center gap-3"
            >
              {failed}
              <Button
                onClick={async () => {
                  await reload();
                  setFailed(undefined);
                }}
              >
                Reload
              </Button>
            </div>
          ) : null}
          <Button
            disabled={!!pending || !!failed}
            className="h-16"
            variant="primary"
            onClick={() => void answer("accept")}
          >
            {pending === "accept" ? (
              "Opening job…"
            ) : (
              <ActionLabel verb="Yes, I'll take it" local="Opens the job for you only" />
            )}
          </Button>
          <Button disabled={!!pending} size="lg" onClick={() => void answer("decline")}>
            {pending === "decline" ? "Sending…" : "Not today"}
          </Button>
        </OfferCard>
      ) : (
        <LoadingBlock label="Sending your answer…" />
      )}
    </div>
  );
}
