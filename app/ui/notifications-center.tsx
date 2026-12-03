"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

type Notice = { id: string; kind: string; title: string; body: string; read_at: string | null; created_at: string; href?: string };
type Preferences = { alert_on_signal: boolean; alert_on_fill: boolean; daily_summary: boolean; nightwatch_analysis: boolean; nightwatch_signals: boolean; nightwatch_fills: boolean; nightwatch_risks: boolean; nightwatch_research: boolean; nightwatch_daily_summary: boolean };
const defaults: Preferences = { alert_on_signal: true, alert_on_fill: true, daily_summary: true, nightwatch_analysis: true, nightwatch_signals: true, nightwatch_fills: true, nightwatch_risks: true, nightwatch_research: true, nightwatch_daily_summary: true };
const groups: { title: string; description: string; items: { key: keyof Preferences; label: string; detail: string; email?: boolean }[] }[] = [
  { title: "In-app activity", description: "Choose which Nightwatch updates appear in your notification inbox.", items: [{ key: "alert_on_signal", label: "Paper signals", detail: "When Nightwatch records a non-hold decision." }, { key: "alert_on_fill", label: "Paper fills", detail: "When a simulated order is filled." }, { key: "daily_summary", label: "Daily summary", detail: "A daily recap of paper decisions and guardrails." }] },
  { title: "Email delivery", description: "Optional email updates for the Nightwatch events you select.", items: [{ key: "nightwatch_analysis", label: "Analysis complete", detail: "A private email for every completed Nightwatch analysis, including safe holds.", email: true }, { key: "nightwatch_signals", label: "Nightwatch signals", detail: "Tradeable and hold decisions from your paper agent.", email: true }, { key: "nightwatch_fills", label: "Paper fills", detail: "Simulated order fills and position updates.", email: true }, { key: "nightwatch_risks", label: "Risk reviews", detail: "Guardrail blocks and risk-related changes.", email: true }, { key: "nightwatch_research", label: "Linked research briefs", detail: "Briefs connected to your Nightwatch schedule.", email: true }, { key: "nightwatch_daily_summary", label: "Daily summary", detail: "Your daily Nightwatch activity recap.", email: true }] },
];
export function NotificationPreferences({ signedIn }: { signedIn: boolean }) {
  const [prefs, setPrefs] = useState(defaults);
  const [emailAvailable, setEmailAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    fetch("/api/nightwatch/preferences", { cache: "no-store" }).then(async response => {
      if (!response.ok) return;
      const data = await response.json() as Preferences & { email_delivery_available?: boolean };
      if (current) { setPrefs({ ...defaults, ...data }); setEmailAvailable(Boolean(data.email_delivery_available)); }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [signedIn]);
  async function save(key: keyof Preferences, value: boolean) {
    const before = prefs;
    const next = { ...before, [key]: value };
    setPrefs(next); setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/nightwatch/preferences", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) });
      if (!response.ok) { setPrefs(before); const data = await response.json().catch(() => ({})) as { error?: string }; setMessage(data.error ?? "Could not save this preference."); }
      else setMessage("Saved");
    } catch { setPrefs(before); setMessage("Could not save this preference."); }
    finally { setBusy(false); }
  }
  if (!signedIn) return <section className="notification-settings"><div className="notification-settings-head"><div><h2>Notifications</h2><p>Sign in to manage inbox and email preferences.</p></div><Link href="/login">Sign in ↗</Link></div></section>;
  return <section className="notification-settings"><div className="notification-settings-head"><div><h2>Notifications</h2><p>Choose which updates arrive in your inbox or by email.</p></div><Link href="/nightwatch">Nightwatch ↗</Link></div>{groups.map(group => <section className="notification-pref-group" key={group.title}><header><div><h3>{group.title}</h3><p>{group.description}</p></div><span className="notification-channel-pill">{group.title === "Email delivery" ? emailAvailable ? "EMAIL READY" : "EMAIL NOT CONFIGURED" : "IN YOUR INBOX"}</span></header>{group.items.map(item => <label className="notification-pref-row" key={item.key}><span><b>{item.label}</b><small>{item.detail}</small></span><input type="checkbox" checked={prefs[item.key]} disabled={busy} onChange={event => void save(item.key, event.target.checked)} aria-label={item.label} /></label>)}</section>)}{message ? <p className="notification-save-message" role="status">{message}</p> : null}</section>;
}
export default function NotificationsCenter({ signedIn, initialTab = "all" }: { signedIn: boolean; initialTab?: "all" | "settings" }) {
  const [tab, setTab] = useState<"all" | "unread" | "settings">(initialTab);
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    if (!signedIn) return;
    let current = true;
    fetch("/api/notifications", { cache: "no-store" }).then(async noticeResponse => {
      if (!current) return;
      if (noticeResponse.ok) { const data = await noticeResponse.json() as { notifications?: Notice[] }; if (current) setNotices(data.notifications ?? []); }
    }).catch(() => undefined);
    return () => { current = false; };
  }, [signedIn]);
  const unread = useMemo(() => notices.filter((item) => !item.read_at), [notices]);
  const shown = tab === "unread" ? unread : notices;
  async function markRead(id?: string) { const response = await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { id } : { all: true }) }); if (response.ok) { setNotices(items => items.map(item => id ? item.id === id ? { ...item, read_at: new Date().toISOString() } : item : { ...item, read_at: item.read_at ?? new Date().toISOString() })); } }
  return <main className="content-wrap inner-page notification-center">
    <header className="notification-hero"><div><span className="eyebrow">TIDELIGHT / NOTIFICATION CENTER</span><h1>Stay close to <em>the signal.</em></h1><p>Your account activity and delivery preferences, managed in one place.</p></div><div className="notification-hero-count"><span>UNREAD</span><b>{unread.length}</b><small>notifications</small></div></header>
    <nav className="notification-tabs" aria-label="Notification center views"><button className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All activity <b>{notices.length}</b></button><button className={tab === "unread" ? "active" : ""} onClick={() => setTab("unread")}>Unread <b>{unread.length}</b></button><button className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>Delivery settings</button>{tab !== "settings" && unread.length > 0 ? <button className="notification-mark-all" onClick={() => void markRead()}>Mark all read</button> : null}</nav>
    {!signedIn ? <section className="notification-empty"><span className="eyebrow">PRIVATE TO YOUR ACCOUNT</span><h2>Sign in to see your activity.</h2><p>Notifications and delivery preferences are attached to your Tidelight account.</p><Link className="primary-link" href="/login">Sign in <span>↗</span></Link></section> : tab === "settings" ? <NotificationPreferences signedIn={signedIn} /> : <section className="notification-feed">{shown.length ? shown.map(item => <article className={`notification-item${item.read_at ? " read" : " unread"}`} key={item.id}><div className={`notification-item-mark ${item.kind === "security" ? "security" : item.kind === "fill" ? "fill" : "signal"}`} aria-hidden="true">{item.kind === "security" ? "⌑" : item.kind === "fill" ? "↗" : "◌"}</div><div className="notification-item-copy"><span className="eyebrow">{item.kind === "security" ? "ACCOUNT SECURITY" : item.kind === "earnings" ? "WATCHLIST EARNINGS" : item.kind === "summary" ? "DAILY SUMMARY" : item.kind === "fill" ? "PAPER EXECUTION" : "NIGHTWATCH"}</span><h2>{item.title}</h2><p>{item.body}</p>{item.kind === "earnings" && item.href ? <p><Link href={item.href}>Open evidence brief ↗</Link></p> : null}<time dateTime={item.created_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}</time></div>{!item.read_at ? <button className="notification-read-button" onClick={() => void markRead(item.id)}>Mark read</button> : <span className="notification-read-label">READ</span>}</article>) : <div className="notification-empty"><span className="eyebrow">ALL CAUGHT UP</span><h2>{tab === "unread" ? "No unread notifications." : "Your Tidelight activity will appear here."}</h2><p>Watchlist earnings, Nightwatch activity, and account security updates appear here.</p><Link href="/nightwatch" className="secondary-account-link">Open Nightwatch ↗</Link></div>}</section>}
  </main>;
}
