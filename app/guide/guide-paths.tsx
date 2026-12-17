"use client";

import type { ReactNode } from "react";
import { useExperience } from "@/app/ui/theme-provider";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";
import styles from "./guide.module.css";

export function GuideSurface({ children }: { children: ReactNode }) {
  return <div className={`content-wrap inner-page ${styles.page}`} {...localizeAfterHydration}>{children}</div>;
}

function PassageLens() {
  return <svg aria-hidden="true" viewBox="0 0 320 136" fill="none">
    <path d="M10 35h300M10 68h300M10 101h300M44 8v120M276 8v120" stroke="#82d6c3" opacity=".24" strokeDasharray="3 5"/>
    <g transform="rotate(-7 106 72)">
      <rect x="62" y="16" width="104" height="107" rx="5" fill="#75bdac"/>
      <path d="M76 30h54M76 40h66M76 50h32" stroke="#22524e" strokeWidth="4"/>
    </g>
    <rect x="93" y="12" width="111" height="112" rx="5" fill="#fffae9"/>
    <path d="M107 29h50M107 42h79M107 54h54M107 89h79M107 101h51" stroke="#547873" strokeWidth="4"/>
    <path d="M106 70h94" stroke="#ffcc75" strokeWidth="14"/>
    <path d="M107 70h70" stroke="#674514" strokeWidth="3"/>
    <path d="m224 95 37 28" stroke="#80deca" strokeWidth="12" strokeLinecap="round"/>
    <circle cx="199" cy="70" r="38" fill="#103b41" stroke="#80deca" strokeWidth="5"/>
    <path d="M172 70h54" stroke="#ffcc75" strokeWidth="18"/>
    <path d="M172 70h43" stroke="#674514" strokeWidth="5"/>
    <path d="M181 51h34M181 89h22" stroke="#c0eadd" strokeWidth="4"/>
  </svg>;
}

export default function GuidePaths() {
  const { mode } = useExperience();
  const zh = useLanguage().language === "zh-CN";
  const paths = [
    { id: "mini", title: "Mini", copy: zh
      ? "选择公司公告或监管文件。打开原文，核对引文及其上下文。"
      : "Choose a company release or filing. Open the original and check the quoted passage in context." },
    { id: "pro", title: "Full", copy: zh
      ? "添加公开来源进行对照，或将问题转到完整研究中查找来源。核对每条引文支持的结论。"
      : "Compare public sources or carry the question into Full Research for source discovery. Check which claim each citation supports." },
  ];
  return <aside className={styles.paths} aria-label={zh ? "研究路径" : "Research paths"}>
    <PassageLens />
    <p>{zh ? "示例将以当前模式打开，可编辑，不会自动提交。" : "The example opens in your current mode. You can edit it. Nothing runs automatically."}</p>
    {paths.map(path => <details key={path.id} open={mode === path.id}>
      <summary>{path.title} {mode === path.id && <small>{zh ? "当前模式" : "Current mode"}</small>}</summary>
      <p>{path.copy}</p>
    </details>)}
  </aside>;
}
