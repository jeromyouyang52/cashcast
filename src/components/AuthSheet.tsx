"use client";

/**
 * Reusable Sign-In / Create Account modal used from Landing, Pricing, and Settings.
 * Free local-first usage never requires signing in; accounts unlock cloud sync & Pro billing.
 */
import { useState } from "react";
import { tr, type Lang } from "@/lib/ui";
import { Sheet } from "./Today";

export interface SessionUser {
  id: string;
  email: string;
  plan: "free" | "pro";
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  hasBillingPortal: boolean;
}

export function AuthSheet({
  lang,
  initialMode = "register",
  reason,
  onClose,
  onAuth,
}: {
  lang: Lang;
  initialMode?: "login" | "register";
  reason?: string;
  onClose: () => void;
  onAuth: (user: SessionUser) => void;
}) {
  const t = tr(lang);
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const errText = (code: string) =>
    code === "EMAIL_EXISTS"
      ? t("An account with this email already exists. Try signing in.", "这个邮箱已经注册过了，请直接登录。")
      : code === "WEAK_PASSWORD"
        ? t("Use at least 8 characters for your password.", "密码至少需要 8 位字符。")
        : code === "INVALID_EMAIL"
          ? t("Please enter a valid email address.", "请输入有效的邮箱地址。")
          : code === "INVALID_CREDENTIALS"
            ? t("Incorrect email or password.", "邮箱或密码不正确。")
            : code === "RATE_LIMITED"
              ? t("Too many attempts. Wait a few minutes and try again.", "尝试次数过多，请几分钟后再试。")
              : t("Something went wrong. Please try again.", "出错了，请稍后重试。");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch(mode === "register" ? "/api/auth/register" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const j = (await res.json().catch(() => ({}))) as { user?: SessionUser; error?: string };
      if (!res.ok || !j.user) {
        setErr(errText(j.error ?? "UNEXPECTED"));
        return;
      }
      onAuth(j.user);
      onClose();
    } catch {
      setErr(errText("UNEXPECTED"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={mode === "register" ? t("Create Cashcast account", "创建 Cashcast 账号") : t("Sign in to Cashcast", "登录 Cashcast")}
      lang={lang}
      onClose={onClose}
    >
      <form className="auth-form" onSubmit={submit} data-testid="auth-form">
        {reason && <p className="quiet">{reason}</p>}
        <label className="auth-field">
          <span>{t("Email", "邮箱")}</span>
          <input
            type="email"
            required
            autoFocus
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            data-testid="auth-email"
          />
        </label>
        <label className="auth-field">
          <span>{t("Password", "密码")}</span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "register" ? t("At least 8 characters", "至少 8 位字符") : "••••••••"}
            data-testid="auth-password"
          />
        </label>
        {err && (
          <p className="error" role="alert" data-testid="auth-error">
            {err}
          </p>
        )}
        <button className="btn primary auth-submit" disabled={busy} data-testid="auth-submit">
          {busy ? "…" : mode === "register" ? t("Create account", "注册账号") : t("Sign in", "登录")}
        </button>
        <p className="quiet auth-switch">
          {mode === "register" ? (
            <>
              {t("Already have an account?", "已有账号？")}{" "}
              <button type="button" className="link" onClick={() => { setMode("login"); setErr(null); }} data-testid="auth-toggle">
                {t("Sign in", "去登录")}
              </button>
            </>
          ) : (
            <>
              {t("New to Cashcast?", "还没有账号？")}{" "}
              <button type="button" className="link" onClick={() => { setMode("register"); setErr(null); }} data-testid="auth-toggle">
                {t("Create one", "免费注册")}
              </button>
            </>
          )}
        </p>
        <p className="quiet auth-note">
          {t(
            "Local use is always free without an account. Sign in for Pro cloud sync and subscription billing.",
            "本地使用永远免费且无需登录；注册账号用于开启 Pro 多端云同步与订阅管理。",
          )}
        </p>
      </form>
    </Sheet>
  );
}
