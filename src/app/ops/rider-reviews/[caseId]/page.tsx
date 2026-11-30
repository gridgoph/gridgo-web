"use client";

import { useParams } from "next/navigation";

import { RiderReview } from "@/components/rider-reviews/RiderReview";

export default function OpsRiderReviewPage() {
  const params = useParams<{ caseId: string }>();
  return <RiderReview tree="ops" caseId={params.caseId} />;
}
