"use client";

import { useLanguage } from "./language-provider";
import { useExperience } from "./theme-provider";
import "./section-index.css";

export default function SectionIndex({ links }: { links: [string, string, string][] }) {
  const { language } = useLanguage();
  const { mode } = useExperience();
  const zh = language === "zh-CN";
  return <nav className="section-index" aria-label={zh ? "页内导航" : "On this page"}>
    {links.map(([id, en, cn], i) => <a key={id} href={`#${id}`}>
      {mode === "pro" && <small aria-hidden="true">{String(i+1).padStart(2,"0")}</small>}
      {zh ? cn : en}
    </a>)}
  </nav>;
}
