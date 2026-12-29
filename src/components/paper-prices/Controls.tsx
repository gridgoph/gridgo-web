import { LockKeyhole } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type {
  PaperListing,
  PaperSettings,
  PrinterWidth,
  PrintService,
  ScannerWidth,
} from "@/lib/api/types";
import { formatPhp } from "@/lib/format";
import {
  documents,
  documentTiers,
  feeKey,
  planSizes,
  planTiers,
  priceColumns,
  priceText,
  printCell,
  printKey,
  type BlockedRemoval,
  scanSizes,
  sizeName,
  type PaperDraft,
} from "@/lib/paper-prices";

export const card = "rounded-[18px] border border-outline bg-surface p-4";
export const hint = "text-sm text-text-secondary";

export function Toggle({
  id,
  label,
  checked,
  change,
}: {
  id?: string;
  label: string;
  checked: boolean;
  change: (value: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 min-w-12 shrink-0 cursor-pointer items-center justify-center">
      <Switch
        id={id}
        aria-label={label}
        className="gg-sign-pause data-checked:bg-success [&_[data-slot=switch-thumb]]:bg-white scale-125"
        checked={checked}
        onCheckedChange={change}
      />
    </label>
  );
}

function Choice<T extends number>({
  title,
  options,
  value,
  choose,
}: {
  title: string;
  options: [T, string][];
  value: T | null;
  choose: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={title}>
      <p className="mb-2 font-bold">{title}</p>
      <div className="grid grid-cols-3 gap-2">
        {options.map(([width, label]) => (
          <Button
            key={width}
            aria-pressed={width === value}
            variant={width === value ? "default" : "outline"}
            onClick={() => choose(width)}
          >
            {label}
          </Button>
        ))}
      </div>
    </div>
  );
}

export function Printer({
  width,
  change,
}: {
  width: PrinterWidth | null;
  change: (v: PrinterWidth) => void;
}) {
  return (
    <div className="grid gap-2">
      <Choice<PrinterWidth>
        title="Widest paper your printer takes"
        options={[
          [24, "24 in"],
          [36, "36 in"],
          [42, "42 in"],
        ]}
        value={width}
        choose={change}
      />
      <p className={hint}>Wider sizes turn off automatically. Their prices are kept.</p>
    </div>
  );
}

type Props = {
  saved: PaperSettings;
  draft: PaperDraft;
  change: (patch: Partial<PaperDraft>) => void;
  errors: Record<string, string>;
  supplier: boolean;
};

function Money({
  field,
  label,
  initial,
  disabled,
  locked,
  approved,
  draft,
  change,
  errors,
  fee,
}: Pick<Props, "draft" | "change" | "errors"> & {
  field: string;
  label: string;
  initial: number | null;
  disabled?: boolean;
  locked?: boolean;
  approved?: number | null;
  fee?: boolean;
}) {
  const value = draft.inputs[field] ?? priceText(initial);
  return (
    <div className="min-w-0">
      <div className="relative">
        {value && (
          <span
            aria-hidden
            className="text-text-secondary pointer-events-none absolute top-1/2 left-1 -translate-y-1/2 text-xs"
          >
            ₱
          </span>
        )}
        {locked && !value && (
          <LockKeyhole
            aria-hidden
            className="pointer-events-none absolute inset-0 m-auto size-4 text-text-secondary"
          />
        )}
        <Input
          aria-label={label}
          aria-description={locked ? "Protected listing price" : undefined}
          inputMode={fee ? "decimal" : "numeric"}
          placeholder={locked ? "" : "—"}
          value={value}
          aria-invalid={!!errors[field]}
          disabled={disabled}
          className={
            "h-11 px-1 text-center font-semibold tabular-nums disabled:bg-muted disabled:opacity-100 placeholder-shown:border-dashed placeholder-shown:bg-muted " +
            (value ? "pl-3" : "")
          }
          onChange={(event) =>
            change({ inputs: { ...draft.inputs, [field]: event.target.value } })
          }
        />
      </div>
      {approved !== undefined && approved !== initial && (
        <div className="mt-1 text-center text-xs text-text-secondary">
          Approved {approved == null ? "—" : formatPhp(approved)}
        </div>
      )}
    </div>
  );
}

function Missing({ supplier, children }: { supplier: boolean; children: ReactNode }) {
  return (
    <div className={hint}>
      {children}{" "}
      {supplier ? (
        <Link
          className="inline-flex min-h-11 items-center font-bold underline"
          href="/supplier/catalogue/add"
          target="_blank"
          rel="noopener noreferrer"
        >
          Add products
        </Link>
      ) : (
        "The shop can update this in Add products."
      )}
    </div>
  );
}

function PriceGrid({
  item,
  blockedRemovals,
  ...props
}: Props & { item: PaperListing; blockedRemovals: BlockedRemoval[] }) {
  const { draft, supplier } = props;
  const isPlan = item.productType === "plans";
  const columns = priceColumns(item, draft.printerWidthInches);
  const protectedSizes = columns
    .filter(({ size }) => item.readOnlySizes?.[size])
    .map(({ label }) => label);
  const fallbackSizes = columns
    .filter(
      ({ size }) =>
        item.conversionPrices?.[size] &&
        !(item.expressPricing && size in item.expressPricing),
    )
    .map(({ label }) => label);
  const conflict = item.readOnlyReason === "legacy_option_price_conflict";
  const changed = item.readOnlyReason === "legacy_conversion_changed";
  const status =
    item.reviewStatus === "approved"
      ? "Approved"
      : item.reviewStatus === "pending"
        ? "In review"
        : "Needs review";
  return (
    <section className={card + " grid min-w-0 grid-cols-1 gap-3"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">{item.name}</h3>
        <span className={hint}>{status}</span>
      </div>
      {changed ? (
        <p className={hint}>
          The original prices changed during review. Operations must return this listing
          for revision.
        </p>
      ) : conflict || protectedSizes.length ? (
        <Missing supplier={supplier}>
          Prices vary by option for{" "}
          {conflict ? "this listing" : protectedSizes.join(", ")}.{" "}
          {supplier && (
            <Link
              className="mr-3 inline-flex min-h-11 items-center font-bold underline"
              href={
                "/supplier/catalogue/" + encodeURIComponent(item.itemId) + "?step=price"
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              Open listing prices
            </Link>
          )}
        </Missing>
      ) : !item.editable || item.readOnlyReason ? (
        <Missing supplier={supplier}>This listing is read-only.</Missing>
      ) : null}
      {fallbackSizes.length > 0 ? (
        <p className={hint}>Listing prices apply to {fallbackSizes.join(", ")}.</p>
      ) : (
        !item.expressPricing &&
        !item.readOnlyReason && (
          <p className={hint}>
            No individual prices yet. Existing listing rules apply until new rates are
            approved.
          </p>
        )
      )}
      {/* A saved table box can cover two plan sizes. Keep the pair together
          and split long lists into bands so every price fits on a phone. */}
      {[columns.slice(0, 4), columns.slice(4)]
        .filter((group) => group.length)
        .map((group) => (
          <table key={group[0].size} className="w-full table-fixed text-sm">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="w-[25%] py-2 text-left font-normal text-text-secondary"
                >
                  {isPlan ? "Per sheet" : "Per page"}
                </th>
                {group.map(({ size, label }) => (
                  <th key={size} scope="col" className="py-2 text-center">
                    {label.split(" / ").map((name, index) => (
                      <span
                        key={name}
                        className={
                          index
                            ? "block text-xs font-normal text-text-secondary"
                            : "block"
                        }
                      >
                        {name}
                      </span>
                    ))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(isPlan ? planTiers : documentTiers).map((tier) => (
                <tr key={tier.label} className="border-t border-outline">
                  <th scope="row" className="py-2 pr-1 text-left">
                    {tier.label}
                  </th>
                  {group.map(({ size, label }) => {
                    const cell = printCell(item, size, tier);
                    return (
                      <td key={size} className="py-2 pl-1 align-top">
                        <Money
                          {...props}
                          field={printKey(item, size, tier)}
                          disabled={!cell.editable}
                          locked={!!item.readOnlySizes?.[size] || !!item.readOnlyReason}
                          initial={cell.initial}
                          approved={cell.approved}
                          label={item.name + " " + label + " " + tier.label}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      {blockedRemovals
        .filter((entry) => entry.itemId === item.itemId)
        .map(({ field, size, tier, price }) => (
          <div key={field} className="grid gap-1">
            <p className="text-sm text-destructive">{props.errors[field]}</p>
            <Button
              className="h-auto whitespace-normal text-sm"
              onClick={() => {
                props.change({ inputs: { ...draft.inputs, [field]: priceText(price) } });
                document.getElementById("paper-size-" + size)?.focus();
              }}
            >
              Restore {sizeName(size)} {tier} and go to size switch
            </Button>
          </div>
        ))}
    </section>
  );
}

export function PrintControls({
  product,
  blockedRemovals,
  ...props
}: Props & { product: PrintService; blockedRemovals: BlockedRemoval[] }) {
  const { draft, change, saved, supplier } = props;
  const isPlan = product === "plans";
  const items = saved.listings.filter((item) => item.productType === product);
  return (
    <>
      {isPlan && (
        <Printer
          width={draft.printerWidthInches}
          change={(printerWidthInches) => change({ printerWidthInches })}
        />
      )}
      <section className={card}>
        <h3 className="font-bold">{isPlan ? "Plan sizes" : "Paper sizes"}</h3>
        <div className="mt-1 grid grid-cols-2 gap-x-4 sm:grid-cols-4">
          {(isPlan ? planSizes(draft.printerWidthInches) : documents).map((size) => (
            <div key={size} className="flex items-center justify-between">
              {sizeName(size)}
              <Toggle
                id={"paper-size-" + size}
                label={sizeName(size)}
                checked={draft.sizes[product][size]}
                change={(on) =>
                  change({
                    sizes: {
                      ...draft.sizes,
                      [product]: { ...draft.sizes[product], [size]: on },
                    },
                  })
                }
              />
            </div>
          ))}
        </div>
        <div className="mt-2 flex items-center justify-between border-t border-outline pt-2">
          {isPlan ? (
            <>
              <div>
                <strong>Can print true to scale</strong>
                <p className={hint}>For architects and engineers</p>
              </div>
              <Toggle
                label="True to scale"
                checked={draft.trueScale}
                change={(trueScale) => change({ trueScale })}
              />
            </>
          ) : (
            <>
              <div>
                <strong>Can print on two sides</strong>
                <p className={hint}>Each side counts as one page</p>
              </div>
              <Toggle
                label="Two sides"
                checked={draft.twoSided}
                change={(twoSided) => change({ twoSided })}
              />
            </>
          )}
        </div>
      </section>
      {items.length ? (
        <p className={hint}>
          Whole pesos per {isPlan ? "sheet" : "page"}. Switch off a size to keep its
          prices. Price changes go for review.
        </p>
      ) : (
        <Missing supplier={supplier}>No matching listings yet.</Missing>
      )}
      {items.map((item) => (
        <PriceGrid
          {...props}
          blockedRemovals={blockedRemovals}
          key={item.itemId}
          item={item}
        />
      ))}
    </>
  );
}

export function ScannerControls(props: Props) {
  const { saved, draft, change, supplier } = props;
  if (!draft.scanners.length)
    return (
      <Missing supplier={supplier}>Add a print service before setting scan fees.</Missing>
    );
  return (
    <>
      <p className={hint}>
        Clients pay the scan fee per original sheet, plus printing and the GRIDGO fee.
        Minimum {formatPhp(saved.minimumScanFeeMinor)} per sheet.
        {saved.minimumScanFeeMinor === 0 &&
          " Enter 0 for free scanning. Clear a fee to remove it."}
      </p>
      {draft.scanners.map((line, index) => {
        const names = saved.listings
          .filter((item) => item.supplierServiceId === line.supplierServiceId)
          .map((item) => item.name);
        const update = (values: { enabled?: boolean; maxScanWidthMm?: ScannerWidth }) =>
          change({
            scanners: draft.scanners.map((s) => (s === line ? { ...s, ...values } : s)),
          });
        const title = "Scanner " + (index + 1);
        return (
          <section key={line.supplierServiceId} className={card + " grid gap-3"}>
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-bold">{title}</h3>
                <p className={hint}>
                  {names.join(", ") || "Service line " + line.supplierServiceId}
                </p>
              </div>
              <Toggle
                label={title}
                checked={line.enabled}
                change={(enabled) => update({ enabled })}
              />
            </div>
            <Choice<ScannerWidth>
              title="Widest original your scanner takes"
              options={[
                [297, "A3"],
                [610, "24 in"],
                [914, "36 in"],
              ]}
              value={line.maxScanWidthMm}
              choose={(maxScanWidthMm) => update({ maxScanWidthMm })}
            />
            {line.maxScanWidthMm && (
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                {scanSizes(line.maxScanWidthMm).map((size) => (
                  <div key={size} className="min-w-0">
                    <p className="mb-1 text-sm">{sizeName(size)}</p>
                    <Money
                      {...props}
                      fee
                      field={feeKey(line, size)}
                      label={title + " " + sizeName(size) + " fee"}
                      initial={line.scanFeesMinor[size] ?? null}
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}
