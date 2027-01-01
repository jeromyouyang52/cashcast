/**
 * Commercial plan tiers & entitlements. Single source of truth used by both UI gating
 * and server-side API checks (AI quota, cloud sync, billing).
 */
export type PlanTier = "free" | "pro";
export type BillingCycle = "monthly" | "annual";

export interface PlanLimits {
  maxAccounts: number;
  maxGoals: number;
  forecastDays: 30 | 90;
  aiMonthlyQuota: number;
  cloudSync: boolean;
  multiCurrencyFx: boolean;
  icsExport: boolean;
  smartMergeImport: boolean;
  fullAnalytics: boolean;
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    maxAccounts: 1,
    maxGoals: 3,
    forecastDays: 30,
    aiMonthlyQuota: 5,
    cloudSync: false,
    multiCurrencyFx: false,
    icsExport: false,
    smartMergeImport: true,
    fullAnalytics: false,
  },
  pro: {
    maxAccounts: 30,
    maxGoals: 20,
    forecastDays: 90,
    aiMonthlyQuota: 500,
    cloudSync: true,
    multiCurrencyFx: true,
    icsExport: true,
    smartMergeImport: true,
    fullAnalytics: true,
  },
};

export const PRICING = {
  currency: "USD",
  monthlyUsd: 7,
  annualUsd: 59,
  annualMonthlyUsd: 4.92,
  annualSavePct: 30,
  trialDays: 7,
  refundGuaranteeDays: 14,
} as const;

export function limitsFor(plan: PlanTier): PlanLimits {
  return PLAN_LIMITS[plan] ?? PLAN_LIMITS.free;
}

export function isActiveSubscription(status: string | null | undefined): boolean {
  return status === "active" || status === "trialing";
}
