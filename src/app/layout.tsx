import type { Metadata, Viewport } from "next";
import "./globals.css";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://cashcast-beta.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: "Cashcast — Daily Safe-to-Spend & Cashflow Weather Forecast",
    template: "%s · Cashcast",
  },
  description:
    "Know exactly how much you can safely spend today. See your next 30 to 90 days of cashflow like weather — local-first privacy, multi-currency FX, WeChat/Alipay/bank import, and a zero-hallucination AI cashflow advisor.",
  applicationName: "Cashcast",
  keywords: [
    "cashflow forecast",
    "daily spending allowance",
    "personal finance",
    "multi-currency budget",
    "WeChat Pay Alipay bill import",
    "privacy-first finance",
    "现金流预报",
    "记账",
    "今天还能花多少",
  ],
  openGraph: {
    type: "website",
    siteName: "Cashcast",
    title: "Cashcast — Know what you can safely spend today",
    description:
      "Turn your balance, paydays, bills, and everyday spending into a 30-to-90-day cashflow weather forecast. No bank login required.",
    url: APP_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "Cashcast — Daily Safe-to-Spend & Cashflow Weather",
    description: "Know how much you can safely spend today. Multi-currency, local-first privacy, and AI cashflow guidance.",
  },
  appleWebApp: { capable: true, title: "Cashcast", statusBarStyle: "default" },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    apple: [{ url: "/icons/192", sizes: "192x192", type: "image/png" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbfbfa" },
    { media: "(prefers-color-scheme: dark)", color: "#121212" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
