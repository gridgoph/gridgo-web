"use client";
import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  ChevronRight,
  Coins,
  Files,
  Plus,
  RefreshCw,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import {
  productApi,
  type ProductApi,
  type Choices,
  type PreviewProduct,
  type ProductDraft,
} from "@/lib/api/preview-products";
import { ApiError } from "@/lib/api/client";
import { Controls, Chip, Field, Head, Hint, Photo, Status, Toggle } from "./Common";
import { deleteWarning, Editor, type Outcome } from "./Editor";
import { Picker } from "./Picker";
import { createCopier, createStarter, createSwitch, type Lost } from "./recovery";
import { useProductHistory } from "./useProductHistory";
import {
  art,
  emptyPick,
  repick,
  type Pick,
  denied,
  explain,
  income,
  missing,
  notLive,
  paperHref,
  serviceLive,
  standing,
  timeLabel,
  uncertain,
} from "./model";

type BoardData = { api: ProductApi; choices: Choices; rows: PreviewProduct[] };
export function Products({
  shopId,
  scope,
  name,
}: {
  shopId: string;
  /** Tells this person's shop from the same shop opened by someone else. */
  scope: string;
  name?: string;
}) {
  const [data, setData] = useState<BoardData>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [closed, setClosed] = useState(false);
  const withdraw = useCallback(() => {
    setClosed(true);
    setData(undefined);
  }, []);
  useLayoutEffect(() => {
    if (closed) return;
    const controller = new AbortController();
    const api = productApi(shopId, controller.signal);
    Promise.all([api.list(), api.choices()]).then(
      ([rows, choices]) => {
        if (!controller.signal.aborted) setData({ api, rows, choices });
      },
      (e) => {
        if (!controller.signal.aborted) {
          if (denied(e)) withdraw();
          else setError(true);
        }
      },
    );
    return () => controller.abort();
  }, [shopId, attempt, closed, withdraw]);
  const reload = () => {
    setData(undefined);
    setError(false);
    setAttempt((n) => n + 1);
  };
  if (closed)
    return (
      <ErrorState
        title="Products unavailable"
        body="Check your shop access before continuing."
        action={<Link href="/supplier/catalogue">Open listings</Link>}
      />
    );
  if (error)
    return (
      <ErrorState
        body="Could not load products."
        action={<Button onClick={reload}>Try again</Button>}
      />
    );
  if (!data) return <LoadingBlock label="Loading products…" />;
  return (
    <Board data={data} scope={scope} name={name} reload={reload} withdraw={withdraw} />
  );
}

