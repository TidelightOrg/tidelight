import type { Metadata } from "next";
import Link from "next/link";
import styles from "./guide.module.css";
import TidelightAnimatedMark from "@/app/ui/tidelight-animated-mark";

export const metadata: Metadata = {
  title: "Start here | Tidelight",
  description: "A plain-language guide to asking a research question, checking its sources, and exploring Tidelight's optional tools.",
};

const sampleQuestion = "What changed in NVIDIA's most recent earnings, and what remains unclear?";
const sampleResearchHref = { pathname: "/research", query: { symbol: "NVDA", question: sampleQuestion } };

const quickSteps = [
  { number: "01", title: "Ask in your own words", body: "Try: What changed in NVIDIA’s latest earnings? You do not need a ticker symbol or special financial language." },
  { number: "02", title: "Choose a source to read", body: "Choose an official company release or filing from the suggested links. Tidelight reads the page and checks each displayed quote against its text." },
  { number: "03", title: "Check what the source says", body: "Open the original page and read each quote in context. A matched quote does not prove a claim is true, and one source may not tell the whole story." },
];

const useCases = [
  {
    number: "01",
    label: "START HERE",
    title: "Understand a company update",
    description: "A company reports earnings or shares news. You want to know what it said and what is still uncertain.",
    steps: ["Ask one question about the announcement.", "Choose an official source from the suggestions.", "Read the matched quotes in the original page."],
    href: sampleResearchHref,
    action: "Try the example question",
    tone: "mint",
  },
  {
    number: "02",
    label: "OPTIONAL · STRATEGY LAB",
    title: "Test a simple rule on past prices",
    description: "Explore how a basic strategy would have behaved on historical market data and see the assumptions behind the result.",
    steps: ["Choose a supported market and time period.", "Review the test and the later period separately.", "Remember that past results do not predict future results."],
    href: "/strategies",
    action: "Explore strategy testing",
    tone: "blue",
  },
  {
    number: "03",
    label: "OPTIONAL · NIGHTWATCH",
    title: "Observe a market check without trading",
    description: "Record a paper-only market review using completed price data and risk limits you choose.",
    steps: ["Check that the market data is available and current.", "Choose limits and keep scheduled checks paused until ready.", "Review or pause the monitor whenever you like."],
    href: "/nightwatch",
    action: "See Nightwatch controls",
    tone: "amber",
  },
];

const glossary = [
  { term: "Tokenized stock", meaning: "A digital token designed to track a company's shares. Its price, trading hours, and available buyers can differ from the regular share." },
  { term: "Source", meaning: "An article, company announcement, filing, or data provider used to support a statement." },
  { term: "Inference", meaning: "An interpretation based on sources. It is a reasoned view, not a directly reported fact." },
  { term: "Historical test", meaning: "A replay of a strategy on past prices. It shows what the rule would have done under chosen assumptions, not what it will do next." },
  { term: "Paper decision", meaning: "A recorded simulation for review. It does not use real money or send a real order." },
];

export default function GuidePage() {
  return <div className={`content-wrap inner-page ${styles.page}`}>
    <header className={styles.hero}>
      <div className={styles.heroCopy}>
        <div className="eyebrow"><span className="eyebrow-line"/> TIDELIGHT / GET STARTED</div>
        <h1>Understand what happened.<br/><span>See the sources for yourself.</span></h1>
        <p>Start with a question and a public source. Tidelight reads the page, finds matching passages, and shows what remains unclear.</p>
        <div className={styles.heroActions}><Link className="primary-link" href={sampleResearchHref}>Try an example question <span>↗</span></Link><Link className={styles.quietLink} href="#usecases-title">See other ways to use Tidelight <span>↓</span></Link></div>
      </div>
      <aside className={styles.promise} aria-label="What to expect from Tidelight">
        <span className={styles.promiseIcon}><TidelightAnimatedMark /></span>
        <span className="eyebrow small-eyebrow">NO FINANCE EXPERIENCE NEEDED</span>
        <b>Start with one question.</b>
        <p>Read the research, check the sources, and choose whether to continue.</p>
        <span className={styles.promiseTag}>RESEARCH DOES NOT PLACE ORDERS</span>
      </aside>
    </header>

    <section className={styles.quickstart} aria-labelledby="quickstart-title">
      <div className={styles.sectionHead}><div><span className="eyebrow small-eyebrow">YOUR FIRST RESEARCH NOTE</span><h2 id="quickstart-title">Ask. Check. Decide.</h2></div><p>You can write a question the same way you would ask a person. No special terms are needed.</p></div>
      <ol className={styles.steps}>{quickSteps.map((step) => <li key={step.number}><span className={styles.stepNumber}>{step.number}</span><div><h3>{step.title}</h3><p>{step.body}</p></div></li>)}</ol>
    </section>

    <section className={styles.useCases} aria-labelledby="usecases-title">
      <div className={styles.sectionHead}><div><span className="eyebrow small-eyebrow">OPTIONAL NEXT STEPS</span><h2 id="usecases-title">More ways to use Tidelight.</h2></div><p>Research is a good place to begin. You can ignore the other tools until you need them.</p></div>
      <div className={styles.caseGrid}>{useCases.map((item) => <article className={`${styles.caseCard} ${styles[item.tone]}`} key={item.number}>
        <div className={styles.caseTop}><span>{item.number}</span><small>{item.label}</small></div>
        <h3>{item.title}</h3><p className={styles.caseDescription}>{item.description}</p>
        <ul>{item.steps.map((step) => <li key={step}>{step}</li>)}</ul>
        <Link href={item.href}>{item.action} <span>↗</span></Link>
      </article>)}</div>
    </section>

    <section className={styles.truth} aria-labelledby="truth-title">
      <div><span className="eyebrow small-eyebrow">A FEW THINGS TO KEEP IN MIND</span><h2 id="truth-title">Useful context.<br/><span>Not a promise.</span></h2></div>
      <div className={styles.truthList}>
        <p><b>Sources:</b> Links show where information came from. Check the original because a source may be incomplete or wrong.</p>
        <p><b>Prices:</b> Market data can be delayed or unavailable. Check the time shown beside it.</p>
        <p><b>Historical tests:</b> Past results depend on the data and settings. They do not tell you what will happen next.</p>
        <p><b>Nightwatch:</b> It records simulated decisions. It does not send real orders.</p>
      </div>
    </section>

    <details className={styles.glossary}>
      <summary><span><span className="eyebrow small-eyebrow">OPTIONAL GLOSSARY</span><b>Words you may see</b></span><span className={styles.expand}>＋</span></summary>
      <dl>{glossary.map((item) => <div key={item.term}><dt>{item.term}</dt><dd>{item.meaning}</dd></div>)}</dl>
    </details>

    <footer className={styles.footerCta}><div><span className="eyebrow small-eyebrow">READY WHEN YOU ARE</span><h2>Bring one question. Check the sources.</h2></div><Link className="primary-link" href={sampleResearchHref}>Try the example question <span>↗</span></Link></footer>
  </div>;
}
