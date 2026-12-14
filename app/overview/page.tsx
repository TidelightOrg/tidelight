import SectionIndex from "@/app/ui/section-index";
import "./coverage.css";
import Link from "next/link";
import MarketRadar from "../ui/market-radar";
import { getBitgetMarketUniverse } from "@/lib/bitget-market";
import { createAdminClient } from "@/lib/supabase/admin";
import MarketSessionIndicator from "@/app/ui/market-session-indicator";
import TidelightAnimatedMark from "@/app/ui/tidelight-animated-mark";
import ResearchReplayShare from "@/app/ui/research-replay-share";
import CopyResearchQuestion from "@/app/ui/copy-research-question";
import TokenPulse from "@/app/ui/token-pulse";
import { getServerUser } from "@/lib/supabase/auth-user";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export default async function Overview() {
  const today = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/New_York" }).format(new Date());
  const user = await getServerUser();
  const market = await getBitgetMarketUniverse().catch(() => null);
  const radarTickers = new Set(["NVDA", "TSLA", "MSFT", "AMZN"]);
  const initialRadarAssets = market?.assets.filter((asset) => asset.isReality && radarTickers.has(asset.underlyingTicker ?? "")) ?? [];
  const { data: savedRuns } = user ? await createAdminClient().from("research_runs").select("id, question, status, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(4) : { data: [] };

  return <div className="content-wrap dashboard-page">
    <section className="welcome-row dashboard-welcome"><div><div className="eyebrow dashboard-market-eyebrow"><span className="eyebrow-line" /> {today.toUpperCase()} <span className="eyebrow-divider">/</span> MARKET SNAPSHOT <MarketSessionIndicator session={market?.session ?? null} status={market?.marketSessionStatus ?? "unavailable"} /></div><h1>{user ? "Welcome back" : "Welcome to Tidelight"}<span className="mint-dot">.</span></h1><p className="welcome-copy">Ask about a company event, then follow the sources Tidelight found and see what remains unclear.</p></div><div className="dashboard-welcome-actions"><Link className="date-button" href="/research">Ask about a company <span>↗</span></Link><Link className="welcome-guide-link" href="/guide">New to Tidelight? Start here <span>→</span></Link></div></section>
    <SectionIndex links={[["activity","Company activity","公司动态"],["coverage","Companies","公司"],["trail","Research history","研究历史"]]} />
    <section id="activity" tabIndex={-1} className="dashboard-section overview-pulse-section" aria-labelledby="quick-pulse-title"><div className="section-heading"><div><div className="eyebrow small-eyebrow">COMPANY NEWS AND DISCUSSION</div><h2 id="quick-pulse-title">Recent company activity</h2></div><span className="text-button">Headlines and community context</span></div><TokenPulse /></section>
    <section id="coverage" tabIndex={-1} className="dashboard-section" aria-labelledby="coverage-title"><div className="section-heading"><div><div className="eyebrow small-eyebrow">MARKET COVERAGE</div><h2 id="coverage-title">Featured companies</h2></div><Link className="text-button" href="/watchlist">Open watchlist <span>↗</span></Link></div><MarketRadar initialAssets={initialRadarAssets} initialGeneratedAt={market?.generatedAt ?? null} initialNow={market?.generatedAt ?? 0} /><p className="data-disclaimer"><span>i</span> Overview prices, 24-hour ranges, and turnover use Bitget Reality spot references. Mini charts, where available, use separately listed Bitget USDT stock perpetual 4-hour closes; they are a derivative reference, not rToken candle history. Quotes refresh while this page is open. Market data is informational, not an investment signal.</p></section>
    <section id="trail" tabIndex={-1} className="overview-grid"><article className="panel stories-panel"><div className="panel-heading"><div><div className="eyebrow small-eyebrow">YOUR RESEARCH TRAIL</div><h3>{savedRuns?.length ? "Recently opened" : "Start with one question"}</h3></div><Link className="text-button" href="/briefs">View saved briefs <span>↗</span></Link></div>{savedRuns?.length ? <div className="story-list">{savedRuns.map((run) => <div className="story-row saved-run" key={run.id}><span className="story-symbol blue">⌕</span><Link className="story-main" href="/briefs"><b>{run.question}</b><small>{new Date(run.created_at).toLocaleString()} · Research note</small></Link><span className="story-tag tag-context">{run.status.toUpperCase()}</span><CopyResearchQuestion question={run.question} /><ResearchReplayShare researchRunId={run.id} compact showManage={false} /></div>)}</div> : <div className="empty-inline"><span className="empty-glyph empty-mark"><TidelightAnimatedMark /></span><p>Ask a question, review the sources Tidelight found, and save the findings you want to revisit.</p><Link href="/research">Ask about a company <span>↗</span></Link></div>}</article><article className="panel afterhours-panel"><div className="panel-heading"><div><div className="eyebrow small-eyebrow">THE TIDELIGHT METHOD</div><h3>How Tidelight works</h3></div><span className="method-icon"><TidelightAnimatedMark /></span></div><p>A chart shows that a price changed. Current sources can help explain what happened, but they may not tell the whole story.</p><div className="method-steps"><div><span>01</span><b>Ask</b><small>Tell us what you want to understand.</small></div><div><span>02</span><b>Check</b><small>Open the sources behind the findings.</small></div><div><span>03</span><b>Continue</b><small>Save the note or explore optional tools.</small></div></div><Link className="panel-link" href="/guide">See the getting started guide <span>↗</span></Link></article></section>
  </div>;
}
