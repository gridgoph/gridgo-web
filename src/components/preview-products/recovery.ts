import {
  decideProduct,
  productReviews,
  type PreviewProduct,
  type ProductApi,
  type ProductDraft,
  type ReviewDecision,
} from "@/lib/api/preview-products";
import {
  canonical,
  denied,
  missing,
  nameTaken,
  outdated,
  sameDraft,
  uncertain,
} from "./model";

/** An earlier submission whose reply was lost did arrive. Editing withdraws it. */
export class SubmissionLanded extends Error {}

export type Lost = {
  version: number;
  draft: ProductDraft;
  submitted?: boolean;
  deleted?: boolean;
};

/**
 * Writes for one open editor that remember which replies never came back. The
 * API has no idempotency key, so read what is stored before calling a newer
 * version someone else's, and before creating a second draft.
 *
 * The board passes `lost`, so a product opened again still knows its own
 * unanswered writes.
 */
export function createRecovery(lost: Lost[] = []) {
  const created: ProductDraft[] = [];

  // Whether our own lost write is the single change since. Anything later
  // belongs to someone else. A delete leaves no version behind.
  const ours = (now: PreviewProduct) =>
    lost.some(
      (l) =>
        !l.deleted &&
        l.version + 1 === now.version &&
        (l.submitted
          ? now.status === "pending" || now.status === "approved"
          : (now.status === "draft" || now.status === "needs_revision") &&
            sameDraft(now.draft, l.draft)),
    );

  async function save(
    api: ProductApi,
    row: PreviewProduct,
    draft: ProductDraft,
    adopt: (current: PreviewProduct) => void,
  ) {
    const put = async (base: PreviewProduct) => {
      try {
        return await api.save(base, draft);
      } catch (e) {
        if (uncertain(e)) lost.push({ version: base.version, draft });
        throw e;
      }
    };
    try {
      return await put(row);
    } catch (e) {
      if (!outdated(e)) throw e;
      const now = await api.read(row);
      if (now.version <= row.version) throw e;
      if (sameDraft(now.draft, draft)) return now;
      if (!ours(now)) throw e;
      adopt(now);
      if (now.status === "pending") throw new SubmissionLanded();
      return put(now);
    }
  }

  async function submit(api: ProductApi, row: PreviewProduct) {
    try {
      return await api.submit(row);
    } catch (e) {
      if (uncertain(e))
        lost.push({ version: row.version, draft: row.draft, submitted: true });
      // Without a lost reply of our own, never infer a submission from status.
      if (!outdated(e) || !lost.some((l) => l.submitted && l.version === row.version))
        throw e;
      const now = await api.read(row);
      if (
        now.version === row.version + 1 &&
        (now.status === "pending" || now.status === "approved")
      )
        return now;
      throw e;
    }
  }

  async function remove(
    api: ProductApi,
    row: PreviewProduct,
    adopt: (current: PreviewProduct) => void,
  ) {
    const send = async (base: PreviewProduct) => {
      try {
        await api.remove(base);
      } catch (e) {
        if (uncertain(e))
          lost.push({ version: base.version, draft: base.draft, deleted: true });
        throw e;
      }
    };
    try {
      try {
        await send(row);
      } catch (e) {
        if (!outdated(e)) throw e;
        const now = await api.read(row);
        if (!ours(now)) throw e;
        adopt(now);
        // GRIDGO may be checking it by now. That needs a new decision.
        if (now.status === "pending" || now.status === "approved")
          throw new SubmissionLanded();
        await send(now);
      }
    } catch (e) {
      // An earlier request, or another device, already deleted it.
      if (!missing(e)) throw e;
    }
  }

  /** What is stored after a lost reply. Null when our own delete went through. */
  async function check(api: ProductApi, row: PreviewProduct) {
    try {
      return await api.read(row);
    } catch (e) {
      if (missing(e) && lost.some((l) => l.deleted)) return null;
      throw e;
    }
  }

  /** The draft an unconfirmed create left behind, newest attempt first. */
  async function landed(api: ProductApi, known: PreviewProduct[]) {
    const fresh = (await api.list()).filter(
      (r) => !r.approved && !known.some((k) => k.id === r.id),
    );
    for (const draft of [...created].reverse()) {
      const item = fresh.find((r) => sameDraft(r.draft, draft));
      if (item) return item;
    }
  }

  async function create(api: ProductApi, draft: ProductDraft, known: PreviewProduct[]) {
    if (created.length) {
      // If the list cannot be read, this throws and nothing more is created.
      const item = await landed(api, known);
      if (item && sameDraft(item.draft, draft)) return item;
      if (item?.status === "draft") {
        created.push(draft);
        return api.save(item, draft);
      }
    }
    created.push(draft);
    try {
      return await api.create(draft);
    } catch (e) {
      if (!uncertain(e)) {
        created.pop();
        throw e;
      }
      if (api.signal.aborted) throw e;
      let item: PreviewProduct | undefined;
      try {
        item = await landed(api, known);
      } catch (check) {
        if (denied(check)) throw check;
      }
      if (item && sameDraft(item.draft, draft)) return item;
      throw e;
    }
  }

  return {
    save,
    submit,
    remove,
    check,
    create,
    unconfirmedDraft: () => created.length > 0,
    /** Whether a submission never got its answer. */
    submitted: () => lost.some((l) => l.submitted),
    /**
     * Whether an unanswered submission of `before` arrived and `now` is its
     * return. The reason can be the same again, but submitting and reviewing
     * each add a version and leave the draft alone. One of our own saves from
     * `before` adds only one.
     */
    resent: (before: PreviewProduct, now: PreviewProduct) =>
      now.version > before.version + 1 &&
      sameDraft(now.draft, before.draft) &&
      lost.some((l) => l.submitted && l.version === before.version),
    /** Whether a write sent from this version never got its answer. */
    unanswered: (row: PreviewProduct) => lost.some((l) => l.version === row.version),
  };
}

