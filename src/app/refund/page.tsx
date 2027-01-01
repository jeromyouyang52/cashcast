import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Refund & Cancellation Policy",
  description: "Cashcast Pro 14-day hassle-free money-back guarantee and one-click cancellation.",
};

export default function RefundPage() {
  return (
    <main className="shell prose">
      <nav className="prose-nav">
        <a href="/" className="back">← Cashcast</a>
        <div className="prose-links">
          <a href="/pricing">Pricing</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
        </div>
      </nav>

      <h1>Refund &amp; Cancellation Policy</h1>
      <p className="quiet">Effective date: December 31, 2026 · Cashcast v1.0</p>

      <h2>14-Day Money-Back Guarantee</h2>
      <p>
        Every new Cashcast Pro subscription (monthly or annual) is covered by a <strong>14-day hassle-free refund guarantee</strong> from your first charge. If Cashcast Pro isn&apos;t right for you, reach out within 14 days of billing with your account email and we will issue a full refund back to your original Stripe payment method.
      </p>

      <h2>Cancel Anytime in One Click</h2>
      <p>
        You can cancel or switch billing cycles anytime directly inside <strong>Settings → Manage Billing</strong> (powered by Stripe Customer Portal). You retain Pro access until the end of your paid billing cycle, with no hidden fees or retention hoops.
      </p>

      <h2>Your Data Stays Yours</h2>
      <p>
        If you cancel Pro, your data is never held hostage. Everything stored on your device remains 100% accessible in Cashcast Free, and you can export a complete JSON backup at any time.
      </p>

      <hr className="prose-hr" />

      <h1 lang="zh-CN">退款与取消订阅政策</h1>
      <p className="quiet" lang="zh-CN">生效日期：2026 年 12 月 31 日 · Cashcast v1.0</p>

      <h2 lang="zh-CN">14 天无理由退款保障</h2>
      <p lang="zh-CN">
        所有首次付费的 Cashcast Pro 订阅（无论月付还是年付）均享有 <strong>14 天全额退款保障</strong>。如在首次扣款后 14 天内觉得不适合自己，联系我们并提供注册邮箱，我们将通过 Stripe 原路全额退还。
      </p>

      <h2 lang="zh-CN">随时一键取消</h2>
      <p lang="zh-CN">
        你随时可以在「设置 → 管理订阅」（Stripe 官方账单门户）中一键取消自动续费或切换月付/年付。取消后在当前计费周期结束前仍可使用全部 Pro 功能，没有任何隐藏违约金。
      </p>

      <h2 lang="zh-CN">数据永远属于你</h2>
      <p lang="zh-CN">
        取消 Pro 后，你的本地数据不会被锁定或清除，仍可继续免费使用核心功能，并随时导出完整 JSON 备份。
      </p>
    </main>
  );
}
