"use client";

import { useLanguage } from "@/app/ui/language-provider";

export default function ResearchResult({ result }: { result: object }) {
  const { language } = useLanguage();
  const chinese = language === "zh-CN";
  const snapshot = result as { evidence?: { coverage?: Record<string, unknown> } };
  const succeeded = snapshot.evidence?.coverage?.public_feed_requests_succeeded;
  const failed = snapshot.evidence?.coverage?.public_feed_requests_failed;
  return <details>
    <summary>{chinese ? "快照 JSON" : "Snapshot JSON"}</summary>
    {typeof succeeded === "number" && typeof failed === "number" && <p>
      {chinese
        ? `公开新闻源请求成功 ${succeeded} 次，失败 ${failed} 次。`
        : `Public feed requests: ${succeeded} succeeded, ${failed} failed.`}
    </p>}
    <pre>{JSON.stringify(result, null, 2)}</pre>
  </details>;
}
