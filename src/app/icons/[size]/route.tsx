import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const dynamicParams = false;

const SIZES = { "192": { px: 192, pad: 0.12 }, "512": { px: 512, pad: 0.12 }, maskable: { px: 512, pad: 0.24 } } as const;
type Key = keyof typeof SIZES;

export function generateStaticParams() {
  return Object.keys(SIZES).map((size) => ({ size }));
}

/** PNG app icons drawn from the same shapes as src/app/icon.svg. Maskable gets a wider safe zone. */
export async function GET(_req: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size } = await params;
  const s = SIZES[size as Key] ?? SIZES["512"];
  const inner = Math.round(s.px * (1 - s.pad * 2));
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#fbe7b5" }}>
        <svg width={inner} height={inner} viewBox="0 0 24 24">
          <circle cx="15" cy="9" r="4.2" fill="#f2a516" />
          <path d="M6.5 19h10a3.5 3.5 0 0 0 .4-6.98A5 5 0 0 0 7.1 11.5 3.8 3.8 0 0 0 6.5 19Z" fill="#2b2b2b" />
        </svg>
      </div>
    ),
    { width: s.px, height: s.px, headers: { "Cache-Control": "public, max-age=31536000, immutable" } },
  );
}
