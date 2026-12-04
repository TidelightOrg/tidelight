export type ResearchQuestionLanguage = "en" | "zh-CN";

const chinesePatterns: Array<[RegExp, (ticker: string) => string]> = [
  [/^What has changed for ([A-Z]{1,6}) recently\?$/, (ticker) => `最近，${ticker} 有什么变化？`],
  [/^What news about ([A-Z]{1,6}) should I know\?$/, (ticker) => `有哪些关于 ${ticker} 的新闻值得了解？`],
  [/^Why are people talking about ([A-Z]{1,6}) today\?$/, (ticker) => `今天大家为什么在谈论 ${ticker}？`],
  [/^How does the tokenized market for ([A-Z]{1,6}) compare with the company's share\?$/, (ticker) => `${ticker} 的代币化市场与公司股票有何不同？`],
  [/^For example: What changed for ([A-Z]{1,6}) recently\?$/, (ticker) => `例如：${ticker} 最近有什么变化？`],
  [/^What changed for ([A-Z]{1,6}) since the latest evidence\?$/, (ticker) => `自最新证据以来，${ticker} 有哪些变化？`],
  [/^What are the key risks around ([A-Z]{1,6}) right now\?$/, (ticker) => `目前 ${ticker} 面临哪些主要风险？`],
  [/^Review recent evidence and market context for ([A-Z]{1,6})$/, (ticker) => `查看 ${ticker} 的近期证据和市场背景`],
  [/^Is the r([A-Z]{1,6}) market supported by current evidence\?$/, (ticker) => `当前证据是否支持 r${ticker} 市场？`],
];

const chineseExact: Record<string, string> = {
  "For example: What changed after NVIDIA’s latest earnings?": "例如：NVIDIA 最新财报发布后发生了什么变化？",
};

export function localizeResearchSuggestion(question: string, language: ResearchQuestionLanguage): string {
  if (language !== "zh-CN") return question;
  if (chineseExact[question]) return chineseExact[question];
  for (const [pattern, translate] of chinesePatterns) {
    const match = question.match(pattern);
    if (match) return translate(match[1]);
  }
  return question;
}
