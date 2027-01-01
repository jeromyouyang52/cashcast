import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://cashcast-beta.vercel.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${APP_URL}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${APP_URL}/pricing`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${APP_URL}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${APP_URL}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${APP_URL}/refund`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
  ];
}
