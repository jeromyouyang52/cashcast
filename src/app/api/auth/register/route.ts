import { hashPassword, publicUser, sessionCookie, signSession, validEmail, validPassword } from "@/server/auth";
import { db } from "@/server/db";
import { body, json, limited, sameOrigin } from "@/server/route";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (limited(req, "auth-register", 10)) return json({ error: "RATE_LIMITED" }, 429);

  const b = await body(req);
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b.password === "string" ? b.password : "";

  if (!validEmail(email)) return json({ error: "INVALID_EMAIL" }, 400);
  if (!validPassword(password)) return json({ error: "WEAK_PASSWORD" }, 400);

  try {
    const user = await db().createUser(email, hashPassword(password));
    const token = signSession(user.id);
    return json({ user: publicUser(user) }, 201, { "Set-Cookie": sessionCookie(token, req) });
  } catch (e: unknown) {
    if ((e as Error)?.message === "EMAIL_EXISTS") return json({ error: "EMAIL_EXISTS" }, 409);
    console.error("[auth] register failed");
    return json({ error: "UNEXPECTED" }, 500);
  }
}
