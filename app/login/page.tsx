"use client";

import { TidalPrint } from "../ui/tidal-print";
import styles from "./entry.module.css";
import Image from "next/image";
import Link from "next/link";
import { type ComponentProps, FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeInternalRedirect } from "@/lib/auth/safe-redirect";
import { classifyServerSessionState, type ServerSessionState } from "@/lib/auth/session-check";

function PasswordField(props: ComponentProps<"input">) {
  const [visible, setVisible] = useState(false);
  return <div className={styles.passwordField}>
    <input {...props} type={visible ? "text" : "password"} spellCheck={false} autoCapitalize="none" />
    <button type="button" aria-controls={props.id} onClick={() => setVisible(!visible)}>
      {visible ? "Hide password" : "Show password"}
    </button>
  </div>;
}

export default function LoginPage() {
  const router = useRouter();
  const emailInput = useRef<HTMLInputElement>(null);
  const emailLinkHeading = useRef<HTMLHeadingElement>(null);
  const emailLinkFocusIntent = useRef<"confirmation" | "email" | null>(null);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [method, setMethod] = useState<"link" | "code" | "password">("link");
  const [code, setCode] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [recoveryComplete, setRecoveryComplete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const passkeysEnabled = process.env.NEXT_PUBLIC_SUPABASE_PASSKEYS_ENABLED === "true";
  const googleEnabled = process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_ENABLED === "true";
  const emailCodesEnabled = process.env.NEXT_PUBLIC_SUPABASE_EMAIL_OTP_ENABLED === "true";

  useEffect(() => {
    if (sent && emailLinkFocusIntent.current === "confirmation") {
      emailLinkFocusIntent.current = null;
      emailLinkHeading.current?.focus();
    } else if (!sent && emailLinkFocusIntent.current === "email") {
      emailLinkFocusIntent.current = null;
      emailInput.current?.focus();
    }
  }, [sent]);

  function requestedNext() {
    const candidate = new URLSearchParams(window.location.search).get("next");
    return safeInternalRedirect(candidate, window.location.origin) ?? "/";
  }

  async function confirmServerSession(): Promise<ServerSessionState> {
    let state: ServerSessionState = "unavailable";
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store" });
        const payload: unknown = await response.json().catch(() => null);
        state = classifyServerSessionState(response.status, payload);
        if (state === "authenticated") return state;
      } catch {
        state = "unavailable";
      }
      if (attempt === 0) await new Promise(resolve => window.setTimeout(resolve, 150));
    }
    return state;
  }

  function serverSessionError(state: ServerSessionState) {
    return state === "unavailable"
      ? "Your sign-in was accepted, but Tidelight could not verify the server session while its authentication service is unavailable. Wait a moment, then refresh this page."
      : "Your sign-in was accepted, but Tidelight could not establish a session. Please try again.";
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authError = params.get("error");
    const urlError = authError === "session"
      ? "Tidelight couldn't finish signing you in. Your account provider returned, but no valid app session was found. Try again or contact support."
      : authError === "auth-unavailable"
        ? "Tidelight could not verify this sign-in because its authentication service is temporarily unavailable. Wait a moment and try again. If the link has expired, request a new one."
      : authError === "link"
        ? "This sign-in link is invalid or has expired. Request a fresh link and open it on this device."
        : null;
    if (urlError) window.setTimeout(() => setError(urlError), 0);
    if (params.get("recovery") !== "1") return;
    const timer = window.setTimeout(() => { setRecovering(true); setMethod("password"); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function signInWithPasskey() {
    if (!("credentials" in navigator)) { setError("This browser does not support passkeys. Try email or password instead."); return; }
    setPasskeyBusy(true); setError("");
    try {
      const { error: passkeyError } = await createClient().auth.signInWithPasskey();
      if (passkeyError) setError("Passkey sign-in could not be completed. Try again or choose another sign-in method.");
      else {
        const client = createClient();
        const { data: { user } } = await client.auth.getUser();
        const serverSession = await confirmServerSession();
        if (serverSession !== "authenticated") { setError(serverSessionError(serverSession)); return; }
        if (user) await client.from("security_events").insert({ user_id: user.id, event_type: "passkey_signin", metadata: {} });
        router.replace(requestedNext()); router.refresh();
      }
    } catch {
      setError("Passkey sign-in is unavailable on this device. Choose another sign-in method.");
    } finally { setPasskeyBusy(false); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      if (recovering) {
        const { error: passwordError } = await supabase.auth.updateUser({ password });
        if (passwordError) throw passwordError;
        setRecovering(false); setPassword(""); setRecoveryComplete(true); router.replace("/login"); return;
      }
      if (method === "code" && codeSent) {
        const { data: verified, error: verifyError } = await supabase.auth.verifyOtp({ email, token: code.trim(), type: "email" });
        if (verifyError) throw verifyError;
        const serverSession = await confirmServerSession();
        if (serverSession !== "authenticated") throw new Error(serverSessionError(serverSession));
        const isNew = verified.user?.created_at && Date.now() - Date.parse(verified.user.created_at) < 10 * 60 * 1000;
        router.replace(requestedNext() !== "/" ? requestedNext() : isNew ? "/settings?setup=username#profile" : "/");
        router.refresh();
        return;
      }
      const authResult = method === "code"
        ? (await supabase.auth.signInWithOtp({ email })).error
        : method === "link"
          ? (await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(requestedNext())}` } })).error
          : isSignUp
            ? (await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(requestedNext())}` } })).error
            : await supabase.auth.signInWithPassword({ email, password });
      const authError = authResult && typeof authResult === "object" && "error" in authResult ? authResult.error : authResult;
      if (authError) throw authError;
      if (method === "code") setCodeSent(true);
      else if (method === "link" || isSignUp) {
        if (method === "link" && !isSignUp) emailLinkFocusIntent.current = "confirmation";
        setSent(true);
      }
      else { const serverSession = await confirmServerSession(); if (serverSession !== "authenticated") throw new Error(serverSessionError(serverSession)); router.replace(requestedNext()); router.refresh(); }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      const normalized = message.toLowerCase();
      setError(message.includes("could not establish a session") || message.includes("authentication service is unavailable")
        ? message
        : method === "code"
        ? codeSent
          ? normalized.includes("expired")
            ? "That code has expired. Request a new code and try again."
            : "That code could not be verified. Check the 6 digits and try again."
          : normalized.includes("rate limit") || normalized.includes("too many")
            ? "Too many code requests. Wait a minute before requesting another one."
            : "We couldn't send a sign-in code. Try again or use an email link."
        : method === "link"
          ? "We couldn't send a sign-in link. Check your email address and try again."
          : message || "We couldn't complete sign-in. Check your details and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function requestPasswordReset() {
    setError("");
    if (!email.trim()) { setError("Enter your email address first so we know where to send the secure reset link."); return; }
    setBusy(true);
    try {
      const next = encodeURIComponent("/login?recovery=1");
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=${next}` });
      if (resetError) throw resetError;
      setRecoverySent(true);
    } catch { setError("We couldn’t send a password reset link. Check your email address and try again."); }
    finally { setBusy(false); }
  }

  const pending = busy || passkeyBusy;
  const feedback = error ? <div className={styles.error} role="alert">{error}</div> : null;

  return <main className={styles.page}>
    <div className={styles.print}><TidalPrint /></div>
    <section className={styles.sheet}>
      <Link className={styles.brand} href="/"><Image src="/tidelight-mark.svg" alt="" width={36} height={36} />tidelight</Link>
      {recoverySent ? <>
        <h1>Reset link sent.</h1>
        <p>If an account exists for <b>{email}</b>, you’ll receive a secure reset link. Open it on this device to choose a new password.</p>
        <button onClick={() => setRecoverySent(false)}>Back to sign in</button>
      </> : recoveryComplete ? <>
        <h1>Password updated.</h1>
        <p>Sign in with your new password to continue.</p>
        <button onClick={() => { setRecoveryComplete(false); setMethod("password"); }}>Sign in</button>
      </> : recovering ? <>
        <h1>Choose a new password.</h1>
        <form onSubmit={submit}>
          <label htmlFor="password">New password</label>
          <PasswordField id="password" required minLength={8} autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 8 characters" />
          <button type="submit" disabled={busy}>{busy ? "Updating…" : "Update password"}</button>
          {feedback}
        </form>
      </> : sent ? <>
        <h1 ref={isSignUp ? undefined : emailLinkHeading} tabIndex={isSignUp ? undefined : -1}>{isSignUp ? "Confirm your account." : "Check your email."}</h1>
        <p>Open the link sent to <b>{email}</b> on this device to continue.</p>
        <button onClick={() => {
          if (!isSignUp) emailLinkFocusIntent.current = "email";
          setSent(false);
        }}>{isSignUp ? "Back to account creation" : "Use a different method"}</button>
      </> : codeSent ? <>
        <h1>Enter your 6-digit code.</h1>
        <p>We sent a one-time code to <b>{email}</b>. It expires in 10 minutes and can only be used once.</p>
        <form onSubmit={submit}>
          <label htmlFor="email-code">Email verification code</label>
          <input id="email-code" type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} pattern="[0-9]{6}" title="Enter the 6-digit code from your email" value={code} onChange={event => setCode(event.target.value)} placeholder="6-digit code" />
          <button type="submit" disabled={busy}>{busy ? "Verifying…" : "Verify and sign in"}</button>
          {feedback}
          <button type="button" className={styles.text} disabled={busy} onClick={() => { setCodeSent(false); setCode(""); setError(""); }}>Use a different sign-in method</button>
        </form>
      </> : <>
        <h1 aria-live="polite">{isSignUp ? "Create your account" : "Sign in"}</h1>
        <p>{isSignUp ? "Already have an account?" : "New to Tidelight?"}{" "}
          <button type="button" className={styles.text} disabled={pending} onClick={() => {
            setMethod("password");
            setIsSignUp(!isSignUp);
            emailInput.current?.focus();
            setPassword("");
            setError("");
          }}>{isSignUp ? "Sign in" : "Create an account"}</button>
        </p>
        {!isSignUp && <div className={styles.methods} role="group" aria-label="Sign-in method">
          <button type="button" disabled={pending} aria-pressed={method === "link"} onClick={() => { setMethod("link"); setError(""); }}>Email link</button>
          {emailCodesEnabled && <button type="button" disabled={pending} aria-pressed={method === "code"} onClick={() => { setMethod("code"); setError(""); }}>Email code</button>}
          <button type="button" disabled={pending} aria-pressed={method === "password"} onClick={() => { setMethod("password"); setError(""); }}>Password</button>
        </div>}
        <form onSubmit={submit}>
          <label htmlFor="email">Email address</label>
          <input ref={emailInput} id="email" type="email" required autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" />
          {method === "password" && <>
            <div className={styles.passwordLabel}>
              <label htmlFor="password">Password</label>
              {isSignUp && <span id="password-length">At least 8 characters</span>}
            </div>
            <PasswordField key={isSignUp ? "signup" : "signin"} id="password" required minLength={8} autoComplete={isSignUp ? "new-password" : "current-password"} value={password} onChange={event => setPassword(event.target.value)} aria-describedby={isSignUp ? "password-length" : undefined} />
          </>}
          <button type="submit" disabled={pending}>{busy ? "Working…" : method === "link" ? "Send sign-in link" : method === "code" ? "Send email code" : isSignUp ? "Create account" : "Sign in with password"}</button>
          {feedback}
          {method === "password" && !isSignUp && <button type="button" className={styles.text} onClick={() => void requestPasswordReset()} disabled={pending}>Forgot password? Send a reset link</button>}
        </form>
        {!isSignUp && (googleEnabled || passkeysEnabled) && <div className={styles.providers}>
          {googleEnabled && <button type="button" disabled={pending} onClick={async () => {
            setError("");
            const { error: authError } = await createClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(requestedNext())}` } });
            if (authError) setError("Google sign-in could not start. Try signing in by email.");
          }}>Continue with Google</button>}
          {passkeysEnabled && <button type="button" disabled={pending} onClick={() => void signInWithPasskey()}>{passkeyBusy ? "Waiting for your passkey…" : "Continue with a passkey"}</button>}
        </div>}
      </>}
      <div className={styles.links}>
        <Link href="/help">Help</Link>
        <Link href="/terms">Terms of Service</Link>
        <Link href="/privacy">Privacy Policy</Link>
      </div>
    </section>
  </main>;
}
