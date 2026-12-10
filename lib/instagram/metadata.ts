import "server-only";
import type { HealthStatus, MetaStatus } from "@/lib/db/types";

// Meta's oEmbed endpoint works without a token since June 2026. Since Nov 2025 it
// no longer returns thumbnail_url or author_name, so we read what we can out of the
// embed HTML (creator handle, a caption snippet) and treat the call mainly as a
// "does this post still exist and is it public?" health check.
const OEMBED = "https://graph.facebook.com/v25.0/instagram_oembed";

export interface MetaResult {
  metaStatus: MetaStatus;
  health: HealthStatus | null; // null = couldn't tell (rate limited, network)
  creatorHandle: string | null;
  captionSnippet: string | null;
}

const decode = (s: string) =>
  s
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

export function parseEmbedHtml(html: string): { creatorHandle: string | null; captionSnippet: string | null } {
  const handle = /\(@([A-Za-z0-9._]{1,30})\)/.exec(html)?.[1] ?? null;
  // Captioned embeds put the caption in the first <p> inside the blockquote.
  let caption: string | null = null;
  const p = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(html);
  if (p?.[1]) {
    const text = decode(p[1]);
    if (text && !/^A post shared by/i.test(text)) caption = text.slice(0, 200);
  }
  return { creatorHandle: handle, captionSnippet: caption };
}

export async function fetchMetadata(canonicalUrl: string, timeoutMs = 5000): Promise<MetaResult> {
  const url = `${OEMBED}?url=${encodeURIComponent(canonicalUrl)}&omitscript=true`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { html?: string };
      const parsed = json.html ? parseEmbedHtml(json.html) : { creatorHandle: null, captionSnippet: null };
      const complete = parsed.creatorHandle && parsed.captionSnippet;
      return { metaStatus: complete ? "ok" : "partial", health: "ok", ...parsed };
    }
    // 400/404: Meta can't see it. Deleted, private, or embedding turned off.
    if (res.status === 400 || res.status === 404) {
      return { metaStatus: "unavailable", health: "broken", creatorHandle: null, captionSnippet: null };
    }
    return { metaStatus: "unavailable", health: null, creatorHandle: null, captionSnippet: null };
  } catch {
    return { metaStatus: "unavailable", health: null, creatorHandle: null, captionSnippet: null };
  }
}
