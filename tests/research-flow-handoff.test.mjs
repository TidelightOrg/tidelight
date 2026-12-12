import assert from "node:assert/strict";
import test from "node:test";
import { createFlowHandoff } from "../lib/research-flow-handoff.ts";

test("flow drafts are single-use, isolated and invalidated by a reset or blank question", () => {
  const tab = createFlowHandoff();
  tab.prepare("  What changed?  ", "AAPL");
  assert.equal(createFlowHandoff().take(), "");
  assert.equal(tab.take(), "What changed? for AAPL (Apple)");
  assert.equal(tab.take(), "");
  tab.prepare("old");
  tab.clear();
  assert.equal(tab.take(), "");
  tab.prepare("old");
  tab.prepare("   ", "MSFT");
  assert.equal(tab.take(), "");
});

test("flow drafts expire and respect the complete question budget including company", t => {
  t.mock.timers.enable({ apis: ["Date"] });
  const tab = createFlowHandoff();
  tab.prepare("x".repeat(500));
  assert.equal(tab.take(), "x".repeat(500));
  tab.prepare("x".repeat(500), "NVDA");
  assert.equal(tab.take(), "");
  tab.prepare("x".repeat(501));
  assert.equal(tab.take(), "");
  tab.prepare("最近有什么变化？", "MSFT");
  t.mock.timers.tick(30_000);
  assert.equal(tab.take(), "");
});
