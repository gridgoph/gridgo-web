"use client";

import Link from "next/link";
import { Suspense } from "react";

import { ListingReviewsDesk } from "@/components/listing-reviews/ListingReviewsDesk";
import { Skeleton } from "@/components/ui/skeleton";
import { useTestOperations } from "@/lib/auth/test-operations";

export default function OpsListingReviewsPage() {
  const testOperations = useTestOperations();
  return (
    <Suspense fallback={<Skeleton className="h-40 w-full" />}>
      {!testOperations && (
        <Link
          className="text-body underline"
          href="/ops/settings#shops-waiting-for-approval"
        >
          Shops waiting for approval
        </Link>
      )}
      <ListingReviewsDesk tree="ops" />
    </Suspense>
  );
}
