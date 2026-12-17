import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

const require = createRequire(import.meta.url);
const React = require("react");
const ts = require("typescript");
const { renderToStaticMarkup } = require("react-dom/server");
const asset = path => new URL("../app/" + path, import.meta.url);

async function component(file, dependencies = {}) {
  const source = await readFile(asset(file), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const exports = {};
  const resolve = name => {
    if (name.endsWith(".css")) return { default: {} };
    if (name === "next/link") return { default: ({ prefetch, ...props }) =>
      React.createElement("a", { ...props, "data-prefetch": String(prefetch) }) };
    return dependencies[name] ?? require(name);
  };
  new Function("require", "exports", "fetch", compiled)(resolve, exports, () => { throw Error("Unexpected request"); });
  return exports.default;
}

const comparisonArticle = async () => ({ default: await component("markets/compare/comparison-article.tsx", {
  "@/app/ui/language-provider": { localizeAfterHydration: {} },
}) });

const render = Component => JSDOM.fragment(renderToStaticMarkup(React.createElement(Component)));

test("Market map leads to the published tools in one more click, not a live feed or trading route", async () => {
  const blank = { default: () => null };
  const map = render(await component("markets/page.tsx", {
    "@/app/ui/section-index": blank,
    "@/app/ui/market-universe": blank,
    "@/app/ui/bitget-instrument-catalog": blank,
    "@/app/ui/tidelight-animated-mark": blank,
  }));
  const entry = map.querySelector('header a[href="/markets/compare"]');
  assert.equal(entry.textContent, "Compare markets");
  assert.equal(entry.dataset.prefetch, "false");

  const calculator = await component("markets/compare/token-premium.tsx", {
    "@/lib/token-price-gap": require("../lib/token-price-gap.ts"),
    "@/app/ui/language-provider": { useLanguage: () => ({ language: "en" }) },
  });
  const hub = render(await component("markets/compare/page.tsx", {
    "./token-premium": { default: calculator },
    "./comparison-article": await comparisonArticle(),
    "@/lib/dia-cross-venue-evidence": require("../lib/dia-cross-venue-evidence.ts"),
  }));
  const translations = JSON.parse(await readFile(asset("i18n/zh-CN.json"), "utf8"));
  assert.deepEqual(Array.from(hub.querySelectorAll("h1"), heading => heading.textContent), ["Market comparisons"]);
  assert.equal(hub.querySelector("article").getAttribute("aria-labelledby"), hub.querySelector("h1").id);
  assert.ok(hub.querySelector('header a[href="/markets"]'));
  const links = Array.from(hub.querySelectorAll('nav[aria-label="Comparison tools"] a'));
  assert.deepEqual(links.map(link => link.getAttribute("href")), [
    "/markets/compare/workbench", "/markets/compare/daily-reset", "/markets/compare/options-at-expiry",
    "/markets/compare/concentration",
  ]);
  for (const link of links) {
    assert.equal(link.dataset.prefetch, "false");
    assert.ok(link.querySelector('svg[aria-hidden="true"]'));
    assert.ok(translations[link.querySelector("span:not([aria-hidden])").textContent]);
    await access(asset(link.getAttribute("href").slice(1) + "/page.tsx"));
  }

  assert.equal(hub.querySelector("h2#token-premium").textContent, "Token premium or discount");
  assert.equal(hub.querySelectorAll("input").length, 3);
  for (const field of hub.querySelectorAll("input")) assert.equal(field.value, "");
  const details = hub.querySelector("article > details");
  assert.match(details.querySelector("summary").textContent, /DIA ETF quote comparison.*Unavailable/);
  assert.match(details.textContent, /provider timestamp is required/);
  assert.equal(details.querySelectorAll('a[href^="https://"]').length, 3);
});

function workspace(usePathname) {
  const blank = () => null;
  return component("ui/workspace-shell.tsx", {
    "next/navigation": { usePathname },
    "next/image": { default: blank },
    "./nightwatch-horizon": { default: blank },
    "@/app/actions": { signOut: blank },
    "@/app/ui/theme-provider": { useExperience: () => ({ mode: "pro" }), ExperienceSwitch: blank, ThemeQuickSwitch: blank },
    "@/app/ui/navigation-icon": { NavigationIcon: blank, NavigationTrail: blank },
    "@/app/ui/language-provider": { LanguageToggle: blank, useLanguage: () => ({ translate: text => text }) },
  });
}

test("comparison destinations keep the correct page name instead of a COMPARE ticker", async () => {
  let current;
  const shell = await workspace(() => current);
  for (const [route, label] of [
    ["/markets/compare", "Market comparisons"],
    ["/markets/compare/workbench", "Market workbench"],
    ["/markets/compare/daily-reset", "Daily ETF resets"],
    ["/markets/compare/options-at-expiry", "Options at expiry"],
    ["/markets/compare/concentration", "Portfolio concentration"],
    ["/markets/corporate-actions", "Corporate actions"],
    ["/markets/RNVDAUSDT", "RNVDAUSDT"],
  ]) {
    for (const suffix of ["", "/"]) {
      current = route + suffix;
      const page = render(shell);
      const breadcrumb = page.querySelector('nav[aria-label="Breadcrumb"]');
      assert.equal(breadcrumb.querySelector('[aria-current="page"]').textContent, label);
      assert.equal(page.querySelector(".mobile-utility b").textContent, label);
      assert.equal(breadcrumb.querySelector('a[href="/markets"]').textContent, "Market map");
    }
  }
});

test("each comparison tool names its article inside the single workspace main landmark", async () => {
  for (const [route, client, engine] of [
    ["workbench", "private-workbench", "private-market-workbench"],
    ["daily-reset", "reset-lab", "etf-daily-reset"],
    ["options-at-expiry", "expiry-scenario", "private-options-expiry"],
    ["concentration", "concentration-tool", "portfolio-concentration"],
  ]) {
    const path = "markets/compare/" + route;
    const shell = await workspace(() => "/" + path);
    const tool = await component(path + "/" + client + ".tsx", {
      ["@/lib/" + engine]: require("../lib/" + engine + ".ts"),
      "@/app/ui/language-provider": { localizeAfterHydration: {}, useLanguage: () => ({ language: "en" }) },
    });
    const Page = await component(path + "/page.tsx", {
      ["./" + client]: { default: tool },
      "../comparison-article": await comparisonArticle(),
    });
    const page = JSDOM.fragment(renderToStaticMarkup(React.createElement(shell, null, React.createElement(Page))));
    assert.equal(page.querySelectorAll("main").length, 1, route);
    assert.equal(page.querySelectorAll("h1").length, 1, route);
    const article = page.querySelector("main #workspace-content > article");
    const heading = article.querySelector("h1");
    assert.ok(heading.id && heading.textContent.trim(), route);
    assert.equal(article.getAttribute("aria-labelledby"), heading.id, route);
    assert.equal(page.querySelectorAll("#" + heading.id).length, 1, route);
  }
});
