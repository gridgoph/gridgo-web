"use client";

import { Suspense } from "react";

import { RiderReviewsList } from "@/components/rider-reviews/RiderReviewsList";

export default function AdminRiderReviewsPage() {
  return (
    <Suspense>
      <RiderReviewsList tree="admin" />
    </Suspense>
  );
}
