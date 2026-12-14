"use client";

import Link from "next/link";
import { useFormStatus } from "react-dom";
import { useLanguage } from "./language-provider";
import { useExperience } from "./theme-provider";
import "./research-index.css";

export function ResearchIndex({ current }: { current: "/monitor" | "/briefs" }) {
  const { mode } = useExperience();
  const { translate, language } = useLanguage();
  if (mode !== "pro") return null;
  return <nav className="research-index" aria-label={language === "zh-CN" ? "研究导航" : "Research navigation"}>
    {([["/research", "Research desk"], ["/monitor", "Research Monitor"], ["/briefs", "Saved briefs"]] as const).map(([href, label]) =>
      <Link key={href} href={href} aria-current={href === current ? "page" : undefined}>{translate(label)}</Link>)}
  </nav>;
}

export function MonitorSubmit({ capped }: { capped: boolean }) {
  const { pending } = useFormStatus();
  const { mode } = useExperience();
  const { language } = useLanguage();
  if (mode !== "pro") return <button type="submit" disabled={capped}>Create monitor <span>↗</span></button>;

  const label = language === "zh-CN" ? "创建监控" : "Create monitor";
  return <button type="submit" disabled={capped || pending}>
    <span role="status">{pending ? language === "zh-CN" ? "正在创建监控…" : "Creating monitor…" : label}</span> <span>↗</span>
  </button>;
}

export function EmptyFolio() {
  const { mode } = useExperience();
  if (mode !== "pro") return null;
  return <svg className="empty-folio" viewBox="0 0 300 156" fill="none" stroke="currentColor" aria-hidden="true">
    <circle cx="150" cy="76" r="70" strokeDasharray="1 5" />
    <path d="M12 126H288M38 134H262M84 142H216" opacity=".4"/>
    {[-16,0,16].map(angle => <g key={angle} transform={`rotate(${angle} 150 116)`}>
      <path d="M110 18H173L190 35V122H110Z" fill="var(--panel)" strokeWidth="1.6"/>
      <path d="M173 18V35H190M121 44H158M121 50H149"/>
    </g>)}
    <path d="M65 78H127L140 90H235L224 128H76Z" fill="var(--panel)" strokeWidth="2"/>
    {[0,5,10,15].map(y => <path key={y} transform={`translate(0 ${y})`} d="M86 98Q108 88 141 100T211 98"/>)}
    <path d="M149 90V116L157 109L165 116V90Z" stroke="none" fill="var(--amber)"/>
  </svg>;
}

export function MonitorRetry() {
  const { mode } = useExperience();
  const { translate } = useLanguage();
  if (mode !== "pro") return null;
  return <button type="button" onClick={() => window.location.reload()}>{translate("Try again")}</button>;
}
