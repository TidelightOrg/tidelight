import assert from "node:assert/strict";
import test from "node:test";
import { resolveExperienceMode } from "../lib/workspace-experience.ts";

test("a first visit starts in the simple workspace", () => {
  assert.equal(resolveExperienceMode(null), "mini");
  assert.equal(resolveExperienceMode("unknown"), "mini");
});

test("saved simple and full workspace preferences remain unchanged", () => {
  assert.equal(resolveExperienceMode("mini"), "mini");
  assert.equal(resolveExperienceMode("pro"), "pro");
});
