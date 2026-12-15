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
import { applyTheme, clearTheme, readThemePreference, type ThemePreference } from "@/lib/theme";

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
 * System, Light, or Dark. System clears the stored choice so the device
 * preference applies. Light and Dark stay on this browser.
 *
 * From tablet width up the three words sit in the header. On a phone they
 * would push the page title to "Opera…", so there the header carries one
 * icon button (the current choice's icon) that opens the same three choices.
 */
export function ThemeToggle() {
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

  return (
    <>
      <div
        role="group"
        aria-label="Colour theme"
        className="hidden items-center gap-1 md:flex"
        data-testid="theme-toggle-wide"
      >
        {CHOICES.map((entry) => (
          <Button
            key={entry.id}
            variant={choice === entry.id ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={choice === entry.id}
            onClick={() => pick(entry.id)}
          >
            {entry.label}
          </Button>
        ))}
      </div>
      <div className="md:hidden" data-testid="theme-toggle-compact">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Colour theme: ${current.label}`}
              />
            }
          >
            <CurrentIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={4} className="min-w-40">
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
                    <DropdownMenuRadioItem
                      key={entry.id}
                      value={entry.id}
                      className="min-h-11"
                    >
                      <Icon aria-hidden />
                      {entry.label}
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </>
  );
}
