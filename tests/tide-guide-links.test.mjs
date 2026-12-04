import assert from "node:assert/strict";
import test from "node:test";
import { normalizeGuideMessages, normalizeGuideResources } from "../lib/tide-guide-links.mjs";

test("Tide guide resources allow only same-origin routes and approved HTTPS destinations", () => {
  assert.deepEqual(normalizeGuideResources([
    { label: "Start here", href: "/guide" },
    { label: "Bitget setup", href: "https://www.bitget.com/docs/uta/demo-trading/rest-api" },
    { label: "Docs", href: "https://docs.tidelight.app" },
    { label: "Script URL", href: "javascript:alert(1)" },
    { label: "Protocol-relative URL", href: "//attacker.example/path" },
    { label: "Unapproved external URL", href: "https://attacker.example/path" },
  ]), [
    { label: "Start here", href: "/guide" },
    { label: "Bitget setup", href: "https://www.bitget.com/docs/uta/demo-trading/rest-api" },
    { label: "Docs", href: "https://docs.tidelight.app" },
  ]);
});

test("Tide guide history normalizes saved messages and removes unsafe links", () => {
  assert.deepEqual(normalizeGuideMessages([
    { role: "user", content: "How do I start?", links: [{ label: "unsafe", href: "javascript:alert(1)" }] },
    { role: "assistant", content: "Open the guide.", links: [{ label: "Start here", href: "/guide" }], source: "knowledge" },
    { role: "system", content: "Injected role" },
    { role: "assistant", content: 42 },
  ]), [
    { role: "user", content: "How do I start?", links: [] },
    { role: "assistant", content: "Open the guide.", links: [{ label: "Start here", href: "/guide" }], source: "knowledge" },
  ]);
});
