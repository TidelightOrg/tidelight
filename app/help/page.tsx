import Link from "next/link";
import styles from "./help.module.css";

const sections = [
  { title: "Research workflow", items: [
    ["What is Tidelight?", "Tidelight is a research desk for tokenized US equities. It connects market context, source-led research, issuer exposure, scenarios, and paper-first trading controls."],
    ["Where can I learn the full workflow?", "Read the Tidelight handbook for detailed walkthroughs and feature documentation."],
    ["Can Tide place trades or change settings?", "No. Tide can explain product features and point you to the right page. You remain responsible for every trading decision and order confirmation."],
  ] },
  { title: "Account and security", items: [
    ["Where do I edit my profile?", "Open Account Center → My info to update your display name, profile photo, and community username."],
    ["How do I protect my account?", "Open Account Center → Security to set up authenticator MFA and review passkey availability. Sensitive live actions have additional checks."],
    ["How do I delete saved research?", "Use the relevant workspace, such as Saved briefs or Watchlist, to manage account-saved records. Storage management clears only local browser data."],
  ] },
];

const paths = [
  {
    title: "Get started",
    detail: "Try the guide’s sample question. In Mini, check a public source. In Full, compare sources.",
    href: "/guide",
  },
  {
    title: "Check service status",
    detail: "See which services are reporting issues and review recent incidents.",
    href: "/status",
  },
  {
    title: "Return to sign-in",
    detail: "Sign-in interrupted? Wait a moment and retry. If your link expired, request a new one and open it on this device.",
    href: "/login",
  },
];

function Wayfinder() {
  return <svg viewBox="0 0 204 160" aria-hidden="true" fill="none" stroke="#9dd7ca" strokeWidth="2">
    <circle cx="88" cy="80" r="68" strokeDasharray="1 7" strokeWidth="4" opacity=".65"/>
    <circle cx="88" cy="80" r="52" opacity=".4"/>
    <path d="M20 80h120M88 12v136" opacity=".4"/>
    <path d="M88 80h36c22 0 17-54 40-54h22M88 80h98M124 80c22 0 17 54 40 54h22"/>
    {[26, 80, 134].map(y => <circle key={y} cx="186" cy={y} r="6" fill="#103639"/>)}
    <path d="m57 111 19-43 43-19-19 43Z" fill="#a9e8d8" stroke="#082a31"/>
    <path d="m76 68 43-19-19 43Z" fill="#ffcb7b" stroke="#082a31"/>
    <circle cx="88" cy="80" r="5" fill="#082a31" stroke="none"/>
  </svg>;
}

export default function HelpPage() {
  return <div className={`content-wrap inner-page ${styles.help}`}>
    <header>
      <h1>Help Center</h1>
    </header>
    <nav className={styles.paths} aria-labelledby="help-paths">
      <div className={styles.signpost}>
        <h2 id="help-paths">What do you need?</h2>
        <Wayfinder />
      </div>
      <ul>
        {paths.map(({ title, detail, href }) => <li key={href}>
          <Link href={href} prefetch={false} aria-describedby={`help-${href.slice(1)}`}>
            <strong>{title}</strong>
            <span aria-hidden="true" />
          </Link>
          <p id={`help-${href.slice(1)}`}>{detail}</p>
        </li>)}
      </ul>
    </nav>
    <div className={styles.links}>
      <Link href="https://docs.tidelight.app" target="_blank" rel="noopener noreferrer">Open the handbook</Link>
      <Link href="/contact">Contact support</Link>
    </div>
    {sections.map(({ title, items }) => <section key={title}>
      <h2>{title}</h2>
      <div className="help-faq-list">
        {items.map(([question, answer]) => <details key={question}>
          <summary>{question}<span aria-hidden="true">+</span></summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </section>)}
  </div>;
}
