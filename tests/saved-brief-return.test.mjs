import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const localModules = {
  "@/lib/saved-briefs": "../lib/saved-briefs.ts",
  "@/lib/saved-briefs-server": "../lib/saved-briefs-server.ts",
  "@/lib/decision-record": "../lib/decision-record.ts",
};
const mocks = {
  "server-only": "",
  "@/lib/supabase/auth-user": "export const getServerAuthState = async () => globalThis.briefFixture.auth;",
  "@/lib/supabase/admin": "export const createAdminClient = () => globalThis.briefFixture.admin;",
};
const hook = registerHooks({ resolve(specifier, context, nextResolve) {
  if (localModules[specifier]) return nextResolve(new URL(localModules[specifier], import.meta.url).href, context);
  if (Object.hasOwn(mocks, specifier)) return { url: `data:text/javascript,${encodeURIComponent(mocks[specifier])}`, shortCircuit: true };
  return nextResolve(specifier, context);
} });
const { restoreSavedBriefs } = await import("../app/briefs/actions.ts");
hook.deregister();

const owner = "11111111-1111-4111-8111-111111111111";
const selected = "22222222-2222-4222-8222-222222222222";
const search = { term: "NVIDIA", status: "complete", before: `2026-11-29T12:00:00.000Z~${selected}` };

function scope(userId, pages) {
  const calls = [];
  globalThis.briefFixture = {
    auth: { user: { id: userId } },
    admin: { from(table) {
      const filters = [];
      calls.push(filters);
      assert.equal(table, "research_runs");
      return {
        select() { return this; },
        eq(...args) { filters.push(args); return this; },
        in(...args) { filters.push(args); return this; },
        or(value) { filters.push(value); return this; },
        order() { return this; },
        async limit() { return { data: pages.shift(), error: null }; },
      };
    } },
  };
  return calls;
}

test("brief return never searches a replacement session with another owner's navigation state", async () => {
  const calls = scope("another-session", []);
  assert.deepEqual(await restoreSavedBriefs(owner, selected, search), {
    kind: "signed-out", search: { term: "", status: "all", before: null },
  });
  assert.deepEqual(calls, []);
});

test("brief return keeps the filters and restarts pagination when the originating record is gone", async () => {
  const calls = scope(owner, [[], [{ id: "a-current-brief", question: "NVIDIA update", status: "complete" }]]);
  const result = await restoreSavedBriefs(owner, selected, search);
  assert.equal(result.kind, "ready");
  assert.deepEqual(result.search, { ...search, before: null });
  assert.equal(result.runs[0].id, "a-current-brief");
  assert.deepEqual(calls[0].slice(0, 2), [["user_id", owner], ["status", ["complete"]]]);
  assert.deepEqual(calls[1], calls[0].slice(0, 3));
  assert.match(calls[0][3], /created_at\.lt\./);
});
