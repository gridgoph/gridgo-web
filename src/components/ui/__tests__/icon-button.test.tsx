// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { X } from "lucide-react";
import React from "react";
import { afterEach, expect, it, vi } from "vitest";

import { IconButton, WithTooltip } from "@/components/ui/icon-button";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TOOLTIP_DELAY_MS, TooltipProvider } from "@/components/ui/tooltip";

vi.stubGlobal("React", React);
afterEach(cleanup);

const tooltip = (text: string) =>
  screen.findByText(text, { selector: "[data-slot='tooltip-content']" });

it("names the icon for assistive tech and shows the same words on hover", async () => {
  const user = userEvent.setup();
  const onClick = vi.fn();
  render(
    <TooltipProvider>
      <IconButton label="Close" onClick={onClick}>
        <X aria-hidden />
      </IconButton>
    </TooltipProvider>,
  );
  const button = screen.getByRole("button", { name: "Close" });
  // A ghost icon button on the 44px floor, never the yellow CTA.
  expect(button.className).toMatch(/size-11/);
  expect(button.className).not.toMatch(/action-yellow/);
  await user.hover(button);
  expect(await tooltip("Close")).toBeInTheDocument();
  await user.click(button);
  expect(onClick).toHaveBeenCalledOnce();
});

it("can say more on hover than the name, such as a shortcut", async () => {
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <IconButton label="Close" tooltip="Close (Esc)">
        <X aria-hidden />
      </IconButton>
    </TooltipProvider>,
  );
  await user.hover(screen.getByRole("button", { name: "Close" }));
  expect(await tooltip("Close (Esc)")).toBeInTheDocument();
});

it("adds the tooltip to an existing trigger without taking over its click", async () => {
  const user = userEvent.setup();
  render(
    <TooltipProvider>
      <Popover>
        <WithTooltip label="Alerts">
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label="Notifications, 2 unread"
                data-slot="inbox-bell"
              />
            }
          >
            <X aria-hidden />
          </PopoverTrigger>
        </WithTooltip>
        <PopoverContent>Desk</PopoverContent>
      </Popover>
    </TooltipProvider>,
  );
  const trigger = screen.getByRole("button", { name: "Notifications, 2 unread" });
  // The trigger keeps its own icon and its own slot.
  expect(trigger.querySelector("svg")).not.toBeNull();
  expect(trigger).toHaveAttribute("data-slot", "inbox-bell");
  await user.hover(trigger);
  expect(await tooltip("Alerts")).toBeInTheDocument();
  await user.click(trigger);
  expect(await screen.findByText("Desk")).toBeInTheDocument();
});

it("uses one short delay everywhere", () => {
  expect(TOOLTIP_DELAY_MS).toBeGreaterThan(0);
  expect(TOOLTIP_DELAY_MS).toBeLessThanOrEqual(500);
});
