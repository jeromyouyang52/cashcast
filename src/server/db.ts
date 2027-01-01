/**
 * Cashcast persistence layer.
 *
 * Production: set `DATABASE_URL` (Neon, Supabase, Vercel Postgres, Railway, RDS) and this module
 * uses PostgreSQL (`pg.Pool`) with automatic idempotent table creation on first query.
 *
 * Local dev / tests (no `DATABASE_URL`): persists cleanly to a local JSON file
 * (`CASHCAST_DATA_FILE` or `.cashcast-data/db.json`) with atomic writes so auth, cloud sync,
 * AI quotas, and Stripe webhooks work end-to-end with zero external infrastructure.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PlanTier } from "@/lib/plans";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  plan: PlanTier;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SyncBlobRecord {
  userId: string;
  rev: number;
  encrypted: boolean;
  payload: string;
  updatedAt: string;
}

export type PutSyncResult =
  | { ok: true; blob: SyncBlobRecord }
  | { ok: false; conflict: true; current: SyncBlobRecord };

export interface BillingPatch {
  plan?: PlanTier;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  subscriptionStatus?: string | null;
  currentPeriodEnd?: string | null;
}

export interface Database {
  createUser(email: string, passwordHash: string): Promise<UserRecord>;
  getUserByEmail(email: string): Promise<UserRecord | null>;
  getUserById(id: string): Promise<UserRecord | null>;
  getUserByStripeCustomer(customerId: string): Promise<UserRecord | null>;
  updateUserBilling(userId: string, patch: BillingPatch): Promise<UserRecord | null>;
  deleteUser(userId: string): Promise<void>;
  getSyncBlob(userId: string): Promise<SyncBlobRecord | null>;
  putSyncBlob(userId: string, expectedRev: number, payload: string, encrypted: boolean): Promise<PutSyncResult>;
  getAiUsage(usageKey: string, month: string): Promise<number>;
  incrementAiUsage(usageKey: string, month: string): Promise<number>;
  claimWebhookEvent(eventId: string): Promise<boolean>;
}

// ---------- Local file store (dev & E2E fallback) ----------

interface FileData {
  users: Record<string, UserRecord>;
  sync: Record<string, SyncBlobRecord>;
  aiUsage: Record<string, number>;
  webhooks: Record<string, string>;
}

function emptyFile(): FileData {
  return { users: {}, sync: {}, aiUsage: {}, webhooks: {} };
}

class FileDatabase implements Database {
  private chain: Promise<unknown> = Promise.resolve();

  constructor(private filePath: string) {}

  private load(): FileData {
    try {
      const raw = readFileSync(this.filePath, "utf8");
      const j = JSON.parse(raw) as Partial<FileData>;
      return {
        users: j.users ?? {},
        sync: j.sync ?? {},
        aiUsage: j.aiUsage ?? {},
        webhooks: j.webhooks ?? {},
      };
    } catch {
      return emptyFile();
    }
  }

  private save(data: FileData): void {
    mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
    renameSync(tmp, this.filePath);
  }

  private run<T>(fn: (data: FileData) => { result: T; dirty?: boolean }): Promise<T> {
    const next = this.chain.then(() => {
      const data = this.load();
      const { result, dirty } = fn(data);
      if (dirty) this.save(data);
      return result;
    });
    this.chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  createUser(email: string, passwordHash: string): Promise<UserRecord> {
    const norm = email.trim().toLowerCase();
    return this.run((d) => {
      if (Object.values(d.users).some((u) => u.email === norm)) {
        throw new Error("EMAIL_EXISTS");
      }
      const now = new Date().toISOString();
      const user: UserRecord = {
        id: crypto.randomUUID(),
        email: norm,
        passwordHash,
        plan: "free",
        stripeCustomerId: null,
        stripeSubscriptionId: null,
        subscriptionStatus: null,
        currentPeriodEnd: null,
        createdAt: now,
        updatedAt: now,
      };
      d.users[user.id] = user;
      return { result: user, dirty: true };
    });
  }

  getUserByEmail(email: string): Promise<UserRecord | null> {
    const norm = email.trim().toLowerCase();
    return this.run((d) => ({ result: Object.values(d.users).find((u) => u.email === norm) ?? null }));
  }

  getUserById(id: string): Promise<UserRecord | null> {
    return this.run((d) => ({ result: d.users[id] ?? null }));
  }

  getUserByStripeCustomer(customerId: string): Promise<UserRecord | null> {
    return this.run((d) => ({ result: Object.values(d.users).find((u) => u.stripeCustomerId === customerId) ?? null }));
  }

  updateUserBilling(userId: string, patch: BillingPatch): Promise<UserRecord | null> {
    return this.run((d) => {
      const cur = d.users[userId];
      if (!cur) return { result: null };
      const updated: UserRecord = {
        ...cur,
        ...(patch.plan !== undefined ? { plan: patch.plan } : {}),
        ...(patch.stripeCustomerId !== undefined ? { stripeCustomerId: patch.stripeCustomerId } : {}),
        ...(patch.stripeSubscriptionId !== undefined ? { stripeSubscriptionId: patch.stripeSubscriptionId } : {}),
        ...(patch.subscriptionStatus !== undefined ? { subscriptionStatus: patch.subscriptionStatus } : {}),
        ...(patch.currentPeriodEnd !== undefined ? { currentPeriodEnd: patch.currentPeriodEnd } : {}),
        updatedAt: new Date().toISOString(),
      };
      d.users[userId] = updated;
      return { result: updated, dirty: true };
    });
  }

  deleteUser(userId: string): Promise<void> {
    return this.run((d) => {
      delete d.users[userId];
      delete d.sync[userId];
      return { result: undefined, dirty: true };
    });
  }

  getSyncBlob(userId: string): Promise<SyncBlobRecord | null> {
    return this.run((d) => ({ result: d.sync[userId] ?? null }));
  }

  putSyncBlob(userId: string, expectedRev: number, payload: string, encrypted: boolean): Promise<PutSyncResult> {
    return this.run<PutSyncResult>((d) => {
      const cur = d.sync[userId];
      const curRev = cur?.rev ?? 0;
      if (expectedRev !== curRev && cur) {
        return { result: { ok: false as const, conflict: true as const, current: cur } };
      }
      const blob: SyncBlobRecord = {
        userId,
        rev: curRev + 1,
        encrypted,
        payload,
        updatedAt: new Date().toISOString(),
      };
      d.sync[userId] = blob;
      return { result: { ok: true as const, blob }, dirty: true };
    });
  }

  getAiUsage(usageKey: string, month: string): Promise<number> {
    return this.run((d) => ({ result: d.aiUsage[`${month}|${usageKey}`] ?? 0 }));
  }

  incrementAiUsage(usageKey: string, month: string): Promise<number> {
    return this.run((d) => {
      const k = `${month}|${usageKey}`;
      const n = (d.aiUsage[k] ?? 0) + 1;
      d.aiUsage[k] = n;
      return { result: n, dirty: true };
    });
  }

  claimWebhookEvent(eventId: string): Promise<boolean> {
    return this.run((d) => {
      if (d.webhooks[eventId]) return { result: false };
      d.webhooks[eventId] = new Date().toISOString();
      return { result: true, dirty: true };
    });
  }
}

// ---------- PostgreSQL store (production) ----------

class PostgresDatabase implements Database {
  private poolPromise: Promise<import("pg").Pool> | null = null;
  private ready: Promise<void> | null = null;

  constructor(private url: string) {}

  private async pool(): Promise<import("pg").Pool> {
    if (!this.poolPromise) {
      this.poolPromise = import("pg").then(({ Pool }) => {
        const useSsl = !/localhost|127\.0\.0\.1/.test(this.url) && !/sslmode=disable/i.test(this.url);
        return new Pool({
          connectionString: this.url,
          max: 5,
          idleTimeoutMillis: 20_000,
          ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
        });
      });
    }
    const p = await this.poolPromise;
    if (!this.ready) {
      this.ready = this.init(p);
    }
    await this.ready;
    return p;
  }

  private async init(p: import("pg").Pool): Promise<void> {
    await p.query(`
      CREATE TABLE IF NOT EXISTS cashcast_users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        plan TEXT NOT NULL DEFAULT 'free',
        stripe_customer_id TEXT UNIQUE,
        stripe_subscription_id TEXT,
        subscription_status TEXT,
        current_period_end TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS cashcast_sync (
        user_id TEXT PRIMARY KEY REFERENCES cashcast_users(id) ON DELETE CASCADE,
        rev INTEGER NOT NULL DEFAULT 0,
        encrypted BOOLEAN NOT NULL DEFAULT FALSE,
        payload TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS cashcast_ai_usage (
        usage_key TEXT NOT NULL,
        month TEXT NOT NULL,
        count INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (usage_key, month)
      );
      CREATE TABLE IF NOT EXISTS cashcast_webhooks (
        event_id TEXT PRIMARY KEY,
        processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  private mapUser(row: Record<string, unknown>): UserRecord {
    return {
      id: String(row.id),
      email: String(row.email),
      passwordHash: String(row.password_hash),
      plan: row.plan === "pro" ? "pro" : "free",
      stripeCustomerId: row.stripe_customer_id ? String(row.stripe_customer_id) : null,
      stripeSubscriptionId: row.stripe_subscription_id ? String(row.stripe_subscription_id) : null,
      subscriptionStatus: row.subscription_status ? String(row.subscription_status) : null,
      currentPeriodEnd: row.current_period_end ? new Date(String(row.current_period_end)).toISOString() : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }

  async createUser(email: string, passwordHash: string): Promise<UserRecord> {
    const p = await this.pool();
    const id = crypto.randomUUID();
    const norm = email.trim().toLowerCase();
    try {
      const res = await p.query(
        `INSERT INTO cashcast_users (id, email, password_hash) VALUES ($1, $2, $3) RETURNING *`,
        [id, norm, passwordHash],
      );
      return this.mapUser(res.rows[0]);
    } catch (e: unknown) {
      if ((e as { code?: string })?.code === "23505") throw new Error("EMAIL_EXISTS");
      throw e;
    }
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const p = await this.pool();
    const res = await p.query(`SELECT * FROM cashcast_users WHERE email = $1`, [email.trim().toLowerCase()]);
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const p = await this.pool();
    const res = await p.query(`SELECT * FROM cashcast_users WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async getUserByStripeCustomer(customerId: string): Promise<UserRecord | null> {
    const p = await this.pool();
    const res = await p.query(`SELECT * FROM cashcast_users WHERE stripe_customer_id = $1`, [customerId]);
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async updateUserBilling(userId: string, patch: BillingPatch): Promise<UserRecord | null> {
    const p = await this.pool();
    const cur = await this.getUserById(userId);
    if (!cur) return null;
    const res = await p.query(
      `UPDATE cashcast_users
       SET plan = $2, stripe_customer_id = $3, stripe_subscription_id = $4,
           subscription_status = $5, current_period_end = $6, updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [
        userId,
        patch.plan ?? cur.plan,
        patch.stripeCustomerId !== undefined ? patch.stripeCustomerId : cur.stripeCustomerId,
        patch.stripeSubscriptionId !== undefined ? patch.stripeSubscriptionId : cur.stripeSubscriptionId,
        patch.subscriptionStatus !== undefined ? patch.subscriptionStatus : cur.subscriptionStatus,
        patch.currentPeriodEnd !== undefined ? patch.currentPeriodEnd : cur.currentPeriodEnd,
      ],
    );
    return res.rows[0] ? this.mapUser(res.rows[0]) : null;
  }

  async deleteUser(userId: string): Promise<void> {
    const p = await this.pool();
    await p.query(`DELETE FROM cashcast_users WHERE id = $1`, [userId]);
  }

  async getSyncBlob(userId: string): Promise<SyncBlobRecord | null> {
    const p = await this.pool();
    const res = await p.query(`SELECT * FROM cashcast_sync WHERE user_id = $1`, [userId]);
    const r = res.rows[0];
    if (!r) return null;
    return {
      userId: String(r.user_id),
      rev: Number(r.rev),
      encrypted: Boolean(r.encrypted),
      payload: String(r.payload),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async putSyncBlob(userId: string, expectedRev: number, payload: string, encrypted: boolean): Promise<PutSyncResult> {
    const p = await this.pool();
    if (expectedRev === 0) {
      const ins = await p.query(
        `INSERT INTO cashcast_sync (user_id, rev, encrypted, payload, updated_at)
         VALUES ($1, 1, $2, $3, NOW())
         ON CONFLICT (user_id) DO NOTHING
         RETURNING *`,
        [userId, encrypted, payload],
      );
      if (ins.rows[0]) {
        const r = ins.rows[0];
        return {
          ok: true,
          blob: { userId: String(r.user_id), rev: Number(r.rev), encrypted: Boolean(r.encrypted), payload: String(r.payload), updatedAt: new Date(String(r.updated_at)).toISOString() },
        };
      }
      const cur = await this.getSyncBlob(userId);
      if (cur) return { ok: false, conflict: true, current: cur };
    }
    const upd = await p.query(
      `UPDATE cashcast_sync
       SET rev = rev + 1, encrypted = $3, payload = $4, updated_at = NOW()
       WHERE user_id = $1 AND rev = $2
       RETURNING *`,
      [userId, expectedRev, encrypted, payload],
    );
    if (upd.rows[0]) {
      const r = upd.rows[0];
      return {
        ok: true,
        blob: { userId: String(r.user_id), rev: Number(r.rev), encrypted: Boolean(r.encrypted), payload: String(r.payload), updatedAt: new Date(String(r.updated_at)).toISOString() },
      };
    }
    const cur = await this.getSyncBlob(userId);
    if (!cur) {
      const ins = await p.query(
        `INSERT INTO cashcast_sync (user_id, rev, encrypted, payload, updated_at) VALUES ($1, 1, $2, $3, NOW()) RETURNING *`,
        [userId, encrypted, payload],
      );
      const r = ins.rows[0];
      return {
        ok: true,
        blob: { userId: String(r.user_id), rev: Number(r.rev), encrypted: Boolean(r.encrypted), payload: String(r.payload), updatedAt: new Date(String(r.updated_at)).toISOString() },
      };
    }
    return { ok: false, conflict: true, current: cur };
  }

  async getAiUsage(usageKey: string, month: string): Promise<number> {
    const p = await this.pool();
    const res = await p.query(`SELECT count FROM cashcast_ai_usage WHERE usage_key = $1 AND month = $2`, [usageKey, month]);
    return res.rows[0] ? Number(res.rows[0].count) : 0;
  }

  async incrementAiUsage(usageKey: string, month: string): Promise<number> {
    const p = await this.pool();
    const res = await p.query(
      `INSERT INTO cashcast_ai_usage (usage_key, month, count) VALUES ($1, $2, 1)
       ON CONFLICT (usage_key, month) DO UPDATE SET count = cashcast_ai_usage.count + 1
       RETURNING count`,
      [usageKey, month],
    );
    return Number(res.rows[0].count);
  }

  async claimWebhookEvent(eventId: string): Promise<boolean> {
    const p = await this.pool();
    const res = await p.query(
      `INSERT INTO cashcast_webhooks (event_id) VALUES ($1) ON CONFLICT (event_id) DO NOTHING RETURNING event_id`,
      [eventId],
    );
    return res.rows.length > 0;
  }
}

let singleton: Database | null = null;
let singletonKey = "";

export function db(env: Record<string, string | undefined> = process.env): Database {
  const url = env.DATABASE_URL?.trim();
  const file = env.CASHCAST_DATA_FILE?.trim() || path.join(process.cwd(), ".cashcast-data", "db.json");
  const key = url ? `pg:${url}` : `file:${file}`;
  if (!singleton || singletonKey !== key) {
    singleton = url ? new PostgresDatabase(url) : new FileDatabase(file);
    singletonKey = key;
  }
  return singleton;
}

export const _resetDb = () => {
  singleton = null;
  singletonKey = "";
};
