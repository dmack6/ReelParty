#!/usr/bin/env node
// scripts/slop-check.mjs — fails CI if a banned pattern sneaks into app/ or components/.
// Run: node scripts/slop-check.mjs   (wired as "lint:slop" in package.json)
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";

const ROOTS = ["app", "components"];
const EXT = new Set([".ts", ".tsx", ".css", ".mdx"]);

const BANS = [
  [/bg-clip-text|background-clip:\s*text/, "gradient text"],
  [/\bbg-gradient-to-|linear-gradient|radial-gradient|conic-gradient/, "gradients"],
  [/backdrop-blur|backdrop-filter/, "glassmorphism"],
  [/hover:scale-|group-hover:scale-/, "bouncy hover scale"],
  [/\bblur-(2xl|3xl)\b|shadow-\[0_0_/, "glow / blur blobs"],
  [/\b(indigo|violet|purple|fuchsia|cyan|slate)-\d{2,3}\b/, "off-palette Tailwind color"],
  [/#0F172A/i, "navy slate background"],
  [/[✨🚀]/u, "banned emoji in chrome"],
  [/\b(unleash|elevate|seamless(ly)?|curate[ds]?|effortless(ly)?|supercharge[ds]?)\b/i, "SaaS copy"],
  [/type:\s*["']spring["']/, "spring animation (use tween 120–180ms)"],
];

function* walk(dir) {
  let entries = [];
  try { entries = readdirSync(dir); } catch { return; }
  for (const name of entries) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (EXT.has(extname(p))) yield p;
  }
}

let failures = 0;
for (const root of ROOTS) {
  for (const file of walk(root)) {
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (line.includes("slop-ok")) return; // explicit, reviewable escape hatch
      for (const [re, why] of BANS) {
        if (re.test(line)) {
          failures++;
          console.error(`${file}:${i + 1}  ${why}\n    ${line.trim()}`);
        }
      }
    });
  }
}
if (failures) { console.error(`\n${failures} slop violation(s).`); process.exit(1); }
console.log("No slop found.");
