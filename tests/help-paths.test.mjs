import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../app/" + path, import.meta.url), "utf8");

test("Help points to existing public routes without submitting a support or login request", async () => {
  const page = await read("help/page.tsx");
  const paths = Array.from(page.matchAll(/href: "(\/\w+)"/g), match => match[1]);
  assert.deepEqual(paths, ["/guide", "/status", "/login"]);
  for (const path of paths) assert.ok(await read(path.slice(1) + "/page.tsx"));
  assert.ok(page.includes('href="/contact"'));
  assert.ok(page.includes('href="https://docs.tidelight.app"'));
  assert.doesNotMatch(page, /<form|fetch\(|\/api\//);
});

test("Help choices have linked descriptions and Chinese copy", async () => {
  const page = await read("help/page.tsx");
  const translations = JSON.parse(await read("i18n/zh-CN.json"));
  assert.ok(page.includes('aria-describedby={`help-${href.slice(1)}`}'));
  assert.ok(page.includes('id={`help-${href.slice(1)}`}'));
  for (const [, label] of page.split("const paths =")[1].matchAll(/(?:title|detail): "([^"]+)"/g)) {
    assert.ok(translations[label], label);
  }
});
