"use client";

import { Suspense } from "react";

import { RiderReviewsList } from "@/components/rider-reviews/RiderReviewsList";

export default function OpsRiderReviewsPage() {
  return (
    <Suspense>
      <RiderReviewsList tree="ops" />
    </Suspense>
  );
}
