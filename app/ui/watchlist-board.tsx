"use client";

import WatchlistPreview, { WatchFolder } from "./watchlist-preview";
import styles from "./watchlist-board.module.css";
import Link from "next/link";
import { addWatchlistItem, removeWatchlistItem } from "@/app/actions";
import { useState } from "react";
import IssuerLogo from "@/app/ui/issuer-logo";
import { issuerLogoUrl } from "@/lib/issuer-logo";

type Item = { id?: string; symbol: string; company_name: string; field?: string; color?: string; mark?: string; notes?: string | null };

export default function WatchlistBoard({ items, signedIn, authUnavailable = false, suggestedSymbol = "" }: { items: Item[]; signedIn: boolean; authUnavailable?: boolean; suggestedSymbol?: string }) {
  const [visible, setVisible] = useState(6);
  if (!authUnavailable && !signedIn) return <WatchlistPreview items={items} />;
  return <>
    <section className="watchlist-tools panel">
      <div><span className="eyebrow small-eyebrow">A PERSONAL RESEARCH UNIVERSE</span><h2>{authUnavailable ? "Private list" : `${items.length.toString().padStart(2, "0")} companies`}</h2><p>{authUnavailable ? "We could not verify which account owns this list." : "This list is saved to your private account."}</p></div>
      {authUnavailable ? null : <form action={addWatchlistItem} className="watchlist-add"><label className="sr-only" htmlFor="watchlist-symbol">Add a Bitget market pair</label><input name="symbol" id="watchlist-symbol" defaultValue={suggestedSymbol} placeholder="Search a Bitget pair, e.g. RAAPLUSDT" autoComplete="off" required maxLength={32} pattern="[A-Za-z0-9]{2,32}" /><button type="submit">＋ <span>Add</span></button></form>}
    </section>
    {authUnavailable ? <div className="empty-library watchlist-auth-unavailable"><span className="empty-glyph" aria-hidden="true">◷</span><h2>Your private radar is temporarily hidden.</h2><p>Tidelight can’t verify your account at the moment. Try again to reload your list when verification is available.</p><Link className="primary-link" href="/watchlist" prefetch={false} onClick={(event) => { event.preventDefault(); window.location.reload(); }}>Try again <span>↻</span></Link></div> : items.length ? <section className={styles.list} id="watchlist-card-grid" aria-label="Companies in your watchlist">{items.slice(0, visible).map(item => <article className={styles.row} key={item.id ?? item.symbol}>
      <Link className={styles.context} href={`/markets/${encodeURIComponent(item.symbol)}`}>
        <IssuerLogo ticker={item.symbol} logoUrl={issuerLogoUrl({ symbol: item.symbol, name: item.company_name })} />
        <div className={styles.company}><h2>{item.symbol}</h2><p>{item.company_name}</p></div>
        <span className={styles.field}>{item.field ?? "Bitget market radar"}</span>
        <span className={styles.open}>VIEW CONTEXT</span>
      </Link>
      {item.id ? <form action={removeWatchlistItem.bind(null, item.id)}><button className="remove-watch" aria-label={`Remove ${item.symbol} from watchlist`} title="Remove from watchlist">×</button></form> : null}
    </article>)}</section> : <div className={styles.firstPair}><WatchFolder /><h2>Your watchlist starts with one name.</h2><p>Enter the full Bitget spot pair above, or find one in Market Map.</p><Link className={styles.find} href="/markets#universe-title">Find a spot pair</Link></div>}
    {items.length > 6 ? <button type="button" className="history-more-button" aria-controls="watchlist-card-grid" onClick={() => setVisible((count) => count >= items.length ? 6 : Math.min(count + 6, items.length))}>{visible >= items.length ? "Show the first 6" : `Show ${Math.min(6, items.length - visible)} more ${items.length - visible === 1 ? "company" : "companies"}`}<span>{Math.min(visible, items.length)} of {items.length}</span></button> : null}
  </>;
}
