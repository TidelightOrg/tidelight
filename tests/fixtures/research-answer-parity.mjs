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
