import { randomInt } from "node:crypto";

const ALPHA = "abcdefghijkmnpqrstuvwxyz23456789"; // no l/o/0/1

/** "Cabin Trip '26!" → "cabin-trip-26-k9x2mq7h". 8 random chars ≈ 1.1e12 combinations. */
export function makeSlug(name: string): string {
  const base =
    name
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24)
      .replace(/-+$/g, "") || "party";
  let tail = "";
  for (let i = 0; i < 8; i++) tail += ALPHA[randomInt(ALPHA.length)];
  return `${base}-${tail}`;
}
