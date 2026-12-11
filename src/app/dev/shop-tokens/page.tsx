import { notFound } from "next/navigation";

import { ShopTokenSheet } from "./ShopTokenSheet";

export const dynamic = "force-dynamic";

export default function ShopTokensPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  return <ShopTokenSheet />;
}
