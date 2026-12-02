"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { LandingMarket } from "@/lib/landing-markets";
import IssuerLogo from "./issuer-logo";
import { useLanguage } from "./language-provider";
import styles from "./landing-lead.module.css";

export function LandingMarketLinks() {
  const { language, translate } = useLanguage();
  const [catalog, setCatalog] = useState<{ assets: LandingMarket[]; count: number } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/market/universe?view=landing", { signal: controller.signal });
      if (response.ok) {
        const result = await response.json();
        if (!controller.signal.aborted && Number.isInteger(result?.count) && Array.isArray(result.assets)) {
          setCatalog(result);
        }
      }
    }
    void load().catch(() => undefined);
    return () => controller.abort();
  }, []);

  return <section className={styles.markets} aria-labelledby="landing-market-title">
    <h2 id="landing-market-title">{translate("Bitget Reality markets")}</h2>
    {catalog && catalog.assets.length > 0 && <ul className={styles.marketList}>
      {catalog.assets.map((market) => <li key={market.symbol}>
        <Link href={`/markets/${encodeURIComponent(market.symbol)}`} prefetch={false} aria-label={`${market.ticker} · ${market.symbol}`}>
          <IssuerLogo ticker={market.ticker} logoUrl={market.logoUrl} className={styles.logo} />{market.ticker}
        </Link>
      </li>)}
    </ul>}
    <Link className={styles.catalog} href="/markets">
      {catalog && catalog.count > 0
        ? translate("Browse {n} rTokens").replace("{n}", catalog.count.toLocaleString(language))
        : translate("Browse market map")} <span aria-hidden="true">→</span>
    </Link>
  </section>;
}