/** Picking a product again mints new option and cell IDs for the same content. */
function samePick(a: ProductDraft, b: ProductDraft) {
  const numbered = (d: ProductDraft): ProductDraft => ({
    ...d,
    pricing: d.pricing && {
      ...d.pricing,
      cells: d.pricing.cells?.map((c, i) => ({ ...c, id: String(i) })),
    },
    groups: d.groups.map((g) => ({
      ...g,
      options: g.options.map((o, i) => ({ ...o, id: String(i) })),
    })),
  });
  return sameDraft(numbered(a), numbered(b));
}

type Attempt = { draft: ProductDraft; known: Set<string> };

/**
 * New drafts from the picker. It lives as long as the board of one shop and
 * account, so a lost reply is still known after leaving the picker. Each
 * selection has its own draft, so unlike the editor this never saves one over
 * another.
 */
export function createStarter() {
  const lost: Attempt[] = [];
  const claimed = new Set<string>();
  const done = new WeakMap<ProductDraft, PreviewProduct>();

  function settle(picked: ProductDraft, item: PreviewProduct, attempt: Attempt) {
    if (lost.includes(attempt)) lost.splice(lost.indexOf(attempt), 1);
    claimed.add(item.id);
    done.set(picked, item);
    return item;
  }

  /** `seen` receives every board read, so the caller can show what is stored. */
  async function start(
    api: ProductApi,
    picked: ProductDraft,
    rows: PreviewProduct[],
    seen: (rows: PreviewProduct[]) => void,
  ) {
    const before = done.get(picked);
    if (before) return before;
    const draft = canonical(picked);
    const waiting = lost.find((l) => samePick(l.draft, draft));
    // A repeat sends the first attempt's draft, so either copy is recognised.
    const attempt = waiting ?? { draft, known: new Set(rows.map((r) => r.id)) };
    const find = async () => {
      const list = await api.list();
      api.signal.throwIfAborted();
      seen(list);
      return list.find(
        (r) =>
          !r.approved &&
          !attempt.known.has(r.id) &&
          !claimed.has(r.id) &&
          sameDraft(r.draft, attempt.draft),
      );
    };
    if (waiting) {
      // If the board cannot be read, this throws and nothing more is created.
      const item = await find();
      if (item) return settle(picked, item, attempt);
    }
    try {
      return settle(picked, await api.create(attempt.draft), attempt);
    } catch (e) {
      if (!uncertain(e) || api.signal.aborted) throw e;
      if (!waiting) lost.push(attempt);
      let item: PreviewProduct | undefined;
      try {
        item = await find();
      } catch (check) {
        if (denied(check) || api.signal.aborted) throw check;
      }
      if (item) return settle(picked, item, attempt);
      throw e;
    }
  }

  return {
    start,
    /** Every pick still without an answer, oldest first. */
    unconfirmed: () => lost.map((l) => l.draft),
    /** Whether starting this pick would check Products before creating. */
    checksFirst: (picked: ProductDraft) =>
      lost.some((l) => samePick(l.draft, canonical(picked))),
  };
}

