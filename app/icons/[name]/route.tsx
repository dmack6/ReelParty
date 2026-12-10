import { ImageResponse } from "next/og";

const SIZES: Record<string, { size: number; pad: number }> = {
  "icon-192.png": { size: 192, pad: 0 },
  "icon-512.png": { size: 512, pad: 0 },
  "apple-180.png": { size: 180, pad: 0 },
  // Maskable icons get cropped to a circle/squircle by Android: keep the mark in the middle 80%.
  "maskable-512.png": { size: 512, pad: 0.12 },
};

export function generateStaticParams() {
  return Object.keys(SIZES).map((name) => ({ name }));
}

/**
 * The mark: a film reel seen head-on. Amber ring, five sprocket holes, on matte black.
 * Drawn with plain shapes so there's no font or image dependency.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  const spec = SIZES[name];
  if (!spec) return new Response("Not found", { status: 404 });
  const { size, pad } = spec;
  const inner = size * (1 - pad * 2) * 0.72;
  const hole = inner * 0.2;
  const orbit = inner * 0.27;
  const holes = [0, 72, 144, 216, 288].map((deg) => {
    const r = (deg - 90) * (Math.PI / 180);
    return { x: Math.cos(r) * orbit, y: Math.sin(r) * orbit };
  });

  return new ImageResponse(
    (
      <div style={{ width: size, height: size, background: "#0E0E0D", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: inner,
            height: inner,
            borderRadius: inner,
            background: "#E5A00D",
            position: "relative",
            display: "flex",
          }}
        >
          {holes.map((h, i) => (
            <div
              key={i}
              style={{
                position: "absolute",
                width: hole,
                height: hole,
                borderRadius: hole,
                background: "#0E0E0D",
                left: inner / 2 + h.x - hole / 2,
                top: inner / 2 + h.y - hole / 2,
              }}
            />
          ))}
          <div
            style={{
              position: "absolute",
              width: inner * 0.1,
              height: inner * 0.1,
              borderRadius: inner,
              background: "#0E0E0D",
              left: inner * 0.45,
              top: inner * 0.45,
            }}
          />
        </div>
      </div>
    ),
    { width: size, height: size, headers: { "cache-control": "public, max-age=31536000, immutable" } },
  );
}
