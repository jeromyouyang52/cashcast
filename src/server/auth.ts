/**
 * Zero-dependency authentication & signed session cookies using Node's built-in `crypto`.
 * - Password hashing: scrypt (N=16384, r=8, p=1) with 16-byte random salt + timing-safe compare.
 * - Session tokens: HMAC-SHA256 signed payload stored in an HttpOnly SameSite=Lax cookie.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { db, type UserRecord } from "./db";

export const SESSION_COOKIE = "cashcast_session";
const SESSION_TTL_SEC = 30 * 24 * 60 * 60; // 30 days
const DEV_FALLBACK_SECRET = "cashcast-dev-only-session-secret-change-in-production";

function sessionSecret(env: Record<string, string | undefined> = process.env): string {
  const s = env.SESSION_SECRET?.trim();
  if (s && s.length >= 16) return s;
  if (env.NODE_ENV === "production") {
    const derived = env.STRIPE_SECRET_KEY || env.DATABASE_URL || DEV_FALLBACK_SECRET;
    return createHmac("sha256", "cashcast-session-kdf").update(derived).digest("hex");
  }
  return DEV_FALLBACK_SECRET;
}

export function validEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return e.length >= 5 && e.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

export function validPassword(password: string): boolean {
  return typeof password === "string" && password.length >= 8 && password.length <= 128;
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const expected = Buffer.from(hex, "hex");
    const actual = scryptSync(password, salt, expected.length, { N: 16384, r: 8, p: 1 });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function signSession(userId: string, nowSec = Math.floor(Date.now() / 1000), env?: Record<string, string | undefined>): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: nowSec + SESSION_TTL_SEC })).toString("base64url");
  const sig = createHmac("sha256", sessionSecret(env)).update(payload).digest("base64url");
  return `v1.${payload}.${sig}`;
}

export function verifySession(token: string | undefined | null, nowSec = Math.floor(Date.now() / 1000), env?: Record<string, string | undefined>): string | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  const [, payload, sig] = parts;
  const expected = createHmac("sha256", sessionSecret(env)).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { uid?: unknown; exp?: unknown };
    if (typeof parsed.uid !== "string" || typeof parsed.exp !== "number" || parsed.exp < nowSec) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

export function parseCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

export async function getSessionUser(req: Request): Promise<UserRecord | null> {
  const token = parseCookie(req, SESSION_COOKIE);
  const uid = verifySession(token);
  if (!uid) return null;
  return db().getUserById(uid);
}

export function sessionCookie(token: string, req: Request): string {
  const isHttps = req.url.startsWith("https://") || req.headers.get("x-forwarded-proto") === "https";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}${isHttps ? "; Secure" : ""}`;
}

export function clearSessionCookie(req: Request): string {
  const isHttps = req.url.startsWith("https://") || req.headers.get("x-forwarded-proto") === "https";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? "; Secure" : ""}`;
}

export interface SafeUser {
  id: string;
  email: string;
  plan: UserRecord["plan"];
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  hasBillingPortal: boolean;
}

export function publicUser(u: UserRecord): SafeUser {
  return {
    id: u.id,
    email: u.email,
    plan: u.plan,
    subscriptionStatus: u.subscriptionStatus,
    currentPeriodEnd: u.currentPeriodEnd,
    hasBillingPortal: !!u.stripeCustomerId,
  };
}
