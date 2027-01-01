/**
 * Multi-device cloud sync for signed-in Pro users.
 * Supports plain validated State JSON OR client-side AES-GCM ciphertext (`encrypted: true`).
 * Optimistic revision locking (`rev`) returns 409 + current server blob on conflict so the
 * client can perform conflict-free merging without losing edits from any device.
 */
import { isEncryptedPayload } from "@/lib/e2ee";
import { limitsFor } from "@/lib/plans";
import { validate } from "@/lib/store";
import { getSessionUser } from "@/server/auth";
import { db } from "@/server/db";
import { body, json, limited, sameOrigin } from "@/server/route";

const MAX_PAYLOAD_BYTES = 512 * 1024;

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);
  if (!limitsFor(user.plan).cloudSync) return json({ error: "PRO_REQUIRED" }, 403);

  const blob = await db().getSyncBlob(user.id);
  if (!blob) return json({ rev: 0, encrypted: false, payload: null, updatedAt: null });
  return json({ rev: blob.rev, encrypted: blob.encrypted, payload: blob.payload, updatedAt: blob.updatedAt });
}

export async function PUT(req: Request) {
  if (!sameOrigin(req)) return json({ error: "CROSS_ORIGIN" }, 403);
  if (limited(req, "sync-put", 60)) return json({ error: "RATE_LIMITED" }, 429);

  const user = await getSessionUser(req);
  if (!user) return json({ error: "UNAUTHORIZED" }, 401);
  if (!limitsFor(user.plan).cloudSync) return json({ error: "PRO_REQUIRED" }, 403);

  const b = await body(req);
  const expectedRev = typeof b.rev === "number" && Number.isInteger(b.rev) && b.rev >= 0 ? b.rev : 0;
  const encrypted = b.encrypted === true;
  const payload = typeof b.payload === "string" ? b.payload : "";

  if (!payload || payload.length > MAX_PAYLOAD_BYTES) return json({ error: "BAD_PAYLOAD" }, 400);
  if (encrypted) {
    if (!isEncryptedPayload(payload)) return json({ error: "BAD_CIPHERTEXT" }, 400);
  } else {
    try {
      const parsed = validate(JSON.parse(payload));
      if (!parsed) return json({ error: "INVALID_STATE" }, 400);
    } catch {
      return json({ error: "INVALID_JSON" }, 400);
    }
  }

  const res = await db().putSyncBlob(user.id, expectedRev, payload, encrypted);
  if (!res.ok) {
    return json(
      {
        error: "CONFLICT",
        current: { rev: res.current.rev, encrypted: res.current.encrypted, payload: res.current.payload, updatedAt: res.current.updatedAt },
      },
      409,
    );
  }
  return json({ rev: res.blob.rev, updatedAt: res.blob.updatedAt });
}
