import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Cashcast protects your financial data: local-first browser parsing, optional encrypted cloud sync, transparent AI summaries, and Stripe billing.",
};

export default function PrivacyPage() {
  return (
    <main className="shell prose">
      <nav className="prose-nav">
        <a href="/" className="back">← Cashcast</a>
        <div className="prose-links">
          <a href="/pricing">Pricing</a>
          <a href="/terms">Terms</a>
          <a href="/refund">Refunds</a>
        </div>
      </nav>

      <h1>Privacy Policy</h1>
      <p className="quiet">Effective date: December 31, 2026 · Cashcast v1.0</p>

      <h2>1. Local-First by Default</h2>
      <p>
        Your bank statements, WeChat Pay / Alipay files (.csv, .xlsx), and pasted transactions are parsed entirely inside your browser and are never uploaded to Cashcast servers. Account numbers and card numbers are scrubbed immediately during parsing.
      </p>
      <p>
        Without signing in, your cashflow data stays exclusively in your browser&apos;s local storage (<code>localStorage</code>). We do not use third-party advertising cookies, behavioral trackers, or analytics scripts.
      </p>

      <h2>2. Optional Account &amp; Multi-Device Cloud Sync (Pro)</h2>
      <p>
        If you create an account to enable multi-device cloud sync, we store your email address, a salted scrypt password hash (never your plaintext password), your subscription status, and your synced Cashcast state snapshot.
      </p>
      <p>
        You may optionally enable <strong>Zero-Knowledge Sync Encryption</strong> in Settings using a passphrase known only to you. When enabled, your browser encrypts your data with AES-GCM-256 (PBKDF2-SHA256) before upload, so Cashcast servers store only opaque ciphertext.
      </p>

      <h2>3. AI Cashflow Advisor (Google Gemini)</h2>
      <p>
        When you invoke the AI Cashflow Advisor, your browser sends only a compact summary of computed cashflow metrics to Cashcast&apos;s server — specifically: your display currency, liquid balance, safety line, daily spending average, daily allowance, upcoming payday timing, monthly bill/subscription totals, top spending category total, and (if you ask &ldquo;Can I afford this?&rdquo;) that purchase&apos;s label, amount, date, and simulated days of everyday spending.
      </p>
      <p>
        Raw bank CSVs, full transaction lists, and account/card numbers are never sent to the server or to Google Gemini. If Gemini is unavailable or disabled, Cashcast uses built-in deterministic templates locally on the server.
      </p>

      <h2>4. Payments &amp; Subscriptions (Stripe)</h2>
      <p>
        Pro subscriptions are processed directly by Stripe. Cashcast never sees or stores your full payment card number. We store only Stripe customer/subscription identifiers, subscription status, and current billing period end date.
      </p>

      <h2>5. Exchange Rates</h2>
      <p>
        Live foreign-exchange rates are fetched by Cashcast&apos;s server and cached for all users; your browser never sends financial details to third-party FX providers.
      </p>

      <h2>6. Export &amp; Permanent Deletion</h2>
      <p>
        You can export a complete JSON backup or wipe all local data in Settings at any time. Signed-in users can permanently delete their cloud account and synced snapshot in Settings → Delete cloud account.
      </p>

      <hr className="prose-hr" />

      <h1 lang="zh-CN">隐私政策</h1>
      <p className="quiet" lang="zh-CN">生效日期：2026 年 12 月 31 日 · Cashcast v1.0</p>

      <h2 lang="zh-CN">1. 默认本地优先</h2>
      <p lang="zh-CN">
        你的银行对账单、微信支付/支付宝账单（.csv、.xlsx）以及粘贴的交易文本全部在你的浏览器本地解析，从不上传至 Cashcast 服务器。文件中的账号与卡号在读取瞬间即被剥离。
      </p>
      <p lang="zh-CN">
        在未登录状态下，你的全部数据仅保存在当前浏览器的本地存储中。本站不嵌入第三方广告 Cookie、统计或行为追踪脚本。
      </p>

      <h2 lang="zh-CN">2. 可选账号与多端云同步（Pro）</h2>
      <p lang="zh-CN">
        如果你选择注册账号并启用多端云同步，服务器仅保存你的邮箱地址、加盐 scrypt 密码哈希（从不存储明文密码）、订阅状态以及同步快照。
      </p>
      <p lang="zh-CN">
        你可以在设置中开启<strong>零知识端到端加密</strong>：由浏览器使用你设定的同步口令通过 AES-GCM-256 加密后再上传，服务器只能看到不可读密文。
      </p>

      <h2 lang="zh-CN">3. AI 现金流顾问（Google Gemini）</h2>
      <p lang="zh-CN">
        当你主动点击 AI 现金流顾问时，浏览器会将汇总后的现金流指标发送至 Cashcast 服务器并转发给 Google Gemini 组织语言，包括：基础货币、可用余额、安全线、日均花销、今日额度、下次发薪时间、月度账单/订阅合计、最高消费分类合计，以及（在评估大额消费时）该笔消费名称、金额、日期与折合日常花销天数。
      </p>
      <p lang="zh-CN">
        原始账单文件、完整交易明细及银行卡号绝不会发给服务器或 Gemini。未配置或关闭 AI 时，全部建议由内置确定性模板生成。
      </p>

      <h2 lang="zh-CN">4. 支付与订阅（Stripe）</h2>
      <p lang="zh-CN">
        Pro 订阅由 Stripe 安全处理，Cashcast 不接触、不保存你的银行卡信息，仅记录 Stripe 客户/订阅编号与有效期状态。
      </p>

      <h2 lang="zh-CN">5. 导出与彻底删除</h2>
      <p lang="zh-CN">
        你随时可以在「设置」中导出完整 JSON 备份、清空本机数据，或一键永久注销云端账号及同步数据。
      </p>

      <p className="quiet">
        Cashcast is a cash-flow calculator, not financial, tax, or legal advice. · 现金流计算工具，不构成财务、税务或法律建议。
      </p>
    </main>
  );
}
