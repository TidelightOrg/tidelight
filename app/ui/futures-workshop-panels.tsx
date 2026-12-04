"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { NavigationIcon } from "@/app/ui/navigation-icon";

export const ORDER_TYPES = ["Limit", "Market", "Conditional", "Chase limit", "Scaled", "TWAP", "POV", "Iceberg"] as const;
export type OrderType = typeof ORDER_TYPES[number];

type Lesson = { eyebrow: string; summary: string; detail: string; caution: string; label: string; rows: Array<{ left: string; right: string; fill: number; tone: "buy" | "sell" | "neutral" }> };

const lessons: Record<OrderType, Lesson> = {
  Limit: { eyebrow: "LOWER FEE · PRICE CONTROL", summary: "A limit order waits for your price or a better one.", detail: "You choose the maximum price you will pay to open a long, or the minimum price you will accept to open a short. A limit order can remain unfilled if the market does not reach it. Post-only can help keep a resting order from taking liquidity, where supported.", caution: "A displayed limit price is not a fill guarantee. Tidelight paper fills are illustrative and do not enter Bitget's order book.", label: "Illustrative limit book", rows: [{ left: "Ask · 100.04", right: "1.48", fill: 62, tone: "sell" }, { left: "Ask · 100.02", right: "1.33", fill: 48, tone: "sell" }, { left: "Your limit · 100.00", right: "Waiting", fill: 75, tone: "neutral" }, { left: "Bid · 99.98", right: "1.42", fill: 56, tone: "buy" }, { left: "Bid · 99.96", right: "1.53", fill: 68, tone: "buy" }] },
  Market: { eyebrow: "INSTANT · SIMPLE", summary: "A market order seeks immediate execution at available prices.", detail: "Market orders prioritize execution speed over price. The final average price may differ from the quote as the order consumes available liquidity. Use the estimated spread and order-book depth to assess the trade-off before submitting.", caution: "Fast execution does not guarantee a particular price. Paper fills apply a configurable adverse-slippage assumption; live market execution is separate.", label: "Illustrative depth consumed", rows: [{ left: "Ask · 100.04", right: "1.48", fill: 35, tone: "sell" }, { left: "Ask · 100.02", right: "1.33", fill: 68, tone: "sell" }, { left: "Reference · 100.00", right: "Your order", fill: 88, tone: "neutral" }, { left: "Bid · 99.98", right: "1.42", fill: 20, tone: "buy" }, { left: "Bid · 99.96", right: "1.53", fill: 12, tone: "buy" }] },
  Conditional: { eyebrow: "TRIGGERED · RULE BASED", summary: "A conditional order becomes eligible after its trigger is reached.", detail: "Set a trigger price and choose whether the resulting order is market or limit. Trigger source, direction, and order type matter: check whether the rule activates above or below the selected level and review the resulting execution risk.", caution: "A trigger is not a guaranteed fill price. A gap can move through the trigger before an order can execute.", label: "Trigger path · illustrative", rows: [{ left: "Price path", right: "99.60 → 99.90", fill: 40, tone: "neutral" }, { left: "Trigger level", right: "100.00", fill: 70, tone: "sell" }, { left: "Order released", right: "After trigger", fill: 85, tone: "neutral" }, { left: "Possible fill", right: "Market / limit", fill: 58, tone: "buy" }] },
  "Chase limit": { eyebrow: "DYNAMIC · TOP OF BOOK", summary: "A chase limit reprices toward the best bid or ask as the book changes.", detail: "The limit price follows the selected side of the order book within a configured price band. It can improve the chance of a fill while retaining a limit, but rapid repricing can still leave the order waiting.", caution: "Exchange support, price bands, and repricing rules vary. Tidelight does not run a live chasing algorithm.", label: "Illustrative repricing", rows: [{ left: "Book update 1", right: "99.96", fill: 38, tone: "neutral" }, { left: "Book update 2", right: "99.98", fill: 54, tone: "neutral" }, { left: "Working limit", right: "100.00", fill: 76, tone: "buy" }, { left: "Best ask", right: "100.02", fill: 44, tone: "sell" }] },
  Scaled: { eyebrow: "DISTRIBUTED · PRICE LADDER", summary: "A scaled order places several smaller orders across a price range.", detail: "Choose a lower and upper price, total size, and number of slices. The distribution can be equal or weighted. Smaller clips can make execution easier to manage, but do not remove market impact or fill risk.", caution: "The number and spacing of orders determine the actual exposure. This Tidelight desk provides an educational preview only.", label: "Illustrative price ladder", rows: [{ left: "Slice 1 · 99.90", right: "25%", fill: 34, tone: "buy" }, { left: "Slice 2 · 99.95", right: "25%", fill: 49, tone: "buy" }, { left: "Slice 3 · 100.00", right: "25%", fill: 66, tone: "neutral" }, { left: "Slice 4 · 100.05", right: "25%", fill: 84, tone: "sell" }] },
  TWAP: { eyebrow: "SLICED · LOW IMPACT", summary: "TWAP divides an order into clips scheduled across a time window.", detail: "Time Weighted Average Price (TWAP) distributes child orders at fixed or configured intervals. It can reduce the footprint of a large parent order, but the market may move while the schedule is running.", caution: "A schedule can continue to execute as prices change. Tidelight does not submit or manage live TWAP child orders.", label: "Illustrative schedule", rows: [{ left: "09:30 · clip 1", right: "25%", fill: 28, tone: "buy" }, { left: "09:45 · clip 2", right: "25%", fill: 46, tone: "buy" }, { left: "10:00 · clip 3", right: "25%", fill: 65, tone: "buy" }, { left: "10:15 · clip 4", right: "25%", fill: 82, tone: "neutral" }] },
  POV: { eyebrow: "SLICED · MARKET SYNC", summary: "POV adjusts its pace to a chosen share of market volume.", detail: "Percentage of Volume (POV) aims to participate at a set rate as market activity changes. A participation cap can help keep pace from becoming too aggressive when volume rises.", caution: "Participation depends on reliable volume and order-book data. It does not assure completion or a particular average price.", label: "Volume · illustrative", rows: [{ left: "Market volume", right: "100%", fill: 92, tone: "neutral" }, { left: "Your order · 10%", right: "10%", fill: 18, tone: "buy" }, { left: "Your order · 20%", right: "20%", fill: 36, tone: "buy" }, { left: "Your order · 30%", right: "30%", fill: 54, tone: "buy" }] },
  Iceberg: { eyebrow: "SLICED · DISPLAY CONTROL", summary: "An iceberg shows a smaller clip while keeping the full intended size private.", detail: "A visible portion is replenished as it fills, subject to the venue's rules. This can reduce displayed size, but hidden liquidity and order behavior may still be inferred by other market participants.", caution: "Iceberg behavior is exchange-specific. Tidelight does not submit or replenish iceberg orders.", label: "Visible clip · illustrative", rows: [{ left: "Total intended", right: "100%", fill: 100, tone: "neutral" }, { left: "Visible clip 1", right: "20%", fill: 20, tone: "buy" }, { left: "Visible clip 2", right: "20%", fill: 20, tone: "buy" }, { left: "Visible clip 3", right: "20%", fill: 20, tone: "buy" }] },
};

