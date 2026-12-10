import { describe, expect, it } from "vitest";
import { parseEmbedHtml } from "@/lib/instagram/metadata";

describe("parseEmbedHtml", () => {
  it("reads handle and caption from captioned embed HTML", () => {
    const html = `<blockquote class="instagram-media"><div><a href="https://www.instagram.com/reel/ABC12345/"></a>
      <p style="margin:8px 0">when the group chat goes quiet &amp; you&#39;re the reason</p>
      <p><a href="https://www.instagram.com/reel/ABC12345/">A post shared by Some Creator (@some.creator_1)</a></p></div></blockquote>`;
    expect(parseEmbedHtml(html)).toEqual({ creatorHandle: "some.creator_1", captionSnippet: "when the group chat goes quiet & you're the reason" });
  });
  it("returns nulls when there's nothing to read", () => {
    expect(parseEmbedHtml(`<blockquote><p><a>A post shared by X (@x)</a></p></blockquote>`)).toEqual({ creatorHandle: "x", captionSnippet: null });
  });
});
