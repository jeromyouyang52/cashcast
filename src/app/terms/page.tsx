import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "Cashcast Terms of Service, non-financial-advice disclaimer, and subscription terms.",
};

export default function TermsPage() {
  return (
    <main className="shell prose">
      <nav className="prose-nav">
        <a href="/" className="back">← Cashcast</a>
        <div className="prose-links">
          <a href="/pricing">Pricing</a>
          <a href="/privacy">Privacy</a>
          <a href="/refund">Refunds</a>
        </div>
      </nav>

      <h1>Terms of Service</h1>
      <p className="quiet">Effective date: December 31, 2026 · Cashcast v1.0</p>

      <h2>1. Nature of the Service (Not Financial Advice)</h2>
      <p>
        Cashcast is a personal cash-flow calculation and visualization tool. All daily allowances, weather forecasts, foreign-exchange conversions, analytics, and AI Cashflow Advisor outputs are informational estimates based solely on the figures you enter or import. Cashcast does not provide financial, investment, accounting, tax, or legal advice, and does not move money or access your bank accounts.
      </p>

      <h2>2. Accounts &amp; Security</h2>
      <p>
        You may use Cashcast Free without creating an account. If you create an account for Pro cloud sync, you are responsible for keeping your password and optional zero-knowledge encryption passphrase safe. Because zero-knowledge passphrases never reach our servers, lost passphrases cannot be recovered by Cashcast.
      </p>

      <h2>3. Subscriptions, Free Trial &amp; Renewal</h2>
      <p>
        Cashcast Pro is billed on a monthly or annual recurring cycle via Stripe and includes a 7-day free trial for first-time subscribers. Subscriptions automatically renew unless canceled before the end of the current period through Settings → Manage Billing.
      </p>

      <h2>4. Acceptable Use</h2>
      <p>
        You agree not to abuse API rate limits, attempt unauthorized access to other accounts, reverse-engineer or overload AI/sync endpoints, or use Cashcast for unlawful activity.
      </p>

      <h2>5. Limitation of Liability</h2>
      <p>
        Cashcast is provided &ldquo;as is&rdquo; without warranties of uninterrupted availability or forecasting accuracy. You remain solely responsible for verifying account balances, bill due dates, overdraft limits, and payment obligations directly with your financial institutions. To the maximum extent permitted by law, Cashcast&apos;s aggregate liability is limited to the subscription fees you paid in the preceding 12 months.
      </p>

      <hr className="prose-hr" />

      <h1 lang="zh-CN">服务条款</h1>
      <p className="quiet" lang="zh-CN">生效日期：2026 年 12 月 31 日 · Cashcast v1.0</p>

      <h2 lang="zh-CN">1. 工具定位（非财务建议）</h2>
      <p lang="zh-CN">
        Cashcast 是一款个人现金流计算与可视化工具。所有今日额度、天气预报、汇率换算、统计报表与 AI 现金流顾问文案均基于你自行输入或导入的数据生成，仅供参考。Cashcast 不提供投资、税务、会计或法律建议，亦不会替你执行任何转账或银行操作。
      </p>

      <h2 lang="zh-CN">2. 账号与安全</h2>
      <p lang="zh-CN">
        免费版无需注册即可在本地使用。如注册云同步账号，请妥善保管密码及可选的零知识加密口令。由于零知识口令从不离开你的设备，若遗忘口令，Cashcast 无法替你找回加密内容。
      </p>

      <h2 lang="zh-CN">3. 订阅、试用与自动续费</h2>
      <p lang="zh-CN">
        Cashcast Pro 通过 Stripe 按月或按年订阅，首次订阅享 7 天免费试用。除非你在当前周期结束前通过「设置 → 管理订阅」取消，否则订阅将自动续期。
      </p>

      <h2 lang="zh-CN">4. 责任限制</h2>
      <p lang="zh-CN">
        请始终以你的银行或支付机构实际余额与账单到期日为准。在法律允许的最大范围内，Cashcast 承担的累计责任不超过你在过去 12 个月内实际支付的订阅费用。
      </p>
    </main>
  );
}
