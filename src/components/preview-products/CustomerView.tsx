import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { formatPhp } from "@/lib/format";
import type {
  Choices,
  ProductApi,
  ProductDraft,
  PricePreview,
  ClientRates,
  CustomerProduct,
  ProductPreview,
  ProductSelection,
} from "@/lib/api/preview-products";
import { Chip, Hint, Lines, NumberBox, Photo, Toggle } from "./Common";
import { denied, explain, formatNames, timeLabel, unit } from "./model";

export function useQuote(
  api: ProductApi,
  draft: ProductDraft,
  selection: ProductSelection,
  mode: "full" | "sample" | "rates" | null,
  withdraw: () => void,
) {
  const [retry, setRetry] = useState(0);
  const [response, setResponse] = useState<{
    draft: ProductDraft;
    selection: ProductSelection;
    mode: typeof mode;
    result?: ProductPreview | PricePreview;
    previousItem?: ProductPreview["item"] | ClientRates;
    error?: string;
  }>();
  useEffect(() => {
    if (!mode) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      const pending =
        mode === "full"
          ? api.preview(draft, selection, controller.signal)
          : api.prices(
              draft,
              mode === "sample" ? selection : undefined,
              controller.signal,
            );
      pending.then(
        (result) => {
          if (!controller.signal.aborted) setResponse({ mode, draft, selection, result });
        },
        (e) => {
          if (controller.signal.aborted) return;
          if (denied(e)) withdraw();
          else
            setResponse((previous) => ({
              mode,
              draft,
              selection,
              error: explain(
                e,
                mode !== "rates" &&
                  (draft.pricing?.mode === "length" || draft.pricing?.mode === "area"),
                "Could not check the price. Check your connection and try again.",
              ),
              previousItem:
                previous?.draft === draft && previous.mode === mode
                  ? (previous.result?.item ?? previous.previousItem)
                  : undefined,
            }));
        },
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, draft, selection, mode, retry, withdraw]);
  // Keep the controls mounted as quantity changes, never show a previous total.
  const same = mode && response?.draft === draft && response.mode === mode;
  const current = same && response.selection === selection;
  return {
    item: same ? (response.result?.item ?? response.previousItem) : undefined,
    quote: current ? response.result?.quote : undefined,
    error: current ? response.error : undefined,
    retry: () => {
      setResponse(undefined);
      setRetry((n) => n + 1);
    },
  };
}

type Props = {
  draft: ProductDraft;
  view: ReturnType<typeof useQuote>;
  selection: ProductSelection;
  select: (v: ProductSelection) => void;
  data: Choices;
};
function fullItem(item?: ClientRates): item is CustomerProduct {
  return !!item && "photos" in item;
}
export function CustomerView({ draft, view, selection: s, select, data }: Props) {
  const [index, setIndex] = useState(0);
  const { quote, error } = view;
  const item = fullItem(view.item) ? view.item : undefined;
  const photo = item?.photos[index] ?? item?.photos[0];
  const rates =
    item?.pricing.tiers?.map((t) => [
      t.minQty + "+ pieces",
      formatPhp(t.clientPriceMinor!),
    ]) ?? [];

  return (
    <section className="gg-card grid grid-cols-1 gap-4">
      {item ? (
        <>
          <Photo
            src={photo?.mediumUrl ?? photo?.downloadUrl}
            alt={item.name}
            className="h-48 w-full bg-muted object-contain md:h-64"
          />
          {item.photos.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {item.photos.map((photo, i) => (
                <Button
                  key={photo.fileId}
                  aria-pressed={i === index}
                  aria-label={"View photo " + (i + 1)}
                  className="h-auto rounded-xl p-0 aria-pressed:ring-2 aria-pressed:ring-foreground"
                  onClick={() => setIndex(i)}
                >
                  <Photo
                    src={photo.thumbUrl ?? photo.downloadUrl}
                    className="h-14 w-16"
                  />
                </Button>
              ))}
            </div>
          )}
          <div>
            <h3 className="text-h2 m-0">{item.name}</h3>
            <p className="m-0 whitespace-pre-wrap">{item.description}</p>
          </div>
          <strong>
            {item.clientFromPriceMinor == null
              ? "Ask for a price"
              : item.pricing.mode === "job"
                ? "From " + formatPhp(item.clientFromPriceMinor) + " per job"
                : "From " +
                  formatPhp(item.clientFromPriceMinor) +
                  " for 1 " +
                  unit(item.pricing)}
          </strong>
          {rates.length > 0 && <Lines lines={rates} />}
          {item.clientFromPriceMinor != null && (
            <Hint>
              {item.pricing.mode === "job"
                ? "This includes the GRIDGO fee. The total below changes with your choices."
                : "Prices for 1 include the GRIDGO fee. The fee can be lower on larger orders, so check the total below."}
            </Hint>
          )}
        </>
      ) : (
        !error && <Hint>Checking client prices…</Hint>
      )}
      <Sample draft={draft} view={view} selection={s} select={select} />
      {item && (
        <>
          <Lines
            lines={[
              ["Ready in", timeLabel(quote?.productionTime ?? item.productionTime)],
              ["Artwork", formatNames(item.formatCodes, data.formats)],
            ]}
          />
          {item.prep && <p className="m-0 whitespace-pre-wrap">{item.prep}</p>}
        </>
      )}
    </section>
  );
}