function Sheet({ title, eyebrow, onClose, children, wide = false }: { title: string; eyebrow: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleSheetKeys(event: KeyboardEvent) {
      const dialog = dialogRef.current;
      if (!dialog) return;
      const eventDialog = event.target instanceof Element
        ? event.target.closest('[role="dialog"][aria-modal="true"]')
        : null;
      if (eventDialog && eventDialog !== dialog) return;
      if (event.key === "Escape") { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== "Tab") return;

      const focusable = [...dialog.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
        .filter((element) => element.getClientRects().length > 0);
      if (!focusable.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      const isOutsideDialog = !dialog.contains(activeElement);
      if (event.shiftKey && (activeElement === first || activeElement === dialog || isOutsideDialog)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (activeElement === last || activeElement === dialog || isOutsideDialog)) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleSheetKeys);
    return () => {
      window.removeEventListener("keydown", handleSheetKeys);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, []);
  return <div className="workshop-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section ref={dialogRef} tabIndex={-1} className={`workshop-sheet${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}><div className="workshop-grab" aria-hidden="true"/><header className="workshop-sheet-head"><div><span className="station-eyebrow">{eyebrow}</span><h2>{title}</h2></div><button ref={closeButtonRef} type="button" onClick={onClose} aria-label="Close panel">×</button></header>{children}</section></div>;
}

export function OrderTypeControl({ value, onChange, disabled = false }: { value: OrderType; onChange: (value: OrderType) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  return <><div className="workshop-order-control"><button type="button" className="workshop-order-current" onClick={() => setOpen(true)} aria-haspopup="dialog" disabled={disabled}><span><small>ORDER TYPE</small><b>{value}</b></span><span aria-hidden="true">⌄</span></button><button className="workshop-guide-shortcut" type="button" title="Order type guide" aria-label="Open order type guide" onClick={() => setGuideOpen(true)}>?</button></div>{open ? <Sheet title="Choose an order type" eyebrow="TIDELIGHT · ORDER ENTRY" onClose={() => setOpen(false)}><div className="workshop-order-picker">{ORDER_TYPES.map(type => <button key={type} type="button" aria-pressed={value === type} onClick={() => { onChange(type); setOpen(false); }}><span>{type}</span><b>{value === type ? "Selected" : "Choose"}</b></button>)}<button className="about-types" type="button" onClick={() => { setOpen(false); setGuideOpen(true); }}>About order types <span>↗</span></button></div></Sheet> : null}{guideOpen ? <OrderGuideSheet value={value} onChange={onChange} onClose={() => setGuideOpen(false)}/> : null}</>;
}

export function OrderGuideSheet({ value, onChange, onClose }: { value: OrderType; onChange: (value: OrderType) => void; onClose: () => void }) {
  const lesson = lessons[value];
  return <Sheet title="Order types" eyebrow="TIDELIGHT · TRADING GUIDE" onClose={onClose} wide><div className="workshop-order-tabs" role="tablist" aria-label="Order types">{ORDER_TYPES.map(type => <button key={type} type="button" role="tab" aria-selected={type === value} onClick={() => onChange(type)}>{type}</button>)}</div><article className="workshop-lesson"><div className="workshop-tags"><span>{lesson.eyebrow.split(" · ")[0]}</span><span>{lesson.eyebrow.split(" · ")[1]}</span><span>ILLUSTRATIVE</span></div><p className="workshop-summary">{lesson.summary}</p><div className="workshop-illustration"><div className="workshop-illustration-head"><b>{lesson.label}</b><span>EXAMPLE ONLY · NOT LIVE MARKET DATA</span></div>{lesson.rows.map((row, index) => <div className={`workshop-illustration-row ${row.tone}`} key={`${row.left}-${index}`}><span>{row.left}</span><i><b style={{ width: `${row.fill}%` }}/></i><strong>{row.right}</strong></div>)}<div className="workshop-illustration-axis"><span>Illustrative sequence</span><span>Execution profile</span></div></div><p className="workshop-detail">{lesson.detail}</p><p className="workshop-caution"><b>Execution note</b>{lesson.caution}</p><p className="workshop-live-boundary">Available order entry is limited to the controls shown in the selected mode. Tidelight does not represent these examples as Bitget orders.</p></article><footer className="workshop-sheet-footer"><button type="button" onClick={onClose}>Done</button><button type="button" className="primary" onClick={() => onClose()}>Review {value} setup <span>→</span></button></footer></Sheet>;
}

export function LeverageControl({ value, margin, onChange, disabled = false }: { value: number; margin: number; onChange: (value: number) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const [explain, setExplain] = useState(false);
  function show() { setDraft(value); setOpen(true); }
  return <><button type="button" className="workshop-leverage-trigger" onClick={show} disabled={disabled} aria-haspopup="dialog"><span>Leverage</span><b>{value}×</b><span aria-hidden="true">⌄</span></button>{open?<Sheet title="Adjust leverage" eyebrow="TIDELIGHT · RISK CONTROL" onClose={()=>setOpen(false)}><div className="workshop-leverage-body"><p>Leverage changes the notional exposure created by your margin. Higher leverage leaves less room for adverse price moves.</p><div className="workshop-leverage-value">{draft.toFixed(2)}×</div><input aria-label="Choose leverage" type="range" min="1" max="100" step="1" value={draft} onChange={event=>setDraft(Number(event.target.value))}/><div className="workshop-leverage-scale"><button type="button" onClick={()=>setDraft(1)}>1×</button><button type="button" onClick={()=>setDraft(10)}>10×</button><button type="button" onClick={()=>setDraft(100)}>100×</button></div><div className="workshop-leverage-notional"><span>Maximum paper notional at this margin</span><b>{(Math.max(0,margin)*draft).toLocaleString(undefined,{style:"currency",currency:"USD",maximumFractionDigits:2})} USDT</b></div><button type="button" className="workshop-leverage-explain" aria-expanded={explain} onClick={()=>setExplain(value=>!value)}>What is leverage? <span>{explain?"−":"+"}</span></button>{explain?<p className="workshop-leverage-detail">Leverage scales the simulated position size relative to margin. It amplifies both gains and losses. The displayed amount is not available cash, a guaranteed capacity, or a liquidation estimate.</p>:null}{disabled?<p className="workshop-leverage-locked">Close the open position before changing leverage.</p>:null}</div><footer className="workshop-sheet-footer"><button type="button" onClick={()=>setOpen(false)}>Cancel</button><button type="button" className="primary" disabled={disabled} onClick={()=>{onChange(draft);setOpen(false);}}>Save leverage</button></footer></Sheet>:null}</>;
}

type ToolKey = "fees" | "favorite" | "preferences" | "guide" | "calculator" | "rules" | "market" | "risk" | "cooling" | "demo";
export type TradePreferences = { confirm: boolean; priceProtection: boolean; largeOrderAlert: boolean };
const tools: Array<{ key: ToolKey; title: string; subtitle: string; icon: "watchlist" | "settings" | "guide" | "markets" | "briefs" | "research" | "systems" | "demo" }> = [
  { key: "fees", title: "Fee schedule", subtitle: "Paper assumptions and live limits", icon: "markets" }, { key: "favorite", title: "Add to favorites", subtitle: "Keep this contract close", icon: "watchlist" }, { key: "preferences", title: "Trading preferences", subtitle: "Order and display behavior", icon: "settings" }, { key: "guide", title: "Trading guide", subtitle: "Order types and execution", icon: "guide" }, { key: "calculator", title: "Calculator", subtitle: "Notional, fee and margin", icon: "markets" }, { key: "rules", title: "Trading rules", subtitle: "Paper limits and controls", icon: "briefs" }, { key: "market", title: "Market data", subtitle: "Source, spread and freshness", icon: "research" }, { key: "risk", title: "Risk limits", subtitle: "Account guardrails", icon: "systems" }, { key: "cooling", title: "Cooling-off", subtitle: "Pause new paper entries", icon: "settings" }, { key: "demo", title: "Paper trading", subtitle: "Simulated account mode", icon: "demo" },
];

export function TradingToolsButton({ symbol, price, spreadBps, freshnessSeconds, freshnessStatus, freshnessTimestampAvailable, leverage, size, paused, preferences, onPreferencesChange, onPause, onGuide, onDemo }: { symbol: string; price: number | null; spreadBps: number | null; freshnessSeconds: number | null; freshnessStatus: "fresh" | "stale" | "unverified" | null; freshnessTimestampAvailable: boolean; leverage: number; size: number; paused: boolean; preferences: TradePreferences; onPreferencesChange: (next: TradePreferences) => void; onPause: () => void; onGuide: () => void; onDemo: () => void }) {
  const [open, setOpen] = useState(false);
  const [favorite, setFavorite] = useState(false);
  const [active, setActive] = useState<ToolKey | null>(null);
  const [calcMargin, setCalcMargin] = useState("50");
  const [calcLeverage, setCalcLeverage] = useState("10");
  useEffect(() => { const timer = window.setTimeout(() => setFavorite(window.localStorage.getItem("tidelight-favorite-" + symbol) === "1"), 0); return () => window.clearTimeout(timer); }, [symbol]);
  function select(key: ToolKey) {
    if (key === "guide") { setOpen(false); onGuide(); return; }
    if (key === "cooling") { onPause(); return; }
    if (key === "demo") { onDemo(); return; }
    if (key === "favorite") { const next = !favorite; setFavorite(next); window.localStorage.setItem("tidelight-favorite-" + symbol, next ? "1" : "0"); return; }
    setOpen(false);setActive(key);
  }
  const notional = Number(calcMargin) * Number(calcLeverage);
  const quantity = price && notional > 0 ? notional / price : 0;
  const fee = notional * 0.001;
  const toolTitle = tools.find(item => item.key === active)?.title ?? "Trading tools";
  return <><button type="button" className="workshop-tools-button" onClick={() => setOpen(true)} aria-label="Open trading tools" title="Trading tools"><NavigationIcon name="settings"/><span>Tools</span></button>{open ? <Sheet title="Trading tools" eyebrow="TIDELIGHT · WORKSTATION" onClose={() => setOpen(false)} wide><div className="workshop-tool-summary"><span>ACTIVE CONTRACT</span><b>{symbol}</b><small>{price ? `${price.toLocaleString(undefined, { maximumFractionDigits: 4 })} USDT` : "Waiting for quote"} · {leverage}× · ${size.toFixed(2)} margin</small></div><div className="workshop-tool-grid">{tools.map(item => <button type="button" key={item.key} onClick={() => select(item.key)}><span className="workshop-tool-icon"><NavigationIcon name={item.icon}/></span><b>{item.key === "favorite" && favorite ? "In favorites" : item.key === "cooling" && paused ? "Resume entries" : item.title}</b><small>{item.key === "cooling" && paused ? "Paper entry pause is on" : item.key === "favorite" && favorite ? "Saved on this device" : item.subtitle}</small></button>)}</div><div className="workshop-tool-boundary">Paper-mode controls are simulated and stored as workstation preferences on this device. Live execution and venue-only features require separate Bitget support and account authorization.</div><footer className="workshop-sheet-footer"><button type="button" onClick={() => setOpen(false)}>Close</button></footer></Sheet> : null}{active ? <Sheet title={toolTitle} eyebrow="TIDELIGHT · DESK CONTROLS" onClose={() => setActive(null)}>{active === "calculator" ? <div className="workshop-calc"><p>Estimate exposure from margin and leverage. Values are a planning aid; fees, funding and liquidation rules can change the result.</p><label>Margin · USDT<input inputMode="decimal" type="number" min="0" value={calcMargin} onChange={event => setCalcMargin(event.target.value)}/></label><label>Leverage<select value={calcLeverage} onChange={event => setCalcLeverage(event.target.value)}>{[1,3,5,10,25,50,75,100].map(value => <option key={value} value={value}>{value}×</option>)}</select></label><dl><div><dt>Estimated notional</dt><dd>{notional.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDT</dd></div><div><dt>Estimated quantity</dt><dd>{quantity ? quantity.toFixed(6) + " " + symbol.replace("USDT", "") : "—"}</dd></div><div><dt>Paper fee assumption · 0.10%</dt><dd>{fee.toFixed(2)} USDT</dd></div><div><dt>Reference quote</dt><dd>{price ? price.toLocaleString(undefined, { maximumFractionDigits: 4 }) + " USDT" : "Waiting"}</dd></div></dl></div> : active === "preferences" ? <div className="workshop-preferences"><p>Apply these workstation preferences to paper order entry.</p>{([ ["confirm", "Order confirmation", "Review size and risk before placing a paper order."], ["priceProtection", "Price protection", "Pause entry if the reference quote moves over 2% before acceptance."], ["largeOrderAlert", "Large-order alert", "Require an extra review when estimated notional exceeds $5,000."] ] as const).map(([key, title, detail]) => <label key={key}><span><b>{title}</b><small>{detail}</small></span><input type="checkbox" checked={preferences[key]} onChange={event => { const next = { ...preferences, [key]: event.target.checked }; onPreferencesChange(next); window.localStorage.setItem("tidelight-trade-preferences", JSON.stringify(next)); }}/></label>)}</div> : <div className="workshop-info-list">{active === "market" ? <><p>Market data on this desk is sourced from the public Bitget market feed.</p><div><span>Quote age</span><b>{freshnessSeconds === null ? freshnessStatus === "unverified" && freshnessTimestampAvailable ? "Timestamp unverified" : "Waiting for provider timestamp" : `${freshnessSeconds}s${freshnessStatus === "stale" ? " · stale" : ""}`}</b></div><div><span>Best bid / ask spread</span><b>{spreadBps === null ? "Waiting for order book" : `${spreadBps.toFixed(2)} bps`}</b></div><div><span>Execution mode</span><b>Public data · paper execution</b></div></> : active === "risk" || active === "rules" ? <><p>Current paper-account controls.</p><div><span>Maximum initial margin</span><b>$250 USDT per entry</b></div><div><span>Daily realized-loss circuit</span><b>$200 USDT</b></div><div><span>Daily paper-fill limit</span><b>5 fills</b></div><div><span>Margin mode</span><b>Isolated only</b></div><div><span>Open position limit</span><b>1 at a time</b></div><small>These safeguards apply to Tidelight&apos;s paper account. They are not Bitget account or risk settings.</small></> : <><p>Venue fees and margin behavior depend on your Bitget account, contract and applicable schedule.</p><div><span>Paper maker / taker assumption</span><b>0.10% per fill</b></div><div><span>Paper adverse-slippage assumption</span><b>0.05%</b></div><small>Live account fee tiers are not available through this workstation panel.</small></>}</div>}</Sheet> : null}</>;
}
