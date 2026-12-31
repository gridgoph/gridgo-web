"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, FileText, ScrollText, ScanLine } from "lucide-react";
import { useSetupReturn } from "@/components/shop-setup/useSetupReturn";
import { useShopAccess } from "@/lib/auth/shop-access";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { isApiError, listShopHours } from "@/lib/api/client";
import { paperPrices, type PaperScope } from "@/lib/api/paper-prices";
import type { PaperPrices, PaperServices, PortalRole } from "@/lib/api/types";
import { useDesignPreview, usePreviewShop } from "@/lib/auth/design-preview";
import { useTestOperations } from "@/lib/auth/test-operations";
import { paperChanges, paperDraft, type PaperDraft } from "@/lib/paper-prices";
import { card, hint, Printer, PrintControls, ScannerControls, Toggle } from "./Controls";

export function PaperPricesPage({ role }: { role: PortalRole }) {
  const { accountId } = useShopAccess();
  const preview = useDesignPreview();
  const shop = usePreviewShop();
  const fenced = useTestOperations();
  if (preview !== role || fenced) return notFound();
  if (role !== "supplier") return <ShopPicker key={role} role={role} />;
  if (!shop || !["owner", "manager", "staff"].includes(shop.role)) return notFound();
  return (
    <Editor
      key={JSON.stringify([accountId, shop.id, shop.role])}
      role={role}
      staff={shop.role === "staff"}
      shopId={shop.id}
    />
  );
}

