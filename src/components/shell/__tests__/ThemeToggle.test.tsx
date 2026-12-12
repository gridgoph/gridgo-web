// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, expect, it, vi } from "vitest";

import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { TooltipProvider } from "@/components/ui/tooltip";
import { THEME_STORAGE_KEY } from "@/lib/theme";

vi.stubGlobal("React", React);

afterEach(() => {
  cleanup();
  document.documentElement.classList.remove("light", "dark");
  window.localStorage.clear();
  Reflect.deleteProperty(window, "matchMedia");
});

function prefersDark(matches: boolean) {
  Object.assign(window, {
    matchMedia: vi.fn(() => ({
      matches,
      media: "(prefers-color-scheme: dark)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
}

function mount() {
  return render(
    <TooltipProvider>
      <ThemeToggle />
    </TooltipProvider>,
  );
}

async function choose(current: string, next: "System" | "Light" | "Dark") {
  fireEvent.click(await screen.findByRole("button", { name: `Colour theme: ${current}` }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: next }));
}

it("is one icon button at every width, never three text buttons", async () => {
  prefersDark(false);
  mount();
  const trigger = await screen.findByRole("button", { name: "Colour theme: System" });
  expect(trigger).toHaveAttribute("data-slot", "theme-toggle");
  expect(trigger.className).toMatch(/size-11|min-h-11/);
  expect(trigger.className).not.toMatch(/md:hidden/);
  expect(trigger).not.toHaveTextContent(/\w/);
  expect(trigger.querySelector("svg")).not.toBeNull();
  expect(screen.queryByRole("button", { name: "Dark" })).toBeNull();
});

it("names the current theme in a tooltip", async () => {
  prefersDark(false);
  const user = userEvent.setup();
  mount();
  await user.hover(await screen.findByRole("button", { name: "Colour theme: System" }));
  expect(
    await screen.findByText("Colour theme: System", { selector: "[data-slot='tooltip-content']" }),
  ).toBeInTheDocument();
});

it("offers System, Light, and Dark, and Dark persists", async () => {
  prefersDark(false);
  mount();
  fireEvent.click(await screen.findByRole("button", { name: "Colour theme: System" }));
  expect(await screen.findAllByRole("menuitemradio")).toHaveLength(3);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
  await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  expect(document.documentElement).not.toHaveClass("light");
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  expect(await screen.findByRole("button", { name: "Colour theme: Dark" })).toBeInTheDocument();
});

it("Light forces an explicit class on a dark device", async () => {
  prefersDark(true);
  mount();
  await choose("System", "Light");
  await waitFor(() => expect(document.documentElement).toHaveClass("light"));
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("light");
});

it("System clears the stored choice and the class", async () => {
  prefersDark(false);
  document.documentElement.classList.add("dark");
  window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
  mount();
  await choose("Dark", "System");
  await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));
  expect(document.documentElement).not.toHaveClass("light");
  expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
});
