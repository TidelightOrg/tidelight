import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = path => readFile(new URL("../app/settings/" + path, import.meta.url), "utf8");

test("local workspace preferences reuse the existing pickers and preserve settings anchors", async () => {
  const page = await read("page.tsx");
  const panel = await read("workspace-preferences.tsx");
  assert.ok(page.includes("<WorkspacePreferences />"));
  for (const id of ["account-preferences", "account-appearance"]) {
    assert.ok(page.includes('href="#' + id + '"'));
    assert.ok(panel.includes('id="' + id + '" tabIndex={-1}'));
  }
  for (const picker of ["ExperienceSwitch", "LanguagePicker", "ThemePicker"]) {
    assert.equal(panel.split("<" + picker + " />").length, 2);
  }
  assert.ok(panel.includes('useExperience().mode === "mini"'));
  assert.doesNotMatch(panel, /localStorage|document\.cookie|fetch\(|<form/);
});
