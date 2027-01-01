"use client";

/**
 * Cashcast v1.0 application shell:
 *   no data  → Commercial Landing Page (with 30s quick setup / bill import / live sample)
 *   mapping  → MapColumns  (only when a file's layout isn't recognised)
 *   draft    → Confirm     (smart merge or replace, editable in place)
 *   saved    → Today / Forecast / Insights & AI / Goals / Accounts & FX / Subs / Settings
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AffordQuery } from "@/lib/advisor";
import { parseCSV, parseTable, sorted, toTxns, type Mapping } from "@/lib/csv";
import { addDays, today as todayISO } from "@/lib/dates";
import { decryptPayload, encryptPayload, isEncryptedPayload } from "@/lib/e2ee";
import { entriesFromTxns, mergeCloudStates, mergeImportedState } from "@/lib/merge";
import { fromTxns } from "@/lib/model";
import { parsePasted } from "@/lib/paste";
import type { PlanTier } from "@/lib/plans";
import { sampleCSV } from "@/lib/sample";
import { load, save, validate, wipe } from "@/lib/store";
import type { State, Txn, Weather } from "@/lib/types";
import { initialLang, saveLang, setCurrency, tr, type Lang } from "@/lib/ui";
import { isXlsx, readXlsx } from "@/lib/xlsx";
import { Accounts } from "./Accounts";
import { AuthSheet, type SessionUser } from "./AuthSheet";
import { Confirm } from "./Confirm";
import { ForecastView } from "./Forecast";
import { Goals } from "./Goals";
import { Graveyard } from "./Graveyard";
import { Gear, Logo } from "./Icons";
import { ImportSheet } from "./ImportSheet";
import { Insights } from "./Insights";
import { Landing } from "./Landing";
import { MapColumns } from "./MapColumns";
import { QuickSetup } from "./QuickSetup";
import { Settings } from "./Settings";
import { TabBar, type View } from "./TabBar";
import { Today } from "./Today";

const MAX_BYTES = 5 * 1024 * 1024;
const REV_KEY = "cashcast.sync.rev";
const PASS_KEY = "cashcast.sync.pass";

export default function App() {
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState<Lang>("en");
  const [state, setState] = useState<State | null>(null);
  const [draft, setDraft] = useState<State | null>(null);
  const [draftMeta, setDraftMeta] = useState<{ bank: string | null; txns: Txn[]; isEditOnly: boolean }>({ bank: null, txns: [], isEditOnly: false });
  const [table, setTable] = useState<string[][] | null>(null);
  const [view, setView] = useState<View>("today");
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [today, setToday] = useState("");
  const [setup, setSetup] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncPass, setSyncPassState] = useState("");
  const [pendingAfford, setPendingAfford] = useState<AffordQuery | null>(null);

  const syncRevRef = useRef<number>(0);
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [preview, setPreview] = useState<Weather>("sunny");
  useEffect(() => {
    if (state || draft || table || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const seq: Weather[] = ["sunny", "cloudy", "rain", "sunny", "storm", "cloudy"];
    let i = 0;
    const id = setInterval(() => setPreview(seq[++i % seq.length]), 3200);
    return () => clearInterval(id);
  }, [state, draft, table]);

  const t = tr(lang);
  const plan: PlanTier = user?.plan ?? "free";

  const decodeRemoteBlob = useCallback(async (payload: string, encrypted: boolean, pass: string): Promise<State | null> => {
    if (encrypted || isEncryptedPayload(payload)) {
      if (!pass) return null;
      const pt = await decryptPayload(payload, pass);
      return validate(JSON.parse(pt));
    }
    return validate(JSON.parse(payload));
  }, []);

  const pushStateToCloud = useCallback(
    async (s: State, pass: string, retry = true) => {
      try {
        setSyncStatus(lang === "zh" ? "同步中…" : "Syncing…");
        const rawJson = JSON.stringify(s);
        const encrypted = pass.length > 0;
        const payload = encrypted ? await encryptPayload(rawJson, pass) : rawJson;
        const res = await fetch("/api/sync", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rev: syncRevRef.current, encrypted, payload }),
        });
        if (res.ok) {
          const j = (await res.json()) as { rev: number };
          syncRevRef.current = j.rev;
          try {
            localStorage.setItem(REV_KEY, String(j.rev));
          } catch {
            /* ignore */
          }
          setSyncStatus(lang === "zh" ? "已同步到云端" : "Synced to cloud");
          return;
        }
        if (res.status === 409 && retry) {
          const j = (await res.json()) as { current?: { rev: number; encrypted: boolean; payload: string } };
          if (j.current) {
            syncRevRef.current = j.current.rev;
            const remote = await decodeRemoteBlob(j.current.payload, j.current.encrypted, pass).catch(() => null);
            if (remote) {
              const merged = mergeCloudStates(s, remote);
              setState(merged);
              save(merged);
              await pushStateToCloud(merged, pass, false);
              return;
            }
          }
        }
        setSyncStatus(lang === "zh" ? "云同步暂时不可用（本地已保存）" : "Cloud sync unavailable (saved locally)");
      } catch {
        setSyncStatus(lang === "zh" ? "离线状态（本地已保存）" : "Offline (saved locally)");
      }
    },
    [decodeRemoteBlob, lang],
  );

  const pullAndMergeCloud = useCallback(
    async (localState: State | null, pass: string) => {
      try {
        setSyncStatus(lang === "zh" ? "正在拉取云端数据…" : "Checking cloud sync…");
        const res = await fetch("/api/sync", { cache: "no-store" });
        if (!res.ok) {
          setSyncStatus(null);
          return;
        }
        const j = (await res.json()) as { rev: number; encrypted: boolean; payload: string | null };
        syncRevRef.current = j.rev ?? 0;
        try {
          localStorage.setItem(REV_KEY, String(syncRevRef.current));
        } catch {
          /* ignore */
        }
        if (!j.payload) {
          if (localState && localState.source !== "demo") {
            await pushStateToCloud(localState, pass);
          } else {
            setSyncStatus(lang === "zh" ? "云同步已就绪" : "Cloud sync ready");
          }
          return;
        }
        if (j.encrypted && !pass) {
          setSyncStatus(lang === "zh" ? "云端已加密：请在设置中输入同步口令解密" : "Cloud backup is encrypted: enter your passphrase in Settings");
          return;
        }
        const remote = await decodeRemoteBlob(j.payload, j.encrypted, pass).catch(() => null);
        if (!remote) {
          setSyncStatus(lang === "zh" ? "同步口令不正确，无法解密云端快照" : "Could not decrypt cloud snapshot — check passphrase");
          return;
        }
        const next = localState && localState.source !== "demo" ? mergeCloudStates(localState, remote) : remote;
        setState(next);
        save(next);
        setSyncStatus(lang === "zh" ? "已与云端同步" : "Synced with cloud");
      } catch {
        setSyncStatus(null);
      }
    },
    [decodeRemoteBlob, lang, pushStateToCloud],
  );

  useEffect(() => {
    const l = initialLang();
    setLangState(l);
    const loaded = load();
    setState(loaded);
    setToday(todayISO());

    let savedPass = "";
    try {
      syncRevRef.current = Number(localStorage.getItem(REV_KEY) ?? "0") || 0;
      savedPass = localStorage.getItem(PASS_KEY) ?? "";
      setSyncPassState(savedPass);
    } catch {
      /* ignore */
    }

    const q = new URLSearchParams(window.location.search);
    const billing = q.get("billing");
    if (billing === "success") {
      setBanner(l === "zh" ? "欢迎升级 Cashcast Pro！多账户、实时汇率、加密云同步与不限次 AI 已生效。" : "Welcome to Cashcast Pro! Multi-account FX, cloud sync, 90-day forecast, and unlimited AI are now active.");
      window.history.replaceState(null, "", window.location.pathname);
    } else if (billing === "portal") {
      window.history.replaceState(null, "", window.location.pathname);
    }

    setReady(true);

    // Load optional account session silently without blocking offline local-first startup
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { user?: SessionUser | null } | null) => {
        if (j?.user) {
          setUser(j.user);
          if (j.user.plan === "pro") pullAndMergeCloud(loaded, savedPass);
        }
      })
      .catch(() => {
        /* offline or unauthenticated */
      });

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        /* app still works online */
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  const setLang = (l: Lang) => {
    setLangState(l);
    saveLang(l);
  };

  const setSyncPass = (pass: string) => {
    setSyncPassState(pass);
    try {
      if (pass) localStorage.setItem(PASS_KEY, pass);
      else localStorage.removeItem(PASS_KEY);
    } catch {
      /* ignore */
    }
  };

  const go = useCallback((v: View) => {
    setView(v);
    window.scrollTo({ top: 0 });
  }, []);

  const commit = useCallback(
    (s: State) => {
      const stamped: State = { ...s, v: 3, updatedAt: Date.now() };
      setState(stamped);
      save(stamped);
      if (user?.plan === "pro" && stamped.source !== "demo") {
        if (pushTimerRef.current) clearTimeout(pushTimerRef.current);
        pushTimerRef.current = setTimeout(() => {
          pushStateToCloud(stamped, syncPass);
        }, 1200);
      }
    },
    [pushStateToCloud, syncPass, user?.plan],
  );

  const takeTxns = useCallback(
    (txns: ReturnType<typeof parseCSV>["txns"], bank: string | null = null) => {
      if (txns.length < 5) {
        setError("few");
        return;
      }
      setError(null);
      setTable(null);
      setImportOpen(false);
      setDraftMeta({ bank, txns, isEditOnly: false });
      setDraft({ ...fromTxns(txns, todayISO(), "csv"), ...(state?.currency ? { currency: state.currency } : {}) });
    },
    [state?.currency],
  );

  const readFile = useCallback(
    async (file: File) => {
      setError(null);
      if (file.size > MAX_BYTES) return setError("big");
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const r = isXlsx(bytes) ? parseTable(await readXlsx(bytes)) : parseCSV(bytes);
        if (!r.mapping) {
          setTable(r.table);
          return;
        }
        takeTxns(r.txns, r.bank);
      } catch {
        setError("read");
      }
    },
    [takeTxns],
  );

  const readText = (text: string) => {
    try {
      takeTxns(parsePasted(text), null);
    } catch {
      setError("read");
    }
  };

  const sample = () => {
    const d = todayISO();
    const txns = parseCSV(sampleCSV(d)).txns;
    const s = fromTxns(txns, d, "demo");
    // Pre-populate historical categorized entries (older than last 7 days) so Insights Analytics shines
    // while keeping the Last 7 days bar fresh for daily logging.
    const cutoff = addDays(d, -8);
    const histEntries = entriesFromTxns(txns, s.items, d, "CAD").filter((e) => e.date <= cutoff);
    setDraft(null);
    setTable(null);
    setView("today");
    commit({ ...s, entries: histEntries });
  };

  // Drag-and-drop CSV/XLSX anywhere
  const depth = useRef(0);
  useEffect(() => {
    const hasFile = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
    const enter = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      depth.current++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFile(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(false);
    };
    const overFn = (e: DragEvent) => hasFile(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(false);
      const f = e.dataTransfer?.files?.[0];
      if (f) readFile(f);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", overFn);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", overFn);
      window.removeEventListener("drop", drop);
    };
  }, [readFile]);

  const fileInput = useRef<HTMLInputElement>(null);
  const pick = () => fileInput.current?.click();
  const input = (
    <input
      ref={fileInput}
      type="file"
      accept=".csv,text/csv,.txt,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      hidden
      data-testid="file"
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) readFile(f);
        e.target.value = "";
      }}
    />
  );

  const errorText =
    error === "big"
      ? t("That file is over 5 MB. Export a shorter date range.", "文件超过 5 MB，请导出短一点的时间段。")
      : error === "few"
        ? t("Fewer than 5 transactions found. Export at least 2–3 months.", "交易少于 5 笔，请至少导出 2–3 个月。")
        : error === "read"
          ? t("Couldn't read that. Try copying a few more rows, or a CSV file.", "没能识别，试试多复制几行，或者用 CSV 文件。")
          : null;

  const importSheet = importOpen && (
    <ImportSheet
      lang={lang}
      error={errorText}
      onClose={() => {
        setImportOpen(false);
        setError(null);
      }}
      onFile={pick}
      onText={readText}
    />
  );

  const authSheet = authOpen && (
    <AuthSheet
      lang={lang}
      onClose={() => setAuthOpen(false)}
      onAuth={(u) => {
        setUser(u);
        if (u.plan === "pro") pullAndMergeCloud(state, syncPass);
      }}
    />
  );

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setUser(null);
    setSyncStatus(null);
  };

  const handleDeleteAccount = async () => {
    await fetch("/api/auth/me", { method: "DELETE" }).catch(() => undefined);
    setUser(null);
    setSyncStatus(null);
    setBanner(t("Cloud account permanently deleted. Local data remains on this device until you wipe it.", "云端账号与同步数据已永久删除；本机数据仍保留直到你手动清空。"));
  };

  if (!ready) return <main className="shell" />;

  setCurrency(draft?.currency ?? state?.currency);

  const foot = (
    <footer className="foot">
      <span>{t("A cash-flow calculator, not financial advice.", "现金流计算工具，不构成财务建议。")}</span>
      <nav>
        <a href="/pricing">{t("Pricing", "定价")}</a>
        <a href="/privacy">{t("Privacy", "隐私")}</a>
        <a href="/terms">{t("Terms", "条款")}</a>
        <a href="/refund">{t("Refunds", "退款")}</a>
        <button className="link" onClick={() => setLang(lang === "zh" ? "en" : "zh")} lang={lang === "zh" ? "en" : "zh"}>
          {lang === "zh" ? "English" : "中文"}
        </button>
      </nav>
    </footer>
  );

  const dropShade = over && (
    <div className="drop-shade" aria-hidden="true">
      <span>{t("Drop to forecast", "松手生成预报")}</span>
    </div>
  );

  if (table) {
    return (
      <main className="shell">
        {input}
        {dropShade}
        <MapColumns table={table} lang={lang} onCancel={() => setTable(null)} onDone={(m: Mapping) => takeTxns(sorted(toTxns(table, m)), null)} />
        {errorText && <p className="error" role="alert">{errorText}</p>}
        {foot}
      </main>
    );
  }

  if (draft) {
    const hasExisting = !draftMeta.isEditOnly && !!state && state.source !== "demo";
    return (
      <main className="shell">
        {input}
        {dropShade}
        <Confirm
          draft={draft}
          lang={lang}
          bankName={draftMeta.bank}
          hasExisting={hasExisting}
          onCancel={() => setDraft(null)}
          onDone={(s, mode) => {
            setDraft(null);
            setView("today");
            if (draftMeta.isEditOnly) {
              commit(s);
              return;
            }
            if (state && state.source !== "demo") {
              commit(mergeImportedState(state, s, todayISO(), { mode, bankName: draftMeta.bank }, draftMeta.txns));
            } else {
              const entries = draftMeta.txns.length ? entriesFromTxns(draftMeta.txns, s.items, todayISO(), s.currency) : [];
              commit({ ...s, v: 3, entries });
            }
          }}
        />
        {foot}
      </main>
    );
  }

  if (!state && setup) {
    return (
      <main className="shell">
        <QuickSetup
          lang={lang}
          today={today}
          onCancel={() => setSetup(false)}
          onDone={(s) => {
            setSetup(false);
            setView("today");
            commit(s);
          }}
        />
        {foot}
      </main>
    );
  }

  if (!state) {
    return (
      <main className="shell wide">
        {input}
        {dropShade}
        {importSheet}
        {authSheet}
        {banner && (
          <p className="pp-msg" role="status">
            {banner}
          </p>
        )}
        <Landing
          lang={lang}
          setLang={setLang}
          preview={preview}
          over={over}
          errorText={errorText}
          importOpen={importOpen}
          user={user}
          onStart={() => setSetup(true)}
          onImport={() => setImportOpen(true)}
          onSample={sample}
          onOpenAuth={() => setAuthOpen(true)}
        />
        {foot}
      </main>
    );
  }

  return (
    <main className="shell has-tabbar">
      {input}
      {dropShade}
      {importSheet}
      {authSheet}
      <header className="top">
        <button className="brand" onClick={() => setView("today")} aria-label="Cashcast">
          <Logo /> <span className="brand-word">Cashcast</span>
          {plan === "pro" && <span className="tag pro-tag">Pro</span>}
        </button>
        <nav className="tabs" aria-label={t("Views", "视图")}>
          <button aria-current={view === "today" ? "page" : undefined} onClick={() => setView("today")}>
            {t("Today", "今天")}
          </button>
          <button aria-current={view === "forecast" ? "page" : undefined} onClick={() => setView("forecast")}>
            {t("Forecast", "预报")}
          </button>
          <button aria-current={view === "insights" ? "page" : undefined} onClick={() => setView("insights")} data-testid="tab-insights">
            {t("AI & Stats", "分析 AI")}
          </button>
          <button aria-current={view === "goals" ? "page" : undefined} onClick={() => setView("goals")}>
            {t("Goals", "存钱")}
          </button>
          <button aria-current={view === "accounts" ? "page" : undefined} onClick={() => setView("accounts")} data-testid="tab-accounts">
            {t("Accounts", "账户")}
          </button>
          <button aria-current={view === "subs" ? "page" : undefined} onClick={() => setView("subs")}>
            {t("Subs", "订阅")}
          </button>
          <button className="icon" aria-label={t("Settings", "设置")} aria-current={view === "settings" ? "page" : undefined} onClick={() => setView("settings")}>
            <Gear />
          </button>
        </nav>
      </header>

      {banner && (
        <p className="pp-msg" role="status">
          {banner}
        </p>
      )}

      {state.source === "demo" && (
        <div className="demo-bar">
          <span>{t("Sample data", "示例数据")}</span>
          <button
            className="link"
            onClick={() => {
              wipe();
              setState(null);
              setSetup(true);
            }}
          >
            {t("Use my own numbers", "换成我自己的")}
          </button>
        </div>
      )}

      {errorText && (
        <p className="error" role="alert">
          {errorText}
        </p>
      )}

      {view === "today" && <Today state={state} today={today} lang={lang} onChange={commit} go={go} />}
      {view === "forecast" && (
        <ForecastView
          state={state}
          today={today}
          lang={lang}
          plan={plan}
          onChange={commit}
          onAskAfford={(q) => {
            setPendingAfford(q);
            go("insights");
          }}
        />
      )}
      {view === "insights" && (
        <Insights
          state={state}
          today={today}
          lang={lang}
          plan={plan}
          initialAfford={pendingAfford}
          onClearInitialAfford={() => setPendingAfford(null)}
          onChange={commit}
        />
      )}
      {view === "goals" && <Goals state={state} today={today} lang={lang} plan={plan} onChange={commit} />}
      {view === "accounts" && <Accounts state={state} today={today} lang={lang} plan={plan} onChange={commit} />}
      {view === "subs" && <Graveyard state={state} lang={lang} onChange={commit} />}
      {view === "settings" && (
        <Settings
          state={state}
          lang={lang}
          today={today}
          user={user}
          plan={plan}
          syncStatus={syncStatus}
          syncPass={syncPass}
          onSetSyncPass={setSyncPass}
          onSyncNow={() => pullAndMergeCloud(state, syncPass)}
          onOpenAuth={() => setAuthOpen(true)}
          onSignOut={handleSignOut}
          onDeleteAccount={handleDeleteAccount}
          onChange={commit}
          onEdit={() => {
            setDraftMeta({ bank: null, txns: [], isEditOnly: true });
            setDraft(state);
          }}
          onImportCSV={() => setImportOpen(true)}
          onWipe={() => {
            wipe();
            setState(null);
            setView("today");
          }}
        />
      )}
      {foot}
      <TabBar view={view} go={go} lang={lang} setLang={setLang} />
    </main>
  );
}
