"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  BookText,
  Boxes,
  ChevronRight,
  FileText,
  MessageSquareWarning,
  QrCode,
  Smartphone,
  Star,
  UserLock,
  Zap,
} from "lucide-react";

import { Switch } from "@/components/ui/switch";
import { useSupplierLegal } from "@/app/supplier/_components/SupplierLegalGate";
import { ShopDetailsCard } from "@/components/my-shop/ShopDetailsCard";
import { ShopStatusPanel } from "@/components/my-shop/ShopStatusPanel";
import { TeamTable } from "@/components/my-shop/TeamTable";
import { useMyShopStatus } from "@/components/my-shop/useMyShopStatus";
import { ApiError, getExpressSettings, updateExpressSettings } from "@/lib/api/client";
import { ownerShopCode } from "@/lib/api/shop-codes";
import type { ExpressSettings } from "@/lib/api/types";
import { usePreviewOwnerShop } from "@/lib/auth/design-preview";
import { useShopAccess } from "@/lib/auth/shop-access";
import { SHOP_STATUS_CHANGED } from "@/lib/shop-status";
import type { ShopCapabilities } from "@/lib/shop-team";
import { useShopVerification } from "@/components/shop-verification/useShopVerification";

type Place = { href: string; title: string; body: string; icon: LucideIcon };

/**
 * The shop's other pages. Listings, Capacity and Hours are in the rail;
 * details, papers, payout and the team are on the two cards above.
 */
const MORE: Place[] = [
  { href: "/supplier/product-types", title: "Product types", body: "Ask GRIDGO for a new kind of product", icon: Boxes },
  { href: "/supplier/services", title: "Services", body: "The kinds of printing you're approved for", icon: FileText },
  { href: "/supplier/record", title: "Reviews", body: "What clients say and your shop's record", icon: Star },
  { href: "/supplier/legal", title: "Legal", body: "The agreements your shop accepted", icon: BookText },
  { href: "/supplier/privacy", title: "Your data", body: "See or delete what GRIDGO keeps", icon: UserLock },
  { href: "/supplier/report", title: "Report a problem", body: "Tell GRIDGO something isn't working", icon: MessageSquareWarning },
  { href: "/supplier/phone-app", title: "Phone app", body: "Get jobs on your phone too", icon: Smartphone },
];

function PlaceLink({ place }: { place: Place }) {
  const Icon = place.icon;
  return (
    <Link
      href={place.href}
      className="gg-card hover:bg-overlay-hover flex min-h-16 items-center gap-3 p-3 no-underline"
    >
      <span
        className="bg-surface-variant text-text-primary flex size-10 shrink-0 items-center justify-center rounded-field"
        aria-hidden
      >
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body text-text-primary" style={{ fontFamily: "var(--font-medium)" }}>
          {place.title}
        </span>
        <span className="text-caption text-text-muted">{place.body}</span>
      </span>
      <ChevronRight className="text-text-muted size-4 shrink-0" aria-hidden />
    </Link>
  );
}

function CounterSignLink({ shopId }: { shopId: string }) {
  const [code, setCode] = useState("");
  useEffect(() => {
    let active = true;
    // The link still lets an owner retry from the full page after a failed read.
    ownerShopCode(shopId, "read").then(
      (result) => { if (active) setCode(result.code); },
      () => { if (active) setCode(""); },
    );
    return () => { active = false; };
  }, [shopId]);
  return (
    <PlaceLink place={{
      href: "/supplier/my-shop-qr",
      title: "My shop QR",
      body: code ? `${code}, for your counter` : "For your counter",
      icon: QrCode,
    }} />
  );
}

type SwitchState =
  | { kind: "loading" }
  | { kind: "ready"; settings: ExpressSettings }
  | { kind: "unsupported" }
  | { kind: "failed" };

/**
 * Turning Express off for the whole shop (gridgo-api#419): new Express jobs
 * stop coming, each product keeps its own Express setting for when it is back
 * on, and work already accepted is not touched.
 */
