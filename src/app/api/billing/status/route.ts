import { limitsFor, PRICING } from "@/lib/plans";
import { getSessionUser, publicUser } from "@/server/auth";
import { json } from "@/server/route";
import { stripeConfig } from "@/server/stripe";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  const cfg = stripeConfig();
  return json({
    billingEnabled: !!(cfg && (cfg.priceMonthly || cfg.priceAnnual)),
    hasMonthly: !!cfg?.priceMonthly,
    hasAnnual: !!cfg?.priceAnnual,
    pricing: PRICING,
    user: user ? publicUser(user) : null,
    limits: limitsFor(user?.plan ?? "free"),
  });
}
