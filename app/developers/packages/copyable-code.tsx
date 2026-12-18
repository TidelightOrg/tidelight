"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";
import { SyntaxCode } from "./syntax-code";

export function CopyCodeButton({ code, packageName, className = "tic-code-copy" }: { code: string; packageName?: string; className?: string }) {
  const { translate } = useLanguage();
  const [status, setStatus] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(null), status === "copied" ? 1800 : 2600);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  const message = status === "copied" ? "Copied" : status === "failed" ? "Copy unavailable" : null;
  const action = status === "copied" ? "Code copied" : message ?? (packageName ? "Copy install command" : "Copy code");
  const accessibleLabel = [translate(action), packageName].filter(Boolean).join(" · ");
  return <button type="button" className={className} onClick={copy} aria-live="polite" aria-label={accessibleLabel}>
    {translate(message ?? (packageName ? "Copy" : "Copy code"))}
  </button>;
}

export function CopyableCode({ code, language }: { code: string; language: string }) {
  return <section className="tic-code-card" aria-label={`${language} code sample`}>
    <div className="tic-code-toolbar">
      <span className="tic-code-language">{language}</span>
      <CopyCodeButton key={code} code={code} />
    </div>
    <pre tabIndex={0}><code><SyntaxCode code={code} language={language} /></code></pre>
  </section>;
}
