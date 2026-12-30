// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readFileSync } from "node:fs";
import path from "node:path";

import { AppShell } from "@/components/shell/AppShell";
import {
  RAIL_GROUPS_STORAGE_KEY,
  RAIL_OPEN_STORAGE_KEY,
} from "@/components/shell/rail-state";
import { DesignPreview } from "@/lib/auth/design-preview";
import { navForRole, navGroupsForRole, type PortalRole } from "@/lib/nav";
import { TooltipProvider } from "@/components/ui/tooltip";

type ClerkProfileMock = {
  id: string;
  fullName: string | null;
  firstName: string | null;
  lastName: string | null;
  imageUrl: string | null;
  primaryEmailAddress: { emailAddress: string } | null;
};

const adaClerk: ClerkProfileMock = {
  id: "user_clerk",
  fullName: "Ada Admin",
  firstName: "Ada",
  lastName: "Admin",
  imageUrl: "https://img.clerk.com/ada.png",
  primaryEmailAddress: { emailAddress: "admin@example.com" },
};

const {
  pathnameRef,
  signOutMock,
  membershipsRef,
  userRef,
  clerkUserRef,
  openUserProfileMock,
  liveRef,
} = vi.hoisted(() => ({
  pathnameRef: { current: "/admin/overview" },
  signOutMock: vi.fn(),
  membershipsRef: {
    current: [] as Array<{ role: "supplier" | "ops_admin" | "super_admin" }>,
  },
  userRef: {
    current: {
      id: "user_admin",
      email: "admin@example.com",
      name: "Ada Admin",
      role: "super_admin" as const,
    },
  },
  clerkUserRef: {
    current: null as ClerkProfileMock | null,
  },
  openUserProfileMock: vi.fn(),
  liveRef: {
    current: {
      notifications: [] as Array<{
        id: string;
        userId: string;
        title: string;
        body: string;
        read: boolean;
        at: string;
      }>,
      unreadCount: 0,
      snapshot: null as string | null,
      live: false,
      subscribe: () => () => undefined,
      markRead: async () => undefined,
      markAllRead: async () => undefined,
      remove: async () => undefined,
      refreshInbox: async () => undefined,
    },
  },
}));

vi.stubGlobal("React", React);

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameRef.current,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => ({
    user: userRef.current,
    memberships: membershipsRef.current,
    signOut: signOutMock,
    loading: false,
  }),
}));

vi.mock("@/lib/live/LiveProvider", () => ({
  LiveProvider: ({ children }: { children: React.ReactNode }) => children,
  useLive: () => liveRef.current,
  useLiveOptional: () => liveRef.current,
}));

