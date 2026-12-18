"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeQuickSwitch } from "@/app/ui/theme-provider";
import { LanguageToggle, useLanguage } from "@/app/ui/language-provider";
import { useModalKeyboard } from "@/app/ui/use-modal-keyboard";
import { EcosystemSwitcher } from "./ecosystem-switcher";

type PlatformNavProps = {
  active?: "platform" | "packages" | "support";
  ecosystem?: "tidelight" | "intelligence" | "packages";
  packageHome?: boolean;
};

type MobileDockCurrent = "platform" | "console" | "packages" | "support" | "docs";

export function DeveloperMobileDock({ current = "platform", packageHref = "https://package.tidelight.app/dashboard" }: { current?: MobileDockCurrent; packageHref?: string }) {
  const items = [
    { id: "platform", label: "Cloud", href: "https://tidelight.app/developers", icon: "M3 10.5 12 3l9 7.5M5 9v11h14V9M9 20v-6h6v6" },
    { id: "console", label: "Console", href: "https://tidelight.app/developers/console", icon: "M4 5h16v14H4zM8 9l3 3-3 3M13 15h3" },
    { id: "packages", label: "Packages", href: packageHref, icon: "M12 3 21 8v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8" },
    { id: "docs", label: "Docs", href: "https://dev.tidelight.app", icon: "M6 3h8l4 4v14H6zM14 3v5h5M9 12h6M9 16h6" },
    { id: "tidelight", label: "Tidelight", href: "https://tidelight.app/", icon: "M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5" },
    { id: "support", label: "Support", href: `https://tidelight.app/developers/support?ecosystem=${current === "packages" ? "packages" : "intelligence"}`, icon: "M4 5h16v12H9l-5 4zM8 9h8M8 13h5" },
  ] as const;
  return <nav className="tic-mobile-system-dock" aria-label="Developer systems">{items.map(item => <Link key={item.id} href={item.href} aria-current={current === item.id ? "page" : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={item.icon} /></svg><span>{item.label}</span></Link>)}</nav>;
}

const menuItems = [
  { href: "https://tidelight.app/developers", title: "Intelligence Cloud", note: "Build on Tidelight market intelligence", key: "platform" },
  { href: "https://dev.tidelight.app", title: "Documentation", note: "Guides, API reference, and quickstarts", key: "docs" },
  { href: "https://package.tidelight.app", title: "Packages", note: "SDK, MCP, Python, React, and CLI", key: "packages" },
  { href: "https://tidelight.app/developers/integrations", title: "Integration guides", note: "Choose API, remote MCP, or official packages", key: "integrations" },
  { href: "https://status.tidelight.app", title: "System status", note: "Live availability across Tidelight services", key: "status" },
  { href: "https://tidelight.app/developers/support", title: "Human support", note: "Talk directly with the Tidelight team", key: "support" },
] as const;

export function PlatformNav({ active = "platform", ecosystem, packageHome = false }: PlatformNavProps) {
  const pathname = usePathname();
  const { language } = useLanguage();
  const chinese = language === "zh-CN";
  const activeItem = pathname === "/developers/integrations" ? "integrations" : active;
  const groups = [
    { label: chinese ? "开发资源" : "Build", items: menuItems.slice(0, 4) },
    { label: chinese ? "服务与支持" : "Help & status", items: menuItems.slice(4) },
  ];
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = useId();
  const menuTitleId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const currentSystem = ecosystem ?? (active === "packages" ? "packages" : active === "support" ? "tidelight" : "intelligence");
  const homeHref = currentSystem === "packages" ? "https://package.tidelight.app/" : currentSystem === "tidelight" ? "https://tidelight.app/" : "https://tidelight.app/developers";
  const consoleHref = currentSystem === "packages" ? "https://package.tidelight.app/dashboard" : currentSystem === "tidelight" ? "https://tidelight.app/overview" : "https://tidelight.app/developers/console";
  useModalKeyboard({ open: menuOpen, dialogRef: menuRef, initialFocusRef: closeRef, returnFocusRef: toggleRef, onEscape: () => setMenuOpen(false) });

  useEffect(() => {
    if (!menuOpen) return;
    const mobileLayout = window.matchMedia("(max-width: 1200px)");
    const closeOnDesktop = () => {
      if (!mobileLayout.matches) setMenuOpen(false);
    };
    mobileLayout.addEventListener("change", closeOnDesktop);
    return () => mobileLayout.removeEventListener("change", closeOnDesktop);
  }, [menuOpen]);

  return <><nav className="tic-top tic-premium-top tic-platform-nav" aria-label="Developer navigation">
    <Link href={homeHref} className="tic-brand">
      <Image src="/tidelight-mark.svg" alt="" width={30} height={30} priority />
      <span className="tic-brand-name">Tidelight</span>
      <span className="tic-brand-divider" aria-hidden="true" />
      <span>{active === "packages" ? "Packages" : active === "support" ? "Support" : "Intelligence Cloud"}</span>
    </Link>
    <div className="tic-platform-nav-links">
      <Link href="https://dev.tidelight.app">Docs</Link>
      {active !== "packages" ? <Link href="https://package.tidelight.app">Packages</Link> : null}
      <Link href="https://status.tidelight.app">Status</Link>
      <Link href={`https://tidelight.app/developers/support?ecosystem=${currentSystem}`} aria-current={active === "support" ? "page" : undefined}>Support</Link>
      <EcosystemSwitcher current={currentSystem} />
      <ThemeQuickSwitch />
      <Link href={consoleHref} className="tic-button tic-nav-cta">{currentSystem === "packages" ? "Open dashboard" : "Open console"} <span aria-hidden="true">↗</span></Link>
    </div>
    <LanguageToggle className="tic-language-toggle" />
    {active !== "support" ? <Link
      href={consoleHref}
      className="tic-mobile-quick-cta"
      aria-label={currentSystem === "packages" ? "Open package dashboard" : "Open developer console"}
    >{currentSystem === "packages" ? "Dashboard" : "Console"}<span aria-hidden="true">↗</span></Link> : null}
    <div className={`tic-mobile-menu${menuOpen ? " is-open" : ""}`}>
      <button
        className="tic-mobile-menu-toggle"
        type="button"
        ref={toggleRef}
        aria-label={menuOpen ? "Close developer navigation" : "Open developer navigation"}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        aria-hidden={menuOpen || undefined}
        tabIndex={menuOpen ? -1 : 0}
        onClick={() => setMenuOpen(value => !value)}
      >
        <span className="tic-mobile-menu-icon" aria-hidden="true"><i /><i /></span>
        <span className="tic-mobile-menu-label">{menuOpen ? "Close" : "Menu"}</span>
      </button>
      <div
        className="tic-mobile-menu-panel"
        ref={menuRef}
        id={menuId}
        role="dialog"
        aria-modal="true"
        aria-labelledby={menuTitleId}
        tabIndex={-1}
        hidden={!menuOpen}
      >
        <div className="tic-mobile-menu-heading">
          <div className="tic-mobile-menu-brand-row">
            <Link href={homeHref} className="tic-brand" onClick={() => setMenuOpen(false)}>
              <Image src="/tidelight-mark.svg" alt="" width={30} height={30} />
              <span className="tic-brand-name">Tidelight</span>
              <span>{active === "packages" ? "Packages" : active === "support" ? "Support" : "Intelligence Cloud"}</span>
            </Link>
            <button ref={closeRef} className="tic-mobile-menu-close" type="button" aria-label="Close developer navigation" onClick={() => setMenuOpen(false)}>
              <span className="tic-mobile-menu-icon" aria-hidden="true"><i /><i /></span>
            </button>
          </div>
        </div>
        <div className="tic-mobile-menu-scroll">
          <div className="tic-mobile-ecosystem">
            <p className="tic-eyebrow" id={menuTitleId}>DEVELOPER PLATFORM</p>
            {menuOpen ? <EcosystemSwitcher current={currentSystem} inline /> : null}
          </div>
          <div className="tic-mobile-menu-items">
            {groups.map(group => <section key={group.items[0].key} aria-label={group.label}>
              <p aria-hidden="true">{group.label}</p>
              {group.items.map(item => <Link
            href={item.key === "support" && active === "packages" ? "https://tidelight.app/developers/support?ecosystem=packages" : item.href}
            key={item.key}
            aria-current={item.key === activeItem ? "page" : undefined}
            onClick={() => setMenuOpen(false)}
          >
            <span><strong>{item.title}</strong><small>{item.note}</small></span>
            <span className="tic-mobile-menu-arrow" aria-hidden="true">›</span>
              </Link>)}
            </section>)}
          </div>
        </div>
        <div className="tic-mobile-menu-footer">
        <div className="tic-mobile-menu-preferences">
          <div><span>Appearance</span><ThemeQuickSwitch /></div>
          <div><span>Language</span><LanguageToggle className="tic-language-toggle" /></div>
        </div>
        <Link href={consoleHref} className="tic-button tic-primary tic-mobile-menu-cta" onClick={() => setMenuOpen(false)}>{currentSystem === "packages" ? "Open package dashboard" : "Open console"} <span aria-hidden="true">→</span></Link>
        </div>
      </div>
    </div>
  </nav>{!menuOpen && active !== "support" ? <DeveloperMobileDock current={active === "packages" ? "packages" : "platform"} packageHref={packageHome ? "https://package.tidelight.app/" : undefined} /> : null}</>;
}
