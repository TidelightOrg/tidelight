import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { parseDocument } from "yaml";
import { localizeResearchSuggestion } from "../lib/research-question-localization.ts";

const root = new URL("../", import.meta.url);
const translations = JSON.parse(await readFile(new URL("app/i18n/zh-CN.json", root), "utf8"));

test("Simplified Chinese preserves the Tidelight product name and covers package surfaces", () => {
  assert.equal(translations.tidelight, "Tidelight");
  assert.equal(translations.Exposure, "风险敞口");
  assert.equal(translations["Feed freshness"], "行情数据时效");
  assert.equal(translations["A current Bitget Reality price is required for this paper exit."], "模拟平仓需要最新的 Bitget Reality 行情。");
  assert.equal(translations["and"], "以及");
  assert.equal(translations["and a"], "响应和一个");
  assert.equal(translations[". Poll"], "。请通过");
  assert.equal(translations["Only"], "仅");
  assert.equal(translations["Quotes are matched to captured text. Claim support and truth have not been independently verified."], "引文已与捕获文本匹配；声明是否得到支持及其真实性尚未经过独立核实。");
  assert.equal(translations["{n}% QUOTES MATCHED"], "{n}% 引文已匹配");
  assert.equal(translations["model confidence"], "模型置信度");
  assert.equal(translations["QUOTE MATCHED"], "引文已匹配");
  assert.equal(translations["QUOTE TIME · UTC"], "报价时间 · UTC");
  assert.equal(translations["SUPPORT UNVERIFIED"], "支持关系未核实");
  assert.equal(translations["CAPTURED EXCERPT · CODEPOINTS"], "捕获摘录 · 代码点");
  assert.equal(translations["· END EXCLUSIVE"], "· 结束位置不包含");
  assert.equal(translations["INSUFFICIENT EVIDENCE"], "证据不足");
  assert.equal(translations["The answer remains unknown from the supplied passages; this does not establish either side."], "根据所提供的段落，答案仍然未知；这并不证明任何一方。");
  assert.equal(translations["No claim could be matched to captured text for this question. The answer remains unknown."], "没有找到与捕获文本匹配且能回答此问题的主张。答案仍然未知。");
  for (const key of [
    "Dashboard", "Market research and trading workspace", "API, MCP, keys, and developer tools",
    "Official SDKs and integration guides", "Landing page", "Platform home",
    "OFFICIAL DEVELOPER PACKAGES", "Available packages", "OFFICIAL PACKAGE / TYPESCRIPT · JAVASCRIPT",
    "Research job lifecycle", "Supported operations", "Bounded behavior, protected credentials.",
    "Open full research with source discovery", "OFFICIAL SOURCE STARTERS", "BLS · Consumer Price Index",
    "Feed freshness", "A TIDELIGHT TRADE CARD", "Exposure", "Paper portfolio summary",
    "Ask about company news or a market event. Tidelight gathers public reporting and available market information, then shows what it found and what is still unclear.",
    "FEDERAL RESERVE / BLS SOURCES", "Macro measurements, official decisions, and market interpretation are kept separate. This is not a policy forecast.",
    "Official source", "Independent reporting", "No instrument or trading decision is generated.",
  ]) assert.equal(typeof translations[key], "string", `Missing Simplified Chinese entry for ${key}`);
});

test("plain-language research entry has Simplified Chinese coverage", async () => {
  const desk = await readFile(new URL("app/ui/agent-flow-desk.tsx", root), "utf8");
  const prompt = "Ask about a company or market event. Tide checks public sources, explains its findings, and shows what’s still unclear.";
  const placeholder = "Ask about a company or market event…";
  const deskControls = ["Research Room", "History", "New research", "Recent questions", "Find a question…", "Researching…", "Research", "Show research activity"];
  assert.ok(desk.includes(prompt), "Research page should explain the workflow in plain language");
  assert.ok(desk.includes(placeholder), "Research prompt should say what it accepts");
  assert.ok(!desk.includes("flow-question-help"), "The prompt should stay clear without another helper paragraph");
  for (const key of [prompt, placeholder, ...deskControls]) {
    assert.equal(typeof translations[key], "string", `Missing Simplified Chinese entry for ${key}`);
  }
});

