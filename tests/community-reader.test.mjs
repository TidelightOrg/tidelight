import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const desk = await readFile(new URL("../app/ui/community-desk.tsx", import.meta.url), "utf8");

test("a failed public feed cannot masquerade as an empty page", () => {
  assert.match(desk, /if \(!response\.ok\) throw[\s\S]*if \(!Array\.isArray\(data\?\.posts\)\) throw[\s\S]*setFeedState\("ready"\)/);
  assert.match(desk, /if \(!signal\.aborted\) setFeedState\("failed"\)/);
  assert.match(desk, /role="status">Loading public notes…[\s\S]*role="alert">Public notes couldn’t load\.[\s\S]*setAttempt\(n => n \+ 1\)/);
});

test("guests can navigate to public notes and recover from an empty search", () => {
  assert.ok(desk.includes('href="#public-notes"'));
  assert.ok(desk.includes('id="public-notes" tabIndex={-1}'));
  assert.match(desk, /posts\.length \? <>\s*<p role="status">No matching research notes\.[\s\S]*setFeedSearch\(""\);\s*setVisiblePosts\(5\);\s*searchInput\.current\?\.focus\(\);/);
  assert.match(desk, /No public notes to read yet\.[\s\S]*href="\/markets"/);
});