/**
 * Copies made on one board. The API refuses a copy whose name is in use, so a
 * new draft with the requested name is taken for the copy whose reply was lost.
 * Other saves may reuse a name, so it can also be another device's draft.
 * Opening it writes nothing.
 */
export function createCopier() {
  // Products that existed before each unconfirmed copy.
  const lost = new Map<string, Set<string>>();
  const plain = (name: string) => name.trim().toLowerCase();

  /** `seen` receives every board read, so the caller can show what is stored. */
  return async function copy(
    api: ProductApi,
    row: PreviewProduct,
    name: string,
    rows: PreviewProduct[],
    seen: (rows: PreviewProduct[]) => void,
  ) {
    const key = JSON.stringify([row.id, plain(name)]);
    const known = lost.get(key) ?? new Set(rows.map((r) => r.id));
    const find = async () => {
      const list = await api.list();
      api.signal.throwIfAborted();
      seen(list);
      return list.find(
        (r) => !r.approved && !known.has(r.id) && plain(r.draft.name) === plain(name),
      );
    };
    const done = (item: PreviewProduct) => {
      lost.delete(key);
      return item;
    };
    if (lost.has(key)) {
      // If the board cannot be read, this throws and nothing more is created.
      const item = await find();
      if (item) return done(item);
    }
    try {
      return done(await api.copy(row, name));
    } catch (e) {
      // The first request can also arrive between that read and this one.
      const taken = nameTaken(e) && lost.has(key);
      if (api.signal.aborted || !(uncertain(e) || taken)) throw e;
      lost.set(key, known);
      let item: PreviewProduct | undefined;
      try {
        item = await find();
      } catch (check) {
        if (denied(check) || api.signal.aborted) throw check;
        // Still unconfirmed, even though the name was refused.
        throw taken ? check : e;
      }
      if (item) return done(item);
      if (taken) lost.delete(key);
      throw e;
    }
  };
}

/** Hides or shows products, and recognises its own change after a lost reply. */
export function createSwitch() {
  const lost = new Map<string, { version: number; paused: boolean }>();
  return async function flip(api: ProductApi, row: PreviewProduct) {
    const paused = !row.paused;
    try {
      const item = await api.visibility(row);
      lost.delete(row.id);
      return item;
    } catch (e) {
      if (api.signal.aborted) throw e;
      if (uncertain(e)) lost.set(row.id, { version: row.version, paused });
      const mine = lost.get(row.id);
      if (
        !(uncertain(e) || outdated(e)) ||
        mine?.version !== row.version ||
        mine.paused !== paused
      )
        throw e;
      let now: PreviewProduct;
      try {
        now = await api.read(row);
      } catch (check) {
        if (denied(check) || missing(check) || outdated(e)) throw check;
        throw e;
      }
      if (now.version !== row.version + 1 || now.paused !== paused) throw e;
      lost.delete(row.id);
      return now;
    }
  };
}

/** An earlier decision whose reply was lost was recorded, not the latest one. */
export class DecisionLanded extends Error {
  constructor(public item: PreviewProduct) {
    super();
  }
}

/**
 * One review decision. `lost` keeps the unanswered ones for this version. The
 * version check stops a second decision, so read what was recorded before
 * calling the change someone else's.
 */
export async function decide(
  row: PreviewProduct,
  decision: ReviewDecision,
  lost: ReviewDecision[],
  signal: AbortSignal,
) {
  const matches = (item: PreviewProduct, sent: ReviewDecision) =>
    item.status === sent.status &&
    (sent.status === "approved"
      ? !sent.subcategoryCode || item.draft.subcategoryCode === sent.subcategoryCode
      : item.reason === sent.reason);
  try {
    return await decideProduct(row, decision, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    if (uncertain(e)) lost.push(decision);
    else if (!outdated(e) || !lost.length) throw e;
    let item: PreviewProduct | undefined;
    try {
      for (const status of new Set(lost.map((l) => l.status)))
        item ??= (await productReviews(status, signal)).find(
          (r) =>
            r.id === row.id &&
            r.version === row.version + 1 &&
            lost.some((l) => matches(r, l)),
        );
    } catch (check) {
      if (denied(check) || signal.aborted) throw check;
      throw uncertain(e) ? e : new Error("Decision not confirmed");
    }
    if (!item) throw e;
    if (matches(item, decision)) return item;
    throw new DecisionLanded(item);
  }
}
