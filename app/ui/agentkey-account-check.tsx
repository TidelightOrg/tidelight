"use client";

import { useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";
import type { AgentKeyAccountStatus } from "@/lib/agentkey-account";

export default function AgentKeyAccountCheck() {
  const { language } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"rate_limit" | "unavailable" | null>(null);
  const [result, setResult] = useState<AgentKeyAccountStatus | null>(null);
  const chinese = language === "zh-CN";
  const text = (english: string, chineseText: string) => chinese ? chineseText : english;
  const date = new Intl.DateTimeFormat(chinese ? "zh-CN" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
  const labels = {
    available: text("Credits remaining", "尚有积分"),
    exhausted: text("Credits exhausted", "积分已用尽"),
    unknown: text("Unknown", "未知"),
    healthy: text("Healthy", "正常"),
    unhealthy: text("Unhealthy", "异常"),
    disabled: text("Category disabled", "类别已停用"),
  };

  async function check() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await fetch("/api/system/agentkey-check?mode=account", { method: "POST" });
      if (!response.ok) {
        setError(response.status === 429 ? "rate_limit" : "unavailable");
        return;
      }
      const body = (await response.json()) as { account: AgentKeyAccountStatus | null };
      if (body.account) setResult(body.account);
      else setError("unavailable");
    } catch {
      setError("unavailable");
    } finally {
      setBusy(false);
    }
  }

  return <section className="settings-card" aria-labelledby="agentkey-health-title" style={{ marginTop: 18 }}>
    <h2 id="agentkey-health-title">{text("AgentKey account health", "AgentKey 账户状态")}</h2>
    <button type="button" className="secondary-link" disabled={busy} onClick={check}>
      {busy ? text("Checking AgentKey…", "正在检查 AgentKey…") : text("Check account health", "检查账户状态")}
    </button>
    <div aria-live="polite">
      {error && <p className="settings-footnote">{error === "rate_limit"
        ? text("Account checks are limited to two per hour.", "每小时最多检查两次。")
        : text("AgentKey account health is temporarily unavailable.", "暂时无法获取 AgentKey 账户状态。")}</p>}
      {result && <dl className="settings-layout research-queue-metrics">
        <div><dt>{text("Balance", "余额")}</dt><dd>{labels[result.credits]}</dd></div>
        {(["googleNews", "yahooFinance"] as const).map(key => {
          const provider = result[key];
          return <div key={key}>
            <dt>{key === "googleNews" ? "Google News" : "Yahoo Finance"}</dt>
            <dd>{labels[provider.state]}{provider.checkedAt && <> · <time dateTime={provider.checkedAt}>{date.format(new Date(provider.checkedAt))} UTC</time></>}</dd>
          </div>;
        })}
      </dl>}
    </div>
  </section>;
}
