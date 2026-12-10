// Plain-text sanitizing. We never store or render HTML; React escapes on output.
// This strips what React can't help with: control characters, bidi overrides
// (used to visually spoof names), zero-width junk, and runaway whitespace.

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const BIDI_AND_INVISIBLE = /[؜​‎‏‪-‮⁠-⁤⁦-⁩﻿]/g;

/** Clean free text and cut to `max` user-perceived characters. Empty → null. */
export function cleanText(input: unknown, max: number, opts: { multiline?: boolean } = {}): string | null {
  if (typeof input !== "string") return null;
  let s = input.normalize("NFC").replace(CONTROL, (c) => (opts.multiline && c === "\n" ? c : " ")).replace(BIDI_AND_INVISIBLE, "");
  s = opts.multiline ? s.replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n") : s.replace(/\s+/g, " ");
  s = s.trim();
  if (!s) return null;
  const graphemes = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(s)].map((g) => g.segment);
  return graphemes.length > max ? graphemes.slice(0, max).join("").trimEnd() : s;
}

/** Exactly one emoji (one grapheme containing a pictograph), e.g. 🦊 or 👩🏽‍🚀. */
export function isSingleEmoji(input: unknown): input is string {
  if (typeof input !== "string" || input.length > 16) return false;
  const g = [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(input)];
  return g.length === 1 && /\p{Extended_Pictographic}/u.test(input);
}

export const isHexColor = (s: unknown): s is string => typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s);

export const isPin = (s: unknown): s is string => typeof s === "string" && /^\d{4}$/.test(s);

export function isTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
