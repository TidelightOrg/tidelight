"use client";

import { ExperienceSwitch, ThemePicker, useExperience } from "@/app/ui/theme-provider";
import { LanguagePicker, useLanguage } from "@/app/ui/language-provider";
import "./workspace-preferences.css";

function LayoutPreview({ simple }: { simple: boolean }) {
  return <svg className="preference-preview" aria-hidden="true" viewBox="0 0 260 112" fill="none">
    <rect x="6" y="5" width="248" height="102" rx="9" fill="#0a252c" stroke="#548881"/>
    <path d="M6 26h248" stroke="#548881"/>
    <circle cx="19" cy="16" r="3" fill="#ffc580"/>
    <path d="M28 16h22M222 16h20" stroke="#a7dbc9" strokeWidth="3"/>
    {simple ? <>
      <rect x="47" y="41" width="166" height="49" rx="6" stroke="#83d8bf"/>
      <path d="M60 54h93M60 63h67" stroke="#a7dbc9" strokeWidth="3"/>
      <rect x="172" y="71" width="30" height="10" rx="4" fill="#ffc580"/>
    </> : <>
      <path d="M57 26v81M175 26v81" stroke="#548881"/>
      <path d="M17 41h27M17 52h21M17 63h27M17 74h19M17 85h26" stroke="#a7dbc9" strokeWidth="3"/>
      <rect x="68" y="37" width="96" height="31" rx="4" stroke="#83d8bf"/>
      <rect x="131" y="53" width="25" height="8" rx="3" fill="#ffc580"/>
      <path d="M68 80h88M68 90h67M187 41h52M187 51h36M187 75h52M187 85h31" stroke="#a7dbc9" strokeWidth="3"/>
    </>}
  </svg>;
}

export default function WorkspacePreferences() {
  const simple = useExperience().mode === "mini";
  const { translate } = useLanguage();
  return <div className="desk-preferences">
    <section className="preference-view">
      <h2>{translate("Workspace view")}</h2>
      <ExperienceSwitch />
      <LayoutPreview simple={simple} />
      <p role="status">{translate(simple
        ? "Simple keeps the focus on one question and its sources."
        : "Full adds source discovery, Strategy Lab and other research tools.")}</p>
    </section>
    <section id="account-preferences" tabIndex={-1}>
      <h2>{translate("Language")}</h2>
      <LanguagePicker />
    </section>
    <section id="account-appearance" tabIndex={-1}>
      <h2>{translate("Appearance")}</h2>
      <ThemePicker />
    </section>
  </div>;
}
