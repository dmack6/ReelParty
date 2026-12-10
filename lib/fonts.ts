// lib/fonts.ts — applied on <html className={fontVars}>
// Self-hosted from npm (@fontsource) through next/font/local: same fonts as Google Fonts,
// but builds never depend on reaching fonts.googleapis.com, and no third-party requests at runtime.
import localFont from "next/font/local";

// Display: party names, big titles, the TV "REVEAL". Only 400 + italic exist — that's the point.
export const instrumentSerif = localFont({
  src: [
    { path: "../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "../node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-instrument-serif",
  display: "swap",
  fallback: ["Times New Roman", "serif"],
});

// UI: everything you tap or read in a sentence. Variable weight.
export const dmSans = localFont({
  src: [{ path: "../node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2", weight: "100 1000", style: "normal" }],
  variable: "--font-dm-sans",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

// Data: countdowns, counters, timestamps, REEL 14 / 68. Variable weight.
export const jetbrainsMono = localFont({
  src: [{ path: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2", weight: "100 800", style: "normal" }],
  variable: "--font-jetbrains-mono",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

export const fontVars = `${instrumentSerif.variable} ${dmSans.variable} ${jetbrainsMono.variable}`;
