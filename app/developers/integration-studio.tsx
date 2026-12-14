"use client";

import { useState } from "react";
import { useLanguage } from "@/app/ui/language-provider";
import { packageCatalog, type PackageId } from "./packages/catalog.generated";
import { CopyCodeButton } from "./packages/copyable-code";
import { useRegistryPackage } from "./packages/registry-facts";
import "./integration-studio.css";

const names = { sdk: "TypeScript SDK", python: "Python", cli: "CLI", mcp: "MCP", react: "React" };

export function IntegrationStudio() {
  const [selected, choose] = useState<PackageId>("sdk");
  const { language } = useLanguage();
  const zh = language === "zh-CN";
  const item = packageCatalog.find(p => p.id === selected)!;
  const { entry, checking } = useRegistryPackage(selected);
  const index = packageCatalog.indexOf(item);
  return <section className="integration-studio" aria-label={zh ? "选择集成方式" : "Choose an integration"}>
    <svg viewBox="0 0 420 114" fill="none" stroke="currentColor" aria-hidden="true">
      {packageCatalog.map(({id}, i) => <g key={id} className={i === index ? "lit-port" : undefined}>
        <path d={`M${42+84*i} 106V94Q${42+84*i} 84 ${55+78*i} 84L${180+i*15} 64V41`}/>
        <rect x={32+i*84} y="96" width="20" height="10" rx="2" fill="currentColor"/>
      </g>)}
      {[20,10,0].map(y => <g key={y} transform={`translate(0 ${y})`} strokeLinejoin="round">
        <path d="M144 28L210 3L276 28V35L210 60L144 35Z" fill="var(--panel)"/>
        <path d="M144 28L210 53L276 28M210 53V60"/>
      </g>)}
      <path className="lit-port" d="M177 28L210 15L243 28L210 41Z M196 28L210 23L224 28L210 33Z" fill="currentColor" fillRule="evenodd"/>
    </svg>
    <div className="studio-ports">{packageCatalog.map(({id}) =>
      <button type="button" key={id} aria-pressed={selected === id} onClick={() => choose(id)}>{names[id]}</button>)}</div>
    <div aria-live="polite" aria-atomic="true">
      <p>{zh ? "安装" : "Install"} · {entry.registry === "npm" ? "npm" : "PyPI"} · {checking ? zh ? "正在检查…" : "Checking…" : entry.status === "published" ? zh ? "已发布" : "Published" : zh ? "上次验证的版本" : "Last verified release"}</p>
      <div className="studio-command"><code>{entry.install}</code><CopyCodeButton key={entry.install} code={entry.install} packageName={entry.name}/></div>
    </div>
    <a href={`https://package.tidelight.app${item.display.href}#quickstart`}>{names[selected]} {zh ? "快速入门" : "quickstart"} →</a>
  </section>;
}
