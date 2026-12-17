"use client";

import NightwatchHorizon from "./nightwatch-horizon";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { signOut } from "@/app/actions";
import { useExperience } from "@/app/ui/theme-provider";
import { ExperienceSwitch, ThemeQuickSwitch } from "@/app/ui/theme-provider";
import { NavigationIcon, NavigationTrail, type NavigationIconName } from "@/app/ui/navigation-icon";
import styles from "./workspace-navigation.module.css";
import { LanguageToggle, useLanguage } from "@/app/ui/language-provider";

const comparisonNames = new Map([
  ["/markets/compare", "Market comparisons"],
  ["/markets/compare/workbench", "Market workbench"],
  ["/markets/compare/daily-reset", "Daily ETF resets"],
  ["/markets/compare/options-at-expiry", "Options at expiry"],
  ["/markets/compare/concentration", "Portfolio concentration"],
]);

const navigationGroups: { label: string; items: { href: string; label: string; icon: NavigationIconName; technical?: boolean; operatorOnly?: boolean }[] }[] = [
  { label: "Discover", items: [
    { href: "/overview", label: "Overview", icon: "overview" },
    { href: "/markets", label: "Market map", icon: "markets" },
    { href: "/watchlist", label: "Watchlist", icon: "watchlist" },
    { href: "/community", label: "Research community", icon: "community" },
    { href: "/guide", label: "Getting started", icon: "guide" },
    { href: "/demo", label: "Product walkthrough", icon: "demo", technical: true },
    { href: "/status", label: "System status", icon: "systems" },
    { href: "/settings", label: "Settings", icon: "settings" },
  ] },
  { label: "Research", items: [
    { href: "/flow", label: "Market research", icon: "flow", technical: true },
    { href: "/monitor", label: "Research Monitor", icon: "monitor" },
    { href: "/briefs", label: "Saved briefs", icon: "briefs", technical: true },
    { href: "/notifications", label: "Notifications", icon: "notifications" },
  ] },
  { label: "Strategy Lab", items: [
    { href: "/strategies", label: "Strategy lab", icon: "strategies", technical: true },
    { href: "/systems", label: "Research systems", icon: "systems", technical: true },
  ] },
  { label: "Paper Desk", items: [
    { href: "/nightwatch", label: "Nightwatch", icon: "nightwatch", technical: true },
    { href: "/futures", label: "Futures paper desk", icon: "futures", technical: true },
    { href: "/trading", label: "Bitget trading", icon: "trading", technical: true },
  ] },
  { label: "Developers", items: [
    { href: "/developers", label: "Developer documentation", icon: "research", technical: true },
    { href: "/operator", label: "Operator console", icon: "settings", technical: true, operatorOnly: true },
  ] },
];
const resourceLinks = [{ href: "/help", label: "Help", glyph: "?" }];
const mobilePrimaryNavigation = [
  { href: "/overview", label: "Overview", icon: "overview" as NavigationIconName },
  { href: "/flow", label: "Research", icon: "flow" as NavigationIconName },
  { href: "/markets", label: "Markets", icon: "markets" as NavigationIconName },
  { href: "/watchlist", label: "Watchlist", icon: "watchlist" as NavigationIconName },
];

const secondaryLabels: Record<string, string> = {
  about: "About", account: "Account", blog: "Field notes", capsule: "Decision capsule", research: "Company research",
  contact: "Contact", help: "Help", privacy: "Privacy", rate: "Rate Tidelight",
  storage: "Browser storage", "strategy-replay": "Strategy replay", terms: "Terms",
};

function DestinationFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { translate } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className={styles.filter}>
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" />
      </svg>
      <input ref={inputRef} type="search" value={value} aria-label={translate("Find a destination")}
        placeholder={translate("Find a destination")} autoComplete="off"
        onChange={(event) => onChange(event.target.value)} />
      {value && <button type="button" aria-label={translate("Clear navigation search")} onClick={() => {
        onChange("");
        inputRef.current?.focus();
      }}>×</button>}
    </div>
  );
}

