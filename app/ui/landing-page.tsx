import Link from "next/link";
import LandingDocsEmbed from "@/app/ui/landing-docs-embed";
import { LandingMarketLinks } from "@/app/ui/landing-market-links";
import { LandingNavigation } from "@/app/ui/landing-navigation";
import LandingResearchShowcase from "@/app/ui/landing-research-showcase";
import { LandingWorkflows } from "@/app/ui/landing-workflows";
import { TidelightSignatureFooter } from "@/app/ui/tidelight-signature-footer";
import { LandingLead } from "./landing-lead";
import styles from "./landing-lead.module.css";

const resources = [
  { title: "Developer docs", href: "https://dev.tidelight.app/" },
  { title: "Packages", href: "https://package.tidelight.app/" },
  { title: "Console", href: "/developers/console" },
  { title: "Integration guides", href: "/developers/integrations" },
  { title: "Human support", href: "/developers/support" },
];

export default function LandingPage() {
  return <main className="landing-page" data-public-research="">
    <LandingNavigation />
    <LandingLead />
    <LandingWorkflows />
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
