// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDesignPreview } from "@/lib/auth/design-preview";
import { RoleGate } from "@/components/shell/RoleGate";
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
    ["super_admin", "/ops/shop-codes"],
    ["ops_admin", "/ops/shop-codes/signs.pdf"],
  ] as const)("clears %s signs immediately on a hidden route and rechecks the role", async (role, path) => {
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

  it("revokes preview on a failed foreground check but keeps ordinary work open", async () => {
    getPortalRoleProjectionMock.mockResolvedValueOnce({ ...projection("super_admin"), user })
      .mockRejectedValueOnce(new Error("Offline"));
    render(<RoleGate allow="super_admin"><PreviewProbe /></RoleGate>);
    expect(await screen.findByText("super_admin")).toBeVisible();
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(await screen.findByText("ordinary")).toBeVisible();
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
