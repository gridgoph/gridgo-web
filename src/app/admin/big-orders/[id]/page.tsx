import { BigOrderReview } from "@/components/order-controls/BigOrderReview";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <BigOrderReview tree="admin" id={(await params).id} />;
}
