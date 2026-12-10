import type { Metadata } from "next";
import { Recap } from "@/components/recap/recap";

export const metadata: Metadata = { title: "Reel Wrapped" };

export default async function RecapPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <Recap slug={slug} />;
}