test("plain-language stock suggestions localize ticker templates while preserving English queries", () => {
  const cases = [
    ["What has changed for TSLA recently?", "最近，TSLA 有什么变化？"],
    ["What news about AAPL should I know?", "有哪些关于 AAPL 的新闻值得了解？"],
    ["Why are people talking about MSFT today?", "今天大家为什么在谈论 MSFT？"],
    ["How does the tokenized market for NVDA compare with the company's share?", "NVDA 的代币化市场与公司股票有何不同？"],
    ["For example: What changed for TSLA recently?", "例如：TSLA 最近有什么变化？"],
    ["For example: What changed after NVIDIA’s latest earnings?", "例如：NVIDIA 最新财报发布后发生了什么变化？"],
    ["What changed for TSLA since the latest evidence?", "自最新证据以来，TSLA 有哪些变化？"],
    ["What are the key risks around AAPL right now?", "目前 AAPL 面临哪些主要风险？"],
    ["Review recent evidence and market context for MSFT", "查看 MSFT 的近期证据和市场背景"],
    ["Is the rNVDA market supported by current evidence?", "当前证据是否支持 rNVDA 市场？"],
  ];
  for (const [source, expected] of cases) {
    assert.equal(localizeResearchSuggestion(source, "zh-CN"), expected);
    assert.equal(localizeResearchSuggestion(source, "en"), source);
  }
  assert.equal(localizeResearchSuggestion("A user-written research question", "zh-CN"), "A user-written research question");
});

test("the getting-started guide gives a direct sample and keeps advanced tools optional", async () => {
  const guide = await readFile(new URL("app/guide/page.tsx", root), "utf8");
  const research = await readFile(new URL("app/research/page.tsx", root), "utf8");
  assert.ok(guide.includes('const sampleResearchHref = { pathname: "/research", query: { symbol: "NVDA", question: sampleQuestion } };'));
  assert.ok(guide.includes('href={sampleResearchHref}'));
  assert.ok(research.includes("resolveResearchEntry(await searchParams)"));
  assert.ok(guide.includes('href: "/strategies"'));
  assert.ok(guide.includes('href: "/nightwatch"'));
  for (const [label, body] of [
    ["Sources:", "Links show where information came from. Check the original because a source may be incomplete or wrong."],
    ["Prices:", "Market data can be delayed or unavailable. Check the time shown beside it."],
    ["Historical tests:", "Past results depend on the data and settings. They do not tell you what will happen next."],
    ["Nightwatch:", "It records simulated decisions. It does not send real orders."],
  ]) assert.ok(guide.includes(`<p><b>${label}</b> ${body}</p>`), `Guide should render ${label} and its body as separate text nodes`);
  for (const key of [
    "TIDELIGHT / GET STARTED", "Understand what happened.", "See the sources for yourself.",
    "Start with a question and a public source. Tidelight reads the page, finds matching passages, and shows what remains unclear.",
    "See other ways to use Tidelight", "NO FINANCE EXPERIENCE NEEDED", "Start with one question.",
    "Read the research, check the sources, and choose whether to continue.", "RESEARCH DOES NOT PLACE ORDERS",
    "YOUR FIRST RESEARCH NOTE", "Ask. Check. Decide.",
    "You can write a question the same way you would ask a person. No special terms are needed.",
    "Ask in your own words", "Try: What changed in NVIDIA’s latest earnings? You do not need a ticker symbol or special financial language.",
    "Choose a source to read", "Choose an official company release or filing from the suggested links. Tidelight reads the page and checks each displayed quote against its text.",
    "Check what the source says", "Open the original page and read each quote in context. A matched quote does not prove a claim is true, and one source may not tell the whole story.",
    "OPTIONAL NEXT STEPS", "More ways to use Tidelight.",
    "Research is a good place to begin. You can ignore the other tools until you need them.",
    "START HERE", "Understand a company update",
    "A company reports earnings or shares news. You want to know what it said and what is still uncertain.",
    "Ask one question about the announcement.", "Choose an official source from the suggestions.",
    "Read the matched quotes in the original page.", "Try the example question", "OPTIONAL · STRATEGY LAB",
    "Test a simple rule on past prices",
    "Explore how a basic strategy would have behaved on historical market data and see the assumptions behind the result.",
    "Choose a supported market and time period.", "Review the test and the later period separately.",
    "Remember that past results do not predict future results.", "OPTIONAL · NIGHTWATCH",
    "Observe a market check without trading",
    "Record a paper-only market review using completed price data and risk limits you choose.",
    "Check that the market data is available and current.", "Choose limits and keep scheduled checks paused until ready.",
    "Review or pause the monitor whenever you like.", "See Nightwatch controls", "A FEW THINGS TO KEEP IN MIND",
    "Useful context.", "Not a promise.",
    "Sources:", "Links show where information came from. Check the original because a source may be incomplete or wrong.",
    "Prices:", "Market data can be delayed or unavailable. Check the time shown beside it.",
    "Historical tests:", "Past results depend on the data and settings. They do not tell you what will happen next.",
    "Nightwatch:", "It records simulated decisions. It does not send real orders.",
    "OPTIONAL GLOSSARY", "Words you may see", "Tokenized stock",
    "A digital token designed to track a company's shares. Its price, trading hours, and available buyers can differ from the regular share.",
    "Source", "An article, company announcement, filing, or data provider used to support a statement.",
    "Inference", "An interpretation based on sources. It is a reasoned view, not a directly reported fact.",
    "Historical test", "A replay of a strategy on past prices. It shows what the rule would have done under chosen assumptions, not what it will do next.",
    "Paper decision", "A recorded simulation for review. It does not use real money or send a real order.",
    "READY WHEN YOU ARE", "Bring one question. Check the sources.",
  ]) assert.equal(typeof translations[key], "string", `Missing Simplified Chinese entry for ${key}`);
});

