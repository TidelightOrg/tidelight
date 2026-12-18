"use client";

import ResearchBeacon from "./research-beacon";

import "./research-desk.css";
import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { createEvidenceBrief } from "@/app/actions";
import { useBriefReturn } from "@/app/ui/brief-return-provider";
import { useExperience } from "@/app/ui/theme-provider";
import { useLanguage } from "@/app/ui/language-provider";
import { addResearchSourceStarter, getResearchSourceStarters } from "@/lib/source-starters";
import { focusResearchSourceField, getResearchSourceFocusIndexAfterRemoval } from "@/lib/research-source-focus";
import { validatePublicSourceUrl } from "@/lib/public-source-policy";
import { simpleResearchClaimLabel, simpleResearchEvidenceNote } from "@/lib/research-simple-copy";
import { useModalKeyboard } from "@/app/ui/use-modal-keyboard";
import { initialResearchCompany, researchCompanies, researchQuestionCompanyIssue, scopeResearchQuestion, type ResearchTicker } from "@/lib/research-entry";
import { createResearchDraft, parseResearchDraft, RESEARCH_DRAFT_STORAGE_KEY, researchResumePath } from "@/lib/research-draft";
import TidelightAnimatedMark from "@/app/ui/tidelight-animated-mark";
import ResearchReplayShare from "@/app/ui/research-replay-share";

type ResearchBrief = {
  research_run_id?: string;
  answer_status?: "source_matched_claims" | "insufficient_evidence";
  summary: string;
  upside: string;
  downside: string;
  catalysts: string[];
  what_would_change?: string[];
  claims: { claim: string; quote: string; stance: string; confidence: number; sourceUrl?: string; quote_match_status?: string; claim_support_status?: string; passage_span?: { start_codepoint: number; end_codepoint: number } }[];
  sources: { title: string; url: string; publisher?: string; retrieved_at?: string; publication_date?: string | null; source_quality?: string }[];
  exposure?: { ticker: string; issuer: string; sector: string; realityPair: string | null; scenarios: { upside: string; downside: string; invalidation: string } }[];
  citation_coverage?: number;
  counterpoint_count?: number;
  evidence_basis: string;
};

const suggestions = [
  "How could a surprise rate cut affect tokenized tech stocks?",
  "What changed for NVDA after the latest export-control announcement?",
  "Compare Tesla and Nvidia exposure to this week’s macro events.",
];

function readResearchDraftFromSession() {
  try {
    const stored = window.sessionStorage.getItem(RESEARCH_DRAFT_STORAGE_KEY);
    if (!stored) return null;
    const draft = parseResearchDraft(JSON.parse(stored));
    if (!draft) window.sessionStorage.removeItem(RESEARCH_DRAFT_STORAGE_KEY);
    return draft;
  } catch {
    return null;
  }
}

