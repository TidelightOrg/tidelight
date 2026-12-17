export const researchAnswerParity = {
  asOf: "2026-11-17T21:25:00.000Z",
  publishedAt: "2026-11-17T21:20:51.000Z",
  url: "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000088/exhibit.htm",
  questions: [
    "What changed for NVDA after its latest earnings, and which risks could alter the view?",
    "How did the NVDA share price react to the latest earnings?",
  ],
};
researchAnswerParity.expected = [
  {
    status: "partial",
    sections: [{
      ticker: "NVDA",
      text: "In the quarter ended October 25, 2026, revenue reached $11B. The evidence I verified does not establish which risks could change the outlook. The filing doesn’t establish how the stock reacted.",
      sourceUrls: [researchAnswerParity.url],
    }],
    limitation: "I could verify part of your question, but not all of it.",
  },
  { status: "unavailable", sections: [], limitation: "I couldn’t verify enough to answer your question. You can see what I found or try again." },
];

export const researchOutlookParity = {
  ...researchAnswerParity,
  previousQuestion: researchAnswerParity.questions[0],
  followUp: "What was management’s outlook for next quarter?",
};
const { url, publishedAt } = researchOutlookParity;
researchOutlookParity.evidence = {
  latestNoticeAt: publishedAt,
  sources: [{ title: "SEC earnings exhibit", url, publisher: "SEC EDGAR", via: "Official source", publishedAt, snippet: "Synthetic quarterly guidance example." }],
  release: {
    periodEnd: "2026-10-25", fiscal: { quarter: 3, year: 2027 }, publishedAt, url, revenue: { value: 115.8e9 },
    outlook: { estimate: 130e9, band: 3, extraWeek: true, excludesChinaCompute: true, period: { quarter: 4, year: 2027 } },
  },
};
researchOutlookParity.expected = {
  status: "answered",
  sections: [{
    ticker: "NVDA",
    text: "Management expected Q4 FY2027 revenue of $130B (±3%), including an extra week. The outlook assumes no Data Center compute sales from China. This was guidance, not reported revenue, from the earnings release published November 17, 2026.",
    sourceUrls: [url],
  }],
};
researchOutlookParity.unavailable = {
  status: "unavailable", sections: [],
  limitation: "I couldn’t verify management’s guidance for the period you asked about. You can inspect the sources I found or try again.",
};
