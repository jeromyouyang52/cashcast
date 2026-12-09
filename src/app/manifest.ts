import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** Installable on a phone's home screen; the service worker (public/sw.js) keeps it working offline. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cashcast",
    short_name: "Cashcast",
    description: "How much can I spend today? Your next 30 days of money as a weather forecast. Stays on this device.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fbfbfa",
    theme_color: "#fbfbfa",
    categories: ["finance", "productivity"],
    lang: "en",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
