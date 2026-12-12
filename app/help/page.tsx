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

export default function HelpPage() {
  return <div className={`content-wrap inner-page ${styles.help}`}>
    <header>
      <h1>Help Center</h1>
      <div className={styles.links}>
        <Link href="https://docs.tidelight.app" target="_blank" rel="noopener noreferrer">Open the handbook</Link>
        <Link href="/contact">Contact support</Link>
      </div>
    </header>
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
