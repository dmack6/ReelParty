// Shared PWA manifest. The party page serves its own copy whose start_url is that
// party, so "Add to Home Screen" from a party opens straight into it.

export function buildManifest(opts: { name?: string; shortName?: string; startUrl?: string; id?: string } = {}) {
  return {
    id: opts.id ?? "/",
    name: opts.name ?? "ReelParty",
    short_name: opts.shortName ?? "ReelParty",
    description: "Save Reels with your friends for months. Watch them together in one night.",
    start_url: opts.startUrl ?? "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#0E0E0D",
    theme_color: "#0E0E0D",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    // Android: "Share → ReelParty" straight from the Instagram app.
    share_target: {
      action: "/share",
      method: "GET",
      params: { title: "title", text: "text", url: "url" },
    },
  };
}

export const manifestResponse = (m: object) =>
  new Response(JSON.stringify(m), {
    headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" },
  });
