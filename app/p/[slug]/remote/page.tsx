import type { Metadata } from "next";
import { Remote } from "@/components/watch/remote";

export const metadata: Metadata = { title: "Remote" };

export default async function RemotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <Remote slug={slug} />;
}
