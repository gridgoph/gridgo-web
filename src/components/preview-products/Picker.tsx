import Link from "next/link";
import {
  Check,
  ChevronRight,
  FileText,
  ScrollText,
  ScanLine,
  Plus,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Choices, PreviewProduct, ProductDraft } from "@/lib/api/preview-products";
import { added, art, closeTo, paperHref, servicesFor, start, type Pick } from "./model";
import { Chip, Head, Hint, Photo } from "./Common";

// Leaving for service setup or Paper and prices comes back to this pick.
function returnHere() {
  history.replaceState({ ...history.state, returnToPicker: true }, "", location.href);
}
export function Picker({
  pick,
  change,
  data,
  rows,
  back,
  begin,
  open,
  unconfirmed,
  checksFirst,
}: {
  pick: Pick;
  change: (pick: Pick) => void;
  data: Choices;
  rows: PreviewProduct[];
  back: () => void;
  begin: (drafts: ProductDraft[]) => void;
  open: (row: PreviewProduct) => void;
  /** Why the last press could not be confirmed. */
  unconfirmed?: string;
  /** Whether Set prices looks for this pick in Products before adding it. */
  checksFirst: (draft: ProductDraft) => boolean;
}) {
  const { search, category, picked } = pick;
  const setCategory = (category: string) => change({ ...pick, category });
  const query = search.trim().toLowerCase().replaceAll("_", " ");
  const hasExamples = picked.some((d) =>
    data.productTypes.some(
      (t) =>
        t.code === d.subcategoryCode && t.starter && t.starter.pricing.mode !== "ask",
    ),
  );
  const inCategory = data.productTypes.filter(
    (t) => !category || t.categoryCode === category,
  );
  const matches = inCategory.filter((t) =>
    [t.starter?.name, t.name, t.code, ...t.examples, t.starter?.description]
      .join(" ")
      .toLowerCase()
      .replaceAll("_", " ")
      .includes(query),
  );
  const suggested =
    query && !matches.length
      ? inCategory.filter((t) =>
          [t.starter?.name ?? "", t.name, ...t.examples].some((term) => {
            const text = term.toLowerCase();
            return [text, ...text.split(/\s+/)].some((word) => closeTo(query, word));
          }),
        )
      : [];
  const types = matches.length ? matches : suggested;
  const codes = new Set(data.productTypes.map((t) => t.categoryCode));
  const products = types.filter((t) => !t.paperDestination);
  const tiles = [...products.slice(0, 8), undefined, ...products.slice(8)];
  const categories = data.categories.filter((c) => servicesFor(data, c.code).length);
  const customCategory =
    categories.find((c) => c.code === category)?.code ??
    (categories.length === 1 ? categories[0].code : undefined);
  const paper = types.filter((t) => t.paperDestination);
  const links = paper.length > 0 && (
    <section className="grid gap-2">
      <strong>Paper and prices</strong>
      <div className="gg-card-flush grid divide-y divide-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {paper.map((t) => {
          const section = t.paperDestination!;
          const Icon = { documents: FileText, plans: ScrollText, scanCopy: ScanLine }[
            section
          ];
          return (
            <Link
              key={section}
              href={paperHref(section)}
              onClick={returnHere}
              className="flex items-center gap-3 p-4 hover:bg-muted"
            >
              <Icon className="size-6" />
              <span className="flex-1">
                <b>{t.name}</b>
                <span className="block text-sm text-text-secondary">
                  Sizes and prices
                </span>
              </span>
              <ChevronRight className="size-5" />
            </Link>
          );
        })}
      </div>
    </section>
  );
  const filtered = !!(search.trim() || category);
  return (
    <div className="grid grid-cols-1 gap-4">
      <Head title="What do you make?" sub="Pick one or more products" back={back} />
      <label className="relative">
        <Search className="absolute top-3 left-3 size-5" />
        <Input
          type="search"
          className="pl-10"
          aria-label="Search products"
          placeholder="Search products"
          value={search}
          onChange={(e) => change({ ...pick, search: e.target.value })}
        />
      </label>
      <div
        role="group"
        aria-label="Product categories"
        className="flex min-w-0 gap-2 overflow-x-auto p-1 md:flex-wrap md:overflow-visible"
      >
        <Chip on={!category} click={() => setCategory("")}>
          All
        </Chip>
        {data.categories
          .filter((c) => codes.has(c.code))
          .map((c) => (
            <Chip key={c.code} on={category === c.code} click={() => setCategory(c.code)}>
              {c.name}
            </Chip>
          ))}
      </div>
      {!!suggested.length && <strong>Did you mean one of these?</strong>}
      {!types.length && <Hint>No match here. Add it in your own words.</Hint>}
      {filtered && links}
      <div className="grid grid-cols-3 gap-2 md:grid-cols-4 xl:grid-cols-6">
        {tiles.map((t) => {
          const existing = t && added(rows, t.code);
          const available = t
            ? t.usable && servicesFor(data, t.categoryCode, t.code).length > 0
            : !!categories.length;
          const title = (
            <>
              {t ? (
                <Photo
                  src={t.imageUrl || art(t.code)}
                  className="h-20 w-full rounded-none"
                />
              ) : (
                <span className="grid h-20 w-full place-items-center bg-muted">
                  <Plus className="size-8" />
                </span>
              )}
              <span className="px-1">
                {t?.starter?.name ?? t?.name ?? "Something else"}
              </span>
            </>
          );
          if (!available && !existing)
            return (
              <Link
                key={t?.code ?? "custom"}
                href="/supplier/services"
                onClick={returnHere}
                className="flex min-w-0 flex-col items-center gap-2 overflow-hidden rounded-xl border bg-card pb-3 text-center text-sm font-bold hover:bg-muted"
              >
                {title}
                <span className="px-1 text-xs">
                  <span className="underline">Set up service</span>
                  {t && (
                    <span className="block">
                      {data.categories.find((c) => c.code === t.categoryCode)?.name}
                    </span>
                  )}
                </span>
              </Link>
            );
          const on = picked.some((d) => d.subcategoryCode === t?.code);
          return (
            <Button
              key={t?.code ?? "custom"}
              aria-pressed={existing ? undefined : on}
              className="relative h-full min-w-0 flex-col justify-start overflow-hidden rounded-xl px-0 pt-0 pb-3 text-sm whitespace-normal aria-pressed:ring-2 aria-pressed:ring-foreground"
              onClick={() => {
                if (existing) return open(existing);
                change({
                  ...pick,
                  picked: on
                    ? picked.filter((d) => d.subcategoryCode !== t?.code)
                    : [...picked, start(data, t, search, customCategory)],
                });
              }}
            >
              {title}
              {existing && (
                <span className="absolute top-1 right-1 rounded-full bg-card px-2 py-1 text-xs">
                  Added
                </span>
              )}
              {on && (
                <Check className="absolute top-1 right-1 size-6 rounded-full bg-foreground p-1 text-background" />
              )}
            </Button>
          );
        })}
      </div>
      {!filtered && links}
      <div className="sticky bottom-0 grid gap-2 bg-canvas py-3 sm:justify-items-end">
        <Hint>
          {picked
            .slice(0, 3)
            .map((d) => d.name || "Something else")
            .join(", ")}
          {picked.length > 3 && " and " + (picked.length - 3) + " more"}
        </Hint>
        {hasExamples && (
          <Hint>Example prices are editable. Check them before sending.</Hint>
        )}
        {unconfirmed && (
          <div role="alert" className="text-sm font-bold text-error">
            {unconfirmed}
            {picked.some(checksFirst)
              ? "Set prices again and we’ll check Products first."
              : "Go back and refresh Products to check."}
          </div>
        )}
        <Button variant="primary" disabled={!picked.length} onClick={() => begin(picked)}>
          Set prices
          {picked.length
            ? " for " + picked.length + (picked.length === 1 ? " product" : " products")
            : ""}
        </Button>
      </div>
    </div>
  );
}
