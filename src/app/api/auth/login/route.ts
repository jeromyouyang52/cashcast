import { publicUser, sessionCookie, signSession, validEmail, verifyPassword } from "@/server/auth";
import { db } from "@/server/db";
import { body, json, limited, sameOrigin } from "@/server/route";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (limited(req, "auth-login", 15)) return json({ error: "RATE_LIMITED" }, 429);

  const b = await body(req);
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b.password === "string" ? b.password : "";

  if (!validEmail(email) || !password) return json({ error: "INVALID_CREDENTIALS" }, 401);

  try {
    const user = await db().getUserByEmail(email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return json({ error: "INVALID_CREDENTIALS" }, 401);
    }
    const token = signSession(user.id);
    return json({ user: publicUser(user) }, 200, { "Set-Cookie": sessionCookie(token, req) });
  } catch {
    console.error("[auth] login failed");
    return json({ error: "UNEXPECTED" }, 500);
  }
}
