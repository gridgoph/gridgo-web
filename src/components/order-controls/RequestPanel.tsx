"use client";

import { useEffect, useState } from "react";
import { DesignLinkList } from "@/components/orders/DesignLinks";
import { useCommandKeys } from "@/components/refunds/useCommand";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { StatusChip } from "@/components/ui/StatusChip";
import { Textarea } from "@/components/ui/textarea";
import { replyBigOrderRequest } from "@/lib/api/client";
import type {
  BigOrderDeal,
  BigOrderRequest,
  RequestEvent,
  RequestReply,
} from "@/lib/api/types";
import { providerOf, safeLinkHref } from "@/lib/design-links";
import { formatPhp } from "@/lib/format";
import { formatManila } from "@/lib/vouchers";
import { requestLabels } from "./requestSettings";
import { RequestQuote } from "./RequestQuote";
import { linkStyle, useSave } from "./shared";

function Entry({ event }: { event: RequestEvent }) {
  if (event.kind === "message") {
    return (
      <>
        <p className="text-caption text-text-secondary">
          {event.mine ? "GRIDGO" : "Client"} · {formatManila(event.sentAt)}
        </p>
        {event.counterMinor != null ? (
          <p>
            Client proposal · {formatPhp(event.counterMinor)} · {event.date}
          </p>
        ) : (
          <p className="whitespace-pre-wrap">{event.text}</p>
        )}
      </>
    );
  }
  return (
    <>
      <p className="text-caption text-text-secondary">
        {event.kind === "schedule" ? "New ready time" : "Quote"} ·{" "}
        {
          { open: "Awaiting client", superseded: "No longer open", accepted: "Accepted" }[
            event.status
          ]
        }
      </p>
      <p>
        {formatPhp(event.totalMinor)} · {formatManila(event.readyAt)}
      </p>
      {event.deliveryAddress ? (
        <p>Delivery · {event.deliveryAddress}</p>
      ) : (
        event.pickup && (
          <p>Pickup · {event.pickup === "office" ? "GRIDGO Office" : "Shop"}</p>
        )
      )}
      {event.note && <p className="whitespace-pre-wrap">{event.note}</p>}
    </>
  );
}

function Job({ request, active }: { request: BigOrderRequest; active: boolean }) {
  const { job, date, need } = request;
  return (
    <>
      <h2 className="text-h3">
        {job.service.name} · {job.quantity.toLocaleString("en-PH")}{" "}
        {job.service.quantityUnit}
      </h2>
      <p className="whitespace-pre-wrap">{need}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-text-secondary">Requested date</dt>
        <dd>{date}</dd>
        {job.service.controls.map((control) => (
          <div key={control.key} className="contents">
            <dt className="text-text-secondary">{control.label}</dt>
            <dd>
              {control.options.find((o) => o.id === job.specs[control.key])?.label ??
                "Unavailable"}
            </dd>
          </div>
        ))}
      </dl>
      {active &&
        job.files.map(({ file }) => {
          const href = safeLinkHref(file.downloadUrl);
          return href ? (
            <a
              key={file.fileId}
              className={linkStyle}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {file.originalFilename || "Open artwork"}
              {file.detected?.pageCount
                ? " · " +
                  file.detected.pageCount +
                  (file.detected.pageCount === 1 ? " page" : " pages")
                : ""}
            </a>
          ) : (
            <p key={file.fileId}>File unavailable. Refresh the request.</p>
          );
        })}
      {active && (
        <DesignLinkList
          links={job.links.map((link) => ({
            ...link,
            key: link.url,
            provider: providerOf(link.url),
            lineName: null,
          }))}
        />
      )}
    </>
  );
}

