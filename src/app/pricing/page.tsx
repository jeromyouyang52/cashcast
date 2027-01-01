import type { Metadata } from "next";
import { PricingView } from "@/components/PricingView";

export const metadata: Metadata = {
  title: "Pricing",
  description: "Cashcast Free vs Pro — local-first cashflow forecasting free forever, Pro for multi-account FX, 90-day forecast, encrypted cloud sync, and unlimited AI Advisor.",
};

export default function PricingPage() {
  return <PricingView />;
}
