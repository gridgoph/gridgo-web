import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Coins, Palette, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatPhp } from "@/lib/format";
import type {
  Choices,
  ClientRates,
  Mode,
  ProductDraft,
  ProductGroup,
} from "@/lib/api/preview-products";
import {
  art,
  modes,
  newGroup,
  newOption,
  newPricing,
  priceEdit,
  serviceName,
  servicesFor,
  tarp,
  unit,
  wholePeso,
  type Remembered,
} from "./model";
import { Chip, Field, Hint, NumberBox, Photo, Toggle } from "./Common";
import { Pricing } from "./Pricing";

export type EditProps = {
  d: ProductDraft;
  patch: (v: Partial<ProductDraft>) => void;
  client?: ClientRates;
};
export function Options({
  d,
  data,
  patch,
  client,
  groups,
  remember,
}: {
  data: Choices;
  groups: () => void;
  remember: Remembered;
} & EditProps) {
  const [choosing, setChoosing] = useState(!d.pricing);
  const services = servicesFor(data, d.categoryCode, d.subcategoryCode);
  const p = d.pricing;

  const types = data.productTypes.filter(
    (t) => t.categoryCode === d.categoryCode && !t.paperDestination && t.usable,
  );
  const needsType =
    (!d.custom || !!d.subcategoryCode) &&
    !types.some((t) => t.code === d.subcategoryCode);
  return (
    <>
      {((d.custom && !d.subcategoryCode) || needsType) && (
        <>
          <strong>Where does it fit?</strong>
          <div className="flex flex-wrap gap-2">
            {data.categories
              .filter((c) => servicesFor(data, c.code).length)
              .map((c) => (
                <Chip
                  key={c.code}
                  on={d.categoryCode === c.code}
                  click={() => {
                    const services = servicesFor(data, c.code);
                    patch({
                      categoryCode: c.code,
                      supplierServiceId:
                        services.length === 1 ? services[0].id : undefined,
                      subcategoryCode: undefined,
                    });
                  }}
                >
                  {c.name}
                </Chip>
              ))}
          </div>
          {d.custom ? (
            <Hint>
              GRIDGO matches your product to a type in this category during review.
            </Hint>
          ) : (
            <div className="flex flex-wrap gap-2">
              {types.map((t) => (
                <Chip
                  key={t.code}
                  on={false}
                  click={() => {
                    const lines = servicesFor(data, t.categoryCode, t.code);
                    patch({
                      subcategoryCode: t.code,
                      supplierServiceId: lines.length === 1 ? lines[0].id : undefined,
                    });
                  }}
                >
                  {t.name}
                </Chip>
              ))}
            </div>
          )}
        </>
      )}
      <div className="flex items-center gap-3">
        <Photo src={art(d.subcategoryCode ?? "")} className="h-16 w-20" />
        <div className="min-w-0 flex-1">
          <Field
            label="Product name"
            value={d.name}
            change={(name) => patch({ name })}
            placeholder="Acrylic key rings"
          />
        </div>
      </div>
      <label className="grid gap-1 text-sm font-bold">
        {d.custom ? "Description" : "Material or what you include"}
        <Textarea
          maxLength={500}
          className="bg-card font-normal"
          value={d.description}
          onChange={(e) => patch({ description: e.target.value })}
          placeholder="Round, 5 cm, with ring"
        />
      </label>
      {d.categoryCode &&
        (!services.length ? (
          <Link href="/supplier/services" className="underline">
            Set up a service for this category
          </Link>
        ) : (
          <>
            <strong>Shop service</strong>
            <div className="flex flex-wrap gap-2">
              {services.map((s) => (
                <Chip
                  key={s.id}
                  on={
                    s.id === d.supplierServiceId ||
                    (!d.supplierServiceId && services.length === 1)
                  }
                  click={() => patch({ supplierServiceId: s.id })}
                >
                  {serviceName(data, s.id)} ·{" "}
                  {s.state === "live" ? "Live" : "Awaiting activation"}
                </Chip>
              ))}
            </div>
          </>
        ))}
      <div className="gg-card grid grid-cols-1 gap-3">
        <Button
          variant="ghost"
          className="h-auto justify-start px-0 py-2 text-left whitespace-normal"
          aria-expanded={choosing}
          onClick={() => setChoosing(!choosing)}
        >
          <Coins className="size-6" />
          <span className="min-w-0 flex-1">
            How do you charge?
            <span className="block text-sm font-normal text-text-secondary">
              {p ? modes[p.mode] : "Choose a price format"}
            </span>
          </span>
          {choosing ? <ChevronDown /> : <ChevronRight />}
        </Button>
        {choosing && (
          <div className="flex flex-wrap gap-2">
            {(Object.keys(modes) as Mode[])
              .filter((m) => d.subcategoryCode !== tarp || m === "area" || m === "ask")
              .map((mode) => (
                <Chip
                  key={mode}
                  on={p?.mode === mode}
                  click={() => {
                    setChoosing(false);
                    if (p) remember.prices[p.mode] = p;
                    // Asking for a price has no rush fee. Keep the last one to restore.
                    if (p?.mode !== "ask") remember.rush = d.rush;
                    patch({
                      pricing:
                        remember.prices[mode] ?? newPricing(mode, d.subcategoryCode),
                      rush: mode === "ask" ? undefined : (d.rush ?? remember.rush),
                    });
                  }}
                >
                  {modes[mode]}
                </Chip>
              ))}
          </div>
        )}
        <Button
          variant="ghost"
          className="h-auto justify-start px-0 py-2 text-left whitespace-normal"
          onClick={groups}
        >
          <Palette className="size-6" />
          <span className="min-w-0 flex-1">
            Choices and extras
            <span className="block text-sm font-normal text-text-secondary">
              {d.groups.map((g) => g.name).join(", ") || "Add a choice"}
            </span>
          </span>
          <ChevronRight />
        </Button>
      </div>
      {p &&
        wholePeso(d.subcategoryCode) &&
        ["table", "each", "pack"].includes(p.mode) && (
          <Hint>Enter whole pesos for this product.</Hint>
        )}
      {p && (
        <Pricing
          key={p.mode}
          p={p}
          code={d.subcategoryCode}
          client={client?.pricing}
          change={(pricing) => patch({ pricing })}
        />
      )}
    </>
  );
}

