import type { Metadata } from "next";
import { Admin } from "@/components/admin/admin";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <Admin slug={slug} />;
}
