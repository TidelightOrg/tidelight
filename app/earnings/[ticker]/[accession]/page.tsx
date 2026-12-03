import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { earningsCompany, earningsFilingLink } from "@/lib/earnings-filings";
import styles from "./brief.module.css";

export const dynamic = "force-dynamic";
export const metadata = { title: "Earnings evidence brief | Tidelight" };

export default async function EarningsBriefPage({ params }: { params: Promise<{ ticker: string; accession: string }> }) {
  const { ticker, accession } = await params;
  const company = earningsCompany(ticker);
  const filingLink = company && earningsFilingLink(company, accession);
  if (!company || !filingLink) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.from("earnings_filings").select("filed_at,accepted_at").eq("accession", accession).eq("ticker", ticker).maybeSingle();
  if (error) return <main className="content-wrap inner-page"><h1>Earnings brief unavailable</h1><p>Try again in a moment.</p><Link href="/notifications">Back to notifications</Link></main>;
  if (!data) notFound();
  const accepted = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(data.accepted_at));
  const question = `Explain what changed in ${company.name} (${ticker}) earnings from the SEC filing accepted ${data.filed_at}. Use ${filingLink} and the earnings release attached to it. Cite reported numbers, distinguish guidance and market reaction, and say what you cannot verify. Focus on ${company.focus}.`;

  return <main className={`content-wrap inner-page ${styles.brief}`}>
    <nav aria-label="Earnings brief"><Link href="/notifications">← Notifications</Link></nav>
    <header>
      <p className="eyebrow">EARNINGS BRIEF · {ticker}</p>
      <h1>{company.name} reported earnings</h1>
      <p className={styles.date}>SEC accepted <time dateTime={data.accepted_at}>{accepted} UTC</time></p>
    </header>
    <section aria-labelledby="confirmed"><h2 id="confirmed">What’s confirmed</h2>
      <p>The company filed a Form 8-K under Item 2.02, Results of Operations and Financial Condition. The original SEC filing links to the company’s exhibits.</p>
      <a href={filingLink} target="_blank" rel="noreferrer">Read the SEC filing ↗</a>
    </section>
    <section aria-labelledby="relevance"><h2 id="relevance">Why you might care</h2>
      <p>If you follow {ticker} or an instrument linked to it, compare {company.focus} with the prior period before drawing conclusions.</p>
    </section>
    <section aria-labelledby="unknown"><h2 id="unknown">What isn’t verified here</h2>
      <p>This alert verifies the filing, not whether results beat expectations, why price moved, or how a linked instrument reacted.</p>
      <Link className="primary-link" href={{ pathname: "/flow", query: { q: question } }}>Investigate in Research Desk ↗</Link>
    </section>
  </main>;
}
