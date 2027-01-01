import { getSessionUser } from "@/server/auth";
import { appOrigin, json, limited, sameOrigin } from "@/server/route";
import { createBillingPortal, stripeConfig, StripeError } from "@/server/stripe";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (limited(req, "billing-portal", 15)) return json({ error: "RATE_LIMITED" }, 429);

  const user = await getSessionUser(req);
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);
  if (!user.stripeCustomerId) return json({ error: "NO_SUBSCRIPTION" }, 400);

  const cfg = stripeConfig();
  if (!cfg) return json({ error: "BILLING_UNAVAILABLE" }, 503);

  try {
    const portal = await createBillingPortal(cfg, {
      customerId: user.stripeCustomerId,
      returnUrl: `${appOrigin(req)}/?billing=portal`,
    });
    return json({ url: portal.url });
  } catch (e) {
    if (e instanceof StripeError) {
      console.error(`[stripe] portal ${e.status} ${e.code}`);
      return json({ error: e.code }, e.status);
    }
    console.error("[stripe] portal unexpected");
    return json({ error: "UNEXPECTED" }, 500);
  }
}
