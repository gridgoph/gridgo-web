"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/icon-button";
import { applyTheme, clearTheme, readThemePreference, type ThemePreference } from "@/lib/theme";
import { cn } from "@/lib/utils";

type Choice = ThemePreference | "system";

const CHOICES: { id: Choice; label: string; icon: LucideIcon }[] = [
  { id: "system", label: "System", icon: Monitor },
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
];

function isChoice(value: unknown): value is Choice {
  return CHOICES.some((entry) => entry.id === value);
}

/**
 * System, Light, or Dark, behind one icon button at every width: the icon is
 * the current choice (a screen for System, a sun, a moon), the tooltip and
 * accessible name say it in words, and the menu offers all three. System
 * clears the stored choice so the device preference applies; Light and Dark
 * stay on this browser.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const [choice, setChoice] = useState<Choice>("system");

  useEffect(() => {
    const update = () => setChoice(readThemePreference() ?? "system");
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, []);

  function pick(next: Choice) {
    if (next === "system") clearTheme();
    else applyTheme(next);
    setChoice(next);
  }

  const current = CHOICES.find((entry) => entry.id === choice) ?? CHOICES[0];
  const CurrentIcon = current.icon;
  const name = `Colour theme: ${current.label}`;

  return (
    <DropdownMenu>
      <WithTooltip label={name}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={name}
              data-slot="theme-toggle"
              className={cn("self-center", className)}
            />
          }
        >
          <CurrentIcon aria-hidden />
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent align="end" sideOffset={8} className="min-w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Colour theme</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={choice}
            onValueChange={(value) => {
              if (isChoice(value)) pick(value);
            }}
          >
            {CHOICES.map((entry) => {
              const Icon = entry.icon;
              return (
                <DropdownMenuRadioItem key={entry.id} value={entry.id} className="min-h-11">
                  <Icon aria-hidden />
                  {entry.label}
                </DropdownMenuRadioItem>
              );
            })}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
