// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDesignPreview } from "@/lib/auth/design-preview";
import { RoleGate } from "@/components/shell/RoleGate";
import { decideProduct, type PreviewProduct } from "@/lib/api/preview-products";
import { ApiError, apiRequest, isTestOperationsSession, requestBlob } from "@/lib/api/client";

const {
  authState,
  getPortalRoleProjectionMock,
  replaceMock,
  signOutMock,
  refreshMock,
  pathnameRef,
} = vi.hoisted(() => ({
  authState: {
    user: {
      id: "user_multi",
      email: "person@example.com",
      name: "Multi Member",
      // Deliberately irrelevant to route authorization.
      role: "client",
      accountStatus: undefined as undefined | "active" | "suspended" | "removed",
      accountStatusReason: undefined as undefined | string | null,
    },
    memberships: [{ role: "supplier" }, { role: "ops_admin" }, { role: "super_admin" }],
    status: "mapped",
    loading: false,
    signOut: vi.fn(),
    refresh: vi.fn(),
  },
  getPortalRoleProjectionMock: vi.fn(),
  replaceMock: vi.fn(),
  signOutMock: vi.fn(),
  refreshMock: vi.fn(),
  pathnameRef: { current: "/test-route" },
}));

vi.stubGlobal("React", React);

vi.mock("next/navigation", () => {
  const router = { replace: replaceMock };
  return {
    usePathname: () => pathnameRef.current,
    useRouter: () => router,
  };
});

vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => authState,
}));

vi.mock("@/lib/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/client")>();
  return {
    ...actual,
    getPortalRoleProjection: getPortalRoleProjectionMock,
  };
});