export function Groups({ d, patch, client }: EditProps) {
  const [open, setOpen] = useState(0);
  const mode = d.pricing?.mode;
  const extra =
    !d.pricing || mode === "ask"
      ? "on top of your price"
      : mode === "job"
        ? "for the whole job"
        : "per " + unit(d.pricing);
  return (
    <>
      <Hint>Extra cost {extra}. Leave it blank or enter 0 for no extra cost.</Hint>
      {d.groups.map((g, i) => {
        const update = (v: Partial<ProductGroup>) =>
          patch({ groups: d.groups.map((x) => (x === g ? { ...g, ...v } : x)) });
        return (
          <section key={i} className="gg-card grid grid-cols-1 gap-3">
            <Button
              variant="ghost"
              aria-expanded={open === i}
              className="h-auto justify-between px-0 text-left whitespace-normal"
              onClick={() => setOpen(open === i ? -1 : i)}
            >
              {g.name || "New group"} · {g.options.filter((o) => o.active).length} on{" "}
              {open === i ? <ChevronDown /> : <ChevronRight />}
            </Button>
            {open === i && (
              <>
                <Field
                  label="Group name"
                  value={g.name}
                  change={(name) => update({ name })}
                />
                <div className="flex flex-wrap gap-1">
                  <Chip on={g.kind === "spec"} click={() => update({ kind: "spec" })}>
                    Client must choose
                  </Chip>
                  <Chip on={g.kind === "addon"} click={() => update({ kind: "addon" })}>
                    Client can add
                  </Chip>
                </div>
                <div className="grid grid-cols-[44px_1fr_5rem_44px] items-center gap-1 text-sm">
                  <b>Offer</b>
                  <b>Choice</b>
                  <b className="text-right">+₱</b>
                  <span />
                  {g.options.map((o, j) => {
                    const change = (v: Partial<typeof o>) =>
                      update({
                        options: g.options.map((x) => (x === o ? { ...x, ...v } : x)),
                      });
                    const extra = client?.groups[i]?.options.find(
                      (x) => x.id === o.id,
                    )?.clientExtraMinor;
                    return (
                      <div key={o.id} className="contents">
                        <Toggle
                          label={"Offer " + (o.name || j + 1)}
                          on={o.active}
                          change={() => change({ active: !o.active })}
                        />
                        <Input
                          aria-label={"Choice " + (j + 1)}
                          maxLength={70}
                          className="h-11 px-2"
                          value={o.name}
                          onChange={(e) => change({ name: e.target.value })}
                        />
                        <NumberBox
                          hide
                          label={"Extra " + (j + 1)}
                          places={2}
                          priceRow={o}
                          value={o.extraMinor || undefined}
                          placeholder="0"
                          change={(v, text) =>
                            change(priceEdit({ extraMinor: v ?? 0 }, text))
                          }
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={"Remove choice " + (j + 1)}
                          onClick={() =>
                            update({ options: g.options.filter((x) => x !== o) })
                          }
                        >
                          <X />
                        </Button>
                        {extra != null && (
                          <span className="col-span-full text-right text-xs">
                            For 1: +{formatPhp(extra)} (est.)
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <Button
                  disabled={g.options.length >= 20}
                  onClick={() => update({ options: [...g.options, newOption()] })}
                >
                  + Add a choice
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    patch({ groups: d.groups.filter((x) => x !== g) });
                    setOpen(0);
                  }}
                >
                  Remove group
                </Button>
              </>
            )}
          </section>
        );
      })}
      <Button
        disabled={d.groups.length >= 6}
        onClick={() => {
          setOpen(d.groups.length);
          patch({ groups: [...d.groups, newGroup("addon")] });
        }}
      >
        + Add a group
      </Button>
    </>
  );
}