const forbiddenRef = vi.hoisted(() => {
  const listeners = new Set<(error: { code: string }) => void>();
  return {
    subscribe: (listener: (error: { code: string }) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit: (code: string) => listeners.forEach((listener) => listener({ code })),
  };
});

const { ordersRef, listOrdersMock, countMocks, getMyShopStatusMock } = vi.hoisted(() => {
  const ordersRef = { current: [] as Array<Record<string, unknown>> };
  return {
    ordersRef,
    getMyShopStatusMock: vi.fn(async () => null as Record<string, unknown> | null),
    listOrdersMock: vi.fn(async () => ordersRef.current),
    // Every other rail count reads an empty list unless a test says otherwise.
    countMocks: {
      listUsers: vi.fn<(role?: string) => Promise<Array<Record<string, unknown>>>>(
        async () => [],
      ),
      listApprovalCases: vi.fn(async () => ({
        approvalCases: [] as unknown[],
        nextCursor: null,
      })),
      listRiders: vi.fn(async () => ({
        users: [] as Array<Record<string, unknown>>,
        documentStatusCounts: null as Record<string, number> | null,
      })),
      listCatalogReviews: vi.fn(async () => ({
        items: [] as Array<{ id: string }>,
        nextCursor: null,
      })),
      listProductTypeRequests: vi.fn(async () => ({ requests: [] })),
      listEscalations: vi.fn(async () => [] as unknown[]),
      listClaims: vi.fn(async () => [] as Array<{ status: string }>),
      listIssueReports: vi.fn(async () => ({
        reports: [] as unknown[],
        counts: { new: 0, published: 0, dismissed: 0 },
      })),
      listJobs: vi.fn(async () => [] as Array<Record<string, unknown>>),
      getShopMoneyDesk: vi.fn(async () => ({ shops: [], runs: [], transfers: [] })),
      listSupportChatThreads: vi.fn(async () => [] as Array<{ unreadCount: number }>),
      getTracker: vi.fn(async () => ({
        fetchedAt: "2026-09-25T00:00:00.000Z",
        items: [] as Array<{ status: string }>,
      })),
      // The Orders count reads the queue context: GRIDGO's default week
      // (Mon–Sat 08:00–17:00 Manila) and the API's dispatch offers, which
      // offer every ready order here, as the API does for one with no stop.
      getSettings: vi.fn(async () => ({
        bigOrders: { enabled: true },
        heldPayments: { enabled: true },
        operatingHours: {
          timeZone: "Asia/Manila",
          schedule: {
            utcOffsetMinutes: 480,
            week: [1, 2, 3, 4, 5, 6].map((weekday) => ({
              weekday,
              opensMinute: 480,
              closesMinute: 1020,
            })),
            closures: [],
          },
          artworkReviewMinutes: 60,
        },
      })),
      listDispatchOffers: vi.fn(async () =>
        ordersRef.current.filter(
          (order: { state?: string }) => order.state === "ready_for_dispatch",
        ),
      ),
    },
  };
});

vi.mock("@/lib/api/client", () => ({
  // The rail's Today badge counts waiting Night knocks, as Today does.
  listShopKnocks: () => Promise.resolve({ count: 0, knocks: [] }),
  getShopKnock: () => new Promise(() => {}),
  isApiError: () => false,
  listOrders: listOrdersMock,
  listUsers: countMocks.listUsers,
  listApprovalCases: countMocks.listApprovalCases,
  listRiders: countMocks.listRiders,
  listCatalogReviews: countMocks.listCatalogReviews,
  listProductTypeRequests: countMocks.listProductTypeRequests,
  listEscalations: countMocks.listEscalations,
  listClaims: countMocks.listClaims,
  listIssueReports: countMocks.listIssueReports,
  listJobs: countMocks.listJobs,
  getShopMoneyDesk: countMocks.getShopMoneyDesk,
  getTracker: countMocks.getTracker,
  getSettings: countMocks.getSettings,
  listDispatchOffers: countMocks.listDispatchOffers,
  getMyShopHours: () => new Promise(() => {}),
  getExpressSettings: () => new Promise(() => {}),
  onForbidden: forbiddenRef.subscribe,
}));

vi.mock("@/lib/api/support-chat", () => ({
  listSupportChatThreads: countMocks.listSupportChatThreads,
}));

vi.mock("@/lib/api/shop-status", () => ({
  getMyShopStatus: getMyShopStatusMock,
}));

vi.mock("@clerk/nextjs", () => ({
  useUser: () => ({
    isLoaded: true,
    isSignedIn: Boolean(clerkUserRef.current),
    user: clerkUserRef.current,
  }),
  useClerk: () => ({
    openUserProfile: openUserProfileMock,
  }),
}));

function mockMatchMedia(width = 1280) {
  Object.defineProperty(window, "innerWidth", { writable: true, value: width });
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

function roleForPath(pathname: string) {
  if (pathname.startsWith("/ops")) return "ops_admin" as const;
  if (pathname.startsWith("/supplier")) return "supplier" as const;
  return "super_admin" as const;
}

function renderShell(pathname: string) {
  pathnameRef.current = pathname;
  return render(
    <TooltipProvider>
      <AppShell role={roleForPath(pathname)}>
        <p>Workspace body</p>
      </AppShell>
    </TooltipProvider>,
  );
}

beforeEach(() => {
  mockMatchMedia();
  clerkUserRef.current = { ...adaClerk };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
  membershipsRef.current = [];
  userRef.current = {
    id: "user_admin",
    email: "admin@example.com",
    name: "Ada Admin",
    role: "super_admin",
  };
  clerkUserRef.current = { ...adaClerk };
  liveRef.current = {
    notifications: [],
    unreadCount: 0,
    snapshot: null,
    live: false,
    subscribe: () => () => undefined,
    markRead: async () => undefined,
    markAllRead: async () => undefined,
    remove: async () => undefined,
    refreshInbox: async () => undefined,
  };
  vi.clearAllMocks();
  getMyShopStatusMock.mockResolvedValue(null);
});

describe("AppShell chrome", () => {
  it("uses the 3×3 mark in the rail", () => {
    const { container } = renderShell("/admin/overview");
    const mark = container.querySelector('[data-slot="logo-mark"]');
    expect(mark?.querySelectorAll("circle")).toHaveLength(9);
  });

  it("lets the page column shrink, so a wide table scrolls inside itself", () => {
    const { container } = renderShell("/admin/overview");
    // A flex child without min-w-0 grows to its widest table and widens the page.
    expect(container.querySelector('[data-slot="sidebar-inset"]')?.className).toMatch(
      /\bmin-w-0\b/,
    );
  });

  it("centers the collapsed-rail header mark on the nav icon column", () => {
    const { container } = renderShell("/admin/overview");
    const header = container.querySelector('[data-slot="sidebar-header"]');
    const home = header?.querySelector("a");
    expect(home).toBeTruthy();
    // Icon-rail: 44×44 cell, centered in the 60px column (8px group pad each side).
    expect(home?.className).toMatch(/group-data-\[collapsible=icon\]:size-11/);
    expect(home?.className).toMatch(/group-data-\[collapsible=icon\]:justify-center/);
    expect(home?.className).not.toMatch(/group-data-\[collapsible=icon\]:pl-1/);
    // Expanded lockup stays a left-aligned text row; the wordmark only hides on collapse.
    expect(home).toHaveTextContent("GRIDGO");
    expect(home).toHaveTextContent("Super Admin");
    const wordmark = [...(home?.querySelectorAll("div") ?? [])].find((el) =>
      el.className.includes("group-data-[collapsible=icon]:hidden"),
    );
    expect(wordmark).toBeTruthy();
    expect(wordmark?.className).not.toMatch(/justify-center/);
  });

  it("stretches the header divider to the header, not a short tick", () => {
    const { container } = renderShell("/admin/overview");
    const header = container.querySelector("header");
    const divider = header?.querySelector('[data-slot="separator"]');
    expect(divider).toBeInTheDocument();
    expect(divider?.className).not.toMatch(/h-6/);
    expect(header?.className).toMatch(/\bh-14\b/);
  });

  it("rules the account footer off wall to wall, expanded and folded", async () => {
    const user = userEvent.setup();
    const { container } = renderShell("/admin/overview");
    const footer = container.querySelector('[data-slot="sidebar-footer"]') as HTMLElement;
    // The line is the footer's own top border, matching the header's bottom
    // border, not an inset separator that stops short of the rail's edges.
    expect(footer.className).toMatch(/\bborder-t\b/);
    expect(footer.className).toMatch(/\bborder-sidebar-border\b/);
    expect(container.querySelector('[data-slot="sidebar-separator"]')).toBeNull();
    const rail = container.querySelector('[data-slot="sidebar"]');
    await user.click(screen.getByRole("button", { name: "Toggle primary navigation" }));
    expect(rail).toHaveAttribute("data-state", "collapsed");
    expect(footer.className).toMatch(/\bborder-t\b/);
    expect(footer.className).not.toMatch(/\bmx-/);
  });

  it("keeps one whole-rail toggle in the header and collapses the icon rail", async () => {
    const user = userEvent.setup();
    const { container } = renderShell("/admin/overview");
    const header = container.querySelector("header");
    expect(header).toBeTruthy();
    const toggle = within(header as HTMLElement).getByRole("button", {
      name: "Toggle primary navigation",
    });
    expect(toggle).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Toggle primary navigation" }),
    ).toHaveLength(1);
    expect(header?.className).toMatch(/\bpl-1\.5\b/);
    expect(header?.className).not.toMatch(/xl:px-8/);
    expect(header?.querySelector('[data-slot="sidebar-trigger"]')).toBe(
      header?.firstElementChild?.firstElementChild,
    );
    const rail = container.querySelector('[data-slot="sidebar"]');
    expect(rail).toHaveAttribute("data-state", "expanded");
    await user.click(toggle);
    expect(rail).toHaveAttribute("data-state", "collapsed");
    expect(rail).toHaveAttribute("data-collapsible", "icon");
  });

  it("puts a header bell with an unread count and no extra nav item", () => {
    liveRef.current = {
      ...liveRef.current,
      unreadCount: 2,
      notifications: [
        {
          id: "ntf_1",
          userId: "user_admin",
          title: "Payment submitted",
          body: "A shop sent QR proof.",
          read: false,
          at: "2026-09-03T00:00:00.000Z",
        },
      ],
    };
    const { container } = renderShell("/ops/overview");
    const header = container.querySelector("header");
    expect(header).toBeTruthy();
    expect(
      within(header as HTMLElement).getByRole("button", {
        name: "Notifications, 2 unread",
      }),
    ).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).queryByRole("link", { name: /notification/i })).toBeNull();
  });

  it("puts identity in a footer menu trigger, not the header", () => {
    const { container } = renderShell("/admin/overview");
    const header = container.querySelector("header");
    expect(
      header && within(header).queryByRole("button", { name: /Ada Admin/ }),
    ).toBeNull();
    expect(
      header && within(header).queryByRole("button", { name: "Sign out" }),
    ).toBeNull();

    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    expect(footer).toBeInTheDocument();
    const trigger = within(footer as HTMLElement).getByRole("button", {
      name: /Ada Admin/,
    });
    expect(trigger).toHaveAttribute("data-slot", "account-menu");
    expect(trigger).toHaveTextContent("Ada Admin");
    expect(trigger).toHaveTextContent("Super Admin");
    expect(trigger).toHaveTextContent("AA");
    expect(trigger.querySelector("svg")).not.toBeNull();
    expect(trigger.querySelector('[data-slot="avatar"]')).not.toBeNull();
    expect(
      within(footer as HTMLElement).queryByRole("button", { name: "Sign out" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Log out" })).toBeNull();
  });

  it("shows the Clerk person instead of the portal API display name", () => {
    userRef.current = {
      ...userRef.current,
      name: "Operations Lead",
      email: "ops@example.com",
    };
    clerkUserRef.current = {
      id: "user_clerk_ops",
      fullName: "Giorno Giovanna",
      firstName: "Giorno",
      lastName: "Giovanna",
      imageUrl: "https://img.clerk.com/giorno.png",
      primaryEmailAddress: { emailAddress: "giorno@example.com" },
    };
    const { container } = renderShell("/ops/overview");
    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    const trigger = within(footer as HTMLElement).getByRole("button", {
      name: /Giorno Giovanna/,
    });
    expect(trigger).toHaveTextContent("Giorno Giovanna");
    expect(trigger).toHaveTextContent("Operations");
    expect(trigger).not.toHaveTextContent("Operations Lead");
    expect(trigger.querySelector('[data-slot="avatar"]')).not.toBeNull();
  });

  it("falls back to the portal name when Clerk has not loaded a profile", () => {
    clerkUserRef.current = null;
    userRef.current = { ...userRef.current, name: "Operations Lead" };
    const { container } = renderShell("/ops/overview");
    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    expect(
      within(footer as HTMLElement).getByRole("button", { name: /Operations Lead/ }),
    ).toBeInTheDocument();
    expect((footer as HTMLElement).querySelector("img")).toBeNull();
  });

  it("opens the Clerk account profile from the footer menu", async () => {
    const user = userEvent.setup();
    const { container } = renderShell("/ops/overview");
    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    await user.click(
      within(footer as HTMLElement).getByRole("button", { name: /Ada Admin/ }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Manage account" }));
    expect(openUserProfileMock).toHaveBeenCalledTimes(1);
  });

  it("opens Log out and Settings for admin, and no Settings for Operations or suppliers", async () => {
    const user = userEvent.setup();
    const { container: admin } = renderShell("/admin/overview");
    const adminFooter = admin.querySelector('[data-slot="sidebar-footer"]');
    await user.click(
      within(adminFooter as HTMLElement).getByRole("button", {
        name: /Ada Admin/,
      }),
    );
    expect(await screen.findByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Settings" })).toHaveAttribute(
      "href",
      "/admin/settings",
    );

    cleanup();
    const { container: ops } = renderShell("/ops/overview");
    const opsFooter = ops.querySelector('[data-slot="sidebar-footer"]');
    expect(opsFooter).toHaveTextContent("Operations");
    await user.click(
      within(opsFooter as HTMLElement).getByRole("button", {
        name: /Ada Admin/,
      }),
    );
    expect(await screen.findByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();

    cleanup();
    const { container: supplier } = renderShell("/supplier/jobs");
    const supplierFooter = supplier.querySelector('[data-slot="sidebar-footer"]');
    expect(supplierFooter).toHaveTextContent("Supplier partner");
    await user.click(
      within(supplierFooter as HTMLElement).getByRole("button", {
        name: /Ada Admin/,
      }),
    );
    expect(await screen.findByRole("menuitem", { name: "Log out" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Settings" })).not.toBeInTheDocument();
  });

  it("offers the other portal workspace when the identity has both memberships", async () => {
    membershipsRef.current = [{ role: "super_admin" }, { role: "ops_admin" }];
    const user = userEvent.setup();
    const { container } = renderShell("/admin/overview");
    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    await user.click(
      within(footer as HTMLElement).getByRole("button", {
        name: /Ada Admin/,
      }),
    );
    expect(
      await screen.findByRole("menuitem", { name: "Open Operations" }),
    ).toHaveAttribute("href", "/ops/orders");
    expect(
      screen.queryByRole("menuitem", { name: "Open Super Admin" }),
    ).not.toBeInTheDocument();
  });

  it("invokes portal sign-out from the account menu Log out item", async () => {
    const user = userEvent.setup();
    const { container } = renderShell("/admin/overview");
    const footer = container.querySelector('[data-slot="sidebar-footer"]');
    await user.click(
      within(footer as HTMLElement).getByRole("button", {
        name: /Ada Admin/,
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Log out" }));
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it("marks the active nav item with the rail's readable active colour, accent wash, and no left bar", () => {
    const { container } = renderShell("/admin/overview");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    const current = within(nav).getByRole("link", { name: "Overview" });
    expect(current).toHaveAttribute("aria-current", "page");
    expect(current.className).toMatch(/data-active:text-\[var\(--rail-active\)\]/);
    expect(current.className).not.toMatch(/action-yellow/);
    expect(current.className).toMatch(/group-data-\[collapsible=icon\]:justify-center/);
    expect(current.className).toMatch(/group-data-\[collapsible=icon\]:size-11/);
    expect(current.className).toMatch(/data-active:bg-sidebar-accent/);
    expect(current.className).not.toMatch(/data-active:bg-transparent/);
    expect(current.className).not.toMatch(/border-l/);
    expect(container.querySelector(".w-1.rounded-r-full")).toBeNull();
    expect(nav.querySelector('[class*="inset-y-2"][class*="left-0"]')).toBeNull();
  });

  it("keeps unlabeled clusters as plain rows and turns labeled groups into disclosures", () => {
    renderShell("/ops/overview");
    const opsNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(opsNav).getByRole("link", { name: "Overview" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(opsNav).getByRole("link", { name: "Chat" })).toBeInTheDocument();
    expect(within(opsNav).getByRole("link", { name: "Orders" })).toHaveAttribute(
      "href",
      "/ops/orders",
    );
    for (const label of [
      "Work queue",
      "Field & delivery",
      "People & shops",
      "Money",
      "Marketing",
      "Legal & privacy",
    ]) {
      const trigger = within(opsNav).getByRole("button", { name: label });
      expect(trigger).toHaveAttribute("aria-expanded", "false");
      expect(trigger.querySelector(".lucide-chevron-right")).not.toBeNull();
    }
    expect(within(opsNav).queryByRole("button", { name: "System" })).toBeNull();
    expect(
      within(opsNav).queryByRole("link", { name: "Operational settings" }),
    ).toBeNull();
    expect(within(opsNav).queryByRole("link", { name: "Audit" })).toBeNull();
    // A folded group's pages are out of the tab order until it opens.
    expect(within(opsNav).queryByRole("link", { name: "Dispatch" })).toBeNull();

    cleanup();
    renderShell("/admin/overview");
    const adminNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(adminNav).getByRole("link", { name: "Overview" })).toBeInTheDocument();
    expect(within(adminNav).getByRole("link", { name: "Orders" })).toHaveAttribute(
      "href",
      "/admin/orders",
    );
    for (const label of [
      "Work queue",
      "Field & delivery",
      "People & shops",
      "Catalogue",
      "Money",
      "Marketing",
      "Legal & privacy",
      "System",
    ]) {
      expect(within(adminNav).getByRole("button", { name: label })).toBeInTheDocument();
    }

    cleanup();
    renderShell("/supplier/jobs");
    const supplierNav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(supplierNav).getByRole("link", { name: "All jobs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(supplierNav).getByRole("link", { name: "Messages" })).toHaveAttribute(
      "href",
      "/supplier/chat",
    );
    for (const label of ["To do", "Money", "My shop"]) {
      expect(
        within(supplierNav).getByRole("button", { name: label }),
      ).toBeInTheDocument();
    }
  });

  it("opens the group holding the current page and leaves the rest folded", () => {
    renderShell("/ops/finished-work");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("button", { name: "Work queue" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    const finished = within(nav).getByRole("link", { name: "Finished work" });
    expect(finished).toHaveAttribute("aria-current", "page");
    expect(finished.className).toMatch(/--rail-active/);
    expect(finished.closest('[data-slot="sidebar-menu-sub"]')).not.toBeNull();
    expect(within(nav).queryByRole("link", { name: "Sign-up approvals" })).toBeNull();
    expect(within(nav).getByRole("link", { name: "Service lines" })).toHaveAttribute(
      "href",
      "/ops/service-lines",
    );
    expect(within(nav).getByRole("button", { name: "Field & delivery" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(within(nav).queryByRole("link", { name: "Dispatch" })).toBeNull();
  });

  it("opens the group of a nested page, even one the person folded", () => {
    window.localStorage.setItem(
      RAIL_GROUPS_STORAGE_KEY,
      JSON.stringify({ "ops-money": false }),
    );
    renderShell("/ops/payouts/ord_demo");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("button", { name: "Money" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(nav).getByRole("link", { name: "Supplier payouts" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("opens a folded group when navigation lands inside it", () => {
    const { rerender } = renderShell("/ops/overview");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("button", { name: "Field & delivery" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    pathnameRef.current = "/ops/dispatch";
    rerender(
      <TooltipProvider>
        <AppShell role="ops_admin">
          <p>Workspace body</p>
        </AppShell>
      </TooltipProvider>,
    );
    expect(within(nav).getByRole("button", { name: "Field & delivery" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(nav).getByRole("link", { name: "Dispatch" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("remembers which groups the person opened and closed", async () => {
    const user = userEvent.setup();
    renderShell("/ops/finished-work");
    let nav = screen.getByRole("navigation", { name: "Primary navigation" });
    await user.click(within(nav).getByRole("button", { name: "Field & delivery" }));
    expect(within(nav).getByRole("button", { name: "Field & delivery" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await user.click(within(nav).getByRole("button", { name: "Work queue" }));
    expect(
      JSON.parse(window.localStorage.getItem(RAIL_GROUPS_STORAGE_KEY) ?? "{}"),
    ).toEqual({ "ops-field": true, "ops-queue": false });

    cleanup();
    renderShell("/ops/overview");
    nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("button", { name: "Field & delivery" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(nav).getByRole("link", { name: "Dispatch" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Work queue" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("survives unreadable remembered state", () => {
    window.localStorage.setItem(RAIL_GROUPS_STORAGE_KEY, "{not json");
    window.localStorage.setItem(RAIL_OPEN_STORAGE_KEY, "sideways");
    const { container } = renderShell("/ops/finished-work");
    expect(container.querySelector('[data-slot="sidebar"]')).toHaveAttribute(
      "data-state",
      "expanded",
    );
    expect(screen.getByRole("button", { name: "Work queue" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("remembers the folded icon rail across visits and toggles with Ctrl/Cmd+B", async () => {
    const user = userEvent.setup();
    const { container } = renderShell("/admin/overview");
    await user.click(screen.getByRole("button", { name: "Toggle primary navigation" }));
    expect(window.localStorage.getItem(RAIL_OPEN_STORAGE_KEY)).toBe("false");

    cleanup();
    const { container: again } = renderShell("/admin/overview");
    const rail = again.querySelector('[data-slot="sidebar"]');
    expect(rail).toHaveAttribute("data-state", "collapsed");
    expect(rail).toHaveAttribute("data-collapsible", "icon");

    await user.keyboard("{Control>}b{/Control}");
    expect(rail).toHaveAttribute("data-state", "expanded");
    expect(window.localStorage.getItem(RAIL_OPEN_STORAGE_KEY)).toBe("true");
    await user.keyboard("{Meta>}b{/Meta}");
    expect(rail).toHaveAttribute("data-state", "collapsed");
    expect(container).toBeTruthy();
  });

  it("opens a folded group's pages in a flyout from the icon rail", async () => {
    window.localStorage.setItem(RAIL_OPEN_STORAGE_KEY, "false");
    const user = userEvent.setup();
    renderShell("/ops/dispatch");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    const field = within(nav).getByRole("button", { name: "Field & delivery" });
    expect(field).toHaveAttribute("aria-expanded", "false");
    expect(field).toHaveAttribute("data-active");
    await user.click(field);
    const dispatch = await screen.findByRole("menuitem", { name: "Dispatch" });
    await vi.waitFor(() =>
      expect(
        within(nav).getByRole("button", { name: "Field & delivery" }),
      ).toHaveAttribute("aria-expanded", "true"),
    );
    expect(dispatch).toHaveAttribute("href", "/ops/dispatch");
    expect(dispatch).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("menuitem", { name: "Riders" })).toHaveAttribute(
      "href",
      "/ops/riders",
    );
  });

  describe("every rail page stays reachable", () => {
    const cases: Array<[PortalRole, string]> = [
      ["supplier", "/supplier/dashboard"],
      ["ops_admin", "/ops/overview"],
      ["super_admin", "/admin/overview"],
    ];

    it.each(cases)("%s: from the expanded rail", async (role, home) => {
      const user = userEvent.setup();
      renderShell(home);
      const nav = screen.getByRole("navigation", { name: "Primary navigation" });
      for (const group of navGroupsForRole(role)) {
        if (!group.label) continue;
        const trigger = within(nav).getByRole("button", { name: group.label });
        if (trigger.getAttribute("aria-expanded") !== "true") await user.click(trigger);
      }
      const hrefs = within(nav)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"));
      expect(hrefs.sort()).toEqual(
        navForRole(role)
          .filter((item) => !item.railHidden)
          .map((item) => item.href)
          .sort(),
      );
    });

    it.each(cases)(
      "%s: from the icon rail",
      async (role, home) => {
        window.localStorage.setItem(RAIL_OPEN_STORAGE_KEY, "false");
        const user = userEvent.setup();
        renderShell(home);
        const nav = screen.getByRole("navigation", { name: "Primary navigation" });
        if (role !== "supplier") await within(nav).findByRole("link", { name: "Big orders" });
        const reached = within(nav)
          .getAllByRole("link")
          .map((link) => link.getAttribute("href"));
        for (const group of navGroupsForRole(role)) {
          if (!group.label) continue;
          await user.click(within(nav).getByRole("button", { name: group.label }));
          const items = await screen.findAllByRole("menuitem");
          reached.push(...items.map((item) => item.getAttribute("href")));
          await user.keyboard("{Escape}");
        }
        expect(reached.sort()).toEqual(
          navForRole(role)
            .filter((item) => !item.railHidden)
            .map((item) => item.href)
            .sort(),
        );
        // One flyout per group: the Super Admin walk outgrows 5 s on a busy runner.
      },
      20_000,
    );
  });

  it("keeps a nested parent crumb as a same-tab link with a destination tooltip", async () => {
    const user = userEvent.setup();
    renderShell("/ops/orders/ord_demo");

    const crumb = screen.getByRole("navigation", { name: "breadcrumb" });
    const parent = within(crumb).getByRole("link", { name: "Back to Orders" });
    expect(parent).toHaveAttribute("href", "/ops/orders");
    expect(parent).not.toHaveAttribute("target");
    expect(parent).toHaveAttribute("data-base-ui-tooltip-trigger");
    expect(parent).toHaveTextContent("Orders");

    await user.hover(parent);
    expect(
      await screen.findByText("Back to Orders", {
        selector: "[data-slot='tooltip-content']",
      }),
    ).toBeInTheDocument();

    const current = within(crumb).getByText("Order workspace");
    expect(current.tagName).not.toBe("A");
    expect(current.closest("a")).toBeNull();
  });

  describe("section headings", () => {
    const headings = (nav: HTMLElement) =>
      Array.from(nav.querySelectorAll('[data-slot="sidebar-group-label"]')).map(
        (label) => label.textContent,
      );

    it("heads each role's rail with small muted section labels", () => {
      renderShell("/ops/overview");
      let nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(headings(nav)).toEqual(["Desk", "Work", "Manage"]);
      // Each heading names its run of rows for assistive tech too.
      const work = within(nav).getByRole("group", { name: "Work" });
      for (const label of ["Work queue", "Field & delivery"]) {
        expect(within(work).getByRole("button", { name: label })).toBeInTheDocument();
      }
      expect(
        within(within(nav).getByRole("group", { name: "Desk" })).getByRole("link", {
          name: "Chat",
        }),
      ).toBeInTheDocument();

      cleanup();
      renderShell("/admin/overview");
      nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(headings(nav)).toEqual(["Desk", "Work", "Manage", "Platform"]);

      cleanup();
      // The shop's four sections need no headings (gridgoph/gridgo-web#327).
      renderShell("/supplier/dashboard");
      nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(headings(nav)).toEqual([]);
    });

    it("drops the headings on the icon rail", () => {
      window.localStorage.setItem(RAIL_OPEN_STORAGE_KEY, "false");
      renderShell("/ops/overview");
      const nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(nav.querySelector('[data-slot="sidebar-group-label"]')).toBeNull();
      expect(within(nav).queryByText("Desk")).toBeNull();
      expect(nav.querySelectorAll("[data-nav-section]")).toHaveLength(3);
    });
  });

  describe("count badges", () => {
    beforeEach(() => {
      ordersRef.current = [];
      listOrdersMock.mockClear();
    });

    const waiting = [
      {
        id: "ord_transfer",
        state: "initial_payment_review",
        payments: { downpayment: { status: "pending_confirmation" } },
      },
      { id: "ord_artwork", state: "needs_qa" },
      { id: "ord_with_shop", state: "production" },
    ];

    // Rider-packs jobs whose finished work waits on GRIDGO: the Work queue's
    // yellow row.
    const finished = ["ord_hats", "ord_caps"].map((id) => ({
      id,
      state: "supplier_self_qc",
      supplierId: "shop1",
      handoverFlow: "rider_packs",
      shopHandover: {
        finished: {
          at: "2026-10-29T00:00:00Z",
          by: "shop1",
          supplierId: "shop1",
          photoFileIds: ["f"],
        },
        review: null,
      },
    }));

    function withListings(count: number) {
      countMocks.listCatalogReviews.mockResolvedValue({
        items: Array.from({ length: count }, (_, i) => ({ id: `listing_${i}` })),
        nextCursor: null,
      });
    }

    afterEach(() => {
      countMocks.listUsers.mockImplementation(async () => []);
      countMocks.listCatalogReviews.mockResolvedValue({ items: [], nextCursor: null });
      countMocks.listSupportChatThreads.mockImplementation(async () => []);
    });

    it("sits the count right after the Orders label, in yellow, and names it", async () => {
      ordersRef.current = waiting;
      renderShell("/ops/orders");

      const orders = await screen.findByRole("link", { name: "Orders, 2 need action" });
      expect(orders).toHaveAttribute("href", "/ops/orders");
      const badge = orders.querySelector('[data-slot="nav-count"]') as HTMLElement;
      expect(badge).toHaveTextContent("2");
      expect(badge).toHaveAttribute("data-tone", "attention");
      expect(badge.className).toContain("--color-action-yellow");
      // Inline: the badge is inside the row, straight after the label, not a
      // sibling pinned to the far edge.
      expect(badge.previousElementSibling).toHaveTextContent(/^Orders$/);
      expect(badge.className).not.toMatch(/\babsolute\b|right-/);
    });

    it("gives every other count a quiet monochrome pill", async () => {
      withListings(2);
      renderShell("/ops/listing-reviews");

      const approvals = await screen.findByRole("link", {
        name: "Listing reviews, 2 waiting for review",
      });
      const badge = approvals.querySelector('[data-slot="nav-count"]') as HTMLElement;
      expect(badge).toHaveAttribute("data-tone", "quiet");
      expect(badge.className).not.toContain("action-yellow");
    });

    it("puts the sum beside a folded group's name", async () => {
      ordersRef.current = finished;
      withListings(3);
      renderShell("/ops/overview");

      const queue = await screen.findByRole("button", {
        name: "Work queue, 5 need action",
      });
      expect(queue).toHaveAttribute("aria-expanded", "false");
      const total = queue.querySelector('[data-slot="nav-count"]') as HTMLElement;
      expect(total).toHaveTextContent("5");
      // Filled while folded, yellow because a stopped order is among the five.
      expect(total).toHaveAttribute("data-tone", "attention");
      expect(total.previousElementSibling).toHaveTextContent(/^Work queue$/);
      expect(listOrdersMock).toHaveBeenCalledTimes(1);
    });

    it("outlines an open group's total so it reads as the sum of the rows below", async () => {
      ordersRef.current = finished;
      withListings(3);
      const user = userEvent.setup();
      renderShell("/ops/overview");

      const queue = await screen.findByRole("button", {
        name: "Work queue, 5 need action",
      });
      await user.click(queue);
      expect(queue).toHaveAttribute("aria-expanded", "true");
      expect(queue.querySelector('[data-slot="nav-count"]')).toHaveAttribute(
        "data-tone",
        "total",
      );
      expect(
        await screen.findByRole("link", { name: "Finished work, 2 waiting for review" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("link", { name: "Listing reviews, 3 waiting for review" }),
      ).toBeInTheDocument();
    });

    it("drops an open group's total when a single row carries the count", async () => {
      ordersRef.current = finished;
      renderShell("/ops/finished-work");

      const row = await screen.findByRole("link", {
        name: "Finished work, 2 waiting for review",
      });
      expect(row.querySelector('[data-slot="nav-count"]')).toHaveTextContent("2");
      const queue = screen.getByRole("button", { name: "Work queue, 2 need action" });
      expect(queue).toHaveAttribute("aria-expanded", "true");
      expect(queue.querySelector('[data-slot="nav-count"]')).toBeNull();
    });

    it("reads 99+ past ninety-nine", async () => {
      countMocks.listSupportChatThreads.mockImplementation(async () => [
        { unreadCount: 80 },
        { unreadCount: 70 },
      ]);
      renderShell("/ops/overview");

      const chat = await screen.findByRole("link", { name: "Chat, 99+ unread" });
      expect(chat.querySelector('[data-slot="nav-count"]')).toHaveTextContent("99+");
    });

    it("counts Needs decision on the Super Admin Tracker row, quietly", async () => {
      countMocks.getTracker.mockImplementation(async () => ({
        fetchedAt: "2026-09-25T00:00:00.000Z",
        items: [
          { status: "needs-decision" },
          { status: "needs-decision" },
          { status: "live" },
        ],
      }));
      renderShell("/admin/tracker");

      const tracker = await screen.findByRole("link", {
        name: "Tracker, 2 need a decision",
      });
      expect(tracker).toHaveAttribute("href", "/admin/tracker");
      const badge = tracker.querySelector('[data-slot="nav-count"]') as HTMLElement;
      expect(badge).toHaveTextContent("2");
      expect(badge).toHaveAttribute("data-tone", "quiet");
      expect(badge.previousElementSibling).toHaveTextContent(/^Tracker$/);
    });

    it("never shows or reads the Tracker on an Operations or supplier rail", async () => {
      renderShell("/ops/overview");
      await vi.waitFor(() => expect(listOrdersMock).toHaveBeenCalled());
      let nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(within(nav).queryByRole("link", { name: /Tracker/ })).toBeNull();

      cleanup();
      renderShell("/supplier/dashboard");
      await vi.waitFor(() => expect(countMocks.listJobs).toHaveBeenCalled());
      nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(within(nav).queryByRole("link", { name: /Tracker/ })).toBeNull();
      expect(countMocks.getTracker).not.toHaveBeenCalled();
    });

    it("draws nothing at zero", async () => {
      ordersRef.current = [{ id: "ord_with_shop", state: "production" }];
      renderShell("/ops/overview");

      await vi.waitFor(() => expect(listOrdersMock).toHaveBeenCalled());
      await vi.waitFor(() =>
        expect(countMocks.listSupportChatThreads).toHaveBeenCalled(),
      );
      const nav = screen.getByRole("navigation", { name: "Primary navigation" });
      expect(nav.querySelector('[data-slot="nav-count"]')).toBeNull();
      expect(within(nav).getByRole("button", { name: "Work queue" })).toBeInTheDocument();
      expect(within(nav).getByRole("link", { name: "Chat" })).toBeInTheDocument();
    });

    it("marks the group icon on the icon rail and lists each count in the flyout", async () => {
      window.localStorage.setItem(RAIL_OPEN_STORAGE_KEY, "false");
      ordersRef.current = finished;
      withListings(1);
      const user = userEvent.setup();
      renderShell("/ops/overview");

      const queue = await screen.findByRole("button", {
        name: "Work queue, 3 need action",
      });
      const bubble = queue.querySelector('[data-slot="rail-count"]') as HTMLElement;
      expect(bubble).toHaveTextContent("3");
      expect(bubble).toHaveAttribute("data-tone", "attention");

      await user.click(queue);
      expect(
        await screen.findByRole("menuitem", {
          name: "Finished work, 2 waiting for review",
        }),
      ).toHaveAttribute("href", "/ops/finished-work");
      expect(
        screen.getByRole("menuitem", { name: "Listing reviews, 1 waiting for review" }),
      ).toHaveAttribute("href", "/ops/listing-reviews");
    });

    it("counts only riders waiting for review on the Rider review row", async () => {
      countMocks.listRiders.mockImplementation(async () => ({
        users: [
          { id: "r1", role: "rider", documentStatus: "waiting_for_review" },
          { id: "r2", role: "rider", documentStatus: "needs_documents" },
          { id: "r3", role: "rider", documentStatus: "starter" },
          { id: "r4", role: "rider", documentStatus: "reupload_requested" },
        ],
        documentStatusCounts: null,
      }));
      renderShell("/ops/rider-reviews");
      expect(
        await screen.findByRole("link", { name: "Rider review, 1 rider to review" }),
      ).toHaveAttribute("href", "/ops/rider-reviews");
      countMocks.listRiders.mockImplementation(async () => ({
        users: [],
        documentStatusCounts: null,
      }));
    });

    it("takes the Waiting count over the whole rider list from the API", async () => {
      countMocks.listRiders.mockImplementation(async () => ({
        users: [{ id: "r1", role: "rider", documentStatus: "waiting_for_review" }],
        documentStatusCounts: { waiting_for_review: 3, needs_documents: 40 },
      }));
      renderShell("/ops/rider-reviews");
      expect(
        await screen.findByRole("link", { name: "Rider review, 3 riders to review" }),
      ).toBeInTheDocument();
      countMocks.listRiders.mockImplementation(async () => ({
        users: [],
        documentStatusCounts: null,
      }));
    });

    it("leaves riders who still owe documents out of the Super Admin sign-up count", async () => {
      countMocks.listRiders.mockImplementation(async () => ({
        users: [
          { id: "r1", role: "rider", verificationStatus: "pending", documentStatus: "waiting_for_review" },
          { id: "r2", role: "rider", verificationStatus: "pending", documentStatus: "needs_documents" },
          { id: "r3", role: "rider", verificationStatus: "pending", documentStatus: "starter" },
        ],
        documentStatusCounts: null,
      }));
      countMocks.listUsers.mockImplementation(async (role?: string) =>
        role === "supplier" ? [{ id: "s1", role: "supplier", verificationStatus: "pending" }] : [],
      );
      renderShell("/admin/verification");
      // One shop and one rider wait; the two riders still sending documents do not.
      expect(await screen.findByRole("link", { name: /^Accreditation, 2 / })).toBeInTheDocument();
      countMocks.listRiders.mockImplementation(async () => ({ users: [], documentStatusCounts: null }));
      countMocks.listUsers.mockImplementation(async () => []);
    });

    it("reads rider counts from the rider list, never sign-up cases, for Operations", async () => {
      countMocks.listApprovalCases.mockClear();
      renderShell("/ops/service-lines");
      await vi.waitFor(() => expect(listOrdersMock).toHaveBeenCalled());
      await vi.waitFor(() => expect(countMocks.listRiders).toHaveBeenCalled());
      // Operations reads no other sign-up cases; they stay Super Admin's.
      expect(countMocks.listApprovalCases).not.toHaveBeenCalled();
      cleanup();
      renderShell("/admin/verification");
      await vi.waitFor(() => expect(countMocks.listApprovalCases).toHaveBeenCalled());
    });

    it("reads only the counts a rail shows", async () => {
      renderShell("/supplier/dashboard");
      await vi.waitFor(() => expect(countMocks.listJobs).toHaveBeenCalledTimes(1));
      expect(listOrdersMock).not.toHaveBeenCalled();
      expect(countMocks.listUsers).not.toHaveBeenCalled();
      expect(countMocks.listSupportChatThreads).not.toHaveBeenCalled();

      cleanup();
      countMocks.listJobs.mockClear();
      renderShell("/admin/overview");
      await vi.waitFor(() =>
        expect(countMocks.listSupportChatThreads).toHaveBeenCalled(),
      );
      // Once, shared by the Orders and Finished work counts.
      await vi.waitFor(() => expect(listOrdersMock).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(countMocks.listEscalations).toHaveBeenCalled());
      await vi.waitFor(() => expect(countMocks.getShopMoneyDesk).toHaveBeenCalled());
      expect(countMocks.listJobs).not.toHaveBeenCalled();
    });
  });
});

describe("test operations", () => {
  function renderTestOps(pathname: string) {
    pathnameRef.current = pathname;
    window.history.replaceState(null, "", pathname);
    return render(
      <TooltipProvider>
        <AppShell role="ops_admin" testOperations>
          <p>Workspace body</p>
        </AppShell>
      </TooltipProvider>,
    );
  }

  it("keeps the test data banner on screen and the rail to the test desk", async () => {
    countMocks.getShopMoneyDesk.mockClear();
    countMocks.listEscalations.mockClear();
    renderTestOps("/ops/orders");
    expect(screen.getByRole("note", { name: "Test operations" })).toHaveTextContent(
      "Test operations. You only see test data.",
    );
    const rail = within(screen.getByRole("navigation", { name: "Primary navigation" }));
    // Money holds Daily payouts alone, which shows test riders' payouts only.
    expect(rail.getByText("Money")).toBeInTheDocument();
    expect(rail.queryByText("Supplier payouts")).toBeNull();
    expect(rail.queryByText("Refunds")).toBeNull();
    // Its count reads the shops desk the API refuses this login, so it is never asked.
    await vi.waitFor(() => expect(countMocks.listEscalations).toHaveBeenCalled());
    expect(countMocks.getShopMoneyDesk).not.toHaveBeenCalled();
    expect(rail.queryByText("Legal & privacy")).toBeNull();
    expect(rail.queryByText("Account deletion")).toBeNull();
    expect(rail.queryByText("Issue reports")).toBeNull();
    expect(rail.getByText("Orders")).toBeInTheDocument();
    expect(screen.getByText("Workspace body")).toBeInTheDocument();
  });

  it("shows a calm unavailable page instead of a page outside the test desk", () => {
    renderTestOps("/ops/payouts");
    expect(
      screen.getByRole("heading", { name: "Not available for test operations" }),
    ).toBeVisible();
    // Names the page, and points at the menu rather than "the left", which a
    // phone does not have.
    const why = screen.getByText(/test operations login can't open it/);
    expect(why.textContent).toMatch(/^Supplier payouts works with real customers/);
    expect(why.textContent).toMatch(/Open the menu/);
    expect(why.textContent).not.toMatch(/on the left/);
    expect(screen.queryByText("Workspace body")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("opens the partner desk but still refuses Play testers", () => {
    renderTestOps("/ops/partner-organizations");
    expect(screen.getByText("Workspace body")).toBeInTheDocument();
    const rail = within(screen.getByRole("navigation", { name: "Primary navigation" }));
    expect(rail.getByText("Partners")).toBeInTheDocument();
    expect(rail.queryByText("Play testers")).toBeNull();

    cleanup();
    renderTestOps("/ops/play-testers");
    expect(
      screen.getByRole("heading", { name: "Not available for test operations" }),
    ).toBeVisible();
    expect(screen.queryByText("Workspace body")).toBeNull();
  });

  it("says once, calmly, when the API refuses part of an allowed page", async () => {
    renderTestOps("/ops/overview");
    expect(screen.queryByText(/Part of this page/)).toBeNull();
    React.act(() => {
      forbiddenRef.emit("test_operations_forbidden");
      forbiddenRef.emit("test_operations_forbidden");
    });
    expect(
      screen.getAllByText("Part of this page is not available for test operations."),
    ).toHaveLength(1);
    expect(screen.getByText("Workspace body")).toBeInTheDocument();
  });

  it("shows no banner for ordinary Operations", () => {
    renderShell("/ops/orders");
    expect(screen.queryByRole("note", { name: "Test operations" })).toBeNull();
  });
});

describe("a job's full page opened from the Board (pre-release QA N4)", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("keeps Board marked in the rail and leads the breadcrumb back to it, in the shop's words", () => {
    window.history.replaceState(null, "", "/supplier/jobs/ord_1?from=board");
    renderShell("/supplier/jobs/ord_1");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("link", { name: "Board" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "All jobs" })).not.toHaveAttribute("aria-current");
    const crumb = screen.getByRole("navigation", { name: "breadcrumb" });
    expect(within(crumb).getByRole("link", { name: "Back to Board" })).toHaveAttribute(
      "href",
      "/supplier/board",
    );
    expect(within(crumb).getByText("Job")).toBeInTheDocument();
    expect(screen.queryByText("Order workspace")).not.toBeInTheDocument();
  });

  it("stays under All jobs when the job page was reached any other way", () => {
    window.history.replaceState(null, "", "/supplier/jobs/ord_1");
    renderShell("/supplier/jobs/ord_1");
    const nav = screen.getByRole("navigation", { name: "Primary navigation" });
    expect(within(nav).getByRole("link", { name: "All jobs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const crumb = screen.getByRole("navigation", { name: "breadcrumb" });
    expect(within(crumb).getByRole("link", { name: "Back to All jobs" })).toBeInTheDocument();
  });
});

describe("supplier rail and top bar redesign", () => {
  it("shows Open until from /me/shop-status and links the shop box to Hours", async () => {
    // 10:00 AM Manila, inside the 8–6 window.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-23T02:00:00Z"));
    getMyShopStatusMock.mockResolvedValue({
      version: 2,
      shopName: "Sample Print Shop",
      hours: {
        temporarilyClosed: false,
        isOpenNow: true,
        week: [{ weekday: 1, opensMinute: 480, closesMinute: 1080 }],
        overrides: [],
        closures: [],
        todayExtension: null,
      },
      todayHours: [{ opensMinute: 480, closesMinute: 1080 }],
      isOpenNow: true,
      openUntil: null,
      nextOpeningAt: null,
      temporarilyClosed: false,
      expressEnabled: true,
      nightJobs: "off",
      nightWindow: null,
      printerDemandPings: false,
      pausedUntil: null,
    });
    renderShell("/supplier/dashboard");
    const box = await screen.findByRole("link", {
      name: "Sample Print Shop, Open until 6:00 PM",
    });
    expect(box).toHaveAttribute("href", "/supplier/shop-hours");
    expect(box).toHaveTextContent("Sample Print Shop");
    expect(box).toHaveTextContent("Open until 6:00 PM");
  });

  it("moves the shop box on at the split-hours break and re-reads the status", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    // 11:59 AM Manila, in the morning window of 8–12 and 1–6.
    vi.setSystemTime(new Date("2026-11-23T03:59:00Z"));
    const base = {
      version: 2,
      shopName: "Sample Print Shop",
      hours: null,
      todayHours: [
        { opensMinute: 480, closesMinute: 720 },
        { opensMinute: 780, closesMinute: 1080 },
      ],
      openUntil: null,
      nextOpeningAt: null,
      temporarilyClosed: false,
      expressEnabled: true,
      nightJobs: "off",
      nightWindow: null,
      printerDemandPings: false,
      pausedUntil: null,
    };
    getMyShopStatusMock.mockResolvedValue({ ...base, isOpenNow: true });
    renderShell("/supplier/dashboard");
    await screen.findByRole("link", { name: "Sample Print Shop, Open until 12:00 PM" });
    const reads = getMyShopStatusMock.mock.calls.length;

    getMyShopStatusMock.mockResolvedValue({
      ...base,
      isOpenNow: false,
      nextOpeningAt: "2026-11-23T05:00:00Z",
    });
    vi.setSystemTime(new Date("2026-11-23T04:00:30Z"));
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    // Outside hours, the box says when it opens next, not "Closed for now".
    await screen.findByRole("link", { name: /^Sample Print Shop, Opens .*1 PM$/ });
    expect(getMyShopStatusMock.mock.calls.length).toBeGreaterThan(reads);
  });

  it("shows Closed for now when /me/shop-status reports the shop is closed", async () => {
    getMyShopStatusMock.mockResolvedValue({
      version: 2,
      shopName: "Sample Print Shop",
      hours: null,
      todayHours: [],
      isOpenNow: false,
      openUntil: null,
      nextOpeningAt: null,
      temporarilyClosed: true,
      expressEnabled: true,
      nightJobs: "off",
      nightWindow: null,
      printerDemandPings: false,
      pausedUntil: null,
    });
    renderShell("/supplier/dashboard");
    const box = await screen.findByRole("link", {
      name: "Sample Print Shop, Closed for now",
    });
    expect(box).toHaveAttribute("href", "/supplier/shop-hours");
  });

  it("adds Help and Get the phone app to the supplier footer only, keeping Ops and Admin untouched", () => {
    const { container } = renderShell("/supplier/dashboard");
    const footer = container.querySelector('[data-slot="sidebar-footer"]') as HTMLElement;
    expect(within(footer).getByRole("link", { name: "Help" })).toHaveAttribute(
      "href",
      "/supplier/phone-app#shop-help",
    );
    expect(within(footer).getByRole("link", { name: "Get the phone app" })).toHaveAttribute(
      "href",
      "/supplier/phone-app",
    );
    expect(container.querySelector('[data-slot="sidebar-header"]')).toHaveTextContent(
      "for shops",
    );

    cleanup();
    const { container: ops } = renderShell("/ops/overview");
    const opsFooter = ops.querySelector('[data-slot="sidebar-footer"]') as HTMLElement;
    expect(within(opsFooter).queryByRole("link", { name: "Help" })).toBeNull();
    expect(within(opsFooter).queryByRole("link", { name: "Get the phone app" })).toBeNull();
  });

  it("renders page title, Find a job, and alerts bell in the supplier top bar only", () => {
    const { container } = renderShell("/supplier/board");
    const header = container.querySelector("header") as HTMLElement;
    expect(within(header).getByRole("heading", { name: "Board" })).toBeInTheDocument();
    expect(within(header).getByRole("searchbox", { name: "Find a job" })).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: /^Notifications/ })).toBeInTheDocument();

    cleanup();
    const { container: admin } = renderShell("/admin/overview");
    const adminHeader = admin.querySelector("header") as HTMLElement;
    expect(adminHeader.querySelector('[data-slot="shop-greeting"]')).toBeNull();
    expect(within(adminHeader).queryByRole("searchbox", { name: "Find a job" })).toBeNull();
  });

  it("leaves the greeting to Today's page, so the shell never shows a second, frozen one", () => {
    for (const path of ["/supplier/dashboard", "/supplier/catalogue", "/supplier/board"]) {
      const { container } = renderShell(path);
      const header = container.querySelector("header") as HTMLElement;
      expect(header.querySelector('[data-slot="shop-greeting"]')).toBeNull();
      expect(header).not.toHaveTextContent(/Magandang (umaga|hapon|gabi)/);
      cleanup();
    }
  });
});

describe("AppShell design preview header alignment", () => {
  const globalsCss = readFileSync(
    path.resolve(process.cwd(), "src/app/globals.css"),
    "utf8",
  );

  it("aligns the sidebar header and page header to the same 4.5rem height and bottom divider in design preview only", () => {
    expect(globalsCss).toMatch(/--gg-preview-header-height:\s*4\.5rem;/);
    expect(globalsCss).toMatch(
      /\[data-sidebar="sidebar"\]:has\(\.gg-preview-go\)\s+\[data-slot="sidebar-header"\],\s*\[data-slot="sidebar-header"\]\[data-design-preview\]\s*\{[^}]*min-height:\s*var\(--gg-preview-header-height\);[^}]*height:\s*var\(--gg-preview-header-height\);[^}]*border-bottom:\s*1px solid var\(--sidebar-border\);[^}]*\}/,
    );
    expect(globalsCss).toMatch(
      /\[data-design-preview\]\s+\[data-slot="sidebar-inset"\]\s*>\s*header\s*\{[^}]*background:\s*var\(--color-canvas\);[^}]*border-bottom:\s*1px solid var\(--color-outline-subtle\);[^}]*min-height:\s*var\(--gg-preview-header-height\);[^}]*\}/,
    );

    for (const [pathname, role] of [
      ["/ops/orders", "ops_admin"],
      ["/admin/overview", "super_admin"],
      ["/supplier/dashboard", "supplier"],
    ] as const) {
      pathnameRef.current = pathname;
      const { container } = render(
        <TooltipProvider>
          <DesignPreview.Provider value={role}>
            <AppShell role={role}>
              <p>Workspace body</p>
            </AppShell>
          </DesignPreview.Provider>
        </TooltipProvider>,
      );

      const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]');
      const sidebarHeader = container.querySelector('[data-slot="sidebar-header"]');
      const pageHeader = container.querySelector('[data-slot="sidebar-inset"] > header');

      expect(wrapper).toHaveAttribute("data-design-preview", role);
      expect(sidebarHeader).toHaveAttribute("data-design-preview", role);
      expect(sidebarHeader?.className).toMatch(/\bborder-b\b/);
      expect(sidebarHeader?.className).toMatch(/\bborder-sidebar-border\b/);
      expect(sidebarHeader?.querySelector(".gg-preview-go")).toBeInTheDocument();
      expect(pageHeader).toBeInTheDocument();

      cleanup();
    }
  });

  it("keeps the ordinary shell headers unchanged across ops, admin and supplier", () => {
    for (const pathname of ["/ops/orders", "/admin/overview"]) {
      const { container } = renderShell(pathname);
      const wrapper = container.querySelector('[data-slot="sidebar-wrapper"]');
      const sidebarHeader = container.querySelector('[data-slot="sidebar-header"]');
      const pageHeader = container.querySelector('[data-slot="sidebar-inset"] > header');

      expect(wrapper).not.toHaveAttribute("data-design-preview");
      expect(sidebarHeader).not.toHaveAttribute("data-design-preview");
      expect(sidebarHeader?.className).toMatch(/\bh-14\b/);
      expect(sidebarHeader?.className).toMatch(/\bborder-b\b/);
      expect(sidebarHeader?.querySelector(".gg-preview-go")).toBeNull();
      expect(pageHeader?.className).toMatch(/\bh-14\b/);
      expect(pageHeader?.className).toMatch(/\bborder-b\b/);
      expect(pageHeader?.className).toMatch(/\bborder-outline\b/);
      cleanup();
    }

    const { container: supplier } = renderShell("/supplier/dashboard");
    const supplierWrapper = supplier.querySelector('[data-slot="sidebar-wrapper"]');
    const supplierSidebarHeader = supplier.querySelector('[data-slot="sidebar-header"]');
    const supplierPageHeader = supplier.querySelector('[data-slot="sidebar-inset"] > header');

    expect(supplierWrapper).not.toHaveAttribute("data-design-preview");
    expect(supplierSidebarHeader).not.toHaveAttribute("data-design-preview");
    expect(supplierSidebarHeader?.className).toMatch(/\bh-14\b/);
    expect(supplierSidebarHeader?.className).not.toMatch(/\bborder-b\b/);
    expect(supplierSidebarHeader?.querySelector(".gg-preview-go")).toBeNull();
    expect(supplierPageHeader?.className).toMatch(/\bmin-h-16\b/);
    expect(supplierPageHeader?.className).toMatch(/\bborder-b\b/);
    expect(supplierPageHeader?.className).toMatch(/\bborder-outline-subtle\b/);
  });

  it("gives desktop design preview #main-content 12px top padding to clear the header divider while keeping 28px sides/bottom and ordinary layout unchanged", () => {
    expect(globalsCss).toMatch(
      /@media\s*\(min-width:\s*768px\)\s*\{\s*\[data-design-preview\]\s+#main-content\s*\{\s*padding:\s*12px\s+28px\s+28px;\s*\}\s*\}/,
    );
    expect(globalsCss).not.toMatch(
      /\[data-design-preview\]\s+#main-content\s*\{[^}]*padding:\s*0\b/,
    );

    for (const [pathname, role] of [
      ["/ops/orders", "ops_admin"],
      ["/admin/overview", "super_admin"],
      ["/supplier/dashboard", "supplier"],
    ] as const) {
      pathnameRef.current = pathname;
      const { container } = render(
        <TooltipProvider>
          <DesignPreview.Provider value={role}>
            <AppShell role={role}>
              <p>Workspace body</p>
            </AppShell>
          </DesignPreview.Provider>
        </TooltipProvider>,
      );

      const mainContent = container.querySelector('[data-design-preview] #main-content');
      expect(mainContent).toBeInTheDocument();
      expect(mainContent?.className).toMatch(/\bp-3\b/);
      expect(mainContent?.className).toMatch(/\bmd:px-4\b/);
      expect(mainContent?.className).toMatch(/\bmd:py-3\b/);
      cleanup();
    }

    const { container: ordinary } = renderShell("/ops/orders");
    expect(ordinary.querySelector("[data-design-preview]")).toBeNull();
    const ordinaryMain = ordinary.querySelector("#main-content");
    expect(ordinaryMain).toBeInTheDocument();
    expect(ordinaryMain?.className).toMatch(/\bp-3\b/);
    expect(ordinaryMain?.className).toMatch(/\bmd:px-4\b/);
    expect(ordinaryMain?.className).toMatch(/\bmd:py-3\b/);
  });
});
