/**
 * Stripe Webhook receiver.
 * Verifies Stripe-Signature HMAC-SHA256, deduplicates by event.id, and synchronizes
 * user Pro entitlement cleanly across checkout completion, renewal, updates, and cancellation.
 */
import { isActiveSubscription } from "@/lib/plans";
import { db } from "@/server/db";
import { json } from "@/server/route";
import { stripeConfig, verifyStripeSignature } from "@/server/stripe";

interface StripeEvent {
  id?: string;
  type?: string;
  data?: {
    object?: {
      id?: string;
      customer?: string;
      subscription?: string;
      client_reference_id?: string;
      status?: string;
      current_period_end?: number;
      metadata?: Record<string, string>;
    };
  };
}

export async function POST(req: Request) {
  const cfg = stripeConfig();
  if (!cfg?.webhookSecret) return json({ error: "WEBHOOK_NOT_CONFIGURED" }, 503);

  const rawBody = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!verifyStripeSignature(rawBody, sig, cfg.webhookSecret)) {
    return json({ error: "BAD_SIGNATURE" }, 400);
  }

  let event: StripeEvent;
  try {
    event = JSON.parse(rawBody) as StripeEvent;
  } catch {
    return json({ error: "BAD_JSON" }, 400);
  }
  if (!event.id || !event.type || !event.data?.object) {
    return json({ error: "BAD_EVENT" }, 400);
  }

  const fresh = await db().claimWebhookEvent(event.id);
  if (!fresh) return json({ received: true, duplicate: true });

  const obj = event.data.object;
  const store = db();

  try {
    if (event.type === "checkout.session.completed") {
      const userId = obj.metadata?.userId || obj.client_reference_id;
      if (userId) {
        await store.updateUserBilling(userId, {
          plan: "pro",
          stripeCustomerId: typeof obj.customer === "string" ? obj.customer : undefined,
          stripeSubscriptionId: typeof obj.subscription === "string" ? obj.subscription : undefined,
          subscriptionStatus: "active",
        });
      }
    } else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") {
      const userId = obj.metadata?.userId;
      const user = userId
        ? await store.getUserById(userId)
        : typeof obj.customer === "string"
          ? await store.getUserByStripeCustomer(obj.customer)
          : null;
      if (user) {
        const status = obj.status ?? "active";
        const active = isActiveSubscription(status);
        const endIso = typeof obj.current_period_end === "number" ? new Date(obj.current_period_end * 1000).toISOString() : undefined;
        await store.updateUserBilling(user.id, {
          plan: active ? "pro" : "free",
          stripeCustomerId: typeof obj.customer === "string" ? obj.customer : user.stripeCustomerId,
          stripeSubscriptionId: typeof obj.id === "string" ? obj.id : user.stripeSubscriptionId,
          subscriptionStatus: status,
          currentPeriodEnd: endIso,
        });
      }
    } else if (event.type === "customer.subscription.deleted") {
      const userId = obj.metadata?.userId;
      const user = userId
        ? await store.getUserById(userId)
        : typeof obj.customer === "string"
          ? await store.getUserByStripeCustomer(obj.customer)
          : null;
      if (user) {
        await store.updateUserBilling(user.id, {
          plan: "free",
          subscriptionStatus: "canceled",
          stripeSubscriptionId: null,
        });
      }
    } else if (event.type === "invoice.payment_failed") {
      const user = typeof obj.customer === "string" ? await store.getUserByStripeCustomer(obj.customer) : null;
      if (user) {
        await store.updateUserBilling(user.id, { subscriptionStatus: "past_due" });
      }
    }
  } catch {
    console.error(`[stripe] webhook handler failed for ${event.type}`);
    return json({ error: "HANDLER_ERROR" }, 500);
  }

  return json({ received: true });
}
