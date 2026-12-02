"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useRef } from "react";
import { NavigationTrail } from "@/app/ui/navigation-icon";
import { ThemeQuickSwitch } from "@/app/ui/theme-provider";
import { LanguageToggle } from "@/app/ui/language-provider";
import { LandingUseCaseMenuLinks } from "@/app/ui/landing-use-case-menu-links";
import styles from "./landing-navigation.module.css";

const destinations = [
  { href: "/#method", label: "The method" },
  { href: "/#handbook", label: "Docs", mobile: "Handbook" },
  { href: "/developers", label: "Developers" },
  { href: "/judge", label: "Judge Mode" },
  { href: "/status", label: "Status", mobile: "System status" },
  { href: "https://blogs.tidelight.app", label: "Field Notes" },
];

export function LandingNavigation() {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function dismissOutside(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    }
    document.addEventListener("pointerdown", dismissOutside);
    return () => document.removeEventListener("pointerdown", dismissOutside);
  }, []);

  return <nav className={`landing-nav ${styles.header}`} aria-label="Tidelight landing navigation">
    <Link className="landing-brand" href="/"><Image className="landing-mark" src="/tidelight-mark.svg" alt="" width={30} height={30} priority /><span>tide<span>light</span></span></Link>
    <div className="landing-nav-actions">
      <div className={`landing-nav-links ${styles.links}`}>
        <Link href="/use-cases">Use cases</Link>
        {destinations.map(({ href, label }) => <Link href={href} key={href}>{label}</Link>)}
      </div>
      <details ref={menu} className="landing-mobile-menu" onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }} onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) {
          event.currentTarget.open = false;
        }
      }}>
        <summary aria-label="Open site navigation"><span className="landing-menu-glyph" aria-hidden="true"><i /><i /><i /></span><span>Menu</span></summary>
        <div className="landing-mobile-menu-panel" aria-label="Site navigation" onClick={(event) => {
          if (menu.current && event.target instanceof Element && event.target.closest("a")) menu.current.open = false;
        }}>
          <div className={styles.menuPreferences}><ThemeQuickSwitch /><LanguageToggle className="landing-language-toggle" /></div>
          <LandingUseCaseMenuLinks />
          {destinations.map(({ href, label, mobile }) => <Link key={href} href={href}>
            {mobile ?? label} <NavigationTrail className="landing-arrow" />
          </Link>)}
        </div>
      </details>
      <div className={styles.preferences}><ThemeQuickSwitch /><LanguageToggle className="landing-language-toggle" /></div>
      <Link className="landing-nav-workspace" href="/overview">Open workspace</Link>
    </div>
  </nav>;
}
