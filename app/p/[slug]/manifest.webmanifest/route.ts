import type { NextRequest } from "next/server";
import { handler, type SlugCtx } from "@/lib/http";
import { loadParty } from "@/lib/party";
import { buildManifest, manifestResponse } from "@/lib/manifest";

/** Per-party manifest: the home-screen icon opens this party, labelled with its name. */
export const GET = handler(async (_req: NextRequest, ctx: SlugCtx) => {
  const { slug } = await ctx.params;
  const { party } = await loadParty(slug);
  return manifestResponse(
    buildManifest({
      id: `/p/${party.slug}`,
      name: `${party.name} · ReelParty`,
      shortName: party.name.length <= 12 ? party.name : "ReelParty",
      startUrl: `/p/${party.slug}`,
    }),
  );
});
