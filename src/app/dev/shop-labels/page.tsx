import { notFound } from "next/navigation";

import { ShopLabelsSheet } from "./ShopLabelsSheet";

export const dynamic = "force-dynamic";

export default function ShopLabelsPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  return <ShopLabelsSheet />;
}