test("Simplified Chinese covers the Judge evaluation path and public evidence disclosures", async () => {
  const judge = await readFile(new URL("app/judge/page.tsx", root), "utf8");
  assert.ok(judge.includes('replay.detail.split(" · ")'), "Judge replay metadata should expose translatable segments");
  for (const key of [
    "AI TRADING DESK · PUBLIC EVALUATION", "Inspect the decision.",
    "Trace an after-hours market question through its sources, tokenized instrument context, scenarios, and risk gates.",
    "Risk gate", "Research is reviewable. Actions remain paper-only and user-controlled.",
    "Start with a question, not a prediction.", "Check the evidence", "Inspect sources, timestamps, claims, and counterpoints.",
    "Start public research · no sign-in", "Public judge research works without an account. Results stay in this browser tab session; account history and trading actions require sign-in.",
    "Public judge research works without an account. Results stay in this browser tab session; account history and trading actions require sign-in. Avoid sensitive account or personal data; see", "Privacy and provider handling",
    "Public judge research · browser session", "This result is not saved to an account. It remains available in this tab session; sign in to keep research in your private history.", "Sign in to save future research ↗",
    "Map the market", "Review instrument, quote freshness, and session context.", "Review the gate", "See why a paper action is allowed or blocked.",
    "PUBLIC RESEARCH", "Five snapshots used source-only fallback when AI synthesis was unavailable. None produced a directional assessment or trade handoff.",
    "Quotes describe capture-time freshness. These records do not measure token depth, spread, or premium/discount. Published links can be revoked or expire.",
    "Test the rule on unseen data.", "Review holdout periods, costs, candle fingerprints, drawdown, and trade logs. The report links to the assumptions needed to reproduce a run.",
    "Recorded positions", "NIGHTWATCH · HISTORICAL PAPER CAPTURES", "Simulated marks captured 12–22 October 2026. This exhibit is not a live account query or audited performance.",
    "NIGHTWATCH · EMAIL DELIVERY", "Notification received for RNVDUSDT.",
    "Gmail received the Nightwatch analysis on 24 October 2026 at 09:00 WAT. SPF, DKIM, and DMARC passed. The message records a rejected HOLD because an existing long position was active.",
    "This verifies email delivery and rendering. It does not independently verify ledger state, an exchange order, or trading performance.",
    "Historical simulations are not audited results. Research is not investment advice; live execution is not enabled.",
    "JUDGE MODE", "Start the evaluation", "Evidence and methods", "Automotive", "AI and cloud", "Devices and services",
    "Regulation and AI search", "Cloud and retail", "40 headlines", "30 publishers", "23 publishers", "22 publishers",
    "17 publishers", "21 publishers", "quote stale", "quote fresh at capture", "no trade handoff", "Open the evidence manifest",
    "Evidence manifest", "Capture data", "Delivery record", "Open Gmail capture",
    "Open the full Gmail screenshot for the RNVDUSDT Nightwatch email", "Browse published paper replays", "Download JSON",
    "PUBLIC REPLAY", "after costs", "Holdout return trailed buy and hold (+2.12%) over 32 days. Historical simulation; costs estimated, no live orders.",
    "Evaluation path", "Evaluation stages", "Would you review the rTSLA market?",
    "10 runs captured. Claim-quality score pending.",
    "Production captures are complete. The formal score requires two independent claim reviews and adjudication; task time remains unmeasured. A provisional single-reviewer assessment is linked below.",
    "PROTOCOL CLAIM-QUALITY SCORE", "Claim-quality score pending",
    "Two independent claim reviews and adjudication are required before scoring.",
    "On this ten-run sample, only two outputs included model synthesis; both raised material evidence concerns. Eight were source-only or had no usable synthesis. This measures capture availability, not factual accuracy. The provisional 2.5/10 single-reviewer product assessment is descriptive only; task time was not measured. The September CPI run included off-topic sources.",
    "Provisional single-review assessment (2.5/10) ↗", "Pending",
    "Quotes are matched to captured text. Claim support and truth have not been independently verified.", "{n}% QUOTES MATCHED", "model confidence", "QUOTE MATCHED", "SUPPORT UNVERIFIED",
    "Pending",
    "How do AI investment and Azure demand change the risk picture?", "What should a long-term rAAPL review verify?",
    "How should antitrust remedies and AI-search competition be reviewed?", "How do AWS investment and retail economics shape the review?",
    "Compare the latest evidence and risks.", "Separate issuer assessments", "decision gates", "PUBLIC REPLAY · APPLE · 4H",
    "−0.76% after costs", "Open Strategy Lab", "NVIDIA token", "Apple token", "Alphabet token", "22 Oct 2026", "14 Oct 2026", "12 Oct 2026",
    "Historical Nightwatch simulated ledger position in rNVD, captured 22 October 2026.",
    "Historical Nightwatch simulated ledger position in rAAPL, captured 14 October 2026.",
    "Historical Nightwatch simulated ledger position in rGOOGL, captured 12 October 2026.",
    "Publish an eligible research run", "Open Nightwatch",
  ]) assert.equal(typeof translations[key], "string", `Missing Simplified Chinese entry for ${key}`);
});