vi.mock("@/components/shell/AppShell", () => ({
  AppShell: ({
    children,
    role,
    testOperations,
  }: {
    children: React.ReactNode;
    role: string;
    testOperations?: boolean;
  }) => (
    <div
      data-testid={`shell-${role}`}
      data-test-operations={String(Boolean(testOperations))}
    >
      {children}
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  getPortalRoleProjectionMock.mockReset();
  refreshMock.mockReset();
  pathnameRef.current = "/test-route";
  authState.status = "mapped";
  authState.user = {
    id: "user_multi",
    email: "person@example.com",
    name: "Multi Member",
    role: "client",
    accountStatus: undefined,
    accountStatusReason: undefined,
  };
  authState.memberships = [
    { role: "supplier" },
    { role: "ops_admin" },
    { role: "super_admin" },
  ];
  authState.signOut = signOutMock;
  authState.refresh = refreshMock;
});

function deferred() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function projection(role: "supplier" | "ops_admin" | "super_admin") {
  return {
    user: {
      id: "user_multi",
      email: "person@example.com",
      name: "Multi Member",
    },
    membership: { role },
    capabilities: {},
  };
}

describe("RoleGate fixed projections", () => {
  it.each(["supplier", "ops_admin", "super_admin"] as const)(
    "allows a multi-member identity into its %s route through that fixed projection",
    async (role) => {
      getPortalRoleProjectionMock.mockResolvedValueOnce(projection(role));

      render(
        <RoleGate allow={role}>
          <p>Authorized workspace</p>
        </RoleGate>,
      );

      expect(await screen.findByText("Authorized workspace")).toBeVisible();
      expect(screen.getByTestId(`shell-${role}`)).toBeVisible();
      expect(getPortalRoleProjectionMock).toHaveBeenCalledWith(role);
    },
  );

  it("denies a route when the fixed projection rejects it, regardless of legacy role", async () => {
    authState.user.role = "super_admin";
    getPortalRoleProjectionMock.mockRejectedValue(
      new ApiError(403, {
        error: "membership_required",
        requiredRole: "super_admin",
      }),
    );

    render(
      <RoleGate allow="super_admin">
        <p>Admin secrets</p>
      </RoleGate>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "This account cannot open Super Admin",
      }),
    ).toBeVisible();
    expect(screen.queryByText("Admin secrets")).not.toBeInTheDocument();
    expect(getPortalRoleProjectionMock).toHaveBeenCalledWith("super_admin");
  });

  it("replaces the portal shell when /auth/me says the account is suspended", async () => {
    authState.user = {
      ...authState.user,
      accountStatus: "suspended",
      accountStatusReason: "Missed the counter",
    };
    getPortalRoleProjectionMock.mockResolvedValue(projection("supplier"));

    render(
      <RoleGate allow="supplier">
        <p>Supplier jobs</p>
      </RoleGate>,
    );

    expect(screen.getByRole("heading", { name: "This account is suspended." })).toBeVisible();
    expect(screen.getByText("Missed the counter")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(screen.queryByText("Supplier jobs")).not.toBeInTheDocument();
    expect(screen.queryByTestId("shell-supplier")).not.toBeInTheDocument();
  });

  it("shows the mapped-account denial without probing a role for an unmapped identity", async () => {
    authState.status = "unmapped";

    render(
      <RoleGate allow="ops_admin">
        <p>Operations secrets</p>
      </RoleGate>,
    );

    expect(
      screen.getByRole("heading", { name: "Portal access has not been assigned" }),
    ).toBeVisible();
    expect(screen.queryByText("Operations secrets")).not.toBeInTheDocument();
    await waitFor(() => expect(getPortalRoleProjectionMock).not.toHaveBeenCalled());
  });
});

describe("RoleGate navigation revalidation", () => {
  it("keeps the allowed tree mounted while a navigation revalidation is in flight", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("ops_admin"));

    const { rerender } = render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Operations workspace")).toBeVisible();

    let resolveRevalidation: (value: unknown) => void = () => {};
    getPortalRoleProjectionMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRevalidation = resolve;
        }),
    );
    pathnameRef.current = "/test-route/detail";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );

    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Operations workspace")).toBeVisible();
    expect(screen.queryByText("Checking portal access…")).not.toBeInTheDocument();

    resolveRevalidation(projection("ops_admin"));
    await waitFor(() => expect(screen.getByText("Operations workspace")).toBeVisible());
  });

  it("removes access when a navigation revalidation returns a settled denial", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("ops_admin"));

    const { rerender } = render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Operations workspace")).toBeVisible();

    getPortalRoleProjectionMock.mockRejectedValueOnce(
      new ApiError(403, {
        error: "membership_required",
        requiredRole: "ops_admin",
      }),
    );
    pathnameRef.current = "/test-route/detail";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );

    expect(
      await screen.findByRole("heading", {
        name: "This account cannot open Operations",
      }),
    ).toBeVisible();
    expect(screen.queryByText("Operations workspace")).not.toBeInTheDocument();
  });

  it("keeps the allowed tree mounted through a 401 token refresh and projection retry", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("ops_admin"));

    const { rerender } = render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Operations workspace")).toBeVisible();

    const projectionRetry = deferred();
    getPortalRoleProjectionMock
      .mockRejectedValueOnce(new ApiError(401, { error: "unauthorized" }))
      .mockImplementationOnce(() => projectionRetry.promise);

    pathnameRef.current = "/test-route/detail";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );

    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(3));
    expect(screen.getByText("Operations workspace")).toBeVisible();
    expect(screen.queryByText("Checking portal access…")).not.toBeInTheDocument();
    expect(getPortalRoleProjectionMock).toHaveBeenLastCalledWith("ops_admin", {
      refreshToken: true,
    });

    await act(async () => {
      projectionRetry.resolve(projection("ops_admin"));
    });
    expect(screen.getByText("Operations workspace")).toBeVisible();
  });

  it("cannot refresh shared auth from a stale projection after switching gates", async () => {
    const staleOpsProjection = deferred();
    getPortalRoleProjectionMock.mockImplementationOnce(() => staleOpsProjection.promise);

    const { rerender } = render(
      <RoleGate key="ops" allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(1));

    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("super_admin"));
    rerender(
      <RoleGate key="admin" allow="super_admin">
        <p>Admin workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Admin workspace")).toBeVisible();

    await act(async () => {
      staleOpsProjection.reject(new ApiError(401, { error: "unauthorized" }));
    });

    expect(screen.getByText("Admin workspace")).toBeVisible();
    expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Operations workspace")).not.toBeInTheDocument();
  });

  it("ignores a stale projection success that resolves after a newer denial", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("ops_admin"));

    const { rerender } = render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Operations workspace")).toBeVisible();

    const stale = deferred();
    const newest = deferred();
    getPortalRoleProjectionMock
      .mockImplementationOnce(() => stale.promise)
      .mockImplementationOnce(() => newest.promise);

    pathnameRef.current = "/test-route/first";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2));

    pathnameRef.current = "/test-route/second";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(3));

    await act(async () => {
      newest.reject(
        new ApiError(403, {
          error: "membership_required",
          requiredRole: "ops_admin",
        }),
      );
    });
    expect(
      await screen.findByRole("heading", {
        name: "This account cannot open Operations",
      }),
    ).toBeVisible();

    await act(async () => {
      stale.resolve(projection("ops_admin"));
    });
    expect(
      screen.getByRole("heading", { name: "This account cannot open Operations" }),
    ).toBeVisible();
    expect(screen.queryByText("Operations workspace")).not.toBeInTheDocument();
  });

  it("ignores a stale projection denial that rejects after a newer allowed result", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("ops_admin"));

    const { rerender } = render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Operations workspace")).toBeVisible();

    const stale = deferred();
    const newest = deferred();
    getPortalRoleProjectionMock
      .mockImplementationOnce(() => stale.promise)
      .mockImplementationOnce(() => newest.promise);

    pathnameRef.current = "/test-route/first";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2));

    pathnameRef.current = "/test-route/second";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(3));

    await act(async () => {
      newest.resolve(projection("ops_admin"));
    });
    expect(screen.getByText("Operations workspace")).toBeVisible();

    await act(async () => {
      stale.reject(
        new ApiError(403, {
          error: "membership_required",
          requiredRole: "ops_admin",
        }),
      );
    });
    expect(screen.getByText("Operations workspace")).toBeVisible();
    expect(
      screen.queryByRole("heading", {
        name: "This account cannot open Operations",
      }),
    ).not.toBeInTheDocument();
  });

  it("settles a persistently unauthorized projection to the retryable unavailable state", async () => {
    getPortalRoleProjectionMock.mockRejectedValue(
      new ApiError(401, { error: "unauthorized" }),
    );
    render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );

    expect(
      await screen.findByRole("heading", { name: "Could not check portal access" }),
    ).toBeVisible();
    expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2);
    expect(getPortalRoleProjectionMock).toHaveBeenLastCalledWith("ops_admin", {
      refreshToken: true,
    });
    expect(screen.queryByText("Operations workspace")).not.toBeInTheDocument();
  });

  it("keeps an allowed tree mounted after the bounded 401 retry is exhausted", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce(projection("ops_admin"));
    const { rerender } = render(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Operations workspace")).toBeVisible();

    getPortalRoleProjectionMock.mockRejectedValue(
      new ApiError(401, { error: "unauthorized" }),
    );
    pathnameRef.current = "/test-route/detail";
    rerender(
      <RoleGate allow="ops_admin">
        <p>Operations workspace</p>
      </RoleGate>,
    );

    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(3));
    expect(screen.getByText("Operations workspace")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Could not check portal access" }),
    ).not.toBeInTheDocument();
    expect(getPortalRoleProjectionMock).toHaveBeenLastCalledWith("ops_admin", {
      refreshToken: true,
    });
  });
});

