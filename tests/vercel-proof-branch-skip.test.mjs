import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const raw = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const { git, ...otherSettings } = JSON.parse(raw);
const proofBranches = [
  "test/guest-paper-assets-preview",
  "test/corporate-action-preview-proof",
  "test/auth-password-visibility-proof",
  "review/pr913-pinned-public-acceptance",
];
const expectedCrons = [
  { path: "/api/cron/community-media-retention", schedule: "0 10 * * *" },
  { path: "/api/cron/strategy-terms-capture", schedule: "45 12 * * *" },
  { path: "/api/cron/watchlist-earnings", schedule: "0 23 * * *" },
];

test("only the four literal proof branch names change Vercel deployment settings", () => {
  assert.deepEqual(git, {
    deploymentEnabled: Object.fromEntries(proofBranches.map((branch) => [branch, false])),
  });
});

for (const branch of proofBranches) {
  test(`explicitly skips the disposable proof branch ${branch}`, () => {
    assert.equal(git.deploymentEnabled[branch], false);
  });
}

for (const branch of [
  "main",
  "release/tidelight",
  "fix/auth-password-visibility",
  "feat/token-pulse",
  "test/guest-paper-assets-preview-v2",
  "test/guest-paper-assets-preview/run2",
  "test/corporate-action-preview-proof-product",
  "test/auth-password-visibility-proof-copy",
  "review/pr913-pinned-public-acceptance-v2",
  "review/pr913-pinned-public-acceptance/next",
  "review/cloudflare-packages-static-candidate",
  "review/another-public-acceptance",
]) {
  test(`leaves ${branch} without a deployment override`, () => {
    assert.equal(Object.hasOwn(git.deploymentEnabled, branch), false);
  });
}

test("preserves cron definitions and all other committed Vercel settings", () => {
  assert.deepEqual(otherSettings, { crons: expectedCrons });
});