function ExpressSwitch() {
  const [state, setState] = useState<SwitchState>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState({ kind: "ready", settings: await getExpressSettings() });
    } catch (err) {
      setState(
        err instanceof ApiError && (err.status === 404 || err.status === 405)
          ? { kind: "unsupported" }
          : { kind: "failed" },
      );
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(next: boolean) {
    if (state.kind !== "ready" || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const settings = await updateExpressSettings(next, state.settings.version);
      setState({ kind: "ready", settings });
      window.dispatchEvent(new Event(SHOP_STATUS_CHANGED));
    } catch (err) {
      if (err instanceof ApiError && err.code === "shop_profile_stale") {
        setMessage("Your shop changed on another screen. This shows the latest; try again.");
        await load();
      } else {
        setMessage("The switch did not change. Try again.");
      }
    } finally {
      setBusy(false);
    }
  }

  const on = state.kind === "ready" ? state.settings.expressEnabled : false;

  return (
    <section
      aria-labelledby="express-switch-heading"
      className="gg-card flex flex-col gap-2 border-2 border-text-primary p-4"
    >
      <div className="flex items-center gap-3">
        <Zap className="size-6 shrink-0" style={{ color: "var(--color-info)" }} aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="express-switch-heading" className="text-h3 text-text-primary m-0">
            {state.kind === "ready" ? (on ? "Express is on" : "Express is off") : "Express"}
          </h2>
          <p className="text-body text-text-secondary m-0">
            {state.kind === "ready"
              ? on
                ? "Nearby clients can send you document jobs now. 5 minutes to accept. Busy? Turn it off, no penalty."
                : "No new Express jobs come in. Each product keeps its own Express setting for when you turn it back on."
              : state.kind === "unsupported"
                ? "Express is set on each product for now. Turn it on or off in Products."
                : state.kind === "failed"
                  ? "Could not read the Express switch. Reload the page to try again."
                  : "Checking…"}
          </p>
        </div>
        {state.kind === "ready" ? (
          <Switch
            checked={on}
            disabled={busy}
            aria-labelledby="express-switch-heading"
            onCheckedChange={(next) => void toggle(Boolean(next))}
          />
        ) : null}
      </div>
      {message ? (
        <p className="text-body text-error m-0" role="alert">
          {message}
        </p>
      ) : null}
    </section>
  );
}

/**
 * Shop details and team (shop redesign, plan PR 13; gridgoph/gridgo-web#327,
 * #328): the prototype's two cards side by side from 1024px, the shop's
 * details beside the team table with the join QR, then the Shop status panel
 * and the shop's other pages. Below 1024px one column, in that order.
 * Owners change everything; Managers change hours, products and Staff; Staff
 * read. Only the Owner sees contact, payout and papers.
 */
export default function SupplierMyShopPage() {
  const { notices } = useSupplierLegal();
  const access = useShopAccess();
  const { can } = access;
  const ownerShop = usePreviewOwnerShop();
  const { state, busy, message, save } = useMyShopStatus();

  const status = state.kind === "ready" ? state.status : null;
  const name = status?.shopName ?? access.shop?.name ?? "Your shop";
  const unsupported = state.kind === "unsupported";

  const { state: verification } = useShopVerification();
  const verificationSummary = verification.kind === "ready" ? verification.read.verification : null;

  const panel = unsupported ? (
    can.editStatus ? <ExpressSwitch /> : null
  ) : state.kind === "failed" ? (
    <p className="text-body text-text-secondary m-0" role="alert">
      Could not read your shop status. Reload the page to try again.
    </p>
  ) : (
    <ShopStatusPanel
      status={status}
      loading={state.kind === "loading"}
      canEdit={can.editStatus}
      canEditHours={can.editHours}
      busy={busy}
      message={message}
      // Where GRIDGO pays the Owner sits on the Shop details card now.
      payoutLine={null}
      onSave={(patch) => void save(patch)}
    />
  );

  const more = MORE.filter((place) => placeAllowed(place.href, can));

  return (
    <div className="flex flex-col gap-3.5">
      {ownerShop && <CounterSignLink key={ownerShop} shopId={ownerShop} />}
      <div className="grid items-start gap-3.5 lg:grid-cols-2">
        <ShopDetailsCard
          name={name}
          status={status}
          loading={state.kind === "loading"}
          can={can}
          busy={busy}
          onSave={(patch) => void save(patch)}
          verification={verificationSummary}
        />
        <TeamTable shopName={name} />
      </div>

      {notices.length && can.money ? (
        <section aria-labelledby="doc-updates-heading" className="gg-card flex flex-col gap-2 p-4">
          <h2 id="doc-updates-heading" className="text-h3 text-text-primary m-0">
            Document updates
          </h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {notices.map((doc) => (
              <li key={doc.id}>
                <Link
                  href={`/supplier/legal/${encodeURIComponent(doc.id)}`}
                  className="text-body text-text-primary underline"
                >
                  {doc.title}
                </Link>
                {doc.changeSummary ? (
                  <p className="text-caption text-text-secondary m-0">{doc.changeSummary}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid items-start gap-3.5 lg:grid-cols-2">
        {panel}
        {more.length ? (
          <section aria-labelledby="more-places-heading" className="flex min-w-0 flex-col gap-2">
            <h2 id="more-places-heading" className="text-h3 text-text-primary m-0">
              More for your shop
            </h2>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {more.map((place) => (
                <PlaceLink key={place.href} place={place} />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Which of the shop's other pages this role can open. The rest would only
 * say "Owner only", so they are not offered.
 */
function placeAllowed(href: string, can: ShopCapabilities): boolean {
  if (can.money) return true;
  return href === "/supplier/phone-app";
}
