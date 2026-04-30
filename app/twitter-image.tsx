import { ImageResponse } from "next/og";

import { DEFAULT_DESCRIPTION, SITE_NAME, TAGLINE } from "@/lib/site-config";

export const runtime = "edge";

export const alt = `${SITE_NAME} — ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function TwitterImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 80,
          background:
            "linear-gradient(145deg, #0f172a 0%, #1e3a5f 55%, #0f172a 100%)",
          color: "white",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            fontSize: 56,
            fontWeight: 600,
            letterSpacing: -1,
            lineHeight: 1.1,
            maxWidth: 900,
          }}
        >
          {SITE_NAME} — {TAGLINE}
        </div>
        <div
          style={{
            marginTop: 24,
            fontSize: 26,
            opacity: 0.85,
            maxWidth: 780,
            lineHeight: 1.35,
          }}
        >
          {DEFAULT_DESCRIPTION}
        </div>
      </div>
    ),
    { ...size },
  );
}