function saveResearchDraftToSession(draft: ReturnType<typeof createResearchDraft>) {
  try {
    window.sessionStorage.setItem(RESEARCH_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

function clearResearchDraftFromSession() {
  try {
    window.sessionStorage.removeItem(RESEARCH_DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function nextResearchQuestion(question: string, company: ResearchTicker, maximumLength: number, simple: boolean, language: string) {
  const chinese = language === "zh-CN";
  const prompt = chinese ? "哪些新证据可能改变以下问题的答案：“" : "What new evidence could change the answer to: “";
  const suffix = chinese ? "”？" : "”?";
  const topic = question.trim();
  const subject = simple ? chinese ? `${company}：${topic}` : `${researchCompanies[company]} (${company}): ${topic}` : topic;
  const subjectLimit = Math.max(0, Math.min(160, maximumLength - prompt.length - suffix.length));
  const clippedSubject = subject.length > subjectLimit ? `${subject.slice(0, subjectLimit - 1).trimEnd()}…` : subject;
  return `${prompt}${clippedSubject}${suffix}`;
}

export default function ResearchWorkspace({ qwenAvailable, initialQuestion = "", initialCompany }: { qwenAvailable: boolean; initialQuestion?: string; initialCompany?: ResearchTicker }) {
  const { mode } = useExperience();
  const { translate, language } = useLanguage();
  const copy = (en: string, zh: string) => language === "zh-CN" ? zh : en;
  const questionInput = useRef<HTMLTextAreaElement>(null);
  const focusSourceOnEdit = useRef(false);
  const sourceInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const focusSourceIndexAfterUpdate = useRef<number | null>(null);
  const progress = useRef<HTMLDivElement>(null);
  const request = useRef(0);
  const [question, setQuestion] = useState(initialQuestion);
  const [selectedCompany, setCompany] = useState(initialCompany);
  const company = selectedCompany ?? initialResearchCompany(initialQuestion);
  const [briefQuestion, setBriefQuestion] = useState("");
  const [resumedDraft, setResumedDraft] = useState(false);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [error, setError] = useState("");
  const [sources, setSources] = useState([{ title: "", url: "", excerpt: "" }]);
  const [brief, setBrief] = useState<ResearchBrief | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const handoff = useBriefReturn()?.flow;
  const handoffNavigationPending = useRef(false);
  const [isPending, startTransition] = useTransition();
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const focusReturnRef = useRef<HTMLElement | null>(null);
  function closeBrief() {
    request.current++;
    setIsAnalyzing(false);
    setBriefQuestion("");
  }
  useModalKeyboard({ open: Boolean(briefQuestion), dialogRef, initialFocusRef: closeButtonRef, returnFocusRef: focusReturnRef, onEscape: closeBrief });
  const sourceStarters = getResearchSourceStarters(briefQuestion || question, company);
  const companyContext = mode === "mini" || initialCompany ? ` for ${company} (${researchCompanies[company]})` : "";
  const questionMaxLength = 500 - companyContext.length;
  const followUpQuestion = nextResearchQuestion(question, company, questionMaxLength, mode === "mini", language);

  useEffect(() => () => { request.current++; }, []);

  useEffect(() => {
    const index = focusSourceIndexAfterUpdate.current;
    if (index === null) return;
    focusSourceIndexAfterUpdate.current = null;
    focusResearchSourceField(sourceInputRefs.current, index);
  }, [sources]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("resume") !== "1") return;
    const timer = window.setTimeout(() => {
      const draft = readResearchDraftFromSession();
      if (!draft) return;
      setQuestion(draft.question);
      setCompany(draft.company);
      setSources(draft.sources);
      setBriefQuestion(draft.briefQuestion);
      setBrief(null);
      setError("");
      setResumedDraft(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!resumedDraft) return;
    saveResearchDraftToSession(createResearchDraft({ question, briefQuestion, company, sources }));
  }, [briefQuestion, company, question, resumedDraft, sources]);

  useEffect(() => {
    if (!handoffNavigationPending.current || isPending) return;
    handoffNavigationPending.current = false;
    if (pathname !== "/flow") handoff?.clear();
  }, [handoff, isPending, pathname]);

  function openBrief(nextQuestion = question) {
    const cleaned = nextQuestion.trim();
    if (!cleaned) {
      setError(translate("Add a research question above to continue."));
      questionInput.current?.focus();
      return;
    }
    if (mode === "mini") {
      const companyIssue = researchQuestionCompanyIssue(cleaned, company);
      if (companyIssue?.kind === "multiple") {
        setError(translate("Simple research covers one company at a time. Choose one company above or switch to Full view to compare companies."));
        return;
      }
      if (companyIssue?.kind === "mismatch") {
        const mentioned = companyIssue.ticker;
        setError(translate(`Your question mentions ${researchCompanies[mentioned]} (${mentioned}), but ${researchCompanies[company]} (${company}) is selected. Choose the matching company above or edit your question.`));
        return;
      }
    }
    const scopedQuestion = companyContext ? scopeResearchQuestion(cleaned, company) : cleaned;
    if (!scopedQuestion) {
      setError("Shorten the question so the selected company fits within the 500-character limit.");
      return;
    }
    setError("");
    setBrief(null);
    request.current++;
    setIsAnalyzing(false);
    setSources([{ title: "", url: "", excerpt: "" }]);
    focusReturnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    startTransition(() => setBriefQuestion(scopedQuestion));
  }

  function handleSourceStarter(starter: { label: string; url: string; kind: string }) {
    const result = addResearchSourceStarter(sources, starter, 3);
    if (result.status === "limit") {
      setError(translate("Remove a source to add another"));
      return;
    }
    if (result.status === "already-added") return;
    setSources(result.sources);
    setError("");
    if (result.status === "added") {
      document.getElementById("research-source-fields")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function editSources() {
    focusSourceOnEdit.current = true;
    setBrief(null);
  }

  function focusSourceEditor(fields: HTMLDivElement | null) {
    if (!fields || !focusSourceOnEdit.current) return;
    focusSourceOnEdit.current = false;
    fields.querySelector("input")?.focus();
  }

  function addSourceSlot(maxSources: number) {
    if (sources.length >= maxSources) return;
    focusSourceIndexAfterUpdate.current = sources.length;
    setSources((current) => current.length < maxSources
      ? [...current, { title: "", url: "", excerpt: "" }]
      : current);
  }

  function removeSource(index: number) {
    const focusIndex = getResearchSourceFocusIndexAfterRemoval(index, sources.length);
    if (focusIndex === null) return;
    focusSourceIndexAfterUpdate.current = focusIndex;
    setSources((current) => current.length > 1
      ? current.filter((_, item) => item !== index)
      : current);
  }

  async function analyzeSource() {
    if (!briefQuestion) return;
    setIsAnalyzing(true);
    setError("");
    setDraftSaveFailed(false);
    const id = ++request.current;
    progress.current?.focus();
    const result = await createEvidenceBrief({ question: briefQuestion, sources, fetchSource: mode === "mini", company })
      .catch(() => ({ error: copy("Request interrupted. Try again.", "请求中断，请重试。"), brief: undefined }));
    if (id !== request.current) return;
    setIsAnalyzing(false);
    if (result.error) {
      if (result.error.includes("Sign in")) {
        const draftSaved = saveResearchDraftToSession(createResearchDraft({ question, briefQuestion, company, sources }));
        if (draftSaved) router.push(`/login?next=${encodeURIComponent(researchResumePath(company))}`);
        else {
          setDraftSaveFailed(true);
          setError(translate("This browser couldn't save a return copy. Keep this page open, sign in in another tab, then try again here."));
        }
      }
      else setError(mode === "mini" ? translate(result.error) : result.error);
    } else if (result.brief) {
      setResumedDraft(false);
      clearResearchDraftFromSession();
      setBrief(result.brief);
    } else setError("Could not create this research brief. Please try again.");
  }

  return (
    <>
      <section className="question-desk" id="research" aria-labelledby="research-title">

        <div>
          {mode === "mini" ? <>
          <div className="desk-mark"><TidelightAnimatedMark /> {copy("Research desk", "研究工作台")} <small>SIMPLE</small></div>
          <h1 id="research-title">{copy("What do you want to understand?", "你想了解什么？")}</h1>

          </> : <header className="pro-mast">
            <div>
              <div className="pro-folio">{copy("Pro / Research desk", "专业版 / 研究工作台")}</div>
              <h1 id="research-title">{copy("What’s behind", "是什么在推动")}<br />{copy("the move?", "市场变化？")}</h1>
              <p>{copy("Bring your own sources or let Tide find them. Check the quotes, affected instruments and gaps in the evidence.", "提供自己的来源，或让 Tide 查找。核对引文、受影响的标的和证据缺口。")}</p>
            </div>
            <ResearchBeacon />
          </header>}

          {mode === "mini" ? <label className="mini-company-select">COMPANY<select aria-label="Choose a company" value={company} onChange={(event) => { setCompany(event.target.value as ResearchTicker); setError(""); }}><option value="NVDA">NVIDIA · NVDA</option><option value="TSLA">Tesla · TSLA</option><option value="MSFT">Microsoft · MSFT</option><option value="AMZN">Amazon · AMZN</option><option value="AAPL">Apple · AAPL</option></select></label> : null}
          <form className="desk-composer" onSubmit={(event) => { event.preventDefault(); openBrief(); }}>
            <label className="sr-only" htmlFor="research-question">Ask a research question</label>
            <textarea id="research-question" ref={questionInput} maxLength={questionMaxLength} value={question}
              aria-describedby={error && !briefQuestion ? "research-question-error" : undefined}
              aria-invalid={Boolean(error && !briefQuestion)}
              rows={mode === "mini" ? 5 : question.length > 100 ? 6 : 3}
              onChange={event => { handoff?.clear(); setQuestion(event.target.value); setError(""); }}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={mode === "mini" ? "What does this news mean for the company?" : "What could this weekend’s chip restrictions mean for NVDA?"}
              autoComplete="off" />
            {question ? <button type="button" className="research-clear" aria-label="Clear research question" title="Clear question" onClick={() => { handoff?.clear(); setQuestion(""); setError(""); }}>×</button> : null}
            <small>{question.length} / {questionMaxLength}</small>
            <button type="submit" id="analyze-button" disabled={isPending}><span>{isPending ? "Preparing" : !question.trim() ? translate("Enter a research question") : mode === "mini" ? translate("Choose a source to read") : translate("Analyze")}{mode !== "mini" && question.trim() ? copy(" with my sources", "我的来源") : null}</span><b>↗</b></button>
          </form>
          {mode !== "mini" ? <Link className="full-research-cta" href="/flow" onNavigate={event => {
            event.preventDefault();
            if (selectedCompany && !scopeResearchQuestion(question.trim(), selectedCompany)) {
              setError(translate("Shorten the question so the selected company fits within the 500-character limit."));
              return;
            }
            handoff?.prepare(question, selectedCompany);
            handoffNavigationPending.current = true;
            startTransition(() => router.push("/flow"));
          }}>Open full research with source discovery <span>↗</span></Link> : null}
          {error && !briefQuestion ? <p id="research-question-error" className="form-error" role="alert">{error}{draftSaveFailed ? <> <Link href="/login" target="_blank" rel="noreferrer">{translate("Open sign-in in another tab")}</Link>.</> : null}</p> : null}
          <div className="prompt-examples"><span>{mode === "mini" ? "EXAMPLE:" : "TRY:"}</span>{(mode === "mini" ? ["How could this announcement affect the company?"] : suggestions).map((suggestion, index) => <span className="suggestion-wrap" key={suggestion}><button type="button" onClick={() => { setQuestion(suggestion); openBrief(suggestion); }}>{mode === "mini" ? "Explain a company announcement" : ["Rate cut impact", "NVDA export rules", "Compare event exposure"][index]}</button>{mode !== "mini" && index < suggestions.length - 1 ? <i /> : null}</span>)}</div>
        </div>
      </section>

      {briefQuestion ? <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closeBrief(); }}>
        <section ref={dialogRef} tabIndex={-1} className={`brief-dialog${mode === "mini" ? " mini-research-dialog" : ""}`} role="dialog" aria-modal="true" aria-labelledby="brief-title">
          <button ref={closeButtonRef} className="dialog-close" aria-label={copy("Close research brief", "关闭研究简报")} onClick={closeBrief}>×</button>

          <h2 id="brief-title">{briefQuestion}</h2>
          <div ref={progress} tabIndex={-1} className="desk-progress" role="status" aria-atomic="true">
            <ol>
              <li>{copy("Question ready", "问题已就绪")}</li>
              {isAnalyzing ? <li aria-current="step">{copy("Research request pending…", "研究请求处理中…")}</li>
                : brief ? <><li>{copy("Brief returned", "已收到简报")}</li>
                  <li>{brief.claims.length} {copy("quoted claims", "条带引文的主张")}</li></>
                : error ? <li>{copy("Check the error below", "请查看下方错误")}</li>
                : <li>{copy("Add evidence", "添加证据")}</li>}
            </ol>
          </div>
          {!brief && !isAnalyzing ? <>


          {resumedDraft && !brief ? <p className="research-resume-note" role="status">{translate("Your question and source are back. Continue when you’re ready.")}</p> : null}
          <p className="brief-intro">{mode === "mini" ? "Add a link to a public company release, SEC filing, or supported publisher. We’ll read the page and check every displayed quote against its text." : "Add source passages to ground the analysis. Tidelight stores them, checks each displayed claim against a matching quote, and links back to the originals. Market prices are shown separately from this source-only brief."}</p>
          {sourceStarters.length ? <div className="source-starters"><h3>{translate(mode === "mini" ? "Start with an official source" : "Official source starters")}</h3>{sourceStarters.map((starter) => {
            if (mode !== "mini") return <a key={starter.url} href={starter.url} target="_blank" rel="noreferrer"><small>{starter.kind}</small>{starter.label} ↗</a>;
            if (!validatePublicSourceUrl(starter.url, company)) return <a key={starter.url} href={starter.url} target="_blank" rel="noreferrer" aria-label={`${translate("Open source")}: ${starter.label}`}><small>{starter.kind}</small>{starter.label} ↗</a>;
            const alreadyAdded = sources.some((source) => source.url.trim() === starter.url);
            const hasRoom = sources.some((source) => !source.url.trim()) || sources.length < 3;
            const actionLabel = alreadyAdded ? "Added" : hasRoom ? "Use this source" : "Remove a source to add another";
            return <div className="source-starter-card" key={starter.url}><button type="button" className="source-starter-use" aria-label={`${translate(actionLabel)}: ${starter.label}`} aria-disabled={alreadyAdded || !hasRoom} onClick={() => { if (!alreadyAdded) handleSourceStarter(starter); }} disabled={!hasRoom && !alreadyAdded}><small>{starter.kind}</small>{starter.label}<span>{translate(actionLabel)}</span></button><a className="source-starter-open" href={starter.url} target="_blank" rel="noreferrer" aria-label={`${translate("Open source")}: ${starter.label}`}>{translate("Open source")} ↗</a></div>;
          })}</div> : null}
          <div ref={focusSourceEditor} id="research-source-fields" className="source-fields">{sources.map((source, index) => <div className="source-entry" key={index}><div className="source-entry-head"><b>{mode === "mini" ? `Public source ${String(index + 1).padStart(2, "0")}` : `Source ${String(index + 1).padStart(2, "0")}`}</b>{sources.length > 1 ? <button type="button" aria-label={mode === "mini" ? copy(`Remove public source ${index + 1}`, `删除第 ${index + 1} 个公开来源`) : copy(`Remove source ${index + 1}`, `删除第 ${index + 1} 个来源`)} onClick={() => removeSource(index)}>{copy("Remove", "删除")}</button> : null}</div>{mode === "mini" ? <><label>Link to the original<input ref={(element) => { sourceInputRefs.current[index] = element; }} value={source.url} onChange={(event) => setSources((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, url: event.target.value } : item))} placeholder="https://…" type="url" inputMode="url" required /></label><small className="source-helper">{translate("We can read company, SEC, Fed, BLS, and selected news pages.")}</small></> : <><label>Source title<input ref={(element) => { sourceInputRefs.current[index] = element; }} value={source.title} maxLength={200} onChange={(event) => setSources((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, title: event.target.value } : item))} placeholder="Official filing, release, or article title" /></label><label>Source link<input value={source.url} onChange={(event) => setSources((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, url: event.target.value } : item))} placeholder="https://…" type="url" inputMode="url" /></label><label>Passage to analyze<textarea value={source.excerpt} maxLength={6000} onChange={(event) => setSources((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, excerpt: event.target.value } : item))} placeholder="Paste an excerpt from the source (80–6,000 characters)." rows={5} /><span className="source-count">{source.excerpt.length.toLocaleString()} / 6,000</span></label></>}</div>)}{mode === "mini" ? <button type="button" className="add-source-button" onClick={() => addSourceSlot(3)} disabled={sources.length >= 3}>＋ Add public source <span>{sources.length} / 3</span></button> : <button type="button" className="add-source-button" onClick={() => addSourceSlot(5)} disabled={sources.length >= 5}>＋ Add another source <span>{sources.length} / 5</span></button>}</div>
          </> : null}
          {brief ? <div className="generated-brief">
            {brief.answer_status === "insufficient_evidence" ? <div className="evidence-unknown-banner" role="status"><b>{mode === "mini" ? "ANSWER UNKNOWN" : "INSUFFICIENT EVIDENCE"}</b><span>{mode === "mini" ? "We could not find a quote in the source that matches this question." : "The answer remains unknown from the supplied passages; this does not establish either side."}</span></div> : null}
            <div className="brief-section"><div className="brief-section-title">{mode === "mini" ? "WHAT SUPPORTS THE ANSWER" : "CLAIMS WITH SOURCE QUOTES"} {mode !== "mini" && brief.citation_coverage != null ? <em>{brief.citation_coverage}% QUOTES MATCHED</em> : null}</div><p className="evidence-status-note">{mode === "mini" ? simpleResearchEvidenceNote(brief.answer_status === "insufficient_evidence") : brief.answer_status === "insufficient_evidence" ? "No claim could be matched to captured text for this question. The answer remains unknown." : "Quotes are matched to captured text. Claim support and truth have not been independently verified."}</p>{brief.claims.map((item, index) => <blockquote className={`evidence-claim ${item.stance}`} key={index}><b>{item.claim}</b><q>{item.quote}</q>{item.passage_span ? <em className="evidence-passage-span">CAPTURED EXCERPT · CODEPOINTS {item.passage_span.start_codepoint}–{item.passage_span.end_codepoint} · END EXCLUSIVE</em> : null}<small>{mode === "mini" ? <><span>{simpleResearchClaimLabel(item.stance)}</span> · {item.sourceUrl ?? copy("Link unavailable", "无链接")}</> : <>{item.stance.toUpperCase()} · {Math.round(item.confidence * 100)}% <span>model confidence</span> · <span>QUOTE MATCHED</span> · <span>SUPPORT UNVERIFIED</span> · {item.sourceUrl ?? copy("Link unavailable", "无链接")}</>}</small></blockquote>)}</div>
            {brief.sources.length ? <details className="desk-detail">
              <summary>{copy("Sources", "来源")} ({brief.sources.length})</summary>
              <div className="source-citation-list">{brief.sources.map((source) => <article className="source-provenance" key={source.url}><a className="source-citation" href={source.url} target="_blank" rel="noreferrer">↗ {source.title}</a><div><span>{source.publisher ?? new URL(source.url).hostname}</span>{source.retrieved_at ? <time dateTime={source.retrieved_at}>Captured {new Date(source.retrieved_at).toISOString().replace("T", " ").slice(0, 16)} UTC</time> : null}<small>{source.publication_date ? `Published ${source.publication_date}` : "Publication date not provided"} · {source.source_quality ?? "publisher not independently verified"}</small></div></article>)}</div>
            </details> : <p>{copy("No sources returned", "未返回来源")}</p>}
            <div className="brief-section"><div className="brief-section-title">{mode === "mini" ? "THE SIMPLE ANSWER" : "WHAT THE SOURCE SAYS"}</div><p>{brief.summary}</p></div>
            <details className="desk-detail"><summary>{copy("Scenarios and further checks", "情景与后续核查")}</summary>
            <div className="scenario-grid"><div><small>{mode === "mini" ? "WHAT COULD GO WELL" : "UPSIDE CASE"}</small><b>{brief.upside}</b></div><div><small>{mode === "mini" ? "WHAT COULD CHANGE THIS ANSWER" : "WHAT COULD BREAK THE THESIS"}</small><b>{brief.downside}</b></div></div>
            {mode !== "mini" ? <div className="brief-section change-checks"><div className="brief-section-title"><span>↻</span> WHAT WOULD CHANGE THIS VIEW</div><p>These are evidence checks for a future review, not predictions.</p><ul>{(brief.what_would_change?.length ? brief.what_would_change : ["A newer primary-source update that changes the reported facts.", "Independent reporting or an official filing that challenges the current interpretation."]).map((item, index) => <li key={index}>{item}</li>)}</ul></div> : null}
            {mode !== "mini" && brief.catalysts.length ? <div className="brief-section"><div className="brief-section-title"><span>02</span> WHAT TO WATCH NEXT</div><ul>{brief.catalysts.map((item, index) => <li key={index}>{item}</li>)}</ul></div> : null}
            {mode !== "mini" && brief.exposure?.length ? <div className="brief-section"><div className="brief-section-title"><span>03</span> MARKET EXPOSURE</div><div className="exposure-grid">{brief.exposure.map((item) => {
              const realityPair = typeof item.realityPair === "string" && /^[A-Z0-9]{2,24}USDT$/.test(item.realityPair) ? item.realityPair : null;
              const researchRunId = brief.research_run_id;
              const lineage = researchRunId ? `&researchRunId=${encodeURIComponent(researchRunId)}` : "";
              return <div className="exposure-chip" key={item.ticker}><b>{item.ticker}</b><span>{item.issuer}</span><small>{item.sector}{realityPair ? ` · ${realityPair}` : " · no catalog-confirmed Reality token"}</small><p><strong>Upside:</strong> {item.scenarios.upside}</p><p><strong>Downside:</strong> {item.scenarios.downside}</p><p><strong>Invalidation:</strong> {item.scenarios.invalidation}</p>{realityPair ? <div className="exposure-handoffs"><Link href={`/strategies?symbol=${realityPair}${lineage}`}>Replay in Strategy Lab <span>↗</span></Link><Link href={`/nightwatch?symbol=${realityPair}${lineage}`}>Review in Nightwatch <span>↗</span></Link></div> : null}</div>;
            })}</div></div> : null}
            {mode !== "mini" ? <div className="evidence-quality-strip"><div><b>{brief.sources.length}</b><small>captured source{brief.sources.length === 1 ? "" : "s"}</small></div><div><b>{new Set(brief.sources.map((source) => new URL(source.url).hostname)).size}</b><small>publisher domain{new Set(brief.sources.map((source) => new URL(source.url).hostname)).size === 1 ? "" : "s"} observed</small></div><div><b>{typeof brief.citation_coverage === "number" && Number.isFinite(brief.citation_coverage) && brief.citation_coverage >= 0 && brief.citation_coverage <= 100 ? `${brief.citation_coverage}%` : copy("Not reported", "未报告")}</b><small>shown claims quote-checked</small></div><div><b>{typeof brief.counterpoint_count === "number" && Number.isSafeInteger(brief.counterpoint_count) && brief.counterpoint_count >= 0 ? brief.counterpoint_count : copy("Not reported", "未报告")}</b><small>opposing claim{brief.counterpoint_count === 1 ? "" : "s"} in supplied text</small></div></div> : null}
            {brief.answer_status !== "insufficient_evidence" && brief.counterpoint_count === 0 ? <p className="counterpoint-note">No direct opposing claim was found in the passages you supplied. That does not mean no opposing evidence exists elsewhere.</p> : null}
            </details>
            <aside className="desk-next">
              <strong>{copy("Next research question", "下一个研究问题")}</strong>
              <button type="button" onClick={() => { setQuestion(followUpQuestion); closeBrief(); setError(""); }}>
                {followUpQuestion} ↗
              </button>
            </aside>
            {brief.research_run_id ? <div className="exposure-handoffs"><Link href={`/decisions/${brief.research_run_id}`} aria-label="Open decision record">Decision record <span>↗</span></Link></div> : null}
            {brief.research_run_id ? <ResearchReplayShare researchRunId={brief.research_run_id} /> : null}
          </div> : null}
          {!qwenAvailable ? <p className="provider-warning" role="status">Qwen is not configured on this deployment yet. The button stays disabled, and no research is presented as AI-generated.</p> : null}
          <div className="brief-bottom"><span>◉ {brief?.research_run_id ? copy("Saved to your private research", "已保存到私人研究") : qwenAvailable ? copy("Source-based research", "基于来源的研究") : copy("Generation unavailable · setup needed", "生成不可用 · 需要配置")}</span><button className="save-brief-button" onClick={() => brief ? editSources() : void analyzeSource()} disabled={isAnalyzing || !qwenAvailable}>{isAnalyzing ? copy("Research request pending…", "研究请求处理中…") : brief ? copy("Edit sources", "编辑来源") : qwenAvailable ? mode === "mini" ? copy("Read source & explain", "阅读来源并解释") : copy("Build cited brief", "生成引用简报") : copy("Qwen setup needed", "需要配置 Qwen")}</button><button onClick={closeBrief}>{copy("Back to workspace", "返回工作区")} <span>↗</span></button></div>
          {error ? <p className="form-error" role="alert">{error}{draftSaveFailed && <Link href="/login" target="_blank" rel="noreferrer">{translate("Open sign-in in another tab")}</Link>}</p> : null}
        </section>
      </div> : null}
    </>
  );
}
