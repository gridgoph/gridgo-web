"use client";

import { useEffect, useState } from "react";
import {
  PortalAccessDenied,
  PortalAccessUnavailable,
} from "@/components/auth/PortalAccessState";
import { Button } from "@/components/ui/button";
import { LoadingBlock } from "@/components/ui/LoadingBlock";
import { isApiError } from "@/lib/api/client";
import { hasBoothAccess } from "@/lib/api/member-cards";
import { useAuth } from "@/lib/auth/AuthProvider";
import { MemberScanner } from "./MemberScanner";

export default function CounterPage() {
  const auth = useAuth();
  if (auth.status === "unavailable")
    return <PortalAccessUnavailable onRetry={auth.refresh} onSignOut={auth.signOut} />;
  if (auth.loading) return <LoadingBlock label="Checking booth access…" />;
  if (auth.status !== "mapped")
    return (
      <PortalAccessDenied
        body="Sign in with your GRIDGO booth account."
        onSignOut={auth.signOut}
      />
    );
  return <Booth key={auth.user?.id} signOut={auth.signOut} />;
}

function Booth({ signOut }: { signOut: () => void }) {
  const [access, setAccess] = useState<"checking" | "allowed" | "denied" | "error">(
    "checking",
  );
  useEffect(() => {
    if (access !== "checking") return;
    let current = true;
    void hasBoothAccess().then(
      (ok) => {
        if (current) setAccess(ok ? "allowed" : "denied");
      },
      (err) => {
        if (current)
          setAccess(
            isApiError(err) && [403, 404].includes(err.status) ? "denied" : "error",
          );
      },
    );
    return () => {
      current = false;
    };
  }, [access]);
  if (access === "checking") return <LoadingBlock label="Checking booth access…" />;
  if (access === "error")
    return (
      <PortalAccessUnavailable
        onRetry={() => setAccess("checking")}
        onSignOut={signOut}
      />
    );
  if (access === "denied")
    return (
      <PortalAccessDenied
        body="An active booth staff profile is required to check member cards."
        onSignOut={signOut}
      />
    );
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-5"
    >
      <header className="flex items-center justify-between">
        <b>GRIDGO</b>
        <Button onClick={signOut}>Sign out</Button>
      </header>
      <h1 className="text-h2">Check a member card</h1>
      <MemberScanner onDenied={() => setAccess("denied")} />
    </main>
  );
}
