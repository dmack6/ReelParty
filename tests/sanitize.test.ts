import { describe, expect, it } from "vitest";
import { cleanText, isSingleEmoji, isTimeZone } from "@/lib/sanitize";
import { makeSlug } from "@/lib/slug";

describe("cleanText", () => {
  it("strips control and bidi-override characters", () => {
    expect(cleanText("Al‮ex\u0000 ", 24)).toBe("Alex");
  });
  it("collapses whitespace and trims", () => {
    expect(cleanText("  wait   for\n the end  ", 140)).toBe("wait for the end");
  });
  it("cuts by user-perceived characters, not code units", () => {
    expect(cleanText("👩🏽‍🚀👩🏽‍🚀👩🏽‍🚀", 2)).toBe("👩🏽‍🚀👩🏽‍🚀");
  });
  it("turns empty input into null", () => {
    expect(cleanText("   ", 10)).toBeNull();
    expect(cleanText(42, 10)).toBeNull();
  });
  it("keeps HTML as inert text (React escapes on render)", () => {
    expect(cleanText("<img src=x onerror=alert(1)>", 140)).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("validators", () => {
  it("accepts exactly one emoji", () => {
    expect(isSingleEmoji("🦊")).toBe(true);
    expect(isSingleEmoji("👩🏽‍🚀")).toBe(true);
    expect(isSingleEmoji("🦊🦊")).toBe(false);
    expect(isSingleEmoji("a")).toBe(false);
  });
  it("checks IANA time zones", () => {
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Mars/Base")).toBe(false);
  });
});

describe("makeSlug", () => {
  const DB_RULE = /^[a-z0-9]+(-[a-z0-9]+)*-[a-z0-9]{6,}$/;
  it.each(["Cabin Trip '26!", "🎬🎬", "Ça va Été", "x".repeat(80), "--weird--name--"])("%s satisfies the DB check", (n) => {
    expect(makeSlug(n)).toMatch(DB_RULE);
  });
  it("is random", () => {
    expect(makeSlug("a")).not.toBe(makeSlug("a"));
  });
});