describe("RoleGate test operations", () => {
  it("fences an Operations login the projection marks as test operations", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce({
      ...projection("ops_admin"),
      testOperations: true,
    });
    const { unmount } = render(
      <RoleGate allow="ops_admin">
        <p>Test desk</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Test desk")).toBeVisible();
    expect(screen.getByTestId("shell-ops_admin")).toHaveAttribute(
      "data-test-operations",
      "true",
    );
    expect(isTestOperationsSession()).toBe(true);
    unmount();
    expect(isTestOperationsSession()).toBe(false);
  });

  it("leaves ordinary Operations and other trees unfenced", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce({
      ...projection("super_admin"),
      testOperations: true,
    });
    render(
      <RoleGate allow="super_admin">
        <p>Admin desk</p>
      </RoleGate>,
    );
    expect(await screen.findByText("Admin desk")).toBeVisible();
    expect(screen.getByTestId("shell-super_admin")).toHaveAttribute(
      "data-test-operations",
      "false",
    );
    expect(isTestOperationsSession()).toBe(false);
  });
});

function PreviewProbe() {
  return <output>{useDesignPreview() ?? "ordinary"}</output>;
}

describe("design preview", () => {
  const user = { ...projection("supplier").user, designPreview: { enabled: true } };

  it.each([
    ["supplier", "/me/shop-code/sign.pdf"],
    ["supplier", "/me/preview-products/preview"],
    ["super_admin", "/ops/preview-products?status=pending"],
    ["ops_admin", "/ops/preview-products"],
    ["super_admin", "/ops/shop-codes"],
    ["ops_admin", "/ops/shop-codes/signs.pdf"],
  ] as const)("clears %s preview immediately on hidden %s and rechecks the role", async (role, path) => {
    const next = deferred();
    getPortalRoleProjectionMock.mockResolvedValueOnce({ ...projection(role), user })
      .mockReturnValueOnce(next.promise);
    render(<RoleGate allow={role}><PreviewProbe /></RoleGate>);
    expect(await screen.findByText(role)).toBeVisible();
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      Response.json({ error: "not_found" }, { status: 404 }));
    try {
      await act(async () => {
        await expect(path.endsWith(".pdf") ? requestBlob(path) : apiRequest(path))
          .rejects.toMatchObject({ status: 404, code: "not_found" });
      });
      expect(screen.getByText("ordinary")).toBeVisible();
      expect(getPortalRoleProjectionMock).toHaveBeenLastCalledWith(role);
      expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2);
      await act(async () => { next.resolve(projection(role)); });
      expect(screen.getByText("ordinary")).toBeVisible();
    } finally {
      fetch.mockRestore();
    }
  });

  it("keeps the preview when one product is missing and ends it when its list refuses", async () => {
    getPortalRoleProjectionMock.mockResolvedValue({ ...projection("ops_admin"), user });
    render(<RoleGate allow="ops_admin"><PreviewProbe /></RoleGate>);
    expect(await screen.findByText("ops_admin")).toBeVisible();
    let open = true;
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) =>
      open && String(url).includes("?status=")
        ? Response.json({ items: [] })
        : Response.json({ error: "not_found" }, { status: 404 }));
    const decide = () => decideProduct(
      { id: "gone", version: 1 } as PreviewProduct,
      { status: "needs_revision", reason: "Fix" },
      new AbortController().signal,
    );
    try {
      await act(async () => {
        await expect(decide()).rejects.toMatchObject({ code: "product_not_found" });
      });
      expect(screen.getByText("ops_admin")).toBeVisible();
      expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(1);
      open = false;
      getPortalRoleProjectionMock.mockResolvedValue(projection("ops_admin"));
      await act(async () => {
        await expect(decide()).rejects.toMatchObject({ code: "not_found" });
      });
      expect(screen.getByText("ordinary")).toBeVisible();
    } finally {
      fetch.mockRestore();
    }
  });

  it.each([
    { user: { ...user, id: "different" } },
    { user, membership: { role: "super_admin" } },
    { user: { ...user, designPreview: { enabled: "true" } } },
    { user, shop: { worker: { name: "PIN" } } },
    { user: projection("supplier").user },
  ])("requires explicit personal access on the role response", async (fields) => {
    getPortalRoleProjectionMock.mockResolvedValue({ ...projection("supplier"), ...fields });
    render(<RoleGate allow="supplier"><PreviewProbe /></RoleGate>);
    expect(await screen.findByText("ordinary")).toBeVisible();
  });

