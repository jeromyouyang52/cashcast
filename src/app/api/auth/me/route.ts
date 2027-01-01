import { limitsFor } from "@/lib/plans";
import { clearSessionCookie, getSessionUser, publicUser } from "@/server/auth";
import { db } from "@/server/db";
import { clientIp, json, sameOrigin } from "@/server/route";
import { stripeConfig } from "@/server/stripe";

const monthKey = () => new Date().toISOString().slice(0, 7);

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  const plan = user?.plan ?? "free";
  const limits = limitsFor(plan);
  const usageKey = user ? `u:${user.id}` : `ip:${clientIp(req)}`;
  const aiUsed = await db().getAiUsage(usageKey, monthKey());
  const billingEnabled = !!stripeConfig();

  return json({
    user: user ? publicUser(user) : null,
    plan,
    limits,
    billingEnabled,
    quota: { used: aiUsed, limit: limits.aiMonthlyQuota, plan },
  });
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  const user = await getSessionUser(req);
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);
  await db().deleteUser(user.id);
  return json({ deleted: true }, 200, { "Set-Cookie": clearSessionCookie(req) });
}
