import { PRICING, type BillingCycle } from "@/lib/plans";
import { getSessionUser } from "@/server/auth";
import { appOrigin, body, json, limited, reqId, sameOrigin } from "@/server/route";
import { createCheckoutSession, priceIdFor, stripeConfig, StripeError } from "@/server/stripe";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (limited(req, "billing-checkout", 15)) return json({ error: "RATE_LIMITED" }, 429);

  const user = await getSessionUser(req);
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);

  const cfg = stripeConfig();
  if (!cfg) return json({ error: "BILLING_UNAVAILABLE" }, 503);

  const b = await body(req);
  const cycle: BillingCycle = b.cycle === "annual" ? "annual" : "monthly";
  const priceId = priceIdFor(cfg, cycle);
  if (!priceId) return json({ error: "PRICE_NOT_CONFIGURED" }, 503);

  const origin = appOrigin(req);
  try {
    const session = await createCheckoutSession(cfg, {
      userId: user.id,
      email: user.email,
      customerId: user.stripeCustomerId,
      priceId,
      successUrl: `${origin}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/pricing?billing=cancelled`,
      trialDays: PRICING.trialDays,
      idempotencyKey: reqId(b.requestId),
    });
    return json({ id: session.id, url: session.url });
  } catch (e) {
    if (e instanceof StripeError) {
      console.error(`[stripe] checkout ${e.status} ${e.code}`);
      return json({ error: e.code }, e.status);
    }
    console.error("[stripe] checkout unexpected");
    return json({ error: "UNEXPECTED" }, 500);
  }
}
