import "server-only";
import { parseInstagram, type IgKind } from "@/lib/instagram/parse";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const SAFE_HOST = /^(?:www\.|m\.)?(?:instagram\.com|instagr\.am)$/i;
const MAX_HOPS = 5;

export type ResolveResult = { kind: IgKind; shortcode: string; canonicalUrl: string } | null;

/** Pull a media link out of a login redirect like /accounts/login/?next=/reel/ABC123/ */
function fromLoginRedirect(u: URL): ResolveResult {
  const next = u.searchParams.get("next");
  if (!next) return null;
  const p = parseInstagram(`https://www.instagram.com${next.startsWith("/") ? next : `/${next}`}`);
  return p.ok && p.type === "media" ? { kind: p.kind, shortcode: p.shortcode, canonicalUrl: p.canonicalUrl } : null;
}

/**
 * Turn a /share/... link into a canonical shortcode by following redirects by hand.
 * Only ever talks to Instagram hosts (no SSRF). Returns null instead of throwing:
 * the caller saves the share link anyway and the daily cron retries.
 */
export async function resolveShareLink(shareUrl: string, timeoutMs = 4000): Promise<ResolveResult> {
  let current = new URL(shareUrl);
  const deadline = AbortSignal.timeout(timeoutMs);
  try {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      if (!SAFE_HOST.test(current.hostname) || current.protocol !== "https:") return null;
      const res = await fetch(current, {
        redirect: "manual",
        signal: deadline,
        headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml", "accept-language": "en-US,en;q=0.9" },
        cache: "no-store",
      });
      const loc = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && loc) {
        await res.body?.cancel();
        const next = new URL(loc, current);
        const parsed = parseInstagram(next.href);
        if (parsed.ok && parsed.type === "media") {
          return { kind: parsed.kind, shortcode: parsed.shortcode, canonicalUrl: parsed.canonicalUrl };
        }
        const viaLogin = fromLoginRedirect(next);
        if (viaLogin) return viaLogin;
        current = next;
        continue;
      }
      if (res.ok) {
        // Some responses render the page directly; the canonical URL is in the head.
        const html = (await res.text()).slice(0, 200_000);
        const m =
          /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i.exec(html) ??
          /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i.exec(html);
        if (m?.[1]) {
          const parsed = parseInstagram(m[1]);
          if (parsed.ok && parsed.type === "media") {
            return { kind: parsed.kind, shortcode: parsed.shortcode, canonicalUrl: parsed.canonicalUrl };
          }
        }
        return null;
      }
      await res.body?.cancel();
      return null;
    }
  } catch {
    return null; // timeout, network, blocked: never block the submission
  }
  return null;
}
