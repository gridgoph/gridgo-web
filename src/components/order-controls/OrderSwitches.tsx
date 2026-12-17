"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel, FieldDescription } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { updateSettings } from "@/lib/api/client";
import type { OrderSwitch, PlatformSettings } from "@/lib/api/types";
import { largeOrderRequestsOpen } from "./requestSettings";
import { linkStyle, useSave } from "./shared";
import { ORDER_SWITCH_CHANGE } from "./useOrderDesks";

const switches: Record<OrderSwitch, { name: string; description: string }> = {
  bigOrders: {
    name: "Big order queue",
    description:
      "At or above a product’s limit, clients see a notice and staff receive the order for review. Turning this off hides the queue.",
  },
  fixedPriceExpress: {
    name: "Fixed-price Express",
    description:
      "Documents and Plans use the listed price unless they reach a product limit. At or above it, price talks stay available even if the queue is off. Ask price and price lowering keep their own rules.",
  },
  heldPayments: {
    name: "Held payments",
    description:
      "GRIDGO holds verified online payments until the client confirms receipt or 24 hours after handover. An open report pauses release and shop payouts. If a shop declines or cancels paid work, Operations reviews the full refund.",
  },
};
const keys = Object.keys(switches) as OrderSwitch[];

export function OrderSwitches({
  settings,
  disabled,
  onSaved,
  onConflict,
}: {
  settings: PlatformSettings;
  disabled: boolean;
  onSaved: (next: PlatformSettings) => void;
  onConflict: () => void;
}) {
  const [target, setTarget] = useState<{
    key: OrderSwitch;
    enabled: boolean;
    version: number;
  }>();
  const [reason, setReason] = useState("");
  const { save, alert, busy, setError } = useSave();
  const available = keys.filter((key) => typeof settings[key]?.enabled === "boolean");
  const requestsWithBigOrders = largeOrderRequestsOpen({
    ...settings,
    bigOrders: { enabled: true },
  });
  const bigOrdersDescription = requestsWithBigOrders
    ? "At or above a product’s limit, clients can request a quote before checkout, and placed orders at or above it enter the queue for review. Turning this off hides the queue and open requests without cancelling them."
    : switches.bigOrders.description;
  const descriptionFor = (key: OrderSwitch) =>
    key === "bigOrders" ? bigOrdersDescription : switches[key].description;
  useEffect(() => {
    if (window.location.hash === "#order-rules")
      document.getElementById("order-rules")?.scrollIntoView?.();
  }, []);
  if (!available.length) return null;
  function confirm() {
    if (!target || !reason.trim() || disabled) return;
    const { key, enabled, version } = target;
    void save(
      async () => {
        const saved = await updateSettings({
          expectedVersion: version,
          reason: reason.trim(),
          [key]: { enabled },
        });
        onSaved(saved);
        setTarget(undefined);
        window.dispatchEvent(new Event(ORDER_SWITCH_CHANGE));
      },
      () => {
        setTarget(undefined);
        onConflict();
      },
    );
  }
  return (
    <section
      id="order-rules"
      aria-labelledby="order-rules-title"
      className="gg-card flex scroll-mt-16 flex-col gap-3 p-3"
    >
      <h2 id="order-rules-title" className="text-h3">
        New order rules
      </h2>
      <p className="text-body text-text-secondary">
        Enable only after the client and shop apps are ready. Existing orders keep their
        rules. Shop payouts still need Operations review.
      </p>
      <FieldGroup>
        {available.map((key) => (
          <Field key={key} orientation="horizontal">
            <Switch
              id={key}
              checked={settings[key]?.enabled === true}
              disabled={disabled || busy}
              onCheckedChange={(enabled) => {
                setError("");
                setReason("");
                setTarget({ key, enabled, version: settings.version });
              }}
            />
            <div>
              <FieldLabel htmlFor={key} className="min-h-11">
                {switches[key].name} · {settings[key]?.enabled ? "On" : "Off"}
              </FieldLabel>
              <FieldDescription>{descriptionFor(key)}</FieldDescription>
            </div>
          </Field>
        ))}
      </FieldGroup>
      {settings.bigOrders && (
        <Link href="/admin/catalogue/big-order-limits" className={linkStyle}>
          Review product limits
        </Link>
      )}
      {!target && alert}
      <Dialog
        open={!!target}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setTarget(undefined);
            setError("");
          }
        }}
      >
        {target && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                Turn {target.enabled ? "on" : "off"} {switches[target.key].name}?
              </DialogTitle>
              <DialogDescription>
                {target.enabled
                  ? descriptionFor(target.key)
                  : target.key === "bigOrders"
                    ? requestsWithBigOrders
                      ? "The queue and open large-order requests will be hidden without being cancelled, and their deadlines keep running. Express pricing keeps its own switch."
                      : "The notice and queue will be hidden. Express pricing keeps its own switch."
                    : "New orders will use the previous rules."}{" "}
                Existing orders keep their rules.
              </DialogDescription>
            </DialogHeader>
            <Field>
              <FieldLabel htmlFor="switch-reason">Reason for the audit log</FieldLabel>
              <Textarea
                id="switch-reason"
                maxLength={500}
                disabled={busy}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            {alert}
            <DialogFooter>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setTarget(undefined);
                  setError("");
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={busy || disabled || !reason.trim()}
                onClick={confirm}
              >
                {busy ? "Saving…" : "Confirm change"}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
