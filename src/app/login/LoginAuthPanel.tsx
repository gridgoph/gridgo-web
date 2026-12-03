"use client";

import { SignIn, SignOutButton, useAuth } from "@clerk/nextjs";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

/**
 * `withSignUp={false}` does not stop Clerk drawing its "Don't have an account?
 * Sign up" footer while the instance allows public sign-up, so the staff login
 * hides that one footer action (`footerAction__signIn`). Other footer actions,
 * such as "Use another method", stay.
 */
/** The class Clerk puts on the sign-in card's first step (`cl-<flow>-<part>`). */
export const START_STEP_CLASS = "cl-signIn-start";

export const SIGN_IN_APPEARANCE = {
  elements: {
    footerAction__signIn: { display: "none" },
    // The page already says "Welcome back." above the card; Clerk's own
    // "Sign in to GRIDGO / Welcome back! Please sign in to continue" said it twice.
    // Hidden on the opening step only (Clerk marks its card `cl-signIn-start`):
    // later steps keep their header, which holds the chosen email with its edit
    // control and the instructions for a code.
    header: { [`.${START_STEP_CLASS} &`]: { display: "none" } },
  },
  options: {
    // "Continue with Google", with the provider's logo, not a bare word.
    socialButtonsVariant: "blockButton",
  },
} as const;

/**
 * Clerk session controls must stay on the client. Rendering SignedIn/SignedOut
 * from the login Server Component calls server auth() and 500s /login in the
 * unsigned smoke container.
 */
export function LoginAuthPanel() {
  const { isLoaded, isSignedIn } = useAuth();
  // `?left=shop`: a shop's Owner or Operations removed this login, and the
  // portal ended its session (RoleGate). One line says why they are here.
  const [leftShop, setLeftShop] = useState(false);
  useEffect(() => {
    setLeftShop(new URLSearchParams(window.location.search).get("left") === "shop");
  }, []);

  if (!isLoaded) return null;

  if (isSignedIn) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-body m-0 text-text-secondary">
          You are already signed in. Continue to the portal, or log out to use a
          different Google account.
        </p>
        <Button
          variant="primary"
          fullWidth
          nativeButton={false}
          onClick={() => {
            window.location.assign("/");
          }}
        >
          Continue to portal
        </Button>
        <SignOutButton redirectUrl="/login">
          <Button variant="outline" fullWidth>
            Log out
          </Button>
        </SignOutButton>
      </div>
    );
  }

  return (
    <>
      {leftShop ? (
        <p className="text-body m-0 text-text-secondary" role="status" data-testid="left-shop">
          Your access to the shop was removed.
        </p>
      ) : null}
      <SignIn
      routing="hash"
      fallbackRedirectUrl="/"
      transferable={false}
      withSignUp={false}
      appearance={SIGN_IN_APPEARANCE}
      />
    </>
  );
}