type Shop = { supplierId: string; shopName: string };
function ShopPicker({ role }: { role: "ops_admin" | "super_admin" }) {
  const [shops, setShops] = useState<Shop[] | null>(null);
  const [selected, setSelected] = useState<Shop | null>(null);
  const [search, setSearch] = useState("");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    listShopHours().then(
      (rows) => {
        if (active) setShops(rows);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [attempt]);
  function retry() {
    setFailed(false);
    setAttempt((n) => n + 1);
  }
  if (failed)
    return (
      <ErrorState
        title="Could not load shops"
        body="Check your connection and access."
        action={<Button onClick={retry}>Try again</Button>}
      />
    );
  if (!shops) return <LoadingBlock label="Loading shops…" />;
  if (!shops.length)
    return (
      <EmptyState
        title="No shops yet"
        body="Shops appear here when they have a profile."
        action={<Button onClick={retry}>Refresh</Button>}
      />
    );
  if (selected)
    return (
      <div className="grid max-w-3xl gap-3 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => setSelected(null)}>
            <ArrowLeft aria-hidden /> Shops
          </Button>
          <div>
            <h2 className="text-h3">{selected.shopName}</h2>
            <p className={hint}>{selected.supplierId}</p>
          </div>
          {role === "super_admin" && (
            <Link
              className="ml-auto inline-flex min-h-11 items-center underline"
              href={
                "/admin/audit?action=shop.paper_prices_updated&q=" +
                encodeURIComponent(selected.supplierId)
              }
            >
              View audit log
            </Link>
          )}
        </div>
        <Editor
          key={selected.supplierId}
          role={role}
          shopId={selected.supplierId}
          staff={false}
        />
      </div>
    );
  const matches = shops.filter((shop) =>
    (shop.shopName + " " + shop.supplierId)
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-3">
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        aria-label="Find a shop"
        placeholder="Find a shop by name or ID"
      />
      {matches.length === 0 && <p>No shops match. Try another name or ID.</p>}
      {matches.map((shop) => (
        <div
          className={
            card +
            " flex flex-wrap items-center justify-between gap-2 [overflow-wrap:anywhere]"
          }
          key={shop.supplierId}
        >
          <div>
            <strong>{shop.shopName}</strong>
            <p className={hint}>{shop.supplierId}</p>
          </div>
          <Button aria-label={"Open " + shop.shopName} onClick={() => setSelected(shop)}>
            Open
          </Button>
        </div>
      ))}
    </div>
  );
}

function Editor(scope: PaperScope) {
  const { role, shopId, staff } = scope;
  const [data, setData] = useState<{ row: PaperPrices; signal: AbortSignal } | null>(
    null,
  );
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState("");
  useLayoutEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    paperPrices({ role, shopId, staff, signal }).then(
      (row) => {
        if (!signal.aborted) setData({ row, signal });
      },
      () => {
        if (!signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [role, shopId, staff, attempt]);
  function reload() {
    setData(null);
    setNotice("");
    setFailed(false);
    setAttempt((n) => n + 1);
  }
  if (failed)
    return (
      <ErrorState
        title="Could not load paper and prices"
        body="Check the selected shop, your access and your connection."
        action={<Button onClick={reload}>Try again</Button>}
      />
    );
  if (!data) return <LoadingBlock label="Loading paper and prices…" />;
  return (
    <Form
      key={data.row.version}
      saved={data.row}
      scope={{ ...scope, signal: data.signal }}
      reload={reload}
      notice={notice}
      onSaved={(row, message) => {
        setNotice(message);
        setData({ ...data, row });
      }}
    />
  );
}

const serviceInfo = {
  documents: {
    title: "Documents",
    icon: FileText,
    description: "A4, Short, Long and A3",
  },
  plans: {
    title: "Plans",
    icon: ScrollText,
    description: "Whiteprint, blue ink and blue paper",
  },
  scanCopy: { title: "Scan and copy", icon: ScanLine, description: "Paper originals" },
};

type Service = keyof PaperServices;
type FormProps = {
  saved: PaperPrices;
  scope: PaperScope;
  reload: () => void;
  notice: string;
  onSaved: (row: PaperPrices, message: string) => void;
};

function Form({ saved, scope, reload, notice, onSaved }: FormProps) {
  const returnToSetup = useSetupReturn("prices");
  const supplier = scope.role === "supplier";
  const [draft, setDraft] = useState(() => paperDraft(saved));
  const [section, setSection] = useState<Service | null>(() => {
    if (!supplier || !saved.canEdit) return null;
    const requested = new URLSearchParams(window.location.search).get("section");
    return requested === "documents" || requested === "plans" || requested === "scanCopy"
      ? requested
      : null;
  });
  const [prompt, setPrompt] = useState(
    supplier && saved.canEdit && saved.needsPrinterWidth,
  );
  const [width, setWidth] = useState(draft.printerWidthInches);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const { changes, errors, blockedRemovals } = paperChanges(saved, draft);
  const dirty = Object.keys(changes).length > 0;
  const problem = Object.values(errors)[0];
  const ready = dirty && !problem && !busy && !blocked && (supplier || !!reason.trim());
  function change(patch: Partial<PaperDraft>) {
    setError("");
    setDraft((current) => ({ ...current, ...patch }));
  }
  async function save(answer?: PaperDraft["printerWidthInches"]) {
    if (busy || blocked || (!answer && !ready)) return;
    setBusy(true);
    setError("");
    try {
      const result = await paperPrices(scope, {
        version: saved.version,
        changes: answer ? { printerWidthInches: answer } : changes,
        reason,
      });
      if (!answer) returnToSetup();
      onSaved(
        result,
        answer
          ? "Printer width saved."
          : changes.listings
            ? "Saved. Price changes go through review."
            : "Changes saved.",
      );
    } catch (err) {
      if (answer) {
        setPrompt(false);
        setDraft((current) => ({ ...current, printerWidthInches: answer }));
      }
      if (isApiError(err) && err.kind === "conflict") {
        setBlocked(true);
        setError(
          err.code === "paper_listing_read_only"
            ? "A listing is now read-only. Reload and check Add products."
            : "Another edit changed these settings. Reload before editing again.",
        );
      } else if (
        isApiError(err) &&
        ["forbidden", "unauthorized", "not_found"].includes(err.kind)
      ) {
        setBlocked(true);
        setError("Access changed. Reload to check this shop.");
      } else {
        setError(
          isApiError(err) && err.kind === "validation"
            ? "Changes rejected. Check the prices, scanner widths and listing rules in Add products."
            : "Could not confirm the save. Check your connection and try again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }
  if (blocked)
    return (
      <ErrorState
        title="Reload required"
        body={error}
        action={<Button onClick={reload}>Reload</Button>}
      />
    );
  const off = !Object.values(draft.services).some(Boolean);
  return (
    <div className="grid max-w-3xl grid-cols-1 gap-3 [overflow-wrap:anywhere]">
      {notice && !dirty && !problem && (
        <p role="status" className="gg-sign-success font-bold">
          {notice}
        </p>
      )}
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-1 gap-3">
        {section && saved.canEdit ? (
          <>
            <div className="flex items-center gap-3">
              <Button
                aria-label="Back to services"
                size="icon"
                onClick={() => {
                  setSection(null);
                  // Each save remounts the form. Never reopen a section the shop left.
                  const url = new URL(window.location.href);
                  if (!url.searchParams.has("section")) return;
                  url.searchParams.delete("section");
                  window.history.replaceState(window.history.state, "", url);
                }}
              >
                <ArrowLeft aria-hidden />
              </Button>
              <h2 className="text-h3">{serviceInfo[section].title}</h2>
              {!draft.services[section] && <span className={hint}>Service off</span>}
            </div>
            {section === "scanCopy" ? (
              <ScannerControls {...{ saved, draft, errors, change, supplier }} />
            ) : (
              <PrintControls
                product={section}
                blockedRemovals={blockedRemovals}
                {...{ saved, draft, errors, change, supplier }}
              />
            )}
          </>
        ) : (
          <>
            <div className="rounded-[18px] bg-[var(--color-action-yellow)] p-4 text-[var(--color-action-yellow-on)]">
              <h2 className="text-h3">
                {supplier
                  ? "You only get jobs you can print"
                  : "What this shop can print"}
              </h2>
              <p>Clients find {supplier ? "you" : "the shop"} only for what’s on here.</p>
            </div>
            {(Object.keys(serviceInfo) as Service[]).map((key) => {
              const { title, icon: Icon, description } = serviceInfo[key];
              return (
                <div key={key} className={card + " flex items-center gap-3"}>
                  <Icon aria-hidden className="size-7 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <h3 className="font-bold">{title}</h3>
                    <p className={hint}>
                      {description}
                      {key === "plans" &&
                        draft.printerWidthInches &&
                        " · Up to " + draft.printerWidthInches + " in"}
                    </p>
                    {saved.canEdit && (
                      <Button
                        variant="ghost"
                        className="mt-1 -mb-2 px-0 text-sm font-bold underline"
                        aria-label={title + " sizes and prices"}
                        onClick={() => setSection(key)}
                      >
                        Sizes and prices
                      </Button>
                    )}
                  </div>
                  <Toggle
                    label={title}
                    checked={draft.services[key]}
                    change={(on) =>
                      change({ services: { ...draft.services, [key]: on } })
                    }
                  />
                </div>
              );
            })}
            <p role="status" className="rounded-xl bg-success/10 p-3 text-sm">
              {off
                ? "All services are off. This shop won’t appear on the map."
                : "Printer down or out of paper? Switch the service off here. Turn it on again anytime. Prices are kept."}
            </p>
          </>
        )}
        {!supplier && (
          <label className="grid gap-2 font-bold">
            Reason for this change
            <Textarea
              value={reason}
              required
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Recorded in the audit log"
            />
          </label>
        )}
      </fieldset>
      <div className="grid gap-2 border-t border-outline bg-canvas py-3">
        {(error || problem) && (
          <p role="alert" className="text-destructive">
            {error || problem}
          </p>
        )}
        <Button variant="primary" disabled={!ready} onClick={() => void save()}>
          {busy ? "Saving…" : "Save"}
        </Button>
      </div>
      {prompt && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!busy) setPrompt(open);
          }}
        >
          <DialogContent showCloseButton={!busy}>
            <DialogTitle>Confirm your printer width</DialogTitle>
            <DialogDescription>
              Choose once for this shop. You can change it later in Plans.
            </DialogDescription>
            <fieldset disabled={busy}>
              <Printer width={width} change={setWidth} />
            </fieldset>
            <Button
              disabled={!width || busy}
              variant="primary"
              onClick={() => void save(width)}
            >
              {busy ? "Saving…" : "Save width"}
            </Button>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
