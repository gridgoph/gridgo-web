"use client";

import * as React from "react";
import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type TooltipSide = "top" | "bottom" | "left" | "right";

/**
 * Puts the one GRIDGO tooltip on a control that already exists, such as a
 * menu, popover or sidebar trigger: `<WithTooltip label="Alerts"><PopoverTrigger
 * render={button} /></WithTooltip>`. The control keeps its own accessible name;
 * the tooltip only shows it to a pointer. Touch never sees a tooltip, so the
 * control must make sense without one (a word where the word is the action).
 */
export function WithTooltip({
  label,
  side = "bottom",
  children,
}: {
  label: React.ReactNode;
  side?: TooltipSide;
  children: React.ReactElement;
}) {
  return (
    <Tooltip>
      {/* The primitive trigger, not ours: ours stamps data-slot="tooltip-trigger",
          which would replace the wrapped control's own slot. */}
      <TooltipPrimitive.Trigger render={children} />
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  );
}

type IconButtonProps = Omit<React.ComponentProps<typeof Button>, "aria-label" | "children"> & {
  /** The accessible name, and the tooltip unless `tooltip` says more. */
  label: string;
  /** Longer pointer hint, such as a shortcut. Defaults to `label`. */
  tooltip?: React.ReactNode;
  side?: TooltipSide;
  /** The icon, `aria-hidden`. */
  children: React.ReactNode;
};

/**
 * A small action drawn as an icon: a 44×44 ghost button named by `label`,
 * with the shared tooltip on hover and keyboard focus.
 */
export function IconButton({
  label,
  tooltip,
  side = "bottom",
  variant = "ghost",
  size = "icon",
  children,
  ...props
}: IconButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant={variant} size={size} aria-label={label} {...props} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side={side}>{tooltip ?? label}</TooltipContent>
    </Tooltip>
  );
}