test("Simplified Chinese covers the private capsule action in saved Research", async () => {
  const [desk, translations] = await Promise.all([
    readFile(new URL("app/ui/agent-flow-desk.tsx", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8").then(JSON.parse),
  ]);
  for (const key of [
    "Decision Capsule", "Capsule saved · integrity verified", "Capsule ID", "Open verified capsule JSON", "Download verified capsule evidence", "Saving capsule…", "Save private Decision Capsule ↗",
  ]) {
    assert.ok(desk.includes(key), `Research must render the capsule copy key: ${key}`);
    assert.equal(typeof translations[key], "string", `Simplified Chinese must translate: ${key}`);
  }
  assert.match(desk, /result\.researchRunId \? <section className="flow-capsule"/);
  assert.match(desk, /const runId = result\.researchRunId;[\s\S]*createDecisionCapsule\(runId\)/);
  assert.match(desk, /capsuleReceiptRunId === result\.researchRunId/);
  assert.match(desk, /capsuleErrorRunId === result\.researchRunId/);
  assert.match(desk, /\?download=1`} target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(desk, /\?download=1`} download/);
});

test("Simplified Chinese covers the capsule forecast and outcome controls", async () => {
  const [component, desk, client, translations] = await Promise.all([
    readFile(new URL("app/ui/decision-capsule-history.tsx", root), "utf8"),
    readFile(new URL("app/ui/agent-flow-desk.tsx", root), "utf8"),
    readFile(new URL("lib/decision-capsule-client.ts", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8").then(JSON.parse),
  ]);
  assert.match(desk, /<DecisionCapsuleHistory key=\{capsuleReceipt\.id\}/);
  for (const key of [
    "Decision history", "Refresh capsule history", "Record forecast", "Instrument type", "US equity", "Reality token",
    "US-stock perpetual", "Reference price", "Source URL", "Source timestamp", "User reported", "Threshold %", "Horizon", "Probability (0–1)", "Brier", "(one outcome)", "Record outcome",
    "Observed price", "Source URL", "Source timestamp", "Save forecast", "Save outcome", "Reload history",
  ]) {
    assert.ok(component.includes(key), `Capsule history must render the copy key: ${key}`);
    assert.equal(typeof translations[key], "string", `Simplified Chinese must translate: ${key}`);
  }
  for (const key of ["Saved decision capsules", "Saved capsules", "Refresh saved capsules", "Private decision capsules could not be loaded.", "A saved capsule returned invalid details.", "Saved capsules returned an invalid response."]) {
    assert.ok(`${desk}\n${client}`.includes(key), `Saved capsule history must render the copy key: ${key}`);
    assert.equal(typeof translations[key], "string", `Simplified Chinese must translate: ${key}`);
  }
  assert.match(component, /setInstrumentType\(event\.target\.value as Forecast\["instrument"\]\["type"\]\); setSymbol\(""\); setReferencePrice\(""\); setReferenceSourceUrl\(""\); setReferenceSourceTimestamp\(""\)/);
});

test("capsule outcome diagnostics remain labeled as user-reported and sample-gated", async () => {
  const [component, translations] = await Promise.all([
    readFile(new URL("app/ui/decision-capsule-history.tsx", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8").then(JSON.parse),
  ]);
  for (const key of ["Observed outcome summary", "Outcome hit rate", "Mean Brier", "scored outcomes", "Exploratory calibration gap", "Requires 20 scored forecasts", "Based on user-reported outcomes; source authenticity is not verified.", "Reported source", "Threshold reached", "Threshold not reached", "User reported"]) {
    assert.ok(component.includes(key), `Outcome diagnostics must render: ${key}`);
    assert.equal(typeof translations[key], "string", `Simplified Chinese must translate: ${key}`);
  }
  assert.match(component, /outcomeSummary\.calibrationGap === null \? translate\("Requires 20 scored forecasts"\)/);
});

test("public capsule sharing requires selected fields and translated owner confirmation", async () => {
  const [desk, client, translations] = await Promise.all([
    readFile(new URL("app/ui/agent-flow-desk.tsx", root), "utf8"),
    readFile(new URL("lib/decision-capsule-client.ts", root), "utf8"),
    readFile(new URL("app/i18n/zh-CN.json", root), "utf8").then(JSON.parse),
  ]);
  for (const key of [
    "Public capsule verification", "Public verification", "Select sections to publish. Account and storage IDs stay private. The hash verifies this copy, not source truth.",
    "Include in public copy", "Question and research summary", "Sources and evidence claims", "Forecasts and reported outcomes", "Preview public copy",
    "Review exact public content", "I reviewed this content and want to publish it", "Publish public copy", "Open public verification", "Copy public link", "Revoke public link",
  ]) assert.equal(typeof translations[key], "string", `Simplified Chinese must translate: ${key}`);
  assert.match(desk, /previewDecisionCapsuleShare\(capsuleId, selection\)/);
  assert.match(desk, /publishDecisionCapsuleShare\(capsuleId, selection, preview\.confirmationHash\)/);
  assert.match(desk, /<DecisionCapsuleShare key=\{selected\.id\}/);
  assert.match(client, /expectedConfirmationHash/);
});

test("developer pages expose a language toggle and share the language preference across Tidelight subdomains", async () => {
  const [nav, docs, provider] = await Promise.all([
    readFile(new URL("app/developers/platform-nav.tsx", root), "utf8"),
    readFile(new URL("app/developers/docs/page.tsx", root), "utf8"),
    readFile(new URL("app/ui/language-provider.tsx", root), "utf8"),
  ]);
  assert.match(nav, /LanguageToggle className="tic-language-toggle"/);
  assert.match(docs, /LanguageToggle className="tic-language-toggle"/);
  assert.match(provider, /hostname\.endsWith\("\.tidelight\.app"\)/);
  assert.match(provider, /domain=\.tidelight\.app/);
  assert.match(provider, /if \(textInput && !\["aria-label", "aria-description", "title"\]\.includes\(name\)\) continue/);
  assert.ok(provider.indexOf("const cookieLanguage") < provider.indexOf("window.localStorage.getItem(STORAGE_KEY)"));
});

test("Simplified Chinese covers visible developer docs and package UI copy", async () => {
  const paths = [
    "app/developers/docs/page.tsx",
    "app/developers/platform-nav.tsx",
    "app/developers/ecosystem-switcher.tsx",
    "app/developers/packages/page.tsx",
    "app/developers/packages/dashboard/page.tsx",
    "app/developers/packages/package-workbench.tsx",
    "app/developers/packages/package-detail.tsx",
    "app/developers/packages/cli-detail.tsx",
    "app/developers/packages/mcp-detail.tsx",
    "app/developers/packages/python-detail.tsx",
    "app/developers/packages/react-detail.tsx",
    "app/developers/packages/package-lifecycle-demo.tsx",
    "app/developers/packages/package-section-nav.tsx",
    "app/developers/packages/registry-facts.tsx",
  ];
  const missing = new Set();
  const decodeEntities = (value) => value
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'");
  const normalized = (value) => decodeEntities(value).replace(/\s+/g, " ").trim();
  const isIdentifier = (value) => {
    if (value.length < 2 || /^@tidelight\//.test(value)) return true;
    if (/^(?:https?:\/\/|\/|[A-Z][A-Z0-9_:-]*\/)/.test(value)) return true;
    if (/^[A-Za-z_$][A-Za-z0-9_$:./?+=<>|{}"'-]*$/.test(value) && !/\s/.test(value)) return true;
    return false;
  };

  for (const path of paths) {
    const source = await readFile(new URL(path, root), "utf8");
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const insideCode = (node) => {
      for (let parent = node.parent; parent; parent = parent.parent) {
        if (ts.isJsxElement(parent) && ["code", "pre", "script", "style"].includes(parent.openingElement.tagName.getText(file).toLowerCase())) return true;
        if (ts.isJsxSelfClosingElement(parent) && ["code", "pre", "script", "style"].includes(parent.tagName.getText(file).toLowerCase())) return true;
      }
      return false;
    };
    const visit = (node) => {
      if (ts.isJsxText(node) && !insideCode(node)) {
        const key = normalized(node.getText(file));
        if (key.length >= 16 && /[A-Za-z]/.test(key) && !isIdentifier(key) && !translations[key]) missing.add(`${path}: ${key}`);
      }
      if (ts.isJsxAttribute(node) && ["aria-label", "alt", "title", "placeholder"].includes(node.name.getText(file)) && node.initializer && ts.isStringLiteral(node.initializer)) {
        const key = normalized(node.initializer.text);
        if (/[A-Za-z]/.test(key) && !isIdentifier(key) && !translations[key]) missing.add(`${path} [${node.name.getText(file)}]: ${key}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }

  assert.deepEqual([...missing].sort(), [], `Missing Simplified Chinese entries:\n${[...missing].sort().join("\n")}`);
  for (const key of [
    "Build the source and authenticate.",
    "The endpoint is stateless and returns JSON responses. Use an MCP client that supports Streamable HTTP and custom Bearer authorization headers. Client interoperability is verified with the official TypeScript SDK; no named third party client is certified yet.",
    "Install the published package with the command shown above. You can also build the canonical source or link it locally.",
    "Copy unavailable",
    "Anyone with the link can view the symbol, rule, date window, reported metrics, candle archive, and assumptions. Public for 30 days; account and portfolio details are excluded.",
    "Your package", "dashboard.", "Find the right integration, inspect the published release, and start with a verified install command.",
    "Five official integrations", "Back to Packages home", "YOUR INTEGRATION CATALOG / 05", "Choose your entry point",
    "Each package page includes its registry source, compatibility notes, and an implementation guide.",
    "NEED THE FULL PLATFORM?", "Build with Tidelight Intelligence Cloud.",
    "Use one account for your projects, API keys, usage, and research jobs.", "Visit Intelligence Cloud",
    "03 / COMMANDS", "03 / HOOKS", "04 / EXAMPLES", "05 / EXAMPLES", "05 / SECURITY & TRUST",
    "4H REFERENCE", "Four-hour perpetual reference closes, separate from the Reality spot quote", "Stock perpetual",
  ]) assert.equal(typeof translations[key], "string", `Missing translation for ${key}`);
});

test("Simplified Chinese covers account, settings, landing, and developer console UI", async () => {
  const paths = [
    "app/account/page.tsx",
    "app/settings/page.tsx",
    "app/ui/account-tabs.tsx",
    "app/ui/account-copy-button.tsx",
    "app/ui/landing-page.tsx",
    "app/developers/page.tsx",
    "app/developers/console/ui.tsx",
    "app/developers/console/explorer.tsx",
    "app/developers/console/webhooks.tsx",
    "app/developers/console/state.tsx",
    "app/developers/support/support-center.tsx",
    "app/developers/oauth/consent/page.tsx",
    "app/developers/intelligence-ui-preview.tsx",
  ];
  const missing = new Set();
  const normalized = (value) => value.replace(/\s+/g, " ").trim();
  const decodeEntities = (value) => value.replaceAll("&amp;", "&").replaceAll("&apos;", "'").replaceAll("&quot;", '"');
  const isIdentifier = (value) => value.length < 2
    || /^(?:https?:\/\/|\/|[A-Z][A-Z0-9_:-]*\/)/.test(value)
    || (/^[A-Za-z_$][A-Za-z0-9_$:./?+=<>|{}"'-]*$/.test(value) && !/\s/.test(value));
  for (const path of paths) {
    const source = await readFile(new URL(path, root), "utf8");
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node) => {
      if (ts.isJsxText(node)) {
        const key = normalized(decodeEntities(node.getText(file)));
        if (key.length >= 16 && /[A-Za-z]/.test(key) && !isIdentifier(key) && !translations[key]) missing.add(`${path}: ${key}`);
      }
      if (ts.isJsxAttribute(node) && ["aria-label", "alt", "title", "placeholder"].includes(node.name.getText(file)) && node.initializer && ts.isStringLiteral(node.initializer)) {
        const key = normalized(decodeEntities(node.initializer.text));
        if (/[A-Za-z]/.test(key) && !isIdentifier(key) && !translations[key]) missing.add(`${path} [${node.name.getText(file)}]: ${key}`);
      }
      ts.forEachChild(node, visit);
    };
    visit(file);
  }
  assert.deepEqual([...missing].sort(), [], `Missing Simplified Chinese entries:\n${[...missing].sort().join("\n")}`);
  for (const key of [
    "My info", "Security", "Preference", "General", "Manage", "Bitget only",
    "RESEARCH SYNTHESIS", "AgentKey data connection.", "DYOR", "Do your own research.",
    "Market feed unavailable", "JSON response", "No API keys yet", "Request failed",
  ]) assert.equal(typeof translations[key], "string", `Missing Chinese account/settings/console translation: ${key}`);
  assert.equal(translations.DYOR, "自行研究", "DYOR should not be rendered as an unrelated brand name");
});

test("Simplified Chinese market radar localizes dynamic labels and feed states", async () => {
  const radar = await readFile(new URL("app/ui/market-radar.tsx", root), "utf8");
  for (const key of [
    "Semiconductors", "Mobility", "Cloud & AI", "Commerce", "4H REFERENCE", "Four-hour perpetual reference closes, separate from the Reality spot quote",
    "Stock perpetual", "Issuer reference", "Market feed unavailable", "Timestamp unverified", "Bitget public market feed · updating every 15 seconds",
    "At least one Bitget quote is stale or has an unverified timestamp", "Bitget feed reconnecting · last verified quotes are retained",
    "Bitget market feed unavailable · no sample prices shown",
  ]) assert.equal(typeof translations[key], "string", `Missing Simplified Chinese market radar translation: ${key}`);
  assert.match(radar, /const \{ language, translate \} = useLanguage\(\)/);
  assert.match(radar, /translate\(company\.field\)/);
  assert.match(radar, /new Intl\.RelativeTimeFormat\(language/);
  assert.match(radar, /translate\(feedState === "live"/);
});

test("Research evidence trace labels remain available in Simplified Chinese", async () => {
  const source = await readFile(new URL("app/ui/agent-flow-desk.tsx", root), "utf8");
  for (const key of ["Evidence trace", "Source linkage shows provenance; it does not independently verify claim support.", "Retrieved excerpts are not quote-verified.", "Reality tokenized spot", "U.S. stock perpetual", "Supports", "Challenges", "No model confidence recorded"]) {
    assert.equal(typeof translations[key], "string", `Missing evidence trace translation: ${key}`);
    assert.ok(source.includes(key) && source.includes("translate("), `Evidence trace must translate ${key}`);
  }
});

test("Simplified Chinese covers fixed public research replay copy and preserves evidence verbatim", async () => {
  const source = await readFile(new URL("app/replay/[token]/page.tsx", root), "utf8");
  assert.equal(translations["Matched source · {publisher} ↗"].replace("{publisher}", "SEC"), "匹配来源 · SEC ↗");
  assert.equal(translations["Captured excerpt offsets · {start}–{end}"].replace("{start}", "3").replace("{end}", "12"), "捕获摘录的偏移位置 · 3–12");
  const file = ts.createSourceFile("app/replay/[token]/page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const missing = new Set();
  const normalized = (value) => value.replace(/\s+/g, " ").trim();
  const visit = (node) => {
    if (ts.isJsxText(node)) {
      const key = normalized(node.getText(file));
      if (key.length >= 2 && /[A-Za-z]/.test(key) && !translations[key]) missing.add(key);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  assert.deepEqual([...missing].sort(), [], `Missing public replay translations:\n${[...missing].sort().join("\n")}`);
  for (const key of [
    "One research run, ready to inspect.", "Separate evidence. Separate gates.",
    "Model-reported score, not a calibrated probability.", "Sources attached to this assessment",
    "No cited source links were stored for this assessment.", "Claim checks", "Supports this reading",
    "Challenges this reading", "Why the handoff was held", "Risks and next check",
    "RESEARCH ONLY", "REVIEW QUALIFIED", "Verification rule", "Counterpoint", "Unavailable",
    "Public research replay. Market values are snapshots, AI summaries are interpretations, and this is not investment advice or audited performance.",
  ]) assert.equal(typeof translations[key], "string", `Missing public replay translation: ${key}`);
  for (const dynamicEvidence of ["{replay.question}", "{asset.summary}", "{point.text}", "{source.title || source.url}", "{reason}"]) {
    assert.ok(source.includes(dynamicEvidence), `Keep published evidence content intact: ${dynamicEvidence}`);
  }
});

test("Simplified Chinese JSON has no duplicate keys and preserves Tidelight identifiers", async () => {
  const source = await readFile(new URL("app/i18n/zh-CN.json", root), "utf8");
  const document = parseDocument(source, { uniqueKeys: true });
  assert.deepEqual(document.errors, [], "Locale JSON must have unique keys");
  const duplicateProbe = parseDocument('{"same":"one","same":"two"}', { uniqueKeys: true });
  assert.ok(duplicateProbe.errors.some((error) => error.code === "DUPLICATE_KEY"), "Duplicate-key detection must be active");
  for (const [key, value] of [
    ["Tidelight", "Tidelight"],
    ["Public strategy replay · Tidelight", "公开策略回放 · Tidelight"],
    ["TIDELIGHT PEOPLE", "TIDELIGHT PEOPLE"],
    ["TIDELIGHT ·", "TIDELIGHT ·"],
    ["tidelight.strategy-run.v1", "tidelight.strategy-run.v1"],
    ["tidelight.app", "tidelight.app"],
  ]) assert.equal(translations[key], value, `Unexpected brand or identifier translation for ${key}`);
  for (const value of Object.values(translations)) {
    if (typeof value === "string") assert.doesNotMatch(value, /潮光|潮汐灯/, "Tidelight must keep its trademark spelling");
  }
});

test("ecosystem READMEs link complete Simplified Chinese companions", async () => {
  for (const path of [
    "docs/packages/README.md",
    "production/tidelight-hackathon-cinematic-demo/README.md",
    "public/components/mcp/server/README.md",
    "public/evidence/README.md",
  ]) {
    const english = await readFile(new URL(path, root), "utf8");
    const chinesePath = path.replace(/README\.md$/, "README.zh-CN.md");
    const chinese = await readFile(new URL(chinesePath, root), "utf8");
    assert.match(english, /README\.zh-CN\.md/, `${path} must link its Chinese companion`);
    assert.match(chinese, /English version: \[README\.md\]\(README\.md\)/, `${chinesePath} must link back to English`);
    assert.ok(chinese.includes("Tidelight"), `${chinesePath} must preserve the product name`);
  }
});


test("Free-form developer research answers have Simplified Chinese labels and guidance", () => {
  assert.equal(translations["Research answers"], "研究问答");
  assert.equal(translations["Ask about one company"], "询问一家公司的情况");
  assert.equal(translations["An answer may be incomplete or unavailable."], "答案可能不完整，也可能无法提供。");
  assert.equal(translations["For a follow-up, include"], "如需追问，请在请求中传入");
});
