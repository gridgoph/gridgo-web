"use client";

import SupplierJobsPage from "@/app/supplier/jobs/page";

/**
 * `/supplier/board` shows the existing jobs list until the Pisara board PR
 * lands so the new Board rail link never 404s.
 */
export default function SupplierBoardPage() {
  return <SupplierJobsPage />;
}
