"use client"

import * as React from "react"
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area"

import { cn } from "@/lib/utils"

type ScrollDirection = "vertical" | "horizontal" | "both"

/**
 * An inner scrolling pane with GRIDGO's quiet scrollbar: a thin thumb in the
 * muted ink (`--scrollbar-thumb`) that darkens while hovered or scrolling, in
 * light and dark alike. The page itself and any other native scroller get the
 * same look from `globals.css`.
 *
 * The viewport is the element that scrolls: it takes keyboard focus when its
 * content overflows (arrow keys, Page Up/Down), touch scrolls it natively,
 * and `position: sticky` children stick to it. Reach it with `viewportRef`
 * to read or restore a scroll position, and style it with `viewportClassName`
 * (for example `snap-x snap-mandatory`, or a grid that fills the pane).
 */
function ScrollArea({
  className,
  children,
  viewportRef,
  viewportClassName,
  viewportProps,
  scrollbars = "vertical",
  ...props
}: ScrollAreaPrimitive.Root.Props & {
  viewportRef?: React.Ref<HTMLDivElement>
  viewportClassName?: string
  viewportProps?: Omit<ScrollAreaPrimitive.Viewport.Props, "className" | "ref">
  /** Which scrollbars to draw. The pane still scrolls with wheel or touch either way. */
  scrollbars?: ScrollDirection
}) {
  return (
    <ScrollAreaPrimitive.Root
      data-slot="scroll-area"
      className={cn("relative min-h-0 min-w-0", className)}
      {...props}
    >
      <ScrollAreaPrimitive.Viewport
        ref={viewportRef}
        data-slot="scroll-area-viewport"
        className={cn(
          // Inset focus: a scroller sits flush in its pane, where an outer
          // outline would be clipped by the parent.
          "size-full rounded-[inherit] outline-none focus-visible:outline-offset-[-2px]",
          viewportClassName
        )}
        {...viewportProps}
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      {scrollbars !== "horizontal" ? <ScrollBar /> : null}
      {scrollbars !== "vertical" ? <ScrollBar orientation="horizontal" /> : null}
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  )
}

function ScrollBar({
  className,
  orientation = "vertical",
  ...props
}: ScrollAreaPrimitive.Scrollbar.Props) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        "group/scrollbar z-10 flex touch-none p-0.5 select-none",
        "data-horizontal:h-2.5 data-horizontal:flex-col data-vertical:h-full data-vertical:w-2.5",
        className
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className={cn(
          "relative flex-1 rounded-pill bg-[var(--scrollbar-thumb)] transition-colors duration-150",
          "group-data-hovering/scrollbar:bg-[var(--scrollbar-thumb-hover)] group-data-scrolling/scrollbar:bg-[var(--scrollbar-thumb-hover)]",
          "motion-reduce:transition-none"
        )}
      />
    </ScrollAreaPrimitive.Scrollbar>
  )
}

export { ScrollArea, ScrollBar }
