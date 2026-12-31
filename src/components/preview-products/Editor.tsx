import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import type { Page } from "./Products";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  Choices,
  PreviewProduct,
  ProductApi,
  ProductDraft,
  ProductSelection,
} from "@/lib/api/preview-products";
import { Controls, Head, Hint, Lines } from "./Common";
import { CustomerView, Sample, useQuote } from "./CustomerView";
import { Groups, Options } from "./Options";
import { Photos, Timing, useLocalPhotos } from "./Preparation";
import { createRecovery, SubmissionLanded, type Lost } from "./recovery";
import { useLeaveGuard } from "./useLeaveGuard";
import {
  artworkLinkIssue,
  canonical,
  moneyIssue,
  changes,
  defaultSelection,
  denied,
  explain,
  missing,
  otherTerms,
  outdated,
  priceStepIssue,
  pricingIssue,
  shopNames,
  timeIssue,
  uncertain,
  unpriced,
  modes,
  type Remembered,
  sameDraft,
  serviceLive,
} from "./model";

const stages = [
  "Options and prices",
  "Product photos",
  "Ready time and files",
  "Client preview",
  "Choices and extras",
];
// What the shop did, never inferred from status: a returned product stays
// needs_revision when its private draft is saved.
// "restored" replaces a removed product. "separate" leaves the other version be.
// "changed" closes without saving: something newer than this screen is stored.
// "returned" was sent from here, and is back from review.
// "unsent" is that same return, already shown here and not sent again since.
export type Outcome =
  "draft" | "sent" | "returned" | "unsent" | "restored" | "separate" | "changed";
type Intent = "exit" | "check" | "submit" | "new";
// A lost reply is not a failed save. Say what the next press will do.
function explainWrite(e: unknown, intent: Intent) {
  if (e instanceof SubmissionLanded)
    return "Your last submission went through. Saving this edit withdraws it from review.";
  if (!uncertain(e)) return explain(e);
  return (
    "Could not confirm the change. " +
    (intent === "submit"
      ? "Try again and we’ll check whether it was sent."
      : intent === "new"
        ? "Your edits are still here. The new draft may already be in Products."
        : "Your edits are still here. Save again and we’ll check what was saved.")
  );
}
export const deleteWarning =
  "You will lose its photos, options and prices. Open orders stay. This cannot be undone.";
