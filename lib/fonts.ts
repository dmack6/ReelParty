// lib/fonts.ts — applied on <html className={fontVars}>
import { Instrument_Serif, DM_Sans, JetBrains_Mono } from "next/font/google";

// Display: party names, big titles, the TV "REVEAL". Only ships 400 + italic — that's the point.
export const instrumentSerif = Instrument_Serif({
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  variable: "--font-instrument-serif",
  display: "swap",
});

// UI: everything you tap or read in a sentence.
export const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

// Data: countdowns, counters, timestamps, REEL 14 / 68.
export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const fontVars = `${instrumentSerif.variable} ${dmSans.variable} ${jetbrainsMono.variable}`;
