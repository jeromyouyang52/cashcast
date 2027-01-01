import { ImageResponse } from "next/og";

export const dynamic = "force-static";

/** Serves a crisp 32x32 PNG favicon at /favicon.ico so legacy browser probes never 404. */
export async function GET() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#fbe7b5", borderRadius: "6px" }}>
        <svg width="26" height="26" viewBox="0 0 24 24">
          <circle cx="15" cy="9" r="4.2" fill="#f2a516" />
          <path d="M6.5 19h10a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 7.1 11.5 3.8 3.8 0 0 0 6.5 19Z" fill="#2b2b2b" />
        </svg>
      </div>
    ),
    { width: 32, height: 32, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