type Props = {
  api: ProductApi;
  row: PreviewProduct;
  /** Products already on the board, to recognise a new draft. */
  known: PreviewProduct[];
  data: Choices;
  back: () => void;
  withdraw: () => void;
  /** `exit` leaves a batch instead of opening its next product. */
  saved: (v: PreviewProduct, outcome?: Outcome, exit?: boolean) => void;
  stage: number;
  navigate: (step: number) => void;
  guard: RefObject<((target: Page, delta: number) => boolean) | null>;
  jump: (delta: number) => void;
  reload: () => void;
  /** Reads the board again after closing with an unanswered write. */
  recheck: () => void;
  /** Unanswered writes for this product, kept while the board is open. */
  lost?: Lost[];
  /** Set when this draft may be deleted. Called once it is gone. */
  removed?: () => void;
  batch: string;
  approved?: boolean;
  startedWithExample: boolean;
};
export function Editor({
  api,
  row,
  known,
  data,
  back,
  withdraw,
  saved,
  stage,
  navigate,
  guard,
  jump,
  reload,
  recheck,
  lost,
  removed,
  batch,
  approved,
  startedWithExample,
}: Props) {
  const [d, setDraft] = useState(approved ? row.approved! : row.draft);
  const [opened] = useState(row);
  const revision = opened.status === "needs_revision";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [stale, setStale] = useState(false);
  const [gone, setGone] = useState(false);
  // The last write may have gone through without an answer.
  const [unsure, setUnsure] = useState(false);
  // Read on closing: the board may be behind what the API stored.
  const [recovery] = useState(() => createRecovery(lost));
  const unanswered = useRef(!approved && recovery.unanswered(row));
  // The draft GRIDGO sent back after our own unanswered submission, until the
  // shop saves a correction over it.
  const sentBack = useRef<ProductDraft>(undefined);
  const [deleting, setDeleting] = useState(false);
  const [discard, setDiscard] = useState<{
    href?: string;
    reload?: boolean;
    delta?: number;
  }>();
  const [dropping, setDropping] = useState<Intent>();
  const router = useRouter();
  const [selection, setSelection] = useState<ProductSelection>();
  const local = useLocalPhotos();
  const memory = useRef<Remembered>({ prices: {} });
  const saving = useRef(false);
  const draft = useMemo(() => canonical(d), [d]);
  const sample = useMemo(() => selection ?? defaultSelection(draft), [selection, draft]);
  const moneyError = moneyIssue(d);
  const issues = [
    priceStepIssue(d, data),
    !d.photoFileIds.length ? "Choose a cover photo." : undefined,
    timeIssue(d, data),
  ];
  const complete = !moneyError && !issues.some(Boolean);
  const partialDraft = useMemo(() => {
    const pricing = draft.pricing;
    if (pricing?.mode !== "each") return draft;
    // A partially typed threshold must not hide other valid rates. Saving
    // still validates the unfiltered draft so we never drop a shop price.
    return {
      ...draft,
      pricing: { ...pricing, tiers: pricing.tiers?.filter((t) => t.minQty != null) },
    };
  }, [draft]);
  const hasRates = !!partialDraft.pricing && !pricingIssue(partialDraft, true);
  const canTry =
    !pricingIssue(draft) &&
    draft.groups.every((g) => g.kind !== "spec" || g.options.some((o) => o.active));
  const mode = moneyError
    ? null
    : stage === 3
      ? complete
        ? "full"
        : null
      : !hasRates || stage === 1
        ? null
        : stage === 0 && canTry
          ? "sample"
          : "rates";
  const view = useQuote(
    api,
    mode === "rates" ? partialDraft : draft,
    sample,
    mode,
    withdraw,
  );
  const dirty = d !== row.draft && !approved;
  // A removed product exists only on this screen, edited or not.
  const unsaved = dirty || gone;
  const diff = !dirty && !approved ? changes(row, shopNames(data)) : [];
  const pending = row.status === "pending";
  const waiting = pending && !dirty;
  const action = !approved && !dirty && !waiting ? row.submitAction : null;
  const sendable = action === "immediate" || action === "review";
  // Nothing can be corrected in the approved view.
  const issue = approved
    ? undefined
    : moneyError || (stage === 3 ? issues.find(Boolean) : issues[stage]);
  const partial =
    moneyError ||
    artworkLinkIssue(d, data) ||
    pricingIssue(d, true) ||
    (d.rush && !d.rush.feeMinor ? "Set a rush fee or turn off rush." : undefined);
  const patch = (v: Partial<ProductDraft>) => {
    setDraft({ ...d, ...v });
    if (v.pricing || v.groups) setSelection(undefined);
    else if ("rush" in v && !v.rush) setSelection((s) => s && { ...s, rush: false });
    setError("");
  };
  const props = { d, patch, client: view.item };
  const leave = useCallback(
    (href: string) => {
      if (!busy) setDiscard({ href });
    },
    [busy],
  );
  useLeaveGuard(unsaved || busy, leave);
  const close = useRef(recheck);
  useLayoutEffect(() => {
    close.current = recheck;
  });
  // Covers every way out: Back in the page or browser, Go back and Discard.
  // Leaving Products or reloading the board aborts the API first.
  useEffect(
    () => () => {
      if (unanswered.current && !api.signal.aborted) close.current();
    },
    [api],
  );
  useLayoutEffect(() => {
    guard.current = (target, delta) => {
      if (busy) return false;
      if (deleting) {
        setDeleting(false);
        return false;
      }
      if (unsaved && (target.screen !== "edit" || target.current !== row.id)) {
        setDiscard({ delta });
        return false;
      }
      return true;
    };
    return () => {
      guard.current = null;
    };
  }, [guard, busy, deleting, unsaved, row.id, stage]);
  function move(n: number) {
    if (stage === n) return;
    navigate(n);
    setError("");
  }

  const left = unpriced(d);
  const others = otherTerms(d, memory.current);
  async function persist(intent: Intent, confirmed = false) {
    // The ref also stops a second click that lands before the next render, and
    // a confirmation left open after access ended.
    if (saving.current || busy || api.signal.aborted) return;
    if (partial || (intent === "submit" && !sendable)) return;
    if (intent === "new" ? !stale || !unsaved : stale) return;
    if (left.length + others.length && !confirmed && unsaved) {
      setDropping(intent);
      return;
    }
    setDropping(undefined);
    saving.current = true;
    setBusy(true);
    setError("");
    // Leaving the page is asynchronous. Stay locked until then, or another click
    // could send the same work twice.
    let leaving = false;
    const finish = (v: PreviewProduct, outcome: Outcome, exit = false) => {
      leaving = true;
      unanswered.current = false;
      saved(v, outcome, exit);
    };
    // Our own unanswered submission arrived and GRIDGO already sent it back.
    // Saving never changes the reason, so a new one can only come from review.
    // Checking changes may load the returned version before the exit, so remember
    // it. A saved correction still has to be sent, even if it is undone later.
    // `before` is the last version we knew, or our own lost save found since.
    const returned = (now: PreviewProduct, before = row) => {
      if (now.status !== "needs_revision") sentBack.current = undefined;
      else if (
        recovery.submitted() &&
        (before.status !== "needs_revision" ||
          now.reason !== before.reason ||
          recovery.resent(before, now))
      )
        sentBack.current = now.draft;
      else if (sentBack.current && !sameDraft(now.draft, sentBack.current))
        sentBack.current = undefined;
      return !!sentBack.current;
    };
    // The editor may already have shown this return, with its reason.
    const shown = sentBack.current;
    const sentBackAs = () =>
      shown && sentBack.current === shown ? "unsent" : "returned";
    // Nothing to save, but the last request may have changed the product.
    const checking = intent === "exit" && !dirty && unanswered.current;
    try {
      if (intent === "submit") {
        finish(await recovery.submit(api, row), "sent");
        return;
      }
      if (intent === "new") {
        finish(await recovery.create(api, draft, known), gone ? "restored" : "separate");
        return;
      }
      if (checking) {
        const now = await recovery.check(api, row);
        if (!now) {
          leaving = true;
          unanswered.current = false;
          (removed ?? reload)();
          return;
        }
        finish(
          now,
          now.status === "pending" || now.status === "approved"
            ? "sent"
            : returned(now)
              ? sentBackAs()
              : now.version === row.version
                ? "draft"
                : "changed",
          true,
        );
        return;
      }
      let before = row;
      const adopt = (found: PreviewProduct) => {
        // An earlier save of ours arrived. It can already hold a correction.
        returned(found);
        before = found;
        saved(found);
      };
      const current = dirty ? await recovery.save(api, row, draft, adopt) : row;
      const wasReturned = returned(current, before);
      setDraft(current.draft);
      if (intent === "exit") {
        finish(current, wasReturned ? sentBackAs() : "draft");
        return;
      }
      saved(current);
      // Confirmed and saved. Do not bring removed prices back or ask again.
      memory.current = { prices: {} };
      setUnsure(false);
      unanswered.current = false;
      if (stage !== 3) move(3);
    } catch (e) {
      if (api.signal.aborted) return;
      if (denied(e)) withdraw();
      else {
        // A failed new draft changes nothing: the conflict or removal remains.
        if (intent !== "new") {
          setGone(missing(e));
          setStale(missing(e) || outdated(e));
        }
        if (uncertain(e)) unanswered.current = true;
        setUnsure((before) =>
          intent === "new"
            ? recovery.unconfirmedDraft()
            : !(e instanceof SubmissionLanded) &&
              (uncertain(e) || (before && !missing(e) && !outdated(e))),
        );
        setError(
          checking && !missing(e)
            ? "Could not check whether your last change went through. Try again."
            : explainWrite(e, intent),
        );
      }
    } finally {
      if (!leaving) {
        saving.current = false;
        setBusy(false);
      }
    }
  }
  async function remove() {
    if (!removed || saving.current || busy || stale || api.signal.aborted) return;
    setDeleting(false);
    saving.current = true;
    setBusy(true);
    setError("");
    let leaving = false;
    try {
      await recovery.remove(api, row, (current) => {
        saved(current);
        if (!dirty) setDraft(current.draft);
      });
      leaving = true;
      unanswered.current = false;
      removed();
    } catch (e) {
      if (api.signal.aborted) return;
      if (denied(e)) withdraw();
      else {
        // Same choices as a conflicting save: the edits stay on screen.
        if (outdated(e)) {
          setStale(true);
          setUnsure(false);
        }
        const landed = e instanceof SubmissionLanded;
        if (landed) setUnsure(false);
        unanswered.current = !landed && (uncertain(e) || unanswered.current);
        setError(
          landed
            ? "Your last submission went through, so this product was not deleted."
            : uncertain(e)
              ? "Could not confirm that the draft was deleted. Try again."
              : explain(e),
        );
      }
    } finally {
      if (!leaving) {
        saving.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <Controls
      disabled={busy}
      className="mx-auto grid w-full max-w-2xl min-w-0 grid-cols-1 gap-4 border-0 p-0"
    >
      <Head
        title={
          approved
            ? "Approved version"
            : waiting && stage === 3
              ? "Waiting for GRIDGO"
              : stages[stage]
        }
        sub={batch + (d.name || "New product")}
        back={back}
      />
      {!approved && stage !== 4 && (
        <div className="flex gap-1">
          {["Prices", "Photos", "Ready time", "Preview"].map((name, i) => (
            <Button
              key={name}
              className="min-w-0 flex-1 px-1 text-sm aria-[current=step]:text-primary-foreground!"
              aria-current={stage === i ? "step" : undefined}
              variant={stage === i ? "default" : "outline"}
              onClick={() => move(i)}
            >
              {name}
            </Button>
          ))}
        </div>
      )}
      {row.reason && !approved && (
        <div className="rounded-xl bg-error/10 p-3 whitespace-pre-wrap text-error">
          <b>Needs changes</b>
          <br />
          {row.reason}
        </div>
      )}
      {startedWithExample && (stage === 0 || stage === 4) && (
        <Hint>Edit the example prices and options to match your shop.</Hint>
      )}
      {stage === 0 && (
        <Options
          {...props}
          remember={memory.current}
          data={data}
          groups={() => move(4)}
        />
      )}
      {stage === 0 && mode === "sample" && (
        <section className="gg-card grid grid-cols-1 gap-3">
          <strong>Try an order</strong>
          <Sample draft={draft} view={view} selection={sample} select={setSelection} />
        </section>
      )}
      {stage === 4 && <Groups {...props} />}
      {stage === 1 && (
        <Photos
          {...props}
          api={api}
          local={local}
          busy={setBusy}
          photos={row.photos}
          data={data}
          withdraw={withdraw}
        />
      )}
      {stage === 2 && <Timing {...props} data={data} />}
      {stage === 3 && (
        <>
          {!!diff.length && (
            <section className="gg-card">
              <strong>What changed</strong>
              <Lines lines={diff} />
            </section>
          )}
          {complete ? (
            <CustomerView
              draft={draft}
              view={view}
              selection={sample}
              select={setSelection}
              data={data}
            />
          ) : approved ? (
            <p role="status" className="gg-card m-0">
              This product is not available to clients right now. Go back and edit it to
              fix this.
            </p>
          ) : moneyError ? null : (
            <Button onClick={() => move(issues.findIndex(Boolean))}>
              Finish {stages[issues.findIndex(Boolean)].toLowerCase()}
            </Button>
          )}
          {!approved && !waiting && (
            <Hint>
              {dirty
                ? "Save a private draft to check what changed before you submit."
                : action === "immediate"
                  ? row.paused
                    ? "Changes apply right away. This product stays hidden."
                    : "Your changes apply right away."
                  : action === "unavailable"
                    ? "Check your service and photos. Reload Products when they’re ready."
                    : action === "incomplete"
                      ? "Finish or correct this draft to send it for review."
                      : action === "review"
                        ? row.approved
                          ? row.paused
                            ? "This product stays hidden during review."
                            : serviceLive(row, data.services)
                              ? "Your approved prices stay live during review."
                              : "Your approved prices stay the same during review."
                          : "GRIDGO checks this before clients see it."
                        : "Edit this product to make changes."}
            </Hint>
          )}
        </>
      )}
      {pending && dirty && (
        <p role="status" className="m-0 font-bold">
          Saving this edit withdraws the pending review.
        </p>
      )}
      <div className="sticky bottom-0 z-10 grid gap-2 bg-canvas py-3">
        {busy && <span role="status">Working…</span>}
        {(issue || error || view.error) && (
          <div role="alert" className="text-sm font-bold text-error">
            {error || issue || view.error}
          </div>
        )}
        {stale ? (
          <>
            {unsaved && (
              <>
                <Hint>
                  {unsure
                    ? "We’ll look for the new draft in Products first, so you don’t get two."
                    : "Your edits are still here. Save them as a new draft to keep them."}
                  {!gone && " The other version stays as it is."}
                </Hint>
                <Button
                  variant="primary"
                  disabled={!!partial}
                  onClick={() => void persist("new")}
                >
                  {unsure ? "Check Products, then save" : "Save as a new draft"}
                </Button>
                {partial && !issue && <Hint>{partial}</Hint>}
              </>
            )}
            <Button onClick={unsaved ? () => setDiscard({ reload: true }) : reload}>
              {unsaved ? "Discard edits and reload products" : "Reload products"}
            </Button>
          </>
        ) : (
          <>
            {view.error && (
              <Button
                onClick={() => {
                  setSelection(undefined);
                  view.retry();
                }}
              >
                Reset preview and retry
              </Button>
            )}
            {stage !== 3 ? (
              <Button
                variant="primary"
                disabled={(stage !== 4 && !!issue) || (stage === 2 && dirty && !!partial)}
                onClick={() => {
                  if (stage === 4) back();
                  else if (stage === 2 && dirty && complete) void persist("check");
                  else move(stage + 1);
                }}
              >
                {
                  [
                    "Continue to photos",
                    "Continue to ready time",
                    dirty && complete ? "Save draft and preview" : "Preview listing",
                    "",
                    "Done",
                  ][stage]
                }
              </Button>
            ) : dirty ? (
              <Button
                variant="primary"
                disabled={!complete || !!partial}
                onClick={() => void persist("check")}
              >
                Save draft to check changes
              </Button>
            ) : sendable ? (
              <Button
                variant="primary"
                disabled={!view.quote}
                onClick={() => void persist("submit")}
              >
                {action === "immediate"
                  ? "Save changes"
                  : revision
                    ? "Send again"
                    : "Send for review"}
              </Button>
            ) : (
              <Button onClick={action === "unavailable" ? reload : back}>
                {action === "unavailable" ? "Reload products" : "Go back"}
              </Button>
            )}
            {!approved &&
              (dirty || row.status === "draft" || row.status === "needs_revision") && (
                <Button
                  variant="ghost"
                  disabled={!!partial}
                  onClick={() => void persist("exit")}
                >
                  Save draft and exit
                </Button>
              )}
            {partial && !issue && <Hint>{partial}</Hint>}
          </>
        )}
      </div>
      {removed && !stale && (
        <Button
          variant="ghost"
          className="justify-self-center"
          onClick={() => setDeleting(true)}
        >
          Delete draft
        </Button>
      )}
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent>
          <DialogTitle>Delete this product?</DialogTitle>
          <DialogDescription>{deleteWarning}</DialogDescription>
          <Button variant="destructive" onClick={() => void remove()}>
            Delete it
          </Button>
          <Button onClick={() => setDeleting(false)}>Cancel</Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!dropping}
        onOpenChange={(open) => {
          if (!open) setDropping(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {others.length
              ? "Save without your other prices?"
              : "Save without the unpriced rows?"}
          </DialogTitle>
          <DialogDescription>
            {others.length && d.pricing
              ? "This product will use “" + modes[d.pricing.mode] + "”. "
              : "Drafts keep only rows with a price. "}
            These will be removed:
          </DialogDescription>
          <ul
            aria-label="Will be removed"
            tabIndex={0}
            className="m-0 grid max-h-[40dvh] list-disc gap-1 overflow-y-auto pl-5 text-sm [overflow-wrap:anywhere]"
          >
            {others.map((line) => (
              <li key={line}>{line}</li>
            ))}
            {left.map((name) => (
              <li key={name}>{others.length ? name + " with no price" : name}</li>
            ))}
          </ul>
          <Button onClick={() => dropping && void persist(dropping, true)}>
            Save without them
          </Button>
          <Button variant="primary" onClick={() => setDropping(undefined)}>
            Keep editing
          </Button>
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!discard}
        onOpenChange={(open) => {
          if (!open) setDiscard(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>Discard changes?</DialogTitle>
          <DialogDescription>
            {unsure
              ? "Your last save could not be confirmed. If it went through, it is in Products. Other edits will be lost."
              : gone
                ? "This product was removed. Its details are only on this screen."
                : stale
                  ? "Only the version saved elsewhere will remain."
                  : "Only your last saved version will remain."}
          </DialogDescription>
          <Button
            variant="destructive"
            onClick={() => {
              if (discard?.reload) {
                reload();
                return;
              }
              if (discard?.href) {
                setDiscard(undefined);
                router.push(discard.href);
                return;
              }
              guard.current = null;
              jump(discard?.delta ?? -1);
            }}
          >
            Discard changes
          </Button>
          <Button onClick={() => setDiscard(undefined)}>Keep editing</Button>
        </DialogContent>
      </Dialog>
    </Controls>
  );
}
