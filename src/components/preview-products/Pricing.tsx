import { useState } from "react";
import { Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatPhp } from "@/lib/format";
import type { ProductPricing, CustomerProduct } from "@/lib/api/preview-products";
import { Chip, Field, Hint, NumberBox } from "./Common";
import { axisHints, newPricing, priceEdit, unit } from "./model";

type Props = {
  p: ProductPricing;
  change: (p: ProductPricing) => void;
  client?: CustomerProduct["pricing"];
  /** The product type, for suggested sizes and materials. */
  code?: string;
};
type Axis = "size" | "material";
function Matrix({ p, change, client, code }: Props) {
  const cells = p.cells ?? [];
  const sizes = [...new Set(cells.map((c) => c.size))];
  const materials = [...new Set(cells.map((c) => c.material))];
  const [editing, setEditing] = useState<{ axis: Axis; old?: string }>();
  const [name, setName] = useState("");
  function edit(axis: Axis, old?: string) {
    setName(old ?? "");
    setEditing({ axis, old });
  }
  function axisButton(axis: Axis, label: string) {
    return (
      <Button
        size="sm"
        className="h-auto min-w-0 gap-1 px-1 text-xs whitespace-normal"
        aria-label={"Edit " + axis + " " + label}
        onClick={() => edit(axis, label)}
      >
        {label}
        <Pencil className="size-3" />
      </Button>
    );
  }
  const axis = editing?.axis ?? "size";
  const labels = axis === "size" ? sizes : materials;
  const duplicate = labels.some(
    (n) => n !== editing?.old && n.toLowerCase() === name.trim().toLowerCase(),
  );
  function save(remove = false) {
    const old = editing?.old;
    const label = name.trim();
    const next = old
      ? remove
        ? cells.filter((c) => c[axis] !== old)
        : cells.map((c) => (c[axis] === old ? { ...c, [axis]: label } : c))
      : [
          ...cells,
          ...(axis === "size" ? materials : sizes).map((other) => ({
            id: crypto.randomUUID(),
            size: axis === "size" ? label : other,
            material: axis === "material" ? label : other,
          })),
        ];
    change({ ...p, cells: next });
    setEditing(undefined);
  }
  if (!cells.length)
    return (
      <Button onClick={() => change(newPricing("table", code))}>
        Add sizes and materials
      </Button>
    );
  return (
    <>
      <Hint>
        Enter what you get. Leave unavailable combinations blank. Tap a size or material
        to edit it.
      </Hint>
      <div className="overflow-x-auto pb-1">
        <div
          className="grid items-start gap-2"
          style={{
            gridTemplateColumns:
              "5.5rem repeat(" + materials.length + ",minmax(6rem,1fr))",
          }}
        >
          <strong className="self-center text-sm">Size</strong>
          {materials.map((m) => (
            <div key={m} className="grid">
              {axisButton("material", m)}
            </div>
          ))}
          {sizes.map((size) => (
            <div key={size} className="contents">
              <div className="sticky left-0 grid bg-card">{axisButton("size", size)}</div>
              {materials.map((material) => {
                const cell = cells.find(
                  (c) => c.size === size && c.material === material,
                );
                const price = client?.cells?.find(
                  (c) => c.id === cell?.id,
                )?.clientPriceMinor;
                return (
                  <div key={material} className="text-right">
                    <NumberBox
                      hide
                      label={size + " " + material}
                      places={2}
                      placeholder="Off"
                      priceRow={cell}
                      value={cell?.priceMinor}
                      change={(priceMinor, text) =>
                        change({
                          ...p,
                          cells: cell
                            ? cells.map((c) =>
                                c === cell ? priceEdit({ ...c, priceMinor }, text) : c,
                              )
                            : [
                                ...cells,
                                priceEdit(
                                  { id: crypto.randomUUID(), size, material, priceMinor },
                                  text,
                                ),
                              ],
                        })
                      }
                    />
                    {price != null && <Hint>For 1: {formatPhp(price)}</Hint>}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button disabled={sizes.length >= 6} onClick={() => edit("size")}>
          + Size
        </Button>
        <Button disabled={materials.length >= 4} onClick={() => edit("material")}>
          + Material
        </Button>
      </div>
      <Dialog
        open={!!editing}
        onOpenChange={(v) => {
          if (!v) setEditing(undefined);
        }}
      >
        <DialogContent>
          <DialogTitle>
            {editing?.old ? "Edit" : "Add"} {axis}
          </DialogTitle>
          <div
            role="group"
            aria-label={"Suggested " + axis + "s"}
            className="flex flex-wrap gap-2"
          >
            {axisHints(axis, code)
              .filter(
                (n) =>
                  n === editing?.old ||
                  !labels.some((x) => x.toLowerCase() === n.toLowerCase()),
              )
              .map((n) => (
                <Chip key={n} on={n === name} click={() => setName(n)}>
                  {n}
                </Chip>
              ))}
          </div>
          <Field label={"Your own " + axis} value={name} max={24} change={setName} />
          {duplicate && <Hint>This name is already in the table.</Hint>}
          <Button disabled={duplicate || !name.trim()} onClick={() => save()}>
            Save
          </Button>
          {editing?.old && labels.length > 1 && (
            <Button variant="destructive" onClick={() => save(true)}>
              Remove {axis}
            </Button>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
export function Pricing({ p, change, client, code }: Props) {
  const patch = (v: Partial<ProductPricing>) => change({ ...p, ...v });
  const tiers = p.tiers?.length ? p.tiers : [{ minQty: 1 }];
  const mode = p.mode;
  return (
    <section className="gg-card grid min-w-0 grid-cols-1 gap-3">
      {(mode === "area" || mode === "ask") && (
        <NumberBox
          label={
            "Widest print in feet, 1–20" + (mode === "ask" ? " (for tarpaulins)" : "")
          }
          value={p.printerMaxWidthFeet}
          change={(printerMaxWidthFeet) => patch({ printerMaxWidthFeet })}
        />
      )}
      {mode === "area" && (
        <>
          <strong>Smallest size you charge for</strong>
          <div className="grid grid-cols-2 gap-2">
            <NumberBox
              label="Width in feet"
              places={3}
              value={p.minWidthMilli}
              change={(minWidthMilli) => patch({ minWidthMilli })}
            />
            <NumberBox
              label="Height in feet"
              places={3}
              value={p.minHeightMilli}
              change={(minHeightMilli) => patch({ minHeightMilli })}
            />
          </div>
        </>
      )}
      {mode === "length" && (
        <>
          <div className="flex gap-2">
            {["metre", "foot"].map((unit) => (
              <Button
                key={unit}
                variant={unit === p.unit ? "default" : "outline"}
                onClick={() => patch({ unit })}
              >
                {unit === "metre" ? "Metres" : "Feet"}
              </Button>
            ))}
          </div>
          <NumberBox
            label="Shortest length you charge for"
            places={3}
            value={p.minLengthMilli}
            change={(minLengthMilli) => patch({ minLengthMilli })}
          />
        </>
      )}
      {mode === "unit" && (
        <Field
          label="Unit name"
          value={p.unit ?? ""}
          change={(unit) => patch({ unit })}
          placeholder="Ream, set or roll"
        />
      )}
      {mode === "pack" && (
        <NumberBox
          label="Pieces per pack"
          value={p.packQty}
          change={(packQty) => patch({ packQty })}
        />
      )}
      {mode === "ask" ? (
        <Hint>
          Clients send the size and details. Include their extras when you quote.
        </Hint>
      ) : mode === "table" ? (
        <Matrix p={p} change={change} client={client} code={code} />
      ) : mode === "each" ? (
        <>
          <div className="grid grid-cols-[1fr_1.3fr_1.4fr_44px] items-center gap-1 text-right text-xs tabular-nums">
            <b>From qty</b>
            <b>You get ₱</b>
            <b>For 1 (est.)</b>
            <span />
            {tiers.map((t, i) => {
              const update = (v: typeof t) =>
                patch({ tiers: tiers.map((r) => (t === r ? { ...r, ...v } : r)) });
              const price =
                t.priceMinor == null
                  ? undefined
                  : client?.tiers?.find((r) => r.minQty === t.minQty)?.clientPriceMinor;
              return (
                <div key={i} className="contents">
                  <NumberBox
                    hide
                    label={"Minimum quantity " + (i + 1)}
                    value={t.minQty}
                    change={(minQty) => update({ minQty })}
                  />
                  <NumberBox
                    hide
                    label={"Your price " + (i + 1)}
                    places={2}
                    priceRow={t}
                    value={t.priceMinor}
                    placeholder="Off"
                    change={(priceMinor, text) => update(priceEdit({ priceMinor }, text))}
                  />
                  <span>{price != null ? formatPhp(price) : "—"}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={tiers.length === 1}
                    aria-label={"Remove step " + (i + 1)}
                    onClick={() => patch({ tiers: tiers.filter((r) => r !== t) })}
                  >
                    <X />
                  </Button>
                </div>
              );
            })}
          </div>
          <Button
            disabled={tiers.length >= 20}
            onClick={() =>
              patch({ tiers: [...tiers, { minQty: (tiers.at(-1)?.minQty ?? 0) + 1 }] })
            }
          >
            + Add a step
          </Button>
        </>
      ) : (
        <>
          <NumberBox
            label={"You get per " + unit(p) + " (₱)"}
            places={2}
            priceRow={p}
            value={p.priceMinor}
            change={(priceMinor, text) => patch(priceEdit({ priceMinor }, text))}
          />
          {client?.clientPriceMinor != null && (
            <Hint>
              {mode === "job"
                ? `Clients see from ${formatPhp(client.clientPriceMinor)} per job`
                : `Clients see ${formatPhp(client.clientPriceMinor)} for 1 ${unit(p)}`}
            </Hint>
          )}
        </>
      )}
      {mode !== "ask" && (
        <Hint>
          {client
            ? "Client prices are for 1, with the cheapest required choices and the GRIDGO fee. The fee can be lower on larger orders. Use Try an order for the exact total."
            : "Enter a price to see what clients pay for 1, with the GRIDGO fee."}
        </Hint>
      )}
    </section>
  );
}
