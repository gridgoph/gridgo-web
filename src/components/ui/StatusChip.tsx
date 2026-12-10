import {
  Award,
  Ban,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleHelp,
  CircleX,
  Clock,
  Copy,
  ExternalLink,
  FlaskConical,
  GitMerge,
  GitPullRequest,
  House,
  Layers,
  Sparkles,
  Split,
  Store,
  SquarePen,
  TestTubeDiagonal,
  TrendingDown,
  TriangleAlert,
  Zap,
  type LucideIcon,
} from "lucide-react";

import type { StatusIconName, StatusTone } from "@/lib/order-state";

/** One glyph per status icon name, shared with the order Timeline. */
export const STATUS_ICONS: Record<StatusIconName, LucideIcon> = {
  "circle-check": CircleCheck,
  "triangle-alert": TriangleAlert,
  "circle-x": CircleX,
  clock: Clock,
  "square-pen": SquarePen,
  "circle-dashed": CircleDashed,
  "git-pull-request": GitPullRequest,
  "git-merge": GitMerge,
  "circle-help": CircleHelp,
  ban: Ban,
  "circle-dot": CircleDot,
  store: Store,
  split: Split,
  zap: Zap,
  "flask-conical": FlaskConical,
  award: Award,
  copy: Copy,
  sparkles: Sparkles,
  "test-tube-diagonal": TestTubeDiagonal,
  layers: Layers,
  house: House,
  "trending-down": TrendingDown,
};

const TONE: Record<
  StatusTone,
  { border: string; text: string; icon: string }
> = {
  success: {
    border: "border-success",
    text: "text-success",
    icon: "var(--color-success)",
  },
  warning: {
    border: "border-warning",
    text: "text-warning",
    icon: "var(--color-warning)",
  },
  error: {
    border: "border-error",
    text: "text-error",
    icon: "var(--color-error)",
  },
  info: {
    border: "border-info",
    text: "text-info",
    icon: "var(--color-info)",
  },
  neutral: {
    border: "border-outline",
    text: "text-text-secondary",
    icon: "var(--color-text-secondary)",
  },
};

type Props = {
  tone: StatusTone;
  label: string;
  icon: StatusIconName;
};

/**
 * The chip's icon and label without the pill, for places a chip cannot sit
 * (a select trigger, a list option). Still icon + label, never colour alone.
 */
export function StatusMark({ tone, label, icon }: Props) {
  const style = TONE[tone];
  const Icon = STATUS_ICONS[icon];
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Icon size={14} strokeWidth={2} aria-hidden style={{ color: style.icon }} className="shrink-0" />
      <span className="truncate">{label}</span>
    </span>
  );
}

/**
 * Colour never carries meaning alone. Status is always icon + label + colour.
 */
export function StatusChip({ tone, label, icon }: Props) {
  const style = TONE[tone];
  const Icon = STATUS_ICONS[icon];

  return (
    <span className={`gg-chip ${style.border}`} role="status">
      <Icon
        size={13}
        strokeWidth={2}
        aria-hidden
        style={{ color: style.icon }}
      />
      <span className={`text-caption ${style.text}`}>{label}</span>
    </span>
  );
}

/**
 * A status chip that is also a way out: it opens `href` (a GitHub issue, say)
 * in a new tab. The chip keeps its size; the link around it carries the 44px
 * target. `role="status"` stays off, because a link is not a live region.
 */
export function StatusChipLink({
  tone,
  label,
  icon,
  href,
  linkLabel,
}: Props & { href: string; linkLabel?: string }) {
  const style = TONE[tone];
  const Icon = STATUS_ICONS[icon];

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={linkLabel ? `${linkLabel} (opens in a new tab)` : `${label} (opens in a new tab)`}
      className="group inline-flex min-h-11 min-w-11 items-center rounded-[var(--radius-pill)]"
    >
      <span className={`gg-chip ${style.border} group-hover:bg-overlay-hover`}>
        <Icon size={13} strokeWidth={2} aria-hidden style={{ color: style.icon }} />
        <span className={`text-caption ${style.text} underline-offset-4 group-hover:underline`}>{label}</span>
        <ExternalLink size={12} strokeWidth={2} aria-hidden style={{ color: style.icon }} />
      </span>
    </a>
  );
}
