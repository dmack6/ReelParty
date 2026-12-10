import type { Metadata } from "next";
import { Suspense } from "react";
import { PartyApp } from "@/components/party/party-app";
import { db } from "@/lib/db/server";

export const dynamic = "force-dynamic";

/**
 * Link previews in the group chat show the party name and how full the vault is.
 * Never anything about the Reels themselves.
 */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const base: Metadata = { manifest: `/p/${slug}/manifest.webmanifest` };
  try {
    const { data: party } = await db()
      .from("parties")
      .select("id, name, cover_emoji")
      .eq("slug", slug)
      .is("deleted_at", null)
      .maybeSingle<{ id: string; name: string; cover_emoji: string }>();
    if (!party) return { ...base, title: "Party not found" };
    const { data: season } = await db()
      .from("seasons")
      .select("id")
      .eq("party_id", party.id)
      .neq("status", "archived")
      .maybeSingle<{ id: string }>();
    const { count } = season
      ? await db().from("reels").select("id", { count: "exact", head: true }).eq("season_id", season.id)
      : { count: 0 };
    const title = `${party.cover_emoji} ${party.name}`;
    const description = count ? `${count} Reels locked in the vault. Drop yours.` : "The vault's empty. Go first.";
    return {
      ...base,
      title,
      description,
      openGraph: { title, description, type: "website" },
      appleWebApp: { capable: true, title: party.name.slice(0, 20), statusBarStyle: "black-translucent" },
    };
  } catch {
    return { ...base, title: "ReelParty" };
  }
}

export default async function PartyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <Suspense fallback={<Loading />}>
      <PartyApp slug={slug} />
    </Suspense>
  );
}

function Loading() {
  return (
    <main className="mx-auto max-w-xl px-6 pt-16">
      <div className="h-14 w-2/3 rounded-sm bg-surface" />
      <div className="mt-4 h-4 w-1/3 rounded-sm bg-surface" />
    </main>
  );
}
