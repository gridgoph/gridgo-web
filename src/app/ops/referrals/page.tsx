"use client";

import { Suspense } from "react";

import { ReferralsDesk } from "@/components/referrals/ReferralsDesk";
import { SkeletonCards } from "@/components/ui/loading";

export default function OpsReferralsPage() {
  return (
    <Suspense
      fallback={
        <SkeletonCards
          count={3}
          lines={2}
          label="Loading referrals"
          className="gap-3"
        />
      }
    >
      <ReferralsDesk tree="ops" />
    </Suspense>
  );
}
