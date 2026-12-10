import type { Metadata, Viewport } from "next";
import { fontVars } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "ReelParty",
  description: "Save Reels with your friends for months. Watch them together in one night.",
};

export const viewport: Viewport = {
  themeColor: "#0E0E0D",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVars}>
      <body className="min-h-dvh bg-base text-ink">{children}</body>
    </html>
  );
}
