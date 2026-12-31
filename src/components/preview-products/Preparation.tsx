import { useEffect, useRef, useState } from "react";
import { ArrowUp, Camera, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { formatPhp } from "@/lib/format";
import type { Choices, ProductApi, ProductPhoto } from "@/lib/api/preview-products";
import type { ProductionTimeChoice } from "@/lib/production-time-choice";
import { Chip, Hint, NumberBox, Photo, Toggle } from "./Common";
import {
  art,
  denied,
  priceEdit,
  rushFaster,
  servicesFor,
  timeLabel,
  workingDay,
} from "./model";
import type { EditProps } from "./Options";

// Only rasterize our bundled illustrations. A catalogue image URL may be external.
async function examplePhoto(code: string) {
  const image = new Image();
  image.src = art(code);
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 960;
  canvas.height = 600;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image unavailable");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!png?.size || png.type !== "image/png") throw new Error("Image unavailable");
  return new File([png], "example.png", { type: png.type });
}

type PhotosProps = EditProps & {
  data: Choices;
  api: ProductApi;
  photos: ProductPhoto[];
  busy: (v: boolean) => void;
  withdraw: () => void;
  local: Map<string, string>;
};
export function Photos({
  d,
  data,
  api,
  photos,
  busy,
  patch,
  withdraw,
  local,
}: PhotosProps) {
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const ids = d.photoFileIds;
  const code = d.subcategoryCode;
  const offerExample =
    !d.custom &&
    code &&
    servicesFor(data, d.categoryCode, code).length > 0 &&
    art(code) !== art("");
  async function upload(source: File | Promise<File>) {
    busy(true);
    setError(false);
    try {
      const file = await source;
      if (!input.current || api.signal.aborted) return;
      const id = await api.upload(file);
      if (!input.current) return;
      local.set(id, URL.createObjectURL(file));
      patch({ photoFileIds: [...ids, id] });
    } catch (e) {
      if (denied(e)) withdraw();
      else setError(true);
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <strong>
        {ids.length === 0 &&
          (offerExample
            ? "Use the example or add your own photo. "
            : "Use a photo of your own work. ")}
        No logo, watermark or shop name.
      </strong>
      <div className="grid grid-cols-2 gap-2">
        {["Clear photo", "Shop name"].map((text, i) => (
          <div key={text} className="relative grid gap-2">
            <Photo src={art(d.subcategoryCode ?? "")} className="h-28 w-full" />
            {i === 1 && (
              <span className="absolute top-10 left-1/2 -translate-x-1/2 -rotate-12 bg-black/70 px-2 font-bold whitespace-nowrap text-white">
                SHOP NAME
              </span>
            )}
            <span
              className={
                "flex items-center gap-1 text-sm font-bold " +
                (i ? "text-error" : "gg-sign-success")
              }
            >
              {i ? <X /> : <Check />}
              {text}
            </span>
          </div>
        ))}
      </div>
      {!ids.length && offerExample && (
        <Button onClick={() => void upload(examplePhoto(code))}>
          Use example as cover
        </Button>
      )}
      {ids.map((id, i) => {
        const photo = photos.find((p) => p.fileId === id);
        return (
          <div key={id} className="gg-card flex items-center gap-2">
            <Photo
              src={local.get(id) ?? photo?.thumbUrl ?? photo?.downloadUrl}
              alt={"Sample " + (i + 1)}
              className="h-16 w-20"
            />
            <strong className="flex-1">{i ? "Photo " + (i + 1) : "Cover"}</strong>
            {i > 0 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label={"Move photo " + (i + 1) + " up"}
                onClick={() => {
                  const next = ids.slice();
                  next.splice(i - 1, 2, id, ids[i - 1]);
                  patch({ photoFileIds: next });
                }}
              >
                <ArrowUp />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              aria-label={"Remove photo " + (i + 1)}
              onClick={() => patch({ photoFileIds: ids.filter((x) => x !== id) })}
            >
              <X />
            </Button>
          </div>
        );
      })}
      <input
        className="hidden"
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label="Product photo"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void upload(file);
        }}
      />
      {ids.length < 8 && (
        <Button onClick={() => input.current?.click()}>
          <Camera />
          Add a photo
        </Button>
      )}
      {error && (
        <p role="alert" className="text-error">
          Could not upload this photo. Try a JPEG, PNG or WebP image.
        </p>
      )}
      <Hint>
        The first photo is the cover. Move a photo up to change the order. Up to 8 photos.
      </Hint>
    </>
  );
}

export function useLocalPhotos() {
  const [local] = useState(() => new Map<string, string>());
  useEffect(
    () => () => {
      local.forEach((url) => URL.revokeObjectURL(url));
      local.clear();
    },
    [local],
  );
  return local;
}

const times: ProductionTimeChoice[] = [
  ...[0.5, 1, 2, 4].map((hours) => ({ mode: "same_day" as const, hours })),
  ...[1, 2, 3, 5, 7].map((days) => ({
    mode: "days" as const,
    minDays: days,
    maxDays: days,
  })),
];
export function Timing({ d, data, patch, client }: EditProps & { data: Choices }) {
  const dayMinutes = workingDay(d, data);
  const faster = (standard?: ProductionTimeChoice) =>
    standard ? times.filter((t) => rushFaster(t, standard, dayMinutes)) : [];
  const rush = d.rush;
  const choices = faster(d.productionTime);
  function setStandard(productionTime: ProductionTimeChoice) {
    // Keep the fee and any valid promise. If none fits, leave rush enabled
    // so the owner can correct the time or explicitly turn it off.
    const replacement =
      rush && rushFaster(rush.productionTime, productionTime, dayMinutes) === false
        ? faster(productionTime).at(-1)
        : undefined;
    patch({
      productionTime,
      ...(rush && replacement && { rush: { ...rush, productionTime: replacement } }),
    });
  }
  const formats = data.formats;
  const gone = d.formatCodes.filter((code) => !formats.some((f) => f.code === code));
  function toggle(code: string) {
    patch({
      formatCodes: d.formatCodes.includes(code)
        ? d.formatCodes.filter((x) => x !== code)
        : [...d.formatCodes, code],
    });
  }
  return (
    <>
      <strong>How long does this take?</strong>
      <div className="flex flex-wrap gap-2">
        {times.map((t) => (
          <Chip
            key={timeLabel(t)}
            on={timeLabel(t) === timeLabel(d.productionTime)}
            click={() => setStandard(t)}
          >
            {timeLabel(t)}
          </Chip>
        ))}
      </div>
      <Hint>
        We count only your working hours and days. Ready in {timeLabel(d.productionTime)}.
      </Hint>
      <section className="gg-card grid gap-3">
        <strong>Files accepted</strong>
        {d.formatCodes.length >= 40 && (
          <Hint>40 formats selected. Remove one to add another.</Hint>
        )}
        {(["file", "url"] as const).map((kind) => (
          <div key={kind} className="grid gap-2">
            <Hint>
              {kind === "url"
                ? "Artwork links"
                : "For formats without upload support, also accept a link."}
            </Hint>
            <div className="flex flex-wrap gap-1">
              {formats
                .filter((f) => f.inputKind === kind)
                .map((f) => (
                  <Chip
                    key={f.code}
                    on={d.formatCodes.includes(f.code)}
                    click={() => {
                      if (d.formatCodes.includes(f.code) || d.formatCodes.length < 40)
                        toggle(f.code);
                    }}
                  >
                    {f.displayName}
                    {kind === "file" && f.uploadable === false ? " · via link" : ""}
                  </Chip>
                ))}
            </div>
          </div>
        ))}
        {gone.map((code, i) => (
          <Button key={code} onClick={() => toggle(code)}>
            Remove unavailable format{gone.length > 1 && " " + (i + 1)}
          </Button>
        ))}
      </section>
      {d.pricing?.mode === "ask" ? (
        <Hint>Agree on rush work when you send your quote.</Hint>
      ) : (
        (choices.length > 0 || rush) && (
          <section className="gg-card grid gap-2">
            <div className="flex items-center justify-between">
              <strong>Offer rush</strong>
              <Toggle
                label="Offer rush"
                on={!!rush}
                change={() =>
                  patch({
                    rush: rush ? undefined : { productionTime: choices[0], feeMinor: 0 },
                  })
                }
              />
            </div>
            {rush && (
              <>
                {!choices.length && (
                  <Hint>Choose a longer standard time or turn off rush.</Hint>
                )}
                <div className="flex flex-wrap gap-2">
                  {choices.map((t) => (
                    <Chip
                      key={timeLabel(t)}
                      on={timeLabel(t) === timeLabel(rush.productionTime)}
                      click={() => patch({ rush: { ...rush, productionTime: t } })}
                    >
                      {timeLabel(t)}
                    </Chip>
                  ))}
                </div>
                <NumberBox
                  label="Extra per order (₱)"
                  places={2}
                  priceRow={rush}
                  value={rush.feeMinor || undefined}
                  change={(v, text) =>
                    patch({ rush: priceEdit({ ...rush, feeMinor: v ?? 0 }, text) })
                  }
                />
                {client?.rush && (
                  <Hint>
                    Clients see up to +{formatPhp(client.rush.clientFeeMinor)} (can be
                    less on larger orders)
                  </Hint>
                )}
              </>
            )}
          </section>
        )
      )}
      <label className="grid gap-1 font-bold">
        What the client should prepare
        <Textarea
          className="bg-card font-normal"
          maxLength={500}
          value={d.prep}
          placeholder="Optional"
          onChange={(e) => patch({ prep: e.target.value })}
        />
      </label>
    </>
  );
}
