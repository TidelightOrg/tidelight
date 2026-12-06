import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../app/ui/research-source-list.module.css", import.meta.url), "utf8");

test("source review metadata is readable and disclosure controls have 44px targets", () => {
  assert.match(css, /\.panel:global\(\.flow-sources\) > summary\s*\{[^}]*min-height:\s*2\.75rem/);
  assert.match(css, /\.byline\s*\{[^}]*font:\s*0\.75rem\/1\.5/);
  assert.match(css, /\.review dt\s*\{[^}]*font:\s*500 0\.75rem\/1\.4/);
  assert.match(css, /\.review dd\s*\{[^}]*font:\s*400 0\.75rem\/1\.5/);
  assert.match(css, /\.panel \.excerpt > summary\s*\{[^}]*min-height:\s*2\.75rem[^}]*font:\s*600 0\.75rem\/1\.5/);
  assert.match(css, /\.excerptNote\s*\{[^}]*font:\s*400 0\.75rem\/1\.5/);
  assert.match(css, /\.status button\s*\{[^}]*min-height:\s*2\.75rem[^}]*font:\s*inherit/);
});
