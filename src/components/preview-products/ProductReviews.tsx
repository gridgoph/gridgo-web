"use client";
import {
  useCallback,
  useLayoutEffect,
  useEffect,
  useMemo,
  useState,
  type RefObject,
} from "react";
import { notFound, useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { ErrorState } from "@/components/ui/ErrorState";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, getTaxonomy, listAcceptedFileFormats } from "@/lib/api/client";
import type { Taxonomy } from "@/lib/api/types";
import {
  productReviews,
  type PreviewProduct,
  type ReviewDecision,
  type ReviewStatus,
} from "@/lib/api/preview-products";
import { useDesignPreview } from "@/lib/auth/design-preview";
import { useTestOperations } from "@/lib/auth/test-operations";
import { useShopAccess } from "@/lib/auth/shop-access";
import { decide as record, DecisionLanded } from "./recovery";
import { useLeaveGuard } from "./useLeaveGuard";
import { useProductHistory } from "./useProductHistory";
import { Chip, Head, Hint, Lines, Photo, Status } from "./Common";
import {
  changes,
  denied,
  detailLines,
  explain,
  governed,
  missing as productGone,
  modes,
  pricingIssue,
  statuses,
  tarp,
  uncertain,
  type Names,
} from "./model";

export function ProductReviews({ role }: { role: "ops_admin" | "super_admin" }) {
  const preview = useDesignPreview();
  const fenced = useTestOperations();
  const { accountId, worker } = useShopAccess();
  if (preview !== role || fenced || worker) return notFound();
  return <Queue key={JSON.stringify([role, accountId])} />;
}

