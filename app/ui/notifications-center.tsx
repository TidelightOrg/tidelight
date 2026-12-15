"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";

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
function InboxArt({ sealed = false }: { sealed?: boolean }) {
  return <svg viewBox="0 0 220 162" aria-hidden="true" fill="none" strokeLinejoin="round">
    <ellipse cx="110" cy="88" rx="96" ry="57" stroke="#83cdbd" strokeDasharray="2 6" transform="rotate(-22 110 88)" />
    <path d="M42 133V54h136v79Z" fill="#164b50" stroke="#8fdcca"/>
    {sealed ? <path d="m42 54 68 54 68-54Z" fill="#a4e0d0"/> : <>
      <path d="m42 54 68-42 68 42" fill="#66ac9d"/>
      <path d="M60 111V38h100v73Z" fill="#f7f4e3"/>
      <path d="M75 54h56M75 65h69M75 76h43" stroke="#45726c" strokeWidth="4"/>
    </>}
    <path d="M42 133V58l68 50 68-50v75Z" fill="#5cb9a9" stroke="#10373d"/>
    <path d="m42 133 68-48 68 48Z" fill="#89d9c3" stroke="#10373d"/>
    {sealed && <g stroke="#133a3a" strokeWidth="3">
      <circle cx="110" cy="91" r="18" fill="#ffcd82"/>
      <path d="M105 90v-4a5 5 0 0 1 10 0v4"/>
      <rect x="103" y="90" width="14" height="10" rx="2" fill="#133a3a"/>
    </g>}
  </svg>;
}

type InboxProps = { signedIn: boolean; initialTab?: "all" | "settings" };

export default function NotificationsCenter(props: InboxProps) {
  return <main className="content-wrap inner-page notification-center">
    <h1 className="inbox-title">Notifications</h1>
    {props.signedIn ? <PrivateInbox initialTab={props.initialTab} /> :
      <section className="inbox-panel">
        <InboxArt sealed />
        <div>
          <h2>Sign in to see your activity.</h2>
          <p>Notifications and delivery preferences are attached to your Tidelight account.</p>
          <Link href={props.initialTab === "settings" ? "/login?next=%2Fnotifications%3Fview%3Dsettings" : "/login?next=%2Fnotifications"}>Sign in</Link>
        </div>
      </section>}
  </main>;
}

function validNotice(item: Notice) {
  return item && typeof item.id === "string" && typeof item.kind === "string"
    && typeof item.title === "string" && typeof item.body === "string"
    && (item.read_at === null || (typeof item.read_at === "string" && Number.isFinite(Date.parse(item.read_at))))
    && typeof item.created_at === "string" && Number.isFinite(Date.parse(item.created_at));
}

function PrivateInbox({ initialTab = "all" }: Pick<InboxProps, "initialTab">) {
  const [tab, setTab] = useState<"all" | "unread" | "settings">(initialTab);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed" | "expired">("loading");
  const [attempt, setAttempt] = useState(0);
  const allButton = useRef<HTMLButtonElement>(null);
  const unreadButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const response = await fetch("/api/notifications", { cache: "no-store", signal });
        if (signal.aborted) return;
        if (response.status === 401) return setState("expired");
        if (!response.ok) throw new Error("Inbox unavailable");
        const data = await response.json();
        if (signal.aborted) return;
        if (!Array.isArray(data?.notifications) || !data.notifications.every(validNotice)) {
          throw new Error("Invalid inbox response");
        }
        setNotices(data.notifications);
        setState("ready");
      } catch {
        if (!signal.aborted) setState("failed");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);
  const unread = useMemo(() => notices.filter((item) => !item.read_at), [notices]);
  const shown = tab === "unread" ? unread : notices;
  async function markRead(id?: string) { const response = await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(id ? { id } : { all: true }) }); if (response.ok) { setNotices(items => items.map(item => id ? item.id === id ? { ...item, read_at: new Date().toISOString() } : item : { ...item, read_at: item.read_at ?? new Date().toISOString() })); } }
  return <>
    <nav className="notification-tabs" aria-label="Notification center views">
      <button ref={allButton} aria-pressed={tab === "all"} className={tab === "all" ? "active" : ""} onClick={() => setTab("all")}>All activity {state === "ready" && <b>{notices.length}</b>}</button>
      <button ref={unreadButton} aria-pressed={tab === "unread"} className={tab === "unread" ? "active" : ""} onClick={() => setTab("unread")}>Unread {state === "ready" && <b>{unread.length}</b>}</button>
      <button aria-pressed={tab === "settings"} className={tab === "settings" ? "active" : ""} onClick={() => setTab("settings")}>Delivery settings</button>
      {tab !== "settings" && unread.length > 0 ? <button className="notification-mark-all" onClick={() => void markRead()}>Mark all read</button> : null}
    </nav>
    {tab === "settings" ? <NotificationPreferences signedIn /> :
      state === "loading" ? <p className="inbox-loading" role="status">Loading notifications…</p> :
      state === "expired" ? <div className="inbox-panel">
        <InboxArt sealed />
        <div><div role="alert"><h2>Sign in again to load your inbox.</h2></div><Link href="/login?next=%2Fnotifications">Sign in</Link></div>
      </div> :
      state === "failed" ? <div className="inbox-panel">
        <div>
          <div role="alert"><h2>Notifications couldn’t load.</h2></div>
          <p>Your unread count is unavailable.</p>
          <button onClick={() => {
            (tab === "all" ? allButton : unreadButton).current?.focus();
            setState("loading");
            setAttempt(value => value + 1);
          }}>Try again</button>
        </div>
      </div> :
      <section className="notification-feed">{shown.length ? shown.map(item => <article className={`notification-item${item.read_at ? " read" : " unread"}`} key={item.id}><div className={`notification-item-mark ${item.kind === "security" ? "security" : item.kind === "fill" ? "fill" : "signal"}`} aria-hidden="true">{item.kind === "security" ? "⌑" : item.kind === "fill" ? "↗" : "◌"}</div><div className="notification-item-copy"><span className="eyebrow">{item.kind === "security" ? "ACCOUNT SECURITY" : item.kind === "earnings" ? "WATCHLIST EARNINGS" : item.kind === "summary" ? "DAILY SUMMARY" : item.kind === "fill" ? "PAPER EXECUTION" : "NIGHTWATCH"}</span><h2>{item.title}</h2><p>{item.body}</p>{item.kind === "earnings" && item.href ? <p><Link href={item.href}>Open evidence brief ↗</Link></p> : null}<time dateTime={item.created_at}>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.created_at))}</time></div>{!item.read_at ? <button className="notification-read-button" onClick={() => void markRead(item.id)}>Mark read</button> : <span className="notification-read-label">READ</span>}</article>) : <div className="inbox-panel">
        <InboxArt />
        {notices.length ? <div>
          <div role="status"><h2>No unread notifications.</h2></div>
          <button onClick={() => { setTab("all"); allButton.current?.focus(); }}>View all activity</button>
        </div> : <div>
          <div role="status"><h2>No recent notifications.</h2></div>
          <p>Watchlist earnings, Nightwatch activity, and account security updates appear here.</p>
          <Link href="/watchlist">Open watchlist</Link>
        </div>}
      </div>}</section>}
  </>;
}
