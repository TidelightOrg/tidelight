import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const mocks = {
  "@/lib/ai-fallback": "export const aiJsonWithFallback=async()=>({}); export const configuredAiProviders=()=>[];",
  "@/lib/supabase/server": "export const createClient=async()=>{globalThis.watchlistAuthActionTest.clientCalls+=1;return globalThis.watchlistAuthActionTest.client;};",
  "next/navigation": "export const redirect=(path)=>{throw new Error('NEXT_REDIRECT:'+path);};",
  "next/cache": "export const revalidatePath=()=>{};",
  "@/lib/bitget-market": "export const getBitgetAsset=async()=>null;",
  "@/lib/exposure-map": "export const mapResearchExposure=()=>[];",
  "@/lib/evidence": "export const validateBrief=()=>null;",
  "@/lib/public-source": "export const fetchPublicResearchSource=async()=>null; export const validatePublicSourceUrl=()=>null;",
  "@/lib/supabase/auth-user": "export const getServerAuthState=async()=>{globalThis.watchlistAuthActionTest.authCalls+=1;return globalThis.watchlistAuthActionTest.auth;}; export const isAuthVerificationUnavailable=auth=>auth.errorName==='AuthRetryableFetchError'||auth.errorStatus===429||(auth.errorStatus!==null&&auth.errorStatus>=500)||(auth.errorName!==null&&auth.errorStatus===null&&auth.errorName!=='AuthSessionMissingError'&&auth.errorCode===null);",
  "@/lib/research-source-limits": "export const isPersistableResearchSourceUrl=()=>true;",
};

test("watchlist add and remove preserve the route when auth verification is temporarily unavailable", async () => {
  globalThis.watchlistAuthActionTest = {
    auth: { user: null, errorCode: null, errorName: "AuthRetryableFetchError", errorStatus: null },
    authCalls: 0,
    clientCalls: 0,
    client: {},
  };
  const hooks = registerHooks({
    resolve(specifier, _context, nextResolve) {
      if (mocks[specifier]) return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
      return nextResolve(specifier);
    },
  });

  try {
    const actions = await import("../app/actions.ts?watchlist-auth-action-test");
    const formData = new FormData();
    formData.set("symbol", "RNVDAUSDT");

    await assert.rejects(actions.addWatchlistItem(formData), { message: "NEXT_REDIRECT:/watchlist?error=auth" });
    await assert.rejects(actions.removeWatchlistItem("watchlist-row"), { message: "NEXT_REDIRECT:/watchlist?error=auth" });

    assert.equal(globalThis.watchlistAuthActionTest.authCalls, 2);
    assert.equal(globalThis.watchlistAuthActionTest.clientCalls, 0, "a transient auth verification failure must not reach a database write or sign-out path");
  } finally {
    hooks.deregister();
    delete globalThis.watchlistAuthActionTest;
  }
});

test("watchlist add redirects a confirmed signed-out user to sign-in with a return path", async () => {
  globalThis.watchlistAuthActionTest = {
    auth: { user: null, errorCode: null, errorName: "AuthSessionMissingError", errorStatus: null },
    authCalls: 0,
    clientCalls: 0,
    client: {},
  };
  const hooks = registerHooks({
    resolve(specifier, _context, nextResolve) {
      if (mocks[specifier]) return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
      return nextResolve(specifier);
    },
  });

  try {
    const actions = await import("../app/actions.ts?watchlist-auth-action-signed-out-test");
    const formData = new FormData();
    formData.set("symbol", "RNVDAUSDT");
    await assert.rejects(actions.addWatchlistItem(formData), { message: "NEXT_REDIRECT:/login?next=%2Fwatchlist" });
    assert.equal(globalThis.watchlistAuthActionTest.clientCalls, 0);
  } finally {
    hooks.deregister();
    delete globalThis.watchlistAuthActionTest;
  }
});
