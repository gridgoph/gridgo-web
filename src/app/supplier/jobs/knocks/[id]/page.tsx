import { KnockPanel } from "@/app/supplier/_components/knocks/KnockPanel";

export default async function KnockPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <KnockPanel key={id} id={id} />;
}