const columns = (names: Names): DataTableColumn<PreviewProduct>[] => [
  {
    id: "name",
    header: "Product",
    primary: true,
    cell: (r) => (
      <div className="flex items-center gap-3 whitespace-normal">
        <Photo
          src={r.photos[0]?.thumbUrl ?? r.photos[0]?.downloadUrl}
          className="h-14 w-16 shrink-0"
        />
        <strong>{r.draft.name}</strong>
      </div>
    ),
    sortValue: (r) => r.draft.name,
  },
  // The API sends reviewers no shop name or public reference, only this ID.
  {
    id: "supplier",
    header: "Shop ID",
    cell: (r) => r.supplierId,
    sortValue: (r) => r.supplierId,
  },
  {
    id: "pricing",
    header: "Pricing",
    cell: (r) => r.draft.pricing && modes[r.draft.pricing.mode],
  },
  {
    id: "type",
    header: "Type",
    cell: (r) => (
      <div className="whitespace-normal">
        {r.draft.subcategoryCode
          ? (names.types.find((t) => t.code === r.draft.subcategoryCode)?.name ??
            "Unavailable type")
          : "No type chosen yet"}
        {r.approved && r.status !== "approved" && (
          <Hint>Changes an approved product</Hint>
        )}
      </div>
    ),
  },
];
const filters: ReviewStatus[] = ["pending", "needs_revision", "approved"];
type Result = {
  rows: PreviewProduct[];
  chart: Taxonomy;
  names: Names;
  signal: AbortSignal;
};
function Queue() {
  const [status, setStatus] = useState<ReviewStatus>("pending");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const { page: id, push, finish, guard } = useProductHistory("");
  const [closed, setClosed] = useState(false);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const reload = useCallback(() => {
    setResult(undefined);
    finish();
    setError(false);
    setAttempt((n) => n + 1);
  }, [finish]);
  function withdraw() {
    setResult(undefined);
    setClosed(true);
  }
  useLayoutEffect(() => {
    if (closed) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      productReviews(status, signal),
      getTaxonomy(),
      // Only names for the file formats. A review never waits on it to succeed.
      listAcceptedFileFormats().catch(() => undefined),
    ]).then(
      ([rows, chart, formats]) => {
        if (signal.aborted) return;
        setRefreshing(false);
        const names = {
          categories: chart.categories,
          types: chart.subcategories ?? [],
          formats,
        };
        setResult({ rows, chart, names, signal });
      },
      (e) => {
        if (signal.aborted) return;
        if (denied(e)) return withdraw();
        // Only a passing fault may keep the open review on screen.
        if (!uncertain(e) && !(e instanceof ApiError && e.status === 429))
          setResult(undefined);
        setRefreshing(false);
        setError(true);
      },
    );
    return () => controller.abort();
  }, [status, attempt, closed]);
  // Recheck access and the product version without discarding an unchanged review.
  const recheck = useCallback(() => {
    setError(false);
    setRefreshing(true);
    setAttempt((n) => n + 1);
  }, []);
  const row = result?.rows.find((r) => r.id === id);
  const names = result?.names;
  const shown = useMemo(() => (names ? columns(names) : []), [names]);
  const stopped = error && !row;
  useEffect(() => {
    function refresh() {
      if (busy || closed || stopped || document.visibilityState !== "visible") return;
      recheck();
    }
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [busy, closed, stopped, recheck]);
  if (closed)
    return <ErrorState title="Reviews unavailable" body="Check your workspace access." />;
  if (stopped)
    return (
      <ErrorState
        body="Could not load the reviews."
        action={<Button onClick={reload}>Try again</Button>}
      />
    );
  if (!result) return <LoadingBlock label="Loading product reviews…" />;
  if (id && !row)
    return (
      <EmptyState
        title="Review no longer available"
        body="This product has left the queue."
        action={<Button onClick={reload}>Back to reviews</Button>}
      />
    );
  if (row)
    return (
      <Decision
        key={JSON.stringify([row.supplierId, row.id, row.version, row.status])}
        row={row}
        chart={result.chart}
        names={result.names}
        guard={guard}
        busy={busy || refreshing}
        deciding={busy}
        retry={error ? recheck : undefined}
        back={reload}
        decide={async (decision, lost) => {
          if (busy || refreshing || error || result.signal.aborted) return;
          setBusy(true);
          try {
            const updated = await record(row, decision, lost, result.signal);
            if (result.signal.aborted) return;
            setNotice(
              updated.status === "approved"
                ? updated.paused
                  ? "Approved. The product stays hidden."
                  : "Product approved."
                : "Sent back to the shop.",
            );
            reload();
          } catch (e) {
            if (denied(e)) withdraw();
            else throw e;
          } finally {
            setBusy(false);
          }
        }}
      />
    );
  return (
    <div className="grid grid-cols-1 gap-4 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2">
        {filters.map((s) => (
          <Chip
            key={s}
            on={status === s}
            click={() => {
              if (status !== s) {
                setNotice("");
                setStatus(s);
                reload();
              }
            }}
          >
            {statuses[s]}
          </Chip>
        ))}
        <Button
          aria-label="Refresh reviews"
          className="ml-auto"
          size="icon"
          onClick={reload}
        >
          <RefreshCw />
        </Button>
      </div>
      {notice && (
        <p role="status" className="m-0">
          {notice}
        </p>
      )}
      <DataTable
        columns={shown}
        data={result.rows}
        itemLabel="products"
        getRowId={(r) => r.id}
        caption="Product reviews"
        className="rounded-card bg-surface"
        pageSize={25}
        empty={
          <EmptyState
            title="No products here"
            body="Try another review status or refresh the queue."
          />
        }
        rowActions={(r) => (
          <Button
            onClick={() => {
              push(r.id);
              setNotice("");
            }}
          >
            {status === "pending" ? "Review" : "View"}
          </Button>
        )}
      />
    </div>
  );
}

