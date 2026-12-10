import type { Metadata } from "next";
import { Tv } from "@/components/watch/tv";

export const metadata: Metadata = { title: "Watch night" };

export default async function WatchPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <Tv slug={slug} />;
}
