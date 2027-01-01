import { geminiConfig } from "@/server/gemini";
import { json } from "@/server/route";
import { stripeConfig } from "@/server/stripe";

export async function GET() {
  return json({
    ok: true,
    version: "1.0.0",
    storage: process.env.DATABASE_URL ? "postgres" : "local-file",
    aiEnabled: !!geminiConfig(),
    billingEnabled: !!stripeConfig(),
  });
}