export default function WorkspaceShell({ children, email, avatarUrl, displayName, isOperator, authUnavailable = false }: { children: ReactNode; email: string | null; avatarUrl: string | null; displayName: string | null; isOperator: boolean; authUnavailable?: boolean }) {
  const pathname = usePathname();
  const { mode, setMode: setExperienceMode } = useExperience();
  const { translate } = useLanguage();
  const allowedGroups = useMemo(() => navigationGroups.map((group) => ({ ...group, items: group.items
    .map((item) => mode === "mini" && item.href === "/flow" ? { ...item, href: "/research", label: "Ask a question", technical: false } : item)
    .filter((item) => (!item.technical || mode !== "mini") && (!item.operatorOnly || isOperator)) })).filter((group) => group.items.length), [isOperator, mode]);
  const proOnlyDestination = useMemo(() => mode === "mini"
    ? navigationGroups.flatMap((group) => group.items).find((item) => item.technical && (!item.operatorOnly || isOperator) && (pathname === item.href || pathname.startsWith(`${item.href}/`))) ?? null
    : null, [isOperator, mode, pathname]);
  const [search, setSearch] = useState({ path: pathname, value: "" });
  const query = search.path === pathname ? search.value : "";
  const needle = query.trim().toLowerCase();
  const visibleGroups = useMemo(() => {
    if (!needle) return allowedGroups;
    const matches = (label: string) => [label, translate(label)].some((value) => value.toLowerCase().includes(needle));
    return allowedGroups.map((group) => ({
      ...group,
      items: matches(group.label) ? group.items : group.items.filter((item) => matches(item.label) || item.href.slice(1).includes(needle)),
    })).filter((group) => group.items.length);
  }, [allowedGroups, needle, translate]);
  const onSearch = (value: string) => setSearch({ path: pathname, value });
  const profileLabel = authUnavailable ? "Account check unavailable" : displayName?.trim() || (email ? email.split("@")[0] : "Guest workspace");
  const profileInitial = profileLabel.slice(0, 1).toUpperCase() || "T";
  const [mobileMenuPath, setMobileMenuPath] = useState<string | null>(null);
  const mobileMenuOpen = mobileMenuPath === pathname;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const active = allowedGroups.flatMap((group) => group.items).find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`)) ?? proOnlyDestination;
  const section = pathname.split("/")[1];
  const marketActionPage = pathname === "/markets/corporate-actions" || pathname === "/markets/corporate-actions/";
  const comparison = comparisonNames.get(pathname.replace(/\/$/, ""));
  const symbol = marketActionPage || comparison ? undefined : pathname.match(/^\/markets\/([A-Za-z0-9.-]{1,20})\/?$/)?.[1]?.toUpperCase();
  const activeLabel = pathname === "/decisions" || pathname.startsWith("/decisions/")
    ? "Decision record" : marketActionPage ? "Corporate actions" : comparison ?? symbol ?? active?.label ?? secondaryLabels[section] ?? "Workspace";
  const opener = useRef<HTMLButtonElement>(null);
  const toggleDrawer = (event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    onSearch("");
    setMobileMenuPath(pathname);
  };
  const dismissDrawer = () => {
    dialogRef.current?.close();
    setMobileMenuPath(null);
    opener.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const closeNavigation = () => setMobileMenuPath(null);
    window.addEventListener("tidelight:close-navigation", closeNavigation);
    return () => window.removeEventListener("tidelight:close-navigation", closeNavigation);
  }, []);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!mobileMenuOpen || !dialog) return;
    window.dispatchEvent(new Event("tidelight:close-guide"));
    dialog.showModal();
    const desktop = window.matchMedia("(min-width: 781px)");
    const closeOnDesktop = () => { if (desktop.matches) setMobileMenuPath(null); };
    desktop.addEventListener("change", closeOnDesktop);
    closeOnDesktop();
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      dialog.close();
    };
  }, [mobileMenuOpen]);

  if (pathname === "/status" || pathname.startsWith("/status/") || pathname === "/judge" || pathname === "/evidence" || pathname === "/replay" || pathname.startsWith("/replay/")) return <>{children}</>;
  if (pathname.startsWith("/login") || pathname.startsWith("/auth/") || pathname.startsWith("/developers") || pathname === "/" || pathname === "/use-cases") return <>{children}</>;

  return (
    <div className="app-shell" data-experience={mode}>
      <a className={styles.skip} href="#workspace-content">Skip to workspace content</a>
      <aside className="sidebar" aria-label="Main navigation">
        <Link className="brand" href="/" prefetch={false} aria-label="Tidelight home">
          <Image src="/tidelight-mark.svg" alt="" width={36} height={36} priority />
          <span>tide<span className="brand-light">light</span></span>
        </Link>
        <DestinationFilter value={query} onChange={onSearch} />
        <nav className="nav-list" aria-label="Workspace sections">
          {visibleGroups.length === 0 && <p className={styles.empty} role="status">No matching destinations.</p>}
          {visibleGroups.map((group) => <div className="nav-group" key={group.label}>
            <div className="nav-group-label">{group.label}</div>
            <div className="nav-group-links">{group.items.map((item) => {
              const isActive = pathname === item.href || (item.href !== "/overview" && pathname.startsWith(`${item.href}/`));
              return <Link data-technical={item.technical ? "true" : undefined} className={`nav-link${isActive ? " active" : ""}`} href={item.href} prefetch={false} key={item.href} aria-current={isActive ? (pathname === item.href ? "page" : "location") : undefined}>
                <span className="nav-icon"><NavigationIcon name={item.icon} /></span>{item.label}<NavigationTrail />
              </Link>;
            })}</div>
          </div>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-resources">{resourceLinks.map((item) => <Link href={item.href} key={item.href} prefetch={false}><span>{item.glyph}</span>{item.label}</Link>)}</div>
          <div className="user-profile">
            <div className="avatar">{avatarUrl ? <Image src={avatarUrl} alt={profileLabel + " profile photo"} width={30} height={30} unoptimized /> : profileInitial}</div>
            <div className="user-profile-copy"><b>{profileLabel}</b><small>{authUnavailable ? "Try again shortly" : email ?? "Sign in to save research"}</small></div>
            {authUnavailable ? <Link className="profile-link" href={pathname} prefetch={false} aria-label="Retry account verification" onClick={(event) => { event.preventDefault(); window.location.reload(); }}>Retry</Link> : email ? <form action={signOut}><button className="more" aria-label="Sign out" title="Sign out">↪</button></form> : <Link className="profile-link" href="/login" prefetch={false}>Sign in</Link>}
          </div>
        </div>
      </aside>
      <main className="main-area">
        {authUnavailable && <div className={styles.authNotice} role="status"><span>Tidelight can’t verify your account right now. Private account data stays hidden until verification is available.</span><Link href={pathname} prefetch={false} onClick={(event) => { event.preventDefault(); window.location.reload(); }}>Retry</Link></div>}
        <header className="topbar">
          <Link className="mobile-brand" href="/"><Image src="/tidelight-mark.svg" alt="" width={36} height={36} priority /><span>tide<span className="brand-light">light</span></span></Link><div className="mobile-theme"><ThemeQuickSwitch /></div><LanguageToggle className="mobile-language-toggle" />
          <nav className={`breadcrumb ${styles.breadcrumb}`} aria-label="Breadcrumb">
            <Link href="/overview" prefetch={false}>Workspace</Link><span aria-hidden="true">/</span>
            {(symbol || marketActionPage || comparison) && active && <><Link href={active.href} prefetch={false}>{active.label}</Link><span aria-hidden="true">/</span></>}
            <b aria-current="page">{activeLabel}</b>
          </nav><div className="mobile-utility"><button type="button" className="mobile-menu-toggle" aria-label={mobileMenuOpen ? "Close workspace navigation" : "Open workspace navigation"} aria-expanded={mobileMenuOpen} aria-haspopup="dialog" aria-controls={mobileMenuOpen ? "mobile-workspace-drawer" : undefined} onClick={toggleDrawer}><i/><i/><i/></button><b>{activeLabel}</b><div className="mobile-utility-controls"><ExperienceSwitch /><Link className="top-signin" href={authUnavailable ? pathname : email ? "/account" : "/login"} prefetch={false} onClick={(event) => { if (authUnavailable) { event.preventDefault(); window.location.reload(); } }}>{authUnavailable ? "RETRY" : email ? "ACCOUNT" : "SIGN IN"}</Link></div></div>
          <div className="top-actions"><ExperienceSwitch /><ThemeQuickSwitch /><Link className="top-signin" href={authUnavailable ? pathname : email ? "/account" : "/login"} prefetch={false} onClick={(event) => { if (authUnavailable) { event.preventDefault(); window.location.reload(); } }}>{authUnavailable ? "RETRY" : email ? "ACCOUNT" : "SIGN IN"}</Link></div>
        </header>
        <div className="route-content" id="workspace-content" tabIndex={-1}>
          {proOnlyDestination ? <section className={styles.modeGate} aria-labelledby="mode-gate-title">
            {pathname === "/nightwatch" ? <NightwatchHorizon mini /> : <h1 id="mode-gate-title">{translate("This workspace needs the full view.")}</h1>}
            <div className={styles.modeGateActions}>
              <button type="button" onClick={() => setExperienceMode("pro")}>{translate("Switch to full view and continue")} <span aria-hidden="true">→</span></button>
              <Link href="/overview">{translate("Back to overview")}</Link>
            </div>
          </section> : children}
        </div>
        <footer className="page-footer"><span>© 2026 Tidelight Research</span><nav className="legal-footer-links" aria-label="Legal and account links"><Link href="/status" prefetch={false}>STATUS</Link><Link href="/judge" prefetch={false}>JUDGE MODE</Link><Link href="/terms" prefetch={false}>TERMS</Link><Link href="/privacy" prefetch={false}>PRIVACY</Link><Link href="/help" prefetch={false}>HELP</Link><Link href="/contact" prefetch={false}>CONTACT</Link><Link href="/account" prefetch={false}>ACCOUNT <span className="footer-dot">●</span></Link></nav></footer>
      </main>
      <nav className="mobile-nav" aria-label="Primary navigation">{mobilePrimaryNavigation.map((item) => { const href = mode === "mini" && item.href === "/flow" ? "/research" : item.href; const isActive = pathname === href || (href !== "/overview" && pathname.startsWith(`${href}/`)); return <Link key={href} href={href} prefetch={false} className={`mobile-nav-link${isActive ? " active" : ""}`} aria-current={isActive ? (pathname === href ? "page" : "location") : undefined}><span className="mobile-nav-icon"><NavigationIcon name={item.icon} /></span><span>{item.label}</span></Link>; })}<button type="button" className={`mobile-nav-link${mobileMenuOpen ? " active" : ""}`} aria-expanded={mobileMenuOpen} aria-haspopup="dialog" aria-controls={mobileMenuOpen ? "mobile-workspace-drawer" : undefined} onClick={toggleDrawer}><span className="mobile-nav-icon"><NavigationIcon name="systems" /></span><span>More</span></button></nav>
      {mobileMenuOpen && (
        <dialog className={styles.overlay} ref={dialogRef} id="mobile-workspace-drawer" aria-label="Workspace navigation"
          onCancel={(event) => { event.preventDefault(); dismissDrawer(); }}
          onClick={(event) => { if (event.target === event.currentTarget) dismissDrawer(); }}>
          <div className={`mobile-workspace-drawer ${styles.drawer}`}>
            <div className="mobile-drawer-head">
              <Link className="mobile-drawer-brand" href="/" aria-label="Tidelight home"><Image src="/tidelight-mark.svg" alt="" width={29} height={29} priority /><span>tide<span>light</span></span></Link>
              <button type="button" aria-label="Close menu" onClick={dismissDrawer}>×</button>
            </div>
            <DestinationFilter value={query} onChange={onSearch} />
            <nav className="mobile-drawer-links" aria-label="Workspace sections">{visibleGroups.map((group) => (
              <div className="mobile-nav-group" key={group.label}>
                <div className="mobile-nav-group-label">{group.label}</div>
                {group.items.map((item) => (
                  <Link key={item.href} data-technical={item.technical ? "true" : undefined}
                    className={`mobile-drawer-link${active?.href === item.href ? " active" : ""}`}
                    href={item.href} prefetch={false} onClick={() => setMobileMenuPath(null)}
                    aria-current={active?.href === item.href ? (pathname === item.href ? "page" : "location") : undefined}>
                    <span className="mobile-drawer-icon"><NavigationIcon name={item.icon} /></span>{item.label}<NavigationTrail />
                  </Link>
                ))}
              </div>
            ))}
              {visibleGroups.length === 0 && <p className={styles.empty} role="status">No matching destinations.</p>}
            </nav>
            <div className="mobile-resource-links">{resourceLinks.map((item) => (
              <Link href={item.href} key={item.href} prefetch={false} onClick={() => setMobileMenuPath(null)}><span>{item.glyph}</span>{item.label}</Link>
            ))}</div>
            <div className="mobile-drawer-foot">
              <Link className="mobile-profile-link" href={authUnavailable ? pathname : email ? "/account" : "/login"} prefetch={false} onClick={(event) => { if (authUnavailable) { event.preventDefault(); window.location.reload(); } setMobileMenuPath(null); }}>
                <div className="mobile-profile-avatar">{avatarUrl ? <Image src={avatarUrl} alt="" width={30} height={30} unoptimized /> : <span>{profileInitial}</span>}</div>
                <span><b>{authUnavailable ? profileLabel : email ? profileLabel : "Sign in"}</b><small>{authUnavailable ? "Retry account check" : email ?? "Sign in to save research"}</small></span>
              </Link>
              {email && <form action={signOut}><button className="mobile-signout" aria-label="Sign out" title="Sign out">↪</button></form>}
            </div>
          </div>
        </dialog>
      )}
    </div>
  );
}