export function RequestPanel({
  request,
  deal,
  assigned,
  officePickup,
  closedLabel,
  reload,
}: {
  request: BigOrderRequest;
  deal: BigOrderDeal;
  assigned?: string;
  officePickup: boolean;
  /** Who ended the request, when the queue entry says so. */
  closedLabel?: string;
  reload: () => Promise<void>;
}) {
  const { busy, save, alert } = useSave({
    shop_ineligible:
      "This shop cannot fulfil the request. Check the options and destination or choose another shop.",
    deadline_not_met: "Confirm a later ready time with the shop.",
    order_flow_changed:
      "The listing or order requirements changed. Review the request again.",
    shop_confirmation_required: "Check the assignment and confirm the job with the shop.",
    payment_unavailable: "No payment method is available for this selection.",
    invalid_ready_time: "Choose a future ready time in Manila.",
    request_version_conflict: "This request changed. Review the latest status.",
    request_closed: "This request is closed and can no longer be updated.",
  });
  const { keyFor } = useCommandKeys();
  const [text, setText] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const expires = Date.parse(deal.expiresAt);
  useEffect(() => {
    if (!Number.isFinite(expires) || now >= expires) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(2147483647, Math.max(0, expires - Date.now())),
    );
    return () => clearTimeout(timer);
  }, [expires, now]);
  const expired = !(expires > now) && deal.status !== "declined";
  const status = expired ? "expired" : deal.status;
  const editable = status === "waiting" || status === "discussing";
  const active = editable || status === "agreed";
  const readable =
    request.job.files.length > 0 &&
    request.job.files.every(({ file }) => safeLinkHref(file.downloadUrl));
  function send(reply: RequestReply) {
    if (!active || Date.now() >= expires) return;
    void save(
      async () => {
        await replyBigOrderRequest(
          deal.id,
          deal.version,
          reply,
          keyFor([deal.id, deal.version, reply]),
        );
        if (reply.action === "message") setText("");
        await reload();
      },
      () => void reload(),
    );
  }
  return (
    <>
      {alert}
      <div className="grid min-w-0 items-start gap-3 [overflow-wrap:anywhere] lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-3">
          <section className="gg-card flex flex-col gap-2 p-4">
            <Job request={request} active={active} />
            {deal.fileChecked ? (
              <div>
                <StatusChip label="Files checked" icon="circle-check" tone="success" />
              </div>
            ) : (
              editable && (
                <Button
                  disabled={!readable || busy}
                  onClick={() => send({ action: "check" })}
                >
                  Mark files checked
                </Button>
              )
            )}
          </section>
          <section className="gg-card flex flex-col gap-3 p-4">
            <h2 className="text-h3">Client conversation</h2>
            {active && (
              <FieldGroup className="gap-2">
                <Field>
                  <FieldLabel htmlFor="reply">Message to client</FieldLabel>
                  <Textarea
                    id="reply"
                    disabled={busy}
                    value={text}
                    maxLength={300}
                    onChange={(e) => setText(e.target.value)}
                  />
                </Field>
                <Button
                  disabled={busy || !text.trim()}
                  onClick={() => send({ action: "message", text: text.trim() })}
                >
                  Send message
                </Button>
              </FieldGroup>
            )}
            <ol className="flex flex-col gap-2" aria-label="Latest updates first">
              {[...deal.events].reverse().map((event) => (
                <li key={event.id} className="border-t border-outline pt-2">
                  <Entry event={event} />
                </li>
              ))}
            </ol>
          </section>
        </div>
        <section className="gg-card flex min-w-0 flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-h3">Client quote</h2>
            <StatusChip
              label={
                status === "declined" && closedLabel ? closedLabel : requestLabels[status]
              }
              icon={
                status === "agreed"
                  ? "circle-check"
                  : status === "declined"
                    ? "ban"
                    : "clock"
              }
              tone={status === "agreed" ? "success" : "neutral"}
            />
          </div>
          {status === "agreed" && deal.agreedMinor != null && (
            <p>
              {formatPhp(deal.agreedMinor)} · Ready {formatManila(deal.readyAt)}
            </p>
          )}
          {active && (
            <p className="text-caption text-text-secondary">
              Expires {formatManila(deal.expiresAt)} (Manila)
            </p>
          )}
          {editable &&
            (!assigned || !request.destinations ? (
              <p>Use Assignment below. Only the assigned operator can quote.</p>
            ) : !deal.fileChecked || !readable ? (
              <p>Check the files before quoting.</p>
            ) : (
              <RequestQuote
                key={deal.events.filter((e) => e.kind !== "message").length}
                request={request}
                deal={deal}
                officePickup={officePickup}
                busy={busy}
                send={send}
              />
            ))}
        </section>
      </div>
    </>
  );
}