function Decision({
  row,
  chart,
  names,
  guard,
  busy,
  deciding,
  retry,
  decide,
  back,
}: {
  row: PreviewProduct;
  chart: Taxonomy;
  names: Names;
  guard: RefObject<((target: string, delta: number) => boolean) | null>;
  busy: boolean;
  /** A decision is on its way. Its answer must have a screen to land on. */
  deciding: boolean;
  /** Set when the last check failed. Nothing can be decided until one succeeds. */
  retry?: () => void;
  decide: (v: ReviewDecision, lost: ReviewDecision[]) => Promise<void>;
  back: () => void;
}) {
  const d = row.draft;
  const [mapped, setMapped] = useState("");
  const [checked, setChecked] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [leaving, setLeaving] = useState<{ href?: string }>();
  const router = useRouter();
  // Decisions on this version whose replies never came back.
  const [lost, setLost] = useState<ReviewDecision[]>([]);
  // The message now known to have reached the shop.
  const [arrived, setArrived] = useState<string | null>(null);
  const text = reason.trim();
  const typed = row.status === "pending" && !!text && text !== arrived;
  const messages = lost.flatMap((l) => (l.status === "needs_revision" ? l.reason : []));
  const maybeSent = arrived === null && messages.includes(text);
  const hold = useCallback(
    (href?: string) => {
      if (!busy) setLeaving({ href });
    },
    [busy],
  );
  useLeaveGuard(typed || deciding, hold);
  useLayoutEffect(() => {
    guard.current = () => {
      if (deciding) return false;
      if (!typed) return true;
      hold();
      return false;
    };
    return () => {
      guard.current = null;
    };
  }, [guard, deciding, typed, hold]);
  const leave = () => (typed ? hold() : back());
  const category = chart.categories.find(
    (c) => c.code === d.categoryCode && c.active !== false,
  );
  const types = (chart.subcategories ?? []).filter(
    (t) => t.active !== false && !governed(t.code) && t.categoryCode === category?.code,
  );
  const needsMapping = d.custom && !d.subcategoryCode;
  const type = types.find((t) => t.code === (needsMapping ? mapped : d.subcategoryCode));
  const diff = changes(row, names);
  const missing = loaded.length !== d.photoFileIds.length || !loaded.length;
  const issue = row.paperDestination
    ? "The shop manages this service in Paper and prices."
    : !type
      ? "Choose an active product type in this category."
      : type.code === tarp && !d.pricing?.printerMaxWidthFeet
        ? "Tarpaulins require the printer width."
        : pricingIssue({ ...d, subcategoryCode: type.code });
  async function send(v: ReviewDecision) {
    setError("");
    const unanswered = [...lost];
    try {
      await decide(v, unanswered);
    } catch (e) {
      setLost(unanswered);
      const gone = productGone(e);
      const landed = e instanceof DecisionLanded ? e.item : undefined;
      if (landed?.status === "needs_revision") setArrived(landed.reason);
      setError(
        landed
          ? (landed.status === "approved"
              ? "Your earlier approval went through."
              : "Your earlier message reached the shop.") +
              " Your latest choice was not sent."
          : gone
            ? "This product is no longer available to review." +
              (unanswered.length
                ? " We could not confirm your last decision."
                : " Your message was not sent.")
            : uncertain(e)
              ? "Could not confirm your decision. Try again and we’ll check whether it went through."
              : explain(e),
      );
      setStale(!!landed || gone || (e instanceof ApiError && e.code === "product_stale"));
    }
  }
  return (
    <fieldset
      disabled={busy}
      className="grid min-w-0 grid-cols-1 items-start gap-4 border-0 p-0 [overflow-wrap:anywhere] lg:grid-cols-2"
    >
      {retry && (
        <ErrorState
          className="lg:col-span-2"
          title="Could not refresh this review"
          body="Your message is still here. Try again before you approve or send back."
          action={<Button onClick={retry}>Try again</Button>}
        />
      )}
      <div className="grid min-w-0 gap-3">
        <Head
          title={d.name}
          sub={
            "Shop ID " +
            row.supplierId +
            " · " +
            (category?.name ?? "Unavailable category")
          }
          back={leave}
        />
        <Status row={row} />
        {row.reason && <p className="whitespace-pre-wrap text-error">{row.reason}</p>}
        {row.photos.map((p, i) => (
          <div key={p.fileId} className="gg-card grid gap-2">
            <strong>{i ? "Photo " + (i + 1) : "Cover"}</strong>
            {p.downloadUrl || p.mediumUrl ? (
              // Load each private image directly before allowing the photo attestation.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                referrerPolicy="no-referrer"
                className="max-h-[28rem] w-full rounded-xl object-contain"
                alt={"Product photo " + (i + 1)}
                src={p.downloadUrl ?? p.mediumUrl}
                onLoad={() => setLoaded((ids) => [...new Set([...ids, p.fileId])])}
                onError={() => setLoaded((ids) => ids.filter((id) => id !== p.fileId))}
              />
            ) : (
              <Hint>Photo unavailable. Refresh to try again.</Hint>
            )}
          </div>
        ))}
      </div>
      <div className="grid min-w-0 gap-3">
        {diff.length > 0 && (
          <section className="gg-card">
            <strong>Changes to the approved product</strong>
            <Lines lines={diff} />
          </section>
        )}
        <section className="gg-card">
          <strong>
            {needsMapping ? "New product type" : (type?.name ?? "Unavailable type")}
          </strong>
          <Lines lines={detailLines(d, names)} />
        </section>
        {row.status === "pending" && (
          <section className="gg-card grid grid-cols-1 gap-3">
            {needsMapping && (
              <>
                <strong>Match to a type in {category?.name}</strong>
                <div className="flex flex-wrap gap-2">
                  {types.map((t) => (
                    <Chip
                      key={t.code}
                      on={mapped === t.code}
                      click={() => setMapped(t.code)}
                    >
                      {t.name}
                    </Chip>
                  ))}
                </div>
              </>
            )}
            {issue && <Hint>{issue}</Hint>}
            <label className="flex min-h-11 items-center gap-3">
              <Checkbox
                disabled={missing}
                checked={checked}
                onCheckedChange={(v) => setChecked(v === true)}
              />
              I checked every photo for logos, watermarks and shop names. All are clear.
            </label>
            {missing && (
              <Hint>
                All photos must load before approval. Refresh if an image is missing.
              </Hint>
            )}
            <Button
              variant="primary"
              disabled={stale || !!retry || missing || !checked || !!issue}
              onClick={() =>
                void send({
                  status: "approved",
                  photosUnbranded: true,
                  ...(needsMapping ? { subcategoryCode: mapped } : {}),
                })
              }
            >
              Approve product
            </Button>
            <label className="grid gap-2 font-bold">
              What should the shop change?
              <Textarea
                className="font-normal"
                value={reason}
                maxLength={2000}
                onChange={(e) => setReason(e.target.value)}
                placeholder="The shop will read your message."
              />
            </label>
            <Button
              disabled={stale || !!retry || !reason.trim()}
              onClick={() =>
                void send({ status: "needs_revision", reason: reason.trim() })
              }
            >
              Send back
            </Button>
            {error && (
              <p className="text-error" role="alert">
                {error}
              </p>
            )}
          </section>
        )}
        <Button onClick={leave}>Reload queue</Button>
      </div>
      <Dialog
        open={!!leaving}
        onOpenChange={(open) => {
          if (!open) setLeaving(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {maybeSent ? "Leave without confirming?" : "Leave without sending?"}
          </DialogTitle>
          <DialogDescription>
            {maybeSent
              ? "We could not confirm your message. It may have reached the shop. Look for this product under Needs changes."
              : messages.length
                ? "Your latest message has not been sent and will be lost. An earlier one may have reached the shop."
                : "Your message to the shop has not been sent and will be lost."}
          </DialogDescription>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={() => {
              const href = leaving?.href;
              setLeaving(undefined);
              if (href) router.push(href);
              else back();
            }}
          >
            Discard message
          </Button>
          <Button onClick={() => setLeaving(undefined)}>Keep writing</Button>
        </DialogContent>
      </Dialog>
    </fieldset>
  );
}