const filters = [
  "All",
  "Live",
  "Pending review",
  "Needs changes",
  "Hidden by you",
  notLive,
  "Draft",
];
type Screen = "board" | "picker" | "detail" | "edit" | "approved" | "result";
export type Page = {
  screen: Screen;
  current?: string;
  step?: number;
  batch?: string[];
  sent?: string[];
};
const pickerPage: Page = { screen: "picker" };
const inWords = new Intl.ListFormat("en-GB");
function unconfirmedText(drafts: ProductDraft[]) {
  if (!drafts.length) return "";
  const names = inWords.format(drafts.map((d) => d.name || "the new product"));
  return `Could not confirm ${names}. ${drafts.length > 1 ? "They" : "It"} may already be in Products. `;
}
// Hiding and pausing do the same thing. Each names the button that opened it.
// The pick to restore after a trip to service setup or Paper and prices, held
// in memory only. It opens again for the same person, shop and picker entry.
let left: { scope: string; flow: unknown; pick: Pick } | undefined;
function returned(scope: string, { choices, rows }: BoardData) {
  const state = history.state;
  return left &&
    state?.returnToPicker &&
    left.scope === scope &&
    left.flow === state.productFlow
    ? repick(left.pick, choices, rows)
    : emptyPick;
}
type Action = "copy" | "hide" | "pause" | "delete";
function Board({
  data,
  scope,
  name,
  reload,
  withdraw,
}: {
  data: BoardData;
  scope: string;
  name?: string;
  reload: () => void;
  withdraw: () => void;
}) {
  const { api } = data;
  const [choices, setChoices] = useState(data.choices);
  const [rows, setRows] = useState(data.rows);
  const flow = useProductHistory<Page>({ screen: "board" }, pickerPage);
  const { screen, current, step = 0, batch = [], sent = [] } = flow.page;
  const [filter, setFilter] = useState("All");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [starter] = useState(createStarter);
  const [copier] = useState(createCopier);
  const [flip] = useState(createSwitch);
  const [lost] = useState(() => new Map<string, Lost[]>());
  // Names every new draft still waiting for its answer.
  const [unconfirmed, setUnconfirmed] = useState("");
  const [dialog, setDialog] = useState<{
    row: PreviewProduct;
    action: Action;
    /** This copy may exist already. Keep its name, so a retry finds it. */
    unconfirmed?: boolean;
  }>();
  const [copy, setCopy] = useState("");
  const row = rows.find((r) => r.id === current);
  const { locked } = flow;
  useLayoutEffect(() => {
    if (!busy && !dialog) return;
    locked.current = () => {
      if (!busy) closeDialog();
    };
    return () => {
      locked.current = null;
    };
  });
  const [pick, setPick] = useState(() => returned(scope, data));
  useEffect(() => {
    // Once a pick was sent, only this page knows which drafts exist. Bringing
    // it back elsewhere could add them twice.
    left =
      screen === "picker" && !busy && !unconfirmed
        ? { scope, flow: history.state?.productFlow, pick }
        : undefined;
  }, [screen, busy, unconfirmed, scope, pick]);
  const position = batch.indexOf(current ?? "");
  const replace = (r: PreviewProduct) =>
    setRows((list) => [r, ...list.filter((x) => x.id !== r.id)]);
  const board = () => {
    flow.finish();
    setFilter("All");
    setError("");
    setMessage("");
  };
  useEffect(() => {
    if (screen !== "board" || busy || dialog) return;
    let generation = 0;
    let active = true;
    function refresh() {
      if (document.visibilityState !== "visible") return;
      const request = ++generation;
      // A service can change while the shop is in another tab.
      Promise.all([api.list(), api.choices()]).then(
        ([list, choices]) => {
          if (!active || request !== generation) return;
          setRows(list);
          setChoices(choices);
        },
        (e) => {
          if (active && request === generation) {
            if (denied(e)) withdraw();
            else setError("Refresh failed. Try again.");
          }
        },
      );
    }
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [api, busy, dialog, screen, withdraw]);
  async function run(
    work: () => Promise<void>,
    target?: PreviewProduct,
    fallback?: string,
  ) {
    if (busy || stale || api.signal.aborted) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await work();
    } catch (e) {
      if (denied(e)) withdraw();
      else {
        if (target && missing(e)) {
          setRows((list) => list.filter((x) => x.id !== target.id));
          setDialog(undefined);
          board();
        }
        setError(explain(e, false, fallback));
        setStale(e instanceof ApiError && e.code === "product_stale");
      }
    } finally {
      setBusy(false);
    }
  }
  // Nothing can be opened or sent from the old rows until this answers.
  function recheck() {
    setBusy(true);
    setError("");
    api
      .list()
      .then(
        (list) => setRows(list),
        (e) => {
          if (api.signal.aborted) return;
          if (denied(e)) withdraw();
          else setError("Refresh failed. Try again.");
        },
      )
      .finally(() => setBusy(false));
  }
  function closeDialog() {
    setDialog(undefined);
    if (dialog?.unconfirmed) recheck();
  }
  function lostWrites(id: string) {
    if (!lost.has(id)) lost.set(id, []);
    return lost.get(id);
  }
  function removed(id: string) {
    setRows((list) => list.filter((x) => x.id !== id));
    board();
    setMessage("Product deleted. Open orders stay.");
  }
  function edit(r: PreviewProduct, step = 0, approved = false) {
    flow.push({ screen: approved ? "approved" : "edit", step, current: r.id });
  }
  function open(r: PreviewProduct) {
    void run(
      async () => {
        const fresh = await api.read(r);
        replace(fresh);
        if (
          screen !== "picker" &&
          !fresh.paperDestination &&
          fresh.status === "draft" &&
          !fresh.approved
        )
          edit(fresh);
        else flow.push({ screen: "detail", current: fresh.id });
      },
      r,
      "Could not open this product. Check your connection and try again.",
    );
  }
  function begin(drafts: ProductDraft[]) {
    void run(async () => {
      const created: PreviewProduct[] = [];
      const tally = () =>
        created.length + (created.length === 1 ? " draft saved." : " drafts saved.");
      setUnconfirmed("");
      try {
        for (const draft of drafts) {
          const item = await starter.start(api, draft, rows, setRows);
          created.push(item);
          replace(item);
        }
      } catch (e) {
        if (api.signal.aborted) return;
        if (denied(e)) throw e;
        if (uncertain(e)) {
          // Stay with the selection. The next press checks Products and skips
          // the drafts already saved, so nothing is added twice.
          setUnconfirmed(
            unconfirmedText(starter.unconfirmed()) +
              (created.length ? tally() + " " : ""),
          );
          return;
        }
        // A partial batch must never be replayed in full.
        board();
        setUnconfirmed(unconfirmedText(starter.unconfirmed()));
        setMessage(tally() + " Refresh before selecting the remaining products.");
        throw e;
      }
      // An earlier selection can still be waiting for its answer.
      setUnconfirmed(unconfirmedText(starter.unconfirmed()));
      flow.push(
        { screen: "edit", current: created[0].id, batch: created.map((r) => r.id) },
        true,
      );
    });
  }
  function saved(r: PreviewProduct, outcome?: Outcome, exit = false) {
    replace(r);
    if (!outcome) return;
    // A replacement draft takes the removed product's place on the board and batch.
    if (outcome === "restored") setRows((list) => list.filter((x) => x.id !== current));
    // The other version stays. Read it so its next action uses the right version.
    if (outcome === "separate" && row)
      api.read(row).then(
        (fresh) =>
          setRows((list) =>
            list.map((x) => (x.id === fresh.id && x.version < fresh.version ? fresh : x)),
          ),
        (e) => {
          if (api.signal.aborted) return;
          if (denied(e)) withdraw();
          else if (missing(e)) setRows((list) => list.filter((x) => x.id !== row.id));
        },
      );
    const ids = batch.map((id) => (id === current ? r.id : id));
    // A save after a lost reply can find that the product was already sent.
    const wasSent =
      outcome === "sent" ||
      outcome === "returned" ||
      outcome === "unsent" ||
      r.status === "pending" ||
      r.status === "approved";
    const done = wasSent ? [...sent, r.id] : sent;
    const next = rows.find((x) => x.id === batch[position + 1]);
    if (outcome === "sent" && !exit && position >= 0 && next)
      flow.finish({ screen: "edit", current: next.id, batch: ids, sent: done });
    else if (outcome !== "sent" && batch.length <= 1) {
      board();
      setMessage(
        // A recovered save can find the product already sent from another device.
        r.status === "pending"
          ? "Saved. This product is waiting for GRIDGO."
          : r.status === "approved"
            ? "Saved. This version is already approved."
            : r.status === "needs_revision"
              ? "Draft saved in Products. Not sent to GRIDGO yet."
              : "Draft saved in Products.",
      );
    } else flow.finish({ screen: "result", current: r.id, batch: ids, sent: done });
    // A single product says instead that it still has to be sent.
    if (
      outcome === "changed" ||
      outcome === "returned" ||
      (outcome === "unsent" && batch.length > 1)
    )
      setMessage("This product changed after you opened it. Check it in Products.");
    if (outcome === "separate")
      setMessage(
        "Saved as a new draft. The version changed elsewhere is still in Products.",
      );
  }
  function ask(r: PreviewProduct, action: Action) {
    setCopy("");
    setError("");
    setDialog({ row: r, action });
  }
  function visible(r: PreviewProduct) {
    void run(async () => {
      const updated = await flip(api, r);
      replace(updated);
      setDialog(undefined);
      setMessage(
        updated.paused
          ? "Hidden. Your prices are saved."
          : "Shown again. Your prices are unchanged.",
      );
    }, r);
  }
  function act(r: PreviewProduct, action: Action) {
    if (action === "hide" || action === "pause") return visible(r);
    void run(async () => {
      if (action === "copy") {
        try {
          const created = await copier(api, r, copy, rows, setRows);
          replace(created);
          edit(created);
        } catch (e) {
          if (api.signal.aborted) return;
          const unconfirmed = uncertain(e);
          setDialog({ row: r, action, unconfirmed });
          if (!unconfirmed) throw e;
          setError(
            "Could not confirm the copy. Try again and we’ll check Products first, so you don’t get two.",
          );
          return;
        }
      } else {
        // A repeat finds nothing when the first request went through.
        await api.remove(r).catch((e) => {
          if (!missing(e)) throw e;
        });
        removed(r.id);
      }
      setDialog(undefined);
    }, r);
  }
  const count = (label: string) =>
    rows.filter((r) => label === "All" || standing(r, choices.services).includes(label));
  const shown = count(filter);
  const complaint = error && (
    <div role="alert" className="grid gap-2 text-error">
      {error}
      {stale && <Button onClick={reload}>Reload products</Button>}
    </div>
  );
  const duplicate = rows.some((r) =>
    [r.draft.name, r.approved?.name].some(
      (n) => n?.trim().toLowerCase() === copy.trim().toLowerCase(),
    ),
  );
  function card(r: PreviewProduct, details = false) {
    const src = r.photos[0]?.thumbUrl ?? r.photos[0]?.downloadUrl;
    const title = r.draft.name || "Untitled product";
    const contents = (
      <>
        <Photo
          src={src ?? art(r.draft.subcategoryCode ?? "")}
          className="h-[66px] w-[76px] shrink-0"
        />
        <span className="grid min-w-0 flex-1 gap-1">
          <strong className="text-base">{title}</strong>
          <span className="text-sm text-text-secondary">
            {r.paperDestination
              ? "Manage sizes and prices"
              : income(r.approved ?? r.draft)}
          </span>
          <Status row={r} services={choices.services} />
          {r.reason && (
            <span className="text-sm whitespace-pre-wrap text-error">{r.reason}</span>
          )}
          {!r.paperDestination && !r.paused && !serviceLive(r, choices.services) && (
            <span className="text-sm text-text-secondary">
              Clients can’t see this until its shop service is live.
            </span>
          )}
          {!r.paperDestination && r.approved && r.status !== "approved" && (
            <span className="text-xs text-text-secondary">
              {r.paused
                ? "Approved version hidden"
                : serviceLive(r, choices.services)
                  ? "Approved version still live"
                  : "Approved version kept"}
            </span>
          )}
        </span>
      </>
    );
    return (
      <article key={r.id} className="gg-card flex min-w-0 items-center gap-2">
        {details ? (
          contents
        ) : (
          <button
            type="button"
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-xl text-left"
            onClick={() => open(r)}
          >
            {contents}
            {!r.approved && <ChevronRight className="size-5 shrink-0" />}
          </button>
        )}
        {r.approved && !(r.paperDestination && r.paused) && (
          <Toggle
            label={(r.paused ? "Show " : "Hide ") + title}
            on={!r.paused}
            change={() => (r.paused ? visible(r) : ask(r, "hide"))}
          />
        )}
      </article>
    );
  }
  const batchRows = batch.map((id) => rows.find((r) => r.id === id)).filter((r) => !!r);
  if (
    (current && !row) ||
    (screen === "approved" && !row?.approved) ||
    ((screen === "edit" || screen === "approved") && row?.paperDestination)
  )
    return (
      <EmptyState
        title="Product no longer available"
        body="It may have changed or been removed on another device."
        action={<Button onClick={board}>Back to products</Button>}
      />
    );
  return (
    <div className="[overflow-wrap:anywhere]">
      {!dialog && complaint}
      {message && <p role="status">{message}</p>}
      {screen === "board" && unconfirmed && (
        <div role="alert" className="mb-4 grid gap-2 text-error">
          {unconfirmed}
          <Button onClick={reload}>Refresh products</Button>
        </div>
      )}
      {busy && <span role="status">Working…</span>}
      <Controls
        disabled={busy || stale}
        className="grid min-w-0 grid-cols-1 gap-4 border-0 p-0"
      >
        {screen === "board" && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Hint>{name}</Hint>
              <div className="flex items-center gap-2">
                <Link
                  className="inline-flex min-h-11 items-center text-sm underline"
                  href="/supplier/catalogue"
                >
                  Manage regular listings
                </Link>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Refresh products"
                  onClick={reload}
                >
                  <RefreshCw />
                </Button>
              </div>
            </div>
            {rows.length ? (
              <>
                <div className="flex flex-wrap gap-2">
                  {filters
                    .filter((f) => f !== notLive || count(f).length)
                    .map((f) => (
                      <Chip key={f} on={filter === f} click={() => setFilter(f)}>
                        {f} {count(f).length}
                      </Chip>
                    ))}
                </div>
                {shown.length ? (
                  <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
                    {shown.map((r) => card(r))}
                  </div>
                ) : (
                  <EmptyState
                    title="No products in this group"
                    body="Try another filter."
                    action={
                      <Button onClick={() => setFilter("All")}>See all products</Button>
                    }
                  />
                )}
              </>
            ) : (
              <div className="mx-auto grid max-w-lg gap-4">
                <EmptyState
                  title="What do you make?"
                  body="Pick a picture or name your own product. You can finish it later."
                />
                <div className="gg-card grid gap-4">
                  {[
                    [Coins, "Set your prices", "See what you earn on each sale."],
                    [Camera, "Show your work", "Choose a clear cover photo."],
                    [
                      CheckCircle2,
                      "Send it to GRIDGO",
                      "We check it before clients see it.",
                    ],
                  ].map(([Icon, title, text]) => (
                    <div className="flex items-center gap-3" key={String(title)}>
                      <Icon />
                      <div>
                        <strong>{String(title)}</strong>
                        <Hint>{String(text)}</Hint>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <Button
              variant="primary"
              className="sticky bottom-3 w-full sm:max-w-[360px] sm:justify-self-end"
              onClick={() => {
                setMessage("");
                setError("");
                setPick(emptyPick);
                flow.push(pickerPage);
              }}
            >
              <Plus />
              Add a product
            </Button>
          </>
        )}
        {screen === "picker" && (
          <Picker
            pick={pick}
            change={setPick}
            data={choices}
            rows={rows}
            back={flow.back}
            begin={begin}
            open={open}
            unconfirmed={unconfirmed}
            checksFirst={starter.checksFirst}
          />
        )}
        {screen === "detail" && row && (
          <div className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-3">
            <Head
              title={row.draft.name || "Untitled product"}
              back={flow.back}
              sub="Products"
            />
            {card(row, true)}
            {row.paperDestination ? (
              <Link
                href={paperHref(row.paperDestination)}
                className="gg-card flex min-h-11 items-center justify-between font-bold"
              >
                Open Paper and prices <ChevronRight />
              </Link>
            ) : (
              <>
                {row.draft.custom && !row.draft.subcategoryCode && (
                  <Hint>GRIDGO will match this to a product type during review.</Hint>
                )}
                <div className="gg-card-flush divide-y divide-border">
                  {["Prices and options", "Photos", "Ready time and files"].map(
                    (label, i) => (
                      <Button
                        key={label}
                        fullWidth
                        variant="ghost"
                        className="h-auto justify-between rounded-none py-3 text-left whitespace-normal"
                        onClick={() => edit(row, i)}
                      >
                        <span>
                          {label}
                          <span className="block text-sm font-normal text-text-secondary">
                            {
                              [
                                income(row.draft),
                                row.photos.length === 1
                                  ? "1 photo"
                                  : row.photos.length + " photos",
                                timeLabel(row.draft.productionTime),
                              ][i]
                            }
                          </span>
                        </span>
                        <ChevronRight />
                      </Button>
                    ),
                  )}
                </div>
                {row.status === "pending" && (
                  <Button onClick={() => edit(row, 3)}>
                    Waiting for GRIDGO · View submission
                  </Button>
                )}
                {row.approved && (
                  <>
                    <Button onClick={() => edit(row, 3, true)}>View as client</Button>
                    <Button
                      onClick={() => (row.paused ? visible(row) : ask(row, "pause"))}
                    >
                      {row.paused ? "Show product" : "Pause, out of stock"}
                    </Button>
                  </>
                )}
                <Button onClick={() => ask(row, "copy")}>
                  <Files />
                  Copy product
                </Button>
              </>
            )}
            <Button variant="ghost" onClick={() => ask(row, "delete")}>
              Delete product
            </Button>
            {!row.paperDestination && row.status === "needs_revision" && (
              <Button
                variant="primary"
                onClick={() =>
                  edit(row, /photo|logo|watermark/i.test(row.reason ?? "") ? 1 : 0)
                }
              >
                Fix and send again
              </Button>
            )}
            {!row.paperDestination && row.status === "draft" && (
              <Button
                variant="primary"
                onClick={() =>
                  edit(
                    row,
                    row.submitAction === "review" || row.submitAction === "immediate"
                      ? 3
                      : 0,
                  )
                }
              >
                {row.submitAction === "review" || row.submitAction === "immediate"
                  ? "Review changes"
                  : "Continue draft"}
              </Button>
            )}
          </div>
        )}
        {(screen === "edit" || screen === "approved") && row && (
          <Editor
            key={row.id}
            api={api}
            data={choices}
            row={row}
            known={rows}
            stage={step}
            navigate={(step) => flow.push({ ...flow.page, step })}
            guard={flow.guard}
            jump={flow.jump}
            reload={reload}
            recheck={recheck}
            lost={lostWrites(row.id)}
            removed={
              row.status === "draft" && !row.approved ? () => removed(row.id) : undefined
            }
            approved={screen === "approved"}
            startedWithExample={
              position >= 0 &&
              choices.productTypes.some(
                (t) => t.code === row.draft.subcategoryCode && !!t.starter,
              )
            }
            batch={batch.length > 1 ? position + 1 + " of " + batch.length + " · " : ""}
            saved={saved}
            withdraw={withdraw}
            back={flow.back}
          />
        )}
        {screen === "result" && row && (
          <div className="mx-auto grid w-full max-w-2xl grid-cols-1 gap-4">
            <Head
              title={
                batch.length > 1
                  ? sent.length +
                    " sent, " +
                    (batch.length - sent.length) +
                    (batch.length - sent.length === 1
                      ? " saved as a draft"
                      : " saved as drafts")
                  : row.status === "approved"
                    ? "Changes saved"
                    : "Sent to GRIDGO"
              }
              sub={
                row.status === "approved"
                  ? row.paused
                    ? "Your changes are saved. This product stays hidden."
                    : "Clients can see your changes now."
                  : batch.length > 1 && !sent.length
                    ? "Finish and send your drafts from Products."
                    : "You can check review progress in Products."
              }
            />
            {(batchRows.length ? batchRows : [row]).map((r) => card(r, true))}
            <Button onClick={() => ask(row, "copy")}>Add another like this</Button>
            <Button variant="primary" onClick={board}>
              See all products
            </Button>
          </div>
        )}
      </Controls>
      <Dialog
        open={!!dialog}
        onOpenChange={(v) => {
          if (!v && !busy) closeDialog();
        }}
      >
        {dialog && (
          <DialogContent>
            <DialogTitle>
              {dialog.action === "copy"
                ? "Copy this product?"
                : dialog.action === "hide"
                  ? "Hide this product?"
                  : dialog.action === "pause"
                    ? "Out of stock?"
                    : "Delete this product?"}
            </DialogTitle>
            <DialogDescription>
              {dialog.action === "copy"
                ? "Give the copy a different name. It starts as a draft."
                : dialog.action !== "delete"
                  ? "Clients cannot order it until you show it again. Prices and open orders stay."
                  : deleteWarning}
            </DialogDescription>
            {dialog.action === "copy" && dialog.unconfirmed && (
              <strong>{copy.trim()}</strong>
            )}
            {dialog.action === "copy" && !dialog.unconfirmed && (
              <>
                <Field label="New product name" value={copy} change={setCopy} />
                {duplicate && <Hint>Choose a different name.</Hint>}
              </>
            )}
            {complaint}
            <Button
              variant={dialog.action === "delete" ? "destructive" : "default"}
              disabled={
                busy ||
                stale ||
                (dialog.action === "copy" &&
                  !dialog.unconfirmed &&
                  (!copy.trim() || duplicate))
              }
              onClick={() => act(dialog.row, dialog.action)}
            >
              {dialog.action === "copy"
                ? dialog.unconfirmed
                  ? "Check Products, then copy"
                  : "Make a copy"
                : dialog.action === "hide"
                  ? "Hide product"
                  : dialog.action === "pause"
                    ? "Pause product"
                    : "Delete it"}
            </Button>
            <Button disabled={busy} onClick={closeDialog}>
              Cancel
            </Button>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
