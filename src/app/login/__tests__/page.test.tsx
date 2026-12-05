// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import LoginPage from "@/app/login/page";

const { signInPropsMock, clerkSignedIn } = vi.hoisted(() => ({
  signInPropsMock: vi.fn(),
  clerkSignedIn: { current: false },
}));

vi.stubGlobal("React", React);

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: clerkSignedIn.current,
  }),
  // Draws the footer Clerk draws while its instance allows public sign-up, and
  // applies `appearance.elements` to it the way Clerk does, so the test reads
  // what a person would see rather than only the props.
  SignIn: (props: {
    appearance?: { elements?: Record<string, React.CSSProperties | undefined> };
  }) => {
    signInPropsMock(props);
    const elements = props.appearance?.elements ?? {};
    return (
      <div data-testid="clerk-sign-in">
        Clerk sign in
        <div className="cl-footer">
          <div
            className="cl-footerAction cl-footerAction__signIn"
            style={{ ...elements.footerAction, ...elements.footerAction__signIn }}
          >
            <span>Don&apos;t have an account?</span>
            <a href="https://accounts.example/sign-up">Sign up</a>
          </div>
        </div>
      </div>
    );
  },
  SignOutButton: ({
    children,
    redirectUrl,
  }: {
    children: React.ReactNode;
    redirectUrl?: string;
  }) => (
    <div data-testid="clerk-sign-out" data-redirect-url={redirectUrl ?? ""}>
      {children}
    </div>
  ),
}));

afterEach(() => {
  cleanup();
  clerkSignedIn.current = false;
  vi.clearAllMocks();
});

describe("LoginPage", () => {
  it("renders the branded portal orientation and Clerk sign-in", () => {
    render(<LoginPage />);

    expect(
      screen.getByRole("heading", { name: "Partner portal" }),
    ).toBeVisible();
    expect(screen.getByRole("heading", { name: "Welcome back." })).toBeVisible();
    expect(screen.getByTestId("clerk-sign-in")).toBeVisible();
    expect(
      screen.getByRole("img", { name: /working at a laptop beside their GRIDGO dashboard/i }),
    ).toBeVisible();
  });

  it("is sign-in only and prevents Clerk from transferring to public signup", () => {
    render(<LoginPage />);

    expect(signInPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        routing: "hash",
        fallbackRedirectUrl: "/",
        transferable: false,
        withSignUp: false,
      }),
    );
    expect(
      screen.getByText(/New privileged accounts cannot be created here/i),
    ).toBeVisible();
    expect(screen.queryByRole("link", { name: /sign up/i })).not.toBeInTheDocument();
    // The one public sign-up is a print shop's own page, never Clerk's.
    expect(screen.getByRole("link", { name: "Set up your shop" })).toHaveAttribute("href", "/signup");
    expect(screen.queryByText(/Don.t have an account/i)).not.toBeVisible();
    expect(screen.queryByRole("button", { name: /sign up/i })).not.toBeInTheDocument();
  });

  it("greets once and names the sign-in provider (D-01)", () => {
    render(<LoginPage />);

    // The page's own "Welcome back." is the only greeting: Clerk's header is hidden.
    expect(screen.getAllByText(/welcome back/i)).toHaveLength(1);
    expect(signInPropsMock).toHaveBeenCalledWith(
      expect.objectContaining({
        appearance: expect.objectContaining({
          // Only on the opening step: later steps keep the chosen email, its
          // edit control and the code instructions, which live in the header.
          elements: expect.objectContaining({
            header: { ".cl-signIn-start &": { display: "none" } },
          }),
          // "Continue with Google" with its logo, not a bare word.
          options: expect.objectContaining({ socialButtonsVariant: "blockButton" }),
        }),
      }),
    );
    expect(screen.queryByText(/authorized accounts only/i)).not.toBeInTheDocument();
  });

  it("puts the form first on a phone and shows the logo once per layout", () => {
    render(<LoginPage />);

    const form = screen.getByRole("heading", { name: "Welcome back." }).closest("section")!;
    const orientation = screen.getByRole("heading", { name: "Partner portal" }).closest("section")!;
    expect(form).toHaveClass("order-1", "lg:order-2");
    expect(orientation).toHaveClass("order-2", "lg:order-1");
    expect(screen.getByTestId("phone-logo")).toHaveClass("lg:hidden");
    expect(screen.getByTestId("orientation-logo")).toHaveClass("hidden", "lg:block");
  });

  it("lets an already-signed-in operator continue or switch accounts", () => {
    clerkSignedIn.current = true;
    render(<LoginPage />);

    expect(screen.queryByTestId("clerk-sign-in")).not.toBeInTheDocument();
    expect(signInPropsMock).not.toHaveBeenCalled();
    expect(screen.getByText(/already signed in/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue to portal" })).toBeVisible();
    expect(screen.getByTestId("clerk-sign-out")).toHaveAttribute(
      "data-redirect-url",
      "/login",
    );
    expect(screen.getByRole("button", { name: "Log out" })).toBeVisible();
  });
});
