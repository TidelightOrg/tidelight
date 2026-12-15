import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import WatchlistBoard from "@/app/ui/watchlist-board";
import { getServerAuthState, getServerUser, isAuthVerificationUnavailable } from "@/lib/supabase/auth-user";

const companies = [
  { symbol: "NVDA", company_name: "NVIDIA Corporation", field: "Semiconductors", color: "green", mark: "N" },
  { symbol: "TSLA", company_name: "Tesla, Inc.", field: "Mobility", color: "red", mark: "T" },
  { symbol: "MSFT", company_name: "Microsoft Corporation", field: "Cloud & AI", color: "blue", mark: "M" },
  { symbol: "AMZN", company_name: "Amazon.com, Inc.", field: "Commerce", color: "amber", mark: "a" },
  { symbol: "AAPL", company_name: "Apple Inc.", field: "Consumer technology", color: "violet", mark: "A" },
  { symbol: "GOOGL", company_name: "Alphabet Inc.", field: "Platforms", color: "blue", mark: "G" },
  { symbol: "META", company_name: "Meta Platforms, Inc.", field: "Social & AI", color: "blue", mark: "M" },
  { symbol: "AMD", company_name: "Advanced Micro Devices, Inc.", field: "Semiconductors", color: "red", mark: "A" },
];

export default async function WatchlistPage({ searchParams }: { searchParams: Promise<{ error?: string; added?: string; removed?: string; symbol?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const auth = await getServerAuthState();
  const authUnavailable = isAuthVerificationUnavailable(auth);
  const user = authUnavailable ? null : await getServerUser(auth);
  const { data, error } = user
    ? await supabase.from("watchlist_items").select("id, symbol, company_name, notes, created_at").order("created_at", { ascending: true })
    : { data: null, error: null };
  const watchlist = authUnavailable ? [] : data?.length ? data.map((item) => ({ ...item, ...companies.find((company) => company.symbol === item.symbol) })) : user ? [] : companies.slice(0, 4);

  return <div className="content-wrap inner-page watchlist-page">
    <section className="page-heading compact-heading"><div><div className="eyebrow"><span className="eyebrow-line" /> YOUR COMPANY RADAR</div><h1>Watchlist</h1><p>Build a personal map of the companies behind the stories you follow.</p></div></section>
    {user && params.added ? <p className="action-notice">Added to your watchlist.</p> : null}{user && params.removed ? <p className="action-notice">Removed from your watchlist.</p> : null}
    {params.error === "market" ? <p className="action-error" role="alert">We couldn’t verify that pair on Bitget Spot. Check the exact symbol on the Market map and try again.</p> : params.error === "auth" && !authUnavailable ? <p className="action-error" role="alert">Tidelight couldn’t verify your account just now. Your watchlist wasn’t changed. Try again.</p> : params.error && params.error !== "auth" ? <p className="action-error" role="alert">That update didn’t go through. Please try again.</p> : null}
    {user ? <p>Follow NVIDIA, Apple, Microsoft, Amazon, or Tesla to get verified earnings updates in <Link href="/notifications">Notifications</Link>.</p> : null}
    {error ? <p className="action-error" role="alert">Your watchlist couldn’t load. <Link href="/watchlist" prefetch={false}>Try again</Link></p> : <WatchlistBoard items={watchlist} signedIn={Boolean(user)} authUnavailable={authUnavailable} suggestedSymbol={params.symbol?.toUpperCase().match(/^[A-Z0-9]{2,32}$/) ? params.symbol.toUpperCase() : ""} />}
    <div className="route-footnote"><span>i</span> Market coverage and current Bitget public spot quotes are available in the Market map. Saved company radar items remain private to your signed-in workspace.</div>
  </div>;
}
