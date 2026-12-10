"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** QR as inline SVG, light-on-dark to match the room. */
export function Qr({ value, size, className }: { value: string; size: number; className?: string }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#F2EFE9", light: "#0000" } })
      .then((s) => alive && setSvg(s))
      .catch(() => alive && setSvg(null));
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <div
      className={className}
      style={{ width: size, height: size }}
      role="img"
      aria-label={`QR code for ${value}`}
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
