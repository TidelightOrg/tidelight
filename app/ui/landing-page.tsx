import Link from "next/link";
import LandingDocsEmbed from "@/app/ui/landing-docs-embed";
import { LandingMarketLinks } from "@/app/ui/landing-market-links";
import { LandingNavigation } from "@/app/ui/landing-navigation";
import LandingResearchShowcase from "@/app/ui/landing-research-showcase";
import { NavigationIcon, type NavigationIconName } from "@/app/ui/navigation-icon";
import { TidelightSignatureFooter } from "@/app/ui/tidelight-signature-footer";
import { LandingLead } from "./landing-lead";
import styles from "./landing-lead.module.css";

const workflows: Array<{ title: string; description: string; href: string; icon: NavigationIconName }> = [
  { title: "Research desk", description: "Sources and counterpoints", href: "/research", icon: "research" },
  { title: "Market map", description: "Instruments and quotes", href: "/markets", icon: "markets" },
  { title: "Strategy Lab", description: "Historical strategy tests", href: "/strategies", icon: "strategies" },
  { title: "Nightwatch", description: "Guarded paper decisions", href: "/nightwatch", icon: "nightwatch" },
  { title: "Developers", description: "API, SDKs and MCP", href: "/developers", icon: "systems" },
  { title: "Use cases", description: "Editable research questions", href: "/use-cases", icon: "guide" },
];

const resources = [
  { title: "Developer docs", href: "https://dev.tidelight.app/" },
  { title: "Packages", href: "https://package.tidelight.app/" },
  { title: "Console", href: "/developers/console" },
  { title: "Integration guides", href: "/developers/integrations" },
  { title: "Human support", href: "/developers/support" },
];

export default function LandingPage() {
  return <main className="landing-page">
    <LandingNavigation />
    <LandingLead />
    <nav className={styles.workflows} id="workflows" aria-label="Explore Tidelight workflows">
      {workflows.map(({ title, description, href, icon }) => (
        <Link key={href} href={href} prefetch={false}>
          <NavigationIcon name={icon} className={styles.workflowIcon} />
          <span><strong>{title}</strong><small>{description}</small></span>
        </Link>
      ))}
    </nav>
    <LandingMarketLinks />
    <LandingResearchShowcase />
    <nav className={styles.resources} aria-labelledby="landing-ecosystem-title">
      <h2 id="landing-ecosystem-title">Developer resources</h2>
      <ul>{resources.map(({ title, href }) => (
        <li key={href}><Link href={href}>{title}<span aria-hidden="true">→</span></Link></li>
      ))}</ul>
    </nav>
    <LandingDocsEmbed />
    <TidelightSignatureFooter surface="research" />
  </main>;
}
