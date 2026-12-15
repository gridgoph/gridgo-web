import { StatusChip } from "@/components/ui/StatusChip";
import type { HeldPayment } from "@/lib/api/types";
import { formatDateTime } from "@/lib/format";
import type { StatePresentation } from "@/lib/order-state";

export const paymentStates: Record<HeldPayment["status"], StatePresentation> = {
  held: { label: "Held by GRIDGO", tone: "info", icon: "clock" },
  disputed: { label: "Disputed", tone: "warning", icon: "triangle-alert" },
  released: { label: "Released", tone: "success", icon: "circle-check" },
  refund_pending: { label: "Refund pending", tone: "warning", icon: "clock" },
  refunded: { label: "Refunded", tone: "success", icon: "circle-check" },
};

export function releaseText(payment: HeldPayment) {
  if (payment.releasedAt) {
    const by =
      payment.releasedBy === "client"
        ? "Client confirmed"
        : payment.releasedBy === "timer"
          ? "Window expired"
          : "Released";
    return `${by} · ${formatDateTime(payment.releasedAt)}`;
  }
  if (payment.status === "disputed") return "Release paused during review";
  if (payment.status === "held")
    return payment.releaseDueAt
      ? `Due ${formatDateTime(payment.releaseDueAt)}`
      : "Waiting for client handover";
  return "No release recorded";
}

export function PaymentStatus({ payment }: { payment: HeldPayment }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <StatusChip
        {...(paymentStates[payment.status] ?? {
          label: "Check payment",
          tone: "neutral",
          icon: "circle-help",
        })}
      />
      {payment.simulated && (
        <StatusChip label="Simulated" icon="flask-conical" tone="neutral" />
      )}
      <span className="text-caption text-text-secondary whitespace-normal">
        {releaseText(payment)}
      </span>
    </div>
  );
}
