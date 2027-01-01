import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://cashcast-beta.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/pricing", "/privacy", "/terms", "/refund"],
      disallow: ["/api/"],
    },
    sitemap: `${APP_URL}/sitemap.xml`,
  };
}
