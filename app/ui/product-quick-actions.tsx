"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useModalKeyboard } from "@/app/ui/use-modal-keyboard";
import { isDenseWorkspacePath } from "@/lib/dense-workspace-paths.mjs";

const QUICK_ACTIONS_POSITION_KEY = "tidelight-quick-actions-position-v1";

export default function ProductQuickActions() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [company, setCompany] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const drag = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const preferredPosition = useRef<typeof position>(null);
  const controlsRef = useRef<HTMLElement>(null);
  const [footerVisible, setFooterVisible] = useState(false);
  const denseWorkspace = isDenseWorkspacePath(pathname);
  const publicCapsule = pathname.startsWith("/capsule/public/");
  const requestId = useRef(crypto.randomUUID());
  useModalKeyboard({ open, dialogRef, initialFocusRef: messageRef, returnFocusRef: triggerRef, onEscape: () => setOpen(false), closeOnEscape: !busy });

  useEffect(() => {
    const controls = controlsRef.current;
    if (denseWorkspace || !controls) return;
    try {
      const saved = window.localStorage.getItem(QUICK_ACTIONS_POSITION_KEY);
      if (saved && !preferredPosition.current) {
        const parsed = JSON.parse(saved) as { left?: unknown; top?: unknown };
        if (typeof parsed.left === "number" && typeof parsed.top === "number") {
          preferredPosition.current = { left: parsed.left, top: parsed.top };
        }
      }
    } catch { }
    const restore = () => {
      const point = preferredPosition.current;
      if (!point || drag.current || !controls.offsetWidth || !controls.offsetHeight) return;
      const fits = point.left >= 0 && point.top >= 0
        && point.left + controls.offsetWidth <= document.documentElement.clientWidth
        && point.top + controls.offsetHeight <= document.documentElement.clientHeight;
      setPosition(fits ? point : null);
    };
    const observer = new ResizeObserver(restore);
    observer.observe(controls);
    window.addEventListener("resize", restore);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", restore);
    };
  }, [denseWorkspace, pathname]);

  useEffect(() => {
    const footer = document.querySelector(".page-footer");
    if (!footer) return;
    const observer = new IntersectionObserver(([entry]) => setFooterVisible(Boolean(entry?.isIntersecting)), { threshold: 0.01 });
    observer.observe(footer);
    return () => observer.disconnect();
  }, [pathname]);

  function startDrag(event: ReactPointerEvent<HTMLElement>) {
    if (window.matchMedia("(max-width: 780px)").matches) return;
    const button = (event.target as HTMLElement).closest("button");
    if (event.button !== 0 || !button) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, left: bounds.left, top: bounds.top, moved: false };
    button.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (!active.moved && Math.hypot(dx, dy) < 5) return;
    active.moved = true;
    suppressClick.current = true;
    const next = {
      left: Math.max(0, Math.min(active.left + dx, document.documentElement.clientWidth - event.currentTarget.offsetWidth)),
      top: Math.max(0, Math.min(active.top + dy, document.documentElement.clientHeight - event.currentTarget.offsetHeight)),
    };
    setPosition(next);
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (active.moved) {
      const bounds = event.currentTarget.getBoundingClientRect();
      const next = { left: bounds.left, top: bounds.top };
      preferredPosition.current = next;
      setPosition(next);
      try { window.localStorage.setItem(QUICK_ACTIONS_POSITION_KEY, JSON.stringify(next)); } catch { }
      window.setTimeout(() => { suppressClick.current = false; }, 0);
    }
    drag.current = null;
  }

  if (pathname.startsWith("/login") || pathname.startsWith("/auth/") || pathname.startsWith("/developers/support")) return null;

  function askForHelp(event: ReactMouseEvent<HTMLButtonElement>) {
    if (pathname === "/") window.dispatchEvent(new Event("tidelight:open-docs"));
    else window.dispatchEvent(new CustomEvent("tidelight:open-guide", { detail: { prompt: pathname.startsWith("/flow") ? "How does Agent Flow decide?" : "Help me understand this page.", trigger: event.currentTarget } }));
  }

  async function submitFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || message.trim().length < 8) return;
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim(), replyTo: replyTo.trim(), page: pathname, requestId: requestId.current, company }),
      });
      const result = await response.json() as { ok?: boolean; error?: string };
      if (!response.ok || !result.ok) throw new Error(result.error || "Feedback could not be sent.");
      setStatus("Thank you. Your note reached the Tidelight team.");
      setMessage("");
      setReplyTo("");
      setCompany("");
      requestId.current = crypto.randomUUID();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Feedback could not be sent. Please try again.");
    } finally { setBusy(false); }
  }

  if (pathname === "/status") return null;
  return <>
    <nav
      ref={controlsRef}
      className={`product-quick-actions${pathname === "/" ? " is-landing" : ""}${position && !denseWorkspace ? " is-positioned" : ""}${denseWorkspace ? " is-dense-workspace" : ""}${footerVisible && !open ? " is-footer-visible" : ""}`}
      aria-label="Product help and feedback"
      title="On desktop, drag to move these controls"
      style={position && !denseWorkspace ? { left: position.left, top: position.top, right: "auto", bottom: "auto" } : undefined}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onClickCapture={(event) => { if (suppressClick.current) { event.preventDefault(); event.stopPropagation(); } }}
    >
      <button ref={triggerRef} type="button" onClick={() => { setOpen(true); setStatus(""); }} aria-label="Share feedback" title="Share feedback"><span aria-hidden="true">💡</span></button>
      {!publicCapsule ? <button type="button" onClick={askForHelp} aria-label="Get help" title="Get help"><span aria-hidden="true">?</span></button> : null}
    </nav>
    {open ? <div className="feedback-scrim" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setOpen(false); }}>
      <section ref={dialogRef} tabIndex={-1} className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-title" aria-describedby="feedback-description" aria-busy={busy || undefined}>
        <header><div><span className="feedback-eyebrow">TIDELIGHT / YOUR VOICE</span><h2 id="feedback-title">Share feedback</h2></div><button type="button" className="feedback-close" onClick={() => setOpen(false)} disabled={busy} aria-label="Close feedback">×</button></header>
        <p id="feedback-description">Tell us what could be clearer, smoother, or more useful. Your message goes to the Tidelight team.</p>
        <form onSubmit={submitFeedback}>
          <label htmlFor="feedback-message">Your thoughts, ideas, or suggestions</label>
          <textarea ref={messageRef} id="feedback-message" value={message} onChange={(event) => setMessage(event.target.value)} minLength={8} maxLength={2000} rows={5} required placeholder="What would you like us to know?" disabled={busy} />
          <label htmlFor="feedback-reply">Email for a reply <span>Optional</span></label>
          <input id="feedback-reply" type="email" inputMode="email" autoComplete="email" maxLength={254} value={replyTo} onChange={(event) => setReplyTo(event.target.value)} placeholder="you@example.com" disabled={busy} />
          <input className="feedback-honeypot" type="text" name="company" autoComplete="off" tabIndex={-1} aria-hidden="true" value={company} onChange={(event) => setCompany(event.target.value)} />
          <footer><small>{message.length.toLocaleString()} / 2,000</small><div><button type="button" className="feedback-cancel" onClick={() => setOpen(false)} disabled={busy}>Cancel</button><button type="submit" className="feedback-send" disabled={busy || message.trim().length < 8}>{busy ? "Sending…" : "Send feedback"}</button></div></footer>
        </form>
        {status ? <p className={`feedback-status${status.startsWith("Thank you") ? " is-success" : ""}`} role="status" aria-live="polite">{status}</p> : null}
      </section>
    </div> : null}
  </>;
}
