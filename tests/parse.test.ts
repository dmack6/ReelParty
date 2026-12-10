import { describe, expect, it } from "vitest";
import { extractInstagramUrl, parseInstagram } from "@/lib/instagram/parse";

const media = (input: string) => {
  const p = parseInstagram(input);
  if (!p.ok || p.type !== "media") throw new Error(`expected media, got ${JSON.stringify(p)}`);
  return p;
};

describe("extractInstagramUrl", () => {
  it("pulls the link out of a dirty clipboard", () => {
    expect(extractInstagramUrl("lmaooo look https://www.instagram.com/reel/C9xYz12AbC/?igsh=MWQ1ZGUxMzBkMA== 😭")).toBe(
      "https://www.instagram.com/reel/C9xYz12AbC/?igsh=MWQ1ZGUxMzBkMA==",
    );
  });
  it("drops trailing sentence punctuation", () => {
    expect(extractInstagramUrl("(instagram.com/p/ABCDE12345).")).toBe("instagram.com/p/ABCDE12345");
  });
  it("returns null with no link", () => {
    expect(extractInstagramUrl("no link here")).toBeNull();
  });
});

describe("parseInstagram", () => {
  it.each([
    ["https://www.instagram.com/reel/C9xYz12AbC/?igsh=abc&utm_source=ig_web_copy_link", "reel", "C9xYz12AbC"],
    ["https://instagram.com/reels/C9xYz12AbC", "reel", "C9xYz12AbC"],
    ["https://m.instagram.com/p/C9xYz12AbC/", "post", "C9xYz12AbC"],
    ["instagram.com/tv/B1a2b3c4d5", "tv", "B1a2b3c4d5"],
    ["https://instagr.am/p/C9xYz12AbC", "post", "C9xYz12AbC"],
    ["https://www.instagram.com/someguy/reel/C9xYz12AbC/", "reel", "C9xYz12AbC"],
    ["https://www.instagram.com/reel/DA-b_c12345/", "reel", "DA-b_c12345"],
  ])("%s", (url, kind, code) => {
    const p = media(url);
    expect(p.kind).toBe(kind);
    expect(p.shortcode).toBe(code);
    expect(p.canonicalUrl).toMatch(/^https:\/\/www\.instagram\.com\/(reel|p)\/[^/?#]+\/$/);
    expect(p.canonicalUrl).not.toContain("?");
  });

  it("canonicalizes /p/ and /reel/ to the same shortcode (dedupe key)", () => {
    expect(media("instagram.com/p/C9xYz12AbC").shortcode).toBe(media("instagram.com/reel/C9xYz12AbC").shortcode);
  });

  it("recognizes share links for server-side resolution", () => {
    const p = parseInstagram("https://www.instagram.com/share/reel/BAJkL9mNpQ/");
    expect(p).toMatchObject({ ok: true, type: "share", kind: "reel", shareId: "BAJkL9mNpQ" });
    expect(parseInstagram("https://www.instagram.com/share/_Ab12CdE3")).toMatchObject({ ok: true, type: "share", shareId: "_Ab12CdE3" });
  });

  it.each([
    ["just text", "no_link"],
    ["https://www.tiktok.com/@x/video/123", "not_instagram"],
    ["https://instagram.com.evil.example/reel/C9xYz12AbC", "not_instagram"],
    ["https://www.instagram.com/stories/someone/123456789/", "story"],
    ["https://www.instagram.com/someone/", "profile"],
    ["https://www.instagram.com/reels/audio/12345678/", "unsupported"],
    ["https://www.instagram.com/reel/", "unsupported"],
  ])("rejects %s as %s", (input, reason) => {
    expect(parseInstagram(input)).toEqual({ ok: false, reason });
  });
});
