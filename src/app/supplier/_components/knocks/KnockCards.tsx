"use client";

import Link from "next/link";
import { AnswerRing, regularMinutesLeft } from "@/components/shop/AnswerClock";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ShopKnock } from "@/lib/api/types";
import { FirstOfferCard, INK, LINK } from "../today/DoThisFirst";
import { OfferCard } from "../express/ExpressJobCard";
import { useKnocks } from "./useKnocks";

const planTypes = {
  whiteprint: "Whiteprint",
  blue_ink: "Blue ink",
  blue_paper: "Blue paper",
};

export function jobFacts({ job }: ShopKnock) {
  const plans = job.productType === "plans";
  const unit = plans ? "sheet" : "page";
  const descriptions = job.items.map((item) => {
    const type = item.planType && planTypes[item.planType];
    const colour =
      item.colour === "colour" ? "Colour" : !plans && item.colour === "bw" ? "B&W" : null;
    return [type, colour].filter(Boolean).join(" · ");
  });
  const mixed = new Set(descriptions).size > 1;
  return {
    product: [plans ? "Plans" : "Documents", !mixed && descriptions[0]]
      .filter(Boolean)
      .join(" · "),
    sizes: job.items.map(({ paper, quantity }, i) => {
      const size =
        paper === "short" ? "Short" : paper === "long" ? "Long" : paper.toUpperCase();
      return [
        mixed && descriptions[i],
        size,
        `${quantity} ${unit}${quantity === 1 ? "" : "s"}`,
      ]
        .filter(Boolean)
        .join(" · ");
    }),
    method: job.fulfillmentMode === "delivery" ? "Delivery" : "Pick up at your shop",
  };
}

export function KnockClock({
  knock,
  now,
  yellow,
}: {
  knock: ShopKnock;
  now: number;
  yellow?: boolean;
}) {
  const end = Date.parse(knock.expiresAt);
  const duration = end - Date.parse(knock.createdAt);
  const minutesLeft = regularMinutesLeft(end - now);
  return (
    <AnswerRing
      surface={yellow ? "yellow" : "default"}
      view={{
        kind: "regular",
        minutesLeft,
        fraction: Math.min(1, (end - now) / duration),
        windowSeconds: duration / 1000,
        expired: false,
        display: String(minutesLeft),
        unit: "min",
        primaryLabel: "to answer",
        secondaryLabel: "Express knock",
        ariaLabel: `${minutesLeft} ${minutesLeft === 1 ? "minute" : "minutes"} left to answer`,
      }}
    />
  );
}

export function KnockCards({
  read,
  compact = false,
  first = false,
}: {
  read: ReturnType<typeof useKnocks>;
  compact?: boolean;
  first?: boolean;
}) {
  const { waiting, now, reload, error } = read;
  if (error)
    return (
      <div role="alert" className="text-body flex flex-wrap items-center gap-3">
        {error}
        <Button onClick={() => void reload()}>Try again</Button>
      </div>
    );
  return (compact ? waiting.slice(0, 1) : waiting).map((knock) => {
    const { product, sizes, method } = jobFacts(knock);
    const summary = `${product} · ${sizes[0]}${sizes.length > 1 ? ` + ${sizes.length - 1} more` : ""} · ${method}`;
    const see = (
      <Link
        className={cn(buttonVariants({ variant: "default" }), first && INK)}
        href={`/supplier/jobs/knocks/${encodeURIComponent(knock.id)}`}
      >
        See the job
      </Link>
    );
    const more =
      compact && waiting.length > 1 ? (
        <Link
          className={first ? LINK : buttonVariants({ variant: "link" })}
          href="/supplier/jobs"
        >
          All {waiting.length} knocks
        </Link>
      ) : null;
    const clock = <KnockClock knock={knock} now={now} yellow={first} />;
    if (first)
      return (
        <FirstOfferCard
          key={knock.id}
          headline="A client is knocking"
          sub={summary}
          clock={clock}
          actions={see}
          links={more}
        />
      );
    return (
      <OfferCard key={knock.id} stage="knock" label="Express knock">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 className="text-h3 text-text-primary m-0">A client is knocking</h2>
          <p className="text-body text-text-secondary m-0">{summary}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {clock}
          <div className="flex flex-col items-center">
            {see}
            {more}
          </div>
        </div>
      </OfferCard>
    );
  });
}

export function JobKnocks({ compact = false }: { compact?: boolean }) {
  return <KnockCards read={useKnocks()} compact={compact} />;
}
