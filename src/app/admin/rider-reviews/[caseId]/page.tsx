"use client";

import { useParams } from "next/navigation";

import { RiderReview } from "@/components/rider-reviews/RiderReview";

export default function AdminRiderReviewPage() {
  const params = useParams<{ caseId: string }>();
  return <RiderReview tree="admin" caseId={params.caseId} />;
}
