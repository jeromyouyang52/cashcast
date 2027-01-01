import { clearSessionCookie } from "@/server/auth";
import { json, sameOrigin } from "@/server/route";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(req) });
}