export function Sample({ draft, view, selection: s, select }: Omit<Props, "data">) {
  const { item, quote, error } = view;
  // A tiny minimum can round to zero. Dimensions must be editable before
  // the API can price the first sample, without guessing client amounts.
  const p = item?.pricing ?? draft.pricing;
  if (!p) return null;
  const summary = quote?.clientItemSubtotalMinor;
  const patch = (v: Partial<ProductSelection>) => select({ ...s, ...v });
  return (
    <>
      {item?.pricing.cells && (
        <div className="flex flex-wrap gap-2">
          {item.pricing.cells.map((c) => (
            <Chip key={c.id} on={s.cellId === c.id} click={() => patch({ cellId: c.id })}>
              {c.size} · {c.material} · {formatPhp(c.clientPriceMinor!)} for 1
            </Chip>
          ))}
        </div>
      )}
      {p.mode === "area" && (
        <>
          <Hint>
            Minimum charge for {p.minWidthMilli! / 1000} × {p.minHeightMilli! / 1000} ft.
            Widest print, {p.printerMaxWidthFeet} ft.
          </Hint>
          <div className="grid grid-cols-2 gap-2">
            <NumberBox
              label="Sample width in feet"
              places={3}
              value={s.widthMilli}
              change={(widthMilli) => patch({ widthMilli })}
            />
            <NumberBox
              label="Sample height in feet"
              places={3}
              value={s.heightMilli}
              change={(heightMilli) => patch({ heightMilli })}
            />
          </div>
        </>
      )}
      {p.mode === "length" && (
        <>
          <Hint>
            Minimum charge for {p.minLengthMilli! / 1000} {p.unit}.
          </Hint>
          <NumberBox
            label={p.unit === "foot" ? "Length in feet" : "Length in metres"}
            places={3}
            value={s.lengthMilli}
            change={(lengthMilli) => patch({ lengthMilli })}
          />
        </>
      )}
      {item?.groups.map((g, i) => {
        // The minimum required option is already in the client rate.
        if (
          g.kind === "spec" &&
          g.options.length === 1 &&
          !g.options[0].clientExtraMinor
        ) {
          const option = g.options[0];
          const extra = draft.groups
            .flatMap((group) => group.options)
            .find((o) => o.id === option.id)?.extraMinor;
          if (!extra) return null;
          return (
            <div key={i}>
              <strong>
                {g.name} · {option.name}
              </strong>
              <Hint>Your +{formatPhp(extra)} is included in the price.</Hint>
            </div>
          );
        }
        return (
          <div key={i} className="grid gap-2">
            <strong>
              {g.name}
              {g.kind === "addon" ? " (optional)" : ""}
            </strong>
            <div className="flex flex-wrap gap-2">
              {g.options.map((o) => {
                const on = s.optionIds.includes(o.id);
                return (
                  <Chip
                    key={o.id}
                    on={on}
                    click={() => {
                      const other = s.optionIds.filter((id) =>
                        g.kind === "addon"
                          ? id !== o.id
                          : !g.options.some((c) => c.id === id),
                      );
                      patch({
                        optionIds: on && g.kind === "addon" ? other : [...other, o.id],
                      });
                    }}
                  >
                    {o.name}
                    {o.clientExtraMinor > 0 &&
                      (p.mode === "ask"
                        ? " (est. +" + formatPhp(o.clientExtraMinor) + " for 1)"
                        : " (+" + formatPhp(o.clientExtraMinor) + " for 1)")}
                  </Chip>
                );
              })}
            </div>
          </div>
        );
      })}
      {item?.rush && (
        <div className="flex items-center justify-between gap-2">
          <strong>
            Rush {item.rush.productionTime && "· " + timeLabel(item.rush.productionTime)}{" "}
            · up to +{formatPhp(item.rush.clientFeeMinor)}
          </strong>
          <Toggle label="Rush" on={!!s.rush} change={() => patch({ rush: !s.rush })} />
        </div>
      )}
      <div className="flex items-center justify-between gap-3 rounded-xl bg-muted p-3">
        {p.mode !== "job" && (
          <div className="w-24">
            <NumberBox
              label="Quantity"
              value={s.quantity || undefined}
              change={(v) => patch({ quantity: v ?? 0 })}
            />
          </div>
        )}
        <div className="min-w-0 text-right tabular-nums" aria-live="polite">
          <strong className="text-lg">
            {error
              ? "Check your choices"
              : !quote
                ? "Checking…"
                : summary == null
                  ? "Request a quote"
                  : "Total " + formatPhp(summary)}
          </strong>
          {quote?.priceMinor != null && (
            <Hint>You get {formatPhp(quote.priceMinor)}</Hint>
          )}
        </div>
      </div>
      {item && (
        <Hint>
          {p.mode === "ask"
            ? "Final price is quoted by the shop for the whole job. Option amounts are estimates for 1."
            : (summary == null ? "" : "This is the exact total for your order. ") +
              "Prices for 1 are estimates."}
        </Hint>
      )}
      {quote?.status === "ask" &&
        quote.extrasMinor != null &&
        quote.clientExtrasMinor != null && (
          <Lines
            lines={[
              ["Extras for your shop", formatPhp(quote.extrasMinor)],
              ["Estimated extras (for 1)", formatPhp(quote.clientExtrasMinor)],
            ]}
          />
        )}
    </>
  );
}
