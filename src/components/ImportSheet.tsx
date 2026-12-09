"use client";

/** The two ways to bring in a bank history: a CSV file, or text copied straight from the bank's page. */
import { useState } from "react";
import { tr, type Lang } from "@/lib/ui";
import { Sheet } from "./Today";

export function ImportSheet({ lang, onFile, onText, onClose, error }: { lang: Lang; onFile: () => void; onText: (text: string) => void; onClose: () => void; error: string | null }) {
  const t = tr(lang);
  const [text, setText] = useState("");
  return (
    <Sheet title={t("Bring in your bank history", "导入账单")} lang={lang} onClose={onClose}>
      <div className="import">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          placeholder={t("Paste transactions copied from your bank's website or app", "把网银或银行 App 里的交易记录复制后粘贴到这里")}
          aria-label={t("Pasted transactions", "粘贴的交易记录")}
          data-testid="paste"
        />
        <div className="bar">
          <button type="button" className="link" onClick={onFile} data-testid="choose-file">
            {t("Or choose a file (CSV / Excel)", "或者选择文件（CSV / Excel）")}
          </button>
          <button className="btn primary" disabled={!text.trim()} onClick={() => onText(text)} data-testid="paste-go">
            {t("Read it", "识别")}
          </button>
        </div>
        <details className="how">
          <summary>{t("WeChat Pay or Alipay bill?", "微信 / 支付宝账单怎么导？")}</summary>
          <ul>
            <li>
              {t(
                "WeChat: Me → Services → Wallet → Bill → ⋯ → Download bill → For personal reconciliation. It arrives by email as .xlsx or .csv; choose that file here.",
                "微信：我 → 服务 → 钱包 → 账单 → 右上角 ⋯ → 下载账单 → 用于个人对账，发到邮箱后把 .xlsx 或 .csv 文件选进来。",
              )}
            </li>
            <li>
              {t(
                "Alipay: Me → Bills → ⋯ → Download bills → For personal reconciliation. Unzip the email attachment and choose the .csv.",
                "支付宝：我的 → 账单 → 右上角 ⋯ → 开具交易流水证明 / 下载账单 → 用于个人对账，解压邮件附件后选择 .csv 文件。",
              )}
            </li>
            <li>{t("Transfers between your own accounts, closed orders and full refunds are left out.", "零钱提现、余额宝转入这类自己账户之间的转账，以及关闭和全额退款的订单，都会自动跳过。")}</li>
          </ul>
        </details>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
