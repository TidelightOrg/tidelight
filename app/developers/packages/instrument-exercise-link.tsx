"use client";

import type { ReactNode } from "react";
import { localizeAfterHydration, useLanguage } from "@/app/ui/language-provider";
import styles from "./package-directory.module.css";

export function DeveloperExamplePage({ className, children }: { className: string; children: ReactNode }) {
  return <main className={className} {...localizeAfterHydration}>{children}</main>;
}

export function InstrumentExerciseLink({ portal = false }: { portal?: boolean }) {
  const zh = useLanguage().language === "zh-CN";
  const href = portal ? "https://package.tidelight.app/#instrument-lookup" : "#instrument-lookup";
  return <a className={styles.exampleJump} href={href} {...localizeAfterHydration}>
    {zh ? "免密钥试用多场所查询" : "Try a multi-venue lookup without a key"}
    <span aria-hidden="true">{portal ? "↗" : "↓"}</span>
  </a>;
}
