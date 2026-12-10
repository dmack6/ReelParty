import type { Metadata } from "next";
import { Live } from "@/components/watch/live";

export const metadata: Metadata = { title: "Live" };

export default async function LivePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <Live slug={slug} />;
}