function PreviewDraftProbe() {
  const preview = useDesignPreview();
  const [draft, setDraft] = React.useState("");
  return (
    <div>
      <output>{preview ?? "ordinary"}</output>
      {preview ? (
        <input
          aria-label="Unsaved setting"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
      ) : null}
    </div>
  );
}

  it("recovers automatically from a single 503 on visibilitychange while keeping unsaved edits and restoring focus after natural blur", async () => {
    getPortalRoleProjectionMock
      .mockResolvedValueOnce({ ...projection("supplier"), user })
      .mockRejectedValueOnce(new ApiError(503, { error: "service_unavailable" }))
      .mockResolvedValueOnce({ ...projection("supplier"), user });
    render(<RoleGate allow="supplier"><PreviewDraftProbe /></RoleGate>);
    const input = await screen.findByLabelText("Unsaved setting");
    input.focus();
    fireEvent.change(input, { target: { value: "A4 B&W 3.50" } });
    expect(input).toHaveValue("A4 B&W 3.50");
    // Simulate natural blur when the user switches away to another tab.
    input.blur();
    expect(document.activeElement).toBe(document.body);

    act(() => { document.dispatchEvent(new Event("visibilitychange")); });

    await waitFor(() => expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(3));
    expect(screen.getByText("supplier")).toBeVisible();
    expect(screen.getByLabelText("Unsaved setting")).toHaveValue("A4 B&W 3.50");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("masks all layers including sibling portals after retry exhaustion, focuses Check again, and restores ordinary field focus on refocus", async () => {
    getPortalRoleProjectionMock
      .mockResolvedValueOnce({ ...projection("supplier"), user })
      .mockRejectedValueOnce(new ApiError(503, { error: "service_unavailable" }))
      .mockRejectedValueOnce(new ApiError(503, { error: "service_unavailable" }))
      .mockResolvedValueOnce({ ...projection("supplier"), user });
    const siblingPortal = document.createElement("div");
    siblingPortal.setAttribute("data-testid", "open-dialog-portal");
    document.body.appendChild(siblingPortal);
    try {
      render(<RoleGate allow="supplier"><PreviewDraftProbe /></RoleGate>);
      const input = await screen.findByLabelText("Unsaved setting");
      input.focus();
      fireEvent.change(input, { target: { value: "kept draft" } });
      input.blur();

      act(() => { document.dispatchEvent(new Event("visibilitychange")); });

      const dialog = await screen.findByRole("alertdialog", {
        name: "Couldn’t confirm preview access",
      });
      expect(dialog).toBeVisible();
      expect(dialog).toHaveAccessibleDescription(/unsaved changes will be lost/i);
      expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(3);
      // Underlying content and sibling portals are masked and inert while uncertain.
      expect(screen.getByTestId("shell-supplier").parentElement).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(siblingPortal).toHaveAttribute("aria-hidden", "true");
      expect(siblingPortal.inert).toBe(true);
      await waitFor(() =>
        expect(document.activeElement).toBe(
          screen.getByRole("button", { name: "Check again" }),
        ),
      );

      // Refocusing the window triggers a fresh check, unmasks all layers, and restores focus.
      act(() => { window.dispatchEvent(new Event("focus")); });
      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(4);
      expect(screen.getByLabelText("Unsaved setting")).toHaveValue("kept draft");
      expect(siblingPortal).not.toHaveAttribute("aria-hidden");
      expect(siblingPortal.inert).toBe(false);
      await waitFor(() => expect(document.activeElement).toBe(input));
    } finally {
      siblingPortal.remove();
    }
  });

  it("restores ordinary field focus and draft after two 503s when the user clicks Check again", async () => {
    getPortalRoleProjectionMock
      .mockResolvedValueOnce({ ...projection("supplier"), user })
      .mockRejectedValueOnce(new ApiError(503, { error: "service_unavailable" }))
      .mockRejectedValueOnce(new ApiError(503, { error: "service_unavailable" }))
      .mockResolvedValueOnce({ ...projection("supplier"), user });
    render(<RoleGate allow="supplier"><PreviewDraftProbe /></RoleGate>);
    const input = await screen.findByLabelText("Unsaved setting");
    input.focus();
    fireEvent.change(input, { target: { value: "retry button draft" } });

    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await screen.findByRole("alertdialog", { name: "Couldn’t confirm preview access" });

    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(4);
    expect(screen.getByLabelText("Unsaved setting")).toHaveValue("retry button draft");
    await waitFor(() => expect(document.activeElement).toBe(input));
  });

  it("does not show a loader or recheck on a focus-only return during ordinary verified access", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce({ ...projection("supplier"), user });
    render(<RoleGate allow="supplier"><PreviewDraftProbe /></RoleGate>);
    const input = await screen.findByLabelText("Unsaved setting");
    input.focus();

    act(() => { window.dispatchEvent(new Event("focus")); });
    expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Checking portal access…")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(input);
  });

  it("clears preview and draft immediately without retry on confirmed refusal or disabled preview", async () => {
    getPortalRoleProjectionMock
      .mockResolvedValueOnce({ ...projection("supplier"), user })
      .mockResolvedValueOnce(projection("supplier"));
    render(<RoleGate allow="supplier"><PreviewDraftProbe /></RoleGate>);
    const input = await screen.findByLabelText("Unsaved setting");
    fireEvent.change(input, { target: { value: "must disappear" } });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(await screen.findByText("ordinary")).toBeVisible();
    expect(screen.queryByLabelText("Unsaved setting")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(getPortalRoleProjectionMock).toHaveBeenCalledTimes(2);
  });

  it("navigates away from a preview-only route without triggering notFound when leaving preview", async () => {
    const onNotFound = vi.fn();
    function PreviewOnlyRoute() {
      const preview = useDesignPreview();
      if (preview !== "supplier") {
        onNotFound();
        return <p>404 page</p>;
      }
      return <PreviewDraftProbe />;
    }

    pathnameRef.current = "/supplier/paper-prices";
    getPortalRoleProjectionMock
      .mockResolvedValueOnce({ ...projection("supplier"), user })
      .mockRejectedValueOnce(new Error("Offline"))
      .mockRejectedValueOnce(new Error("Offline"))
      .mockRejectedValueOnce(new Error("Offline"));

    const view = render(
      <RoleGate allow="supplier">
        <PreviewOnlyRoute />
      </RoleGate>,
    );
    const input = await screen.findByLabelText("Unsaved setting");
    fireEvent.change(input, { target: { value: "discard me" } });

    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await screen.findByRole("alertdialog", { name: "Couldn’t confirm preview access" });

    fireEvent.click(
      screen.getByRole("button", { name: "Leave preview (discard changes)" }),
    );
    expect(replaceMock).toHaveBeenCalledWith("/supplier/dashboard");
    // The preview-only child is unmounted before navigation settles, so notFound never runs.
    expect(onNotFound).not.toHaveBeenCalled();
    expect(screen.queryByText("404 page")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Unsaved setting")).not.toBeInTheDocument();
    expect(screen.getByText("Returning to workspace…")).toBeVisible();

    // Once Next.js completes navigation to the workspace home, ordinary content mounts cleanly.
    pathnameRef.current = "/supplier/dashboard";
    view.rerender(
      <RoleGate allow="supplier">
        <PreviewProbe />
      </RoleGate>,
    );
    expect(await screen.findByText("ordinary")).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("discards unsaved state in place when leaving preview from the workspace home", async () => {
    pathnameRef.current = "/admin/overview";
    getPortalRoleProjectionMock
      .mockResolvedValueOnce({ ...projection("super_admin"), user })
      .mockRejectedValueOnce(new Error("Offline"))
      .mockRejectedValueOnce(new Error("Offline"));
    render(<RoleGate allow="super_admin"><PreviewDraftProbe /></RoleGate>);
    const input = await screen.findByLabelText("Unsaved setting");
    fireEvent.change(input, { target: { value: "home draft" } });

    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await screen.findByRole("alertdialog", { name: "Couldn’t confirm preview access" });
    fireEvent.click(
      screen.getByRole("button", { name: "Leave preview (discard changes)" }),
    );
    expect(replaceMock).not.toHaveBeenCalled();
    expect(await screen.findByText("ordinary")).toBeVisible();
    expect(screen.queryByLabelText("Unsaved setting")).not.toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("drops the last account immediately while another account is checked", async () => {
    const next = deferred();
    getPortalRoleProjectionMock.mockResolvedValueOnce({ ...projection("super_admin"), user })
      .mockReturnValueOnce(next.promise);
    const view = render(<RoleGate allow="super_admin"><PreviewProbe /></RoleGate>);
    expect(await screen.findByText("super_admin")).toBeVisible();
    authState.user = { ...authState.user, id: "next" };
    view.rerender(<RoleGate allow="super_admin"><PreviewProbe /></RoleGate>);
    expect(screen.getByText("ordinary")).toBeVisible();
    await act(async () => { next.resolve({ ...projection("super_admin"), user }); });
    expect(screen.getByText("ordinary")).toBeVisible();
  });

  it("ignores an older role reply after switching workspaces", async () => {
    const old = deferred();
    getPortalRoleProjectionMock.mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(projection("ops_admin"));
    const view = render(<RoleGate allow="supplier"><PreviewProbe /></RoleGate>);
    view.rerender(<RoleGate allow="ops_admin"><PreviewProbe /></RoleGate>);
    expect(await screen.findByText("ordinary")).toBeVisible();
    await act(async () => { old.resolve({ ...projection("supplier"), user }); });
    expect(screen.getByText("ordinary")).toBeVisible();
  });
});
