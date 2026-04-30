import { ImageResponse } from "next/og";

import { SITE_NAME } from "@/lib/site-config";

export const runtime = "edge";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(145deg, #0f172a 0%, #1e3a5f 100%)",
          borderRadius: 36,
          color: "white",
          fontFamily: "system-ui, sans-serif",
          fontSize: 96,
          fontWeight: 700,
        }}
      >
        {SITE_NAME.charAt(0)}
      </div>
    ),
    { ...size },
  );
}
