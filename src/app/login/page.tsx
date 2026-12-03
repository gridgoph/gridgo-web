import Image from "next/image";
import Link from "next/link";

import { LoginAuthPanel } from "@/app/login/LoginAuthPanel";
import { Logo } from "@/components/ui/Logo";

/** Privileged dashboard entry: sign-in only, with no public sign-up transfer. */
export default function LoginPage() {
  return (
    <div className="min-h-dvh bg-canvas px-4 py-4 md:px-8 md:py-8">
      <main
        id="main-content"
        className="mx-auto grid min-h-[calc(100dvh-2rem)] w-full max-w-6xl overflow-hidden rounded-[var(--radius-xl)] border border-outline-subtle bg-surface shadow-sheet md:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1.08fr)_minmax(24rem,0.92fr)]"
      >
        {/* On a phone the form comes first and the picture after it, so Continue
            is on the first screen; the Logo moves with it, still shown once. */}
        <section className="order-2 flex min-w-0 flex-col bg-surface-variant p-6 md:p-8 lg:order-1 lg:p-12">
          <div className="hidden lg:block" data-testid="orientation-logo">
            <Logo />
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center py-6">
            <Image
              src="/illustrations/gridgo-portal-dashboard.png"
              width={1200}
              height={1200}
              priority
              alt="A partner working at a laptop beside their GRIDGO dashboard"
              className="h-auto max-h-[15rem] w-full max-w-[34rem] object-contain md:max-h-[22rem] lg:max-h-[26rem]"
            />
          </div>
          <div className="max-w-xl">
            <h1 className="text-h2 m-0 text-text-primary">Partner portal</h1>
            <p className="text-body-lg m-0 mt-3 text-text-secondary">
              Where print shops and the GRIDGO team run every order.
            </p>
          </div>
        </section>

        <section className="order-1 flex min-w-0 items-center justify-center p-6 md:p-10 lg:order-2 lg:p-12">
          <div className="flex w-full max-w-md flex-col gap-4">
            <div className="lg:hidden" data-testid="phone-logo">
              <Logo />
            </div>
            <div className="flex flex-col gap-2">
              <h2 className="text-h2 m-0 text-text-primary">Welcome back.</h2>
              <p className="text-body m-0 text-text-secondary">
                Sign in with the account GRIDGO gave access to. New privileged accounts
                cannot be created here.
              </p>
            </div>
            <LoginAuthPanel />
            <p className="text-body m-0 text-text-secondary" data-testid="shop-signup-link">
              Own or run a print shop?{" "}
              <Link href="/signup" className="text-text-primary underline underline-offset-4">
                Set up your shop
              </Link>
            </p>
          </div>
        </section>
      </main>
    </div>
  );
}
