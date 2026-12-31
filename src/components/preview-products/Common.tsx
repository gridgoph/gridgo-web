import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ArrowLeft, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { Choices, PreviewProduct } from "@/lib/api/preview-products";
import { invalidText, standing } from "./model";

export function Head({
  title,
  back,
  sub,
}: {
  title: string;
  back?: () => void;
  sub?: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [title]);
  return (
    <div className="flex items-center gap-2">
      {back && (
        <Button size="icon" variant="ghost" aria-label="Back" onClick={back}>
          <ArrowLeft className="size-5" />
        </Button>
      )}
      <div className="min-w-0">
        <h2 ref={heading} tabIndex={-1} className="text-h2 m-0 scroll-mt-24">
          {title}
        </h2>
        {sub && <Hint>{sub}</Hint>}
      </div>
    </div>
  );
}
export function Hint({ children }: { children: ReactNode }) {
  return <p className="text-caption text-text-secondary m-0">{children}</p>;
}
export function Chip({
  on,
  children,
  click,
}: {
  on: boolean;
  children: ReactNode;
  click: () => void;
}) {
  return (
    <Button
      aria-pressed={on}
      variant={on ? "default" : "outline"}
      className="h-auto max-w-full rounded-full px-3 py-2 text-sm whitespace-normal"
      onClick={click}
    >
      {children}
    </Button>
  );
}
const Locked = createContext(false);
/** A fieldset that also locks its switches, which are not native form controls. */
export function Controls({ disabled = false, ...props }: ComponentProps<"fieldset">) {
  const locked = useContext(Locked) || disabled;
  return (
    <Locked.Provider value={locked}>
      <fieldset disabled={disabled} {...props} />
    </Locked.Provider>
  );
}
export function Toggle({
  label,
  on,
  change,
}: {
  label: string;
  on: boolean;
  change: () => void;
}) {
  const locked = useContext(Locked);
  return (
    <span className="inline-grid size-11 shrink-0 place-items-center">
      <Switch
        aria-label={label}
        className="gg-sign-pause after:-inset-y-3"
        checked={on}
        disabled={locked}
        onCheckedChange={change}
      />
    </span>
  );
}
export function Photo({
  src,
  alt = "",
  className,
}: {
  src?: string;
  alt?: string;
  className: string;
}) {
  const [failed, setFailed] = useState<string>();
  if (!src || failed === src)
    return (
      <span className={cn("grid place-items-center rounded-xl bg-muted", className)}>
        <ImageOff aria-label="Photo unavailable" />
      </span>
    );
  // Signed photo URLs must go directly to the browser, outside the image cache.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(src)}
      className={cn("rounded-xl object-cover", className)}
    />
  );
}
export function Status({
  row,
  services,
}: {
  row: PreviewProduct;
  services?: Choices["services"];
}) {
  return (
    <span className="flex flex-wrap gap-1">
      {standing(row, services).map((s) => (
        <span
          key={s}
          className={cn(
            "text-xs font-bold rounded-full px-2 py-1 bg-muted",
            s === "Live" && "bg-success/10 gg-sign-success",
            s === "Needs changes" && "bg-error/10 text-error",
          )}
        >
          {s}
        </span>
      ))}
    </span>
  );
}
export function Lines({ lines }: { lines: string[][] }) {
  return (
    <dl className="m-0 grid divide-y divide-border text-sm">
      {lines.map(([key, value], i) => (
        <div key={i} className="flex justify-between gap-3 py-2">
          <dt className="text-text-secondary">{key}</dt>
          <dd className="m-0 max-w-[65%] text-right font-bold whitespace-pre-wrap tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
export function Field({
  label,
  value,
  change,
  max = 70,
  placeholder,
}: {
  label: string;
  value: string;
  change: (v: string) => void;
  max?: number;
  placeholder?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1 text-sm font-bold">
      {label}
      <Input
        value={value}
        placeholder={placeholder}
        maxLength={max}
        className="font-normal"
        onChange={(e) => change(e.target.value)}
      />
    </label>
  );
}
// Preserve the decimal point and trailing zero while typing. Only integer
// centavos, thousandths or counts enter the draft and quote.
export function NumberBox({
  label,
  value,
  change,
  places = 0,
  priceRow,
  hide = false,
  placeholder,
}: {
  label: string;
  value?: number;
  change: (v: number | undefined, invalid?: string) => void;
  priceRow?: object;
  places?: 0 | 2 | 3;
  hide?: boolean;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState<string>();
  const invalid = invalidText(priceRow);
  const scale = 10 ** places;
  const pattern = new RegExp(
    places
      ? "^\\d{0," + (places === 2 ? 6 : 4) + "}(?:\\.\\d{0," + places + "})?$"
      : "^\\d{0,6}$",
  );
  return (
    <label className="grid min-w-0 gap-1 text-sm font-bold">
      <span className={hide ? "sr-only" : ""}>{label}</span>
      <Input
        inputMode={places ? "decimal" : "numeric"}
        className="h-11 px-2 text-right tabular-nums"
        placeholder={placeholder}
        aria-invalid={!!invalid}
        value={invalid ?? editing ?? (value == null ? "" : String(value / scale))}
        onBlur={() => setEditing(undefined)}
        onChange={(e) => {
          const text = e.target.value;
          if (!pattern.test(text) || (text === "." && places === 2)) {
            if (places === 2) {
              setEditing(undefined);
              change(undefined, text);
            }
            return;
          }
          const [a, b = ""] = text.split(".");
          setEditing(text);
          change(
            text === "" || text === "." ? undefined : Number(a + b.padEnd(places, "0")),
          );
        }}
      />
    </label>
  );
}
