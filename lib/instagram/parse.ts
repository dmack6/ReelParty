// Pure parsing: no network. Safe to import on the client for instant validation.

export type IgKind = "reel" | "post" | "tv";

export type IgParse =
  | { ok: true; type: "media"; kind: IgKind; shortcode: string; canonicalUrl: string }
  | { ok: true; type: "share"; kind: IgKind; shareId: string; url: string }
  | { ok: false; reason: "no_link" | "not_instagram" | "story" | "profile" | "unsupported" };

const CODE = /^[A-Za-z0-9_-]{5,64}$/;
const IG_HOST = /^(?:www\.|m\.)?(?:instagram\.com|instagr\.am)$/i;

// Finds the first Instagram-looking link inside messy pasted text,
// e.g. "Check this out! https://www.instagram.com/reel/C9x.../?igsh=abc  lol"
const FIND = /(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/[^\s<>"'`]+/i;

export function extractInstagramUrl(text: string): string | null {
  const m = FIND.exec(text);
  if (!m) return null;
  // Trailing punctuation from the surrounding sentence isn't part of the link.
  return m[0].replace(/[)\].,!?;:'"»”’]+$/u, "");
}

export function canonicalUrl(kind: IgKind, shortcode: string): string {
  return `https://www.instagram.com/${kind === "reel" ? "reel" : "p"}/${shortcode}/`;
}

/** Parse one URL (or messy text containing one) into a canonical reference. */
export function parseInstagram(input: string): IgParse {
  const found = extractInstagramUrl(input.trim());
  if (!found) {
    return /https?:\/\/\S+/i.test(input) ? { ok: false, reason: "not_instagram" } : { ok: false, reason: "no_link" };
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(found) ? found : `https://${found}`);
  } catch {
    return { ok: false, reason: "no_link" };
  }
  if (!IG_HOST.test(url.hostname)) return { ok: false, reason: "not_instagram" };

  const seg = url.pathname.split("/").filter(Boolean);
  const kindOf = (s: string | undefined): IgKind | null =>
    s === "reel" || s === "reels" ? "reel" : s === "p" ? "post" : s === "tv" ? "tv" : null;

  const media = (kind: IgKind, code: string | undefined): IgParse =>
    code && CODE.test(code) && code !== "audio"
      ? { ok: true, type: "media", kind, shortcode: code, canonicalUrl: canonicalUrl(kind, code) }
      : { ok: false, reason: "unsupported" };

  const first = seg[0]?.toLowerCase();

  // /share/reel/{id}, /share/p/{id}, /share/{id}
  if (first === "share") {
    const k = kindOf(seg[1]?.toLowerCase());
    const id = k ? seg[2] : seg[1];
    if (id && CODE.test(id)) {
      return { ok: true, type: "share", kind: k ?? "reel", shareId: id, url: `https://www.instagram.com/${seg.join("/")}/` };
    }
    return { ok: false, reason: "unsupported" };
  }

  if (first === "stories") return { ok: false, reason: "story" };

  // /reel/{code}, /reels/{code}, /p/{code}, /tv/{code}
  const k0 = kindOf(first);
  if (k0) return media(k0, seg[1]);

  // /{username}/reel/{code}, /{username}/p/{code}
  const k1 = kindOf(seg[1]?.toLowerCase());
  if (seg.length >= 3 && k1) return media(k1, seg[2]);

  if (seg.length === 1) return { ok: false, reason: "profile" };
  return { ok: false, reason: "unsupported" };
}

export const PARSE_MESSAGES: Record<Extract<IgParse, { ok: false }>["reason"], string> = {
  no_link: "No link in there. Copy it from Instagram and try again.",
  not_instagram: "That's not an Instagram link.",
  story: "Stories vanish in 24 hours. Send a Reel instead.",
  profile: "That's a whole profile. Pick one Reel.",
  unsupported: "Instagram link, but not one we can play. Try the Reel's own link.",
};
