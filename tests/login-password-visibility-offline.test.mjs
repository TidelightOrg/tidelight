import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import test from "node:test";

const fixtureRequire = createRequire(resolve(
  process.env.TIDELIGHT_FIXTURE_DEPS || "package.json",
));
const { JSDOM } = fixtureRequire("jsdom");
const React = fixtureRequire("react");
const ts = fixtureRequire("typescript");
const input = process.argv.includes("--stdin")
  ? JSON.parse(readFileSync(0, "utf8"))
  : {
      page: readFileSync("app/login/page.tsx", "utf8"),
      style: readFileSync("app/login/entry.module.css", "utf8"),
    };

function compiledPage(input) {
  const built = ts.transpileModule(input, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    fileName: "page.tsx",
    reportDiagnostics: true,
  });
  assert.deepEqual(built.diagnostics.filter(diag => diag.category === ts.DiagnosticCategory.Error), []);
  return built.outputText;
}
const compiled = compiledPage(input.page);

async function withFixture(query, run, { beforeImport } = {}) {
  const prev = new Map();
  let dom, root;
  try {
    dom = new JSDOM(
      '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
      { url: "https://login-fixture.invalid/login" + query },
    );
    const { document, HTMLInputElement, Event, KeyboardEvent } = dom.window;
    const signals = { client: 0, network: 0, route: 0, submit: 0, storage: 0 };
    const fail = name => () => { signals[name]++; throw Error("forbidden fixture operation: " + name); };
    const disabledTransport = fail("network");
    for (const [key, value] of Object.entries({ window: dom.window, document, fetch: disabledTransport, IS_REACT_ACT_ENVIRONMENT: true })) {
      prev.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    }
    Object.defineProperty(dom.window, "fetch", { value: disabledTransport });
    Object.defineProperty(dom.window, "XMLHttpRequest", { value: disabledTransport });
    for (const method of ["setItem", "removeItem", "clear"]) {
      Object.defineProperty(dom.window.Storage.prototype, method, { value: fail("storage") });
    }
    const style = document.createElement("style");
    style.textContent = input.style;
    document.head.append(style);
    const deps = {
      react: React,
      "react/jsx-runtime": fixtureRequire("react/jsx-runtime"),
      "../ui/tidal-print": { TidalPrint: () => null },
      "./entry.module.css": new Proxy({}, { get: (_, key) => key === "__esModule" ? false : key }),
      "next/image": props => React.createElement("img", props),
      "next/link": props => React.createElement("a", props),
      "next/navigation": { useRouter: () => ({ replace: fail("route"), refresh: fail("route") }) },
      "@/lib/supabase/client": { createClient: fail("client") },
      "@/lib/auth/safe-redirect": { safeInternalRedirect: fail("route") },
      "@/lib/auth/session-check": { classifyServerSessionState: fail("client") },
    };
    const mod = { exports: {} };
    function useDependency(name) {
      beforeImport?.(name, dom.window);
      if (!Object.hasOwn(deps, name)) throw Error("unexpected fixture import");
      return deps[name];
    }
    function onSubmit(event) { signals.submit++; event.preventDefault(); }
    document.addEventListener("submit", onSubmit, true);
    Function("require", "module", "exports", compiled)(useDependency, mod, mod.exports);
    const { createRoot } = fixtureRequire("react-dom/client");
    root = createRoot(document.querySelector("#root"));
    await React.act(() => { root.render(React.createElement(mod.exports.default)); });
    if (query) await React.act(async () => new Promise(r => dom.window.setTimeout(r, 10)));
    const button = text => {
      const buttons = [...document.querySelectorAll("button")].filter(x => x.textContent.trim() === text);
      assert.equal(buttons.length, 1, "button " + text);
      return buttons[0];
    };
    const click = element => React.act(() => element.click());
    const field = () => document.querySelector("#password");
    const type = (element, value) => React.act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await run({ document, button, click, field, type, KeyboardEvent });
    assert.deepEqual(signals, { client: 0, network: 0, route: 0, submit: 0, storage: 0 });
  } finally {
    try {
      if (root) await React.act(() => root.unmount());
    } finally {
      try {
        dom?.window.close();
      } finally {
        for (const [key, descriptor] of prev) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor);
          else delete globalThis[key];
        }
      }
    }
  }
}

const marker = "synthetic-fixture-only";
async function checkToggle({ document, button, click, field, type, KeyboardEvent }, expectedAutocomplete) {
  const element = field();
  assert.equal(element.type, "password");
  assert.equal(element.autocomplete, expectedAutocomplete);
  assert.equal(element.required, true);
  assert.equal(element.minLength, 8);
  await type(element, marker);
  const toggle = button("Show password");
  assert.equal(toggle.type, "button");
  assert.equal(toggle.getAttribute("aria-controls"), element.id);
  toggle.focus();
  assert.equal(document.activeElement, toggle);
  for (const [key, expectedType, nextLabel] of [[" ", "text", "Hide password"], ["Enter", "password", "Show password"]]) {
    for (const phase of ["keydown","keyup"]) {
      assert.equal(toggle.dispatchEvent(new KeyboardEvent(phase, { key, bubbles: true, cancelable: true })), true);
    }
    await click(toggle);
    assert.equal(field(), element);
    assert.equal(document.activeElement, toggle);
    assert.equal(button(nextLabel), toggle);
    assert.equal(element.value, marker);
    assert.equal(element.type, expectedType);
  }
  return element;
}

test("exact source identity and real CSS grid and focus rules", () => {
  if (process.argv.includes("--stdin")) {
    const blob = value => createHash("sha1").update("blob " + Buffer.byteLength(value) + "\0").update(value).digest("hex");
    assert.equal(blob(input.page), "f11419ab43b19a443ed566f71806ccb071fbb390");
    assert.equal(blob(input.style), "7ca848b5ad784fc09dd460068aaf24b0ecb2ca46");
  }
  assert.match(input.style, /\.passwordField\s*\{[^}]*display:\s*grid/);
  assert.match(input.style, /\.passwordField button\s*\{[^}]*min-height:\s*44px/);
  assert.match(input.style, /button, input\):focus-visible\s*\{[^}]*outline/);
});

test("real sign-in field is hidden by default; hide/show keeps node, focus and value; sign-up remasks", async () =>
  withFixture("", async f => {
    assert.equal(f.field(), null);
    await f.click(f.button("Password"));
    const signIn = await checkToggle(f, "current-password");
    await f.click(f.button("Show password"));
    assert.equal(signIn.type, "text");
    await f.click(f.button("Create an account"));
    const signUp = f.field();
    assert.notEqual(signUp, signIn);
    assert.equal(signUp.type, "password");
    assert.equal(signUp.value, "");
    assert.equal(signUp.getAttribute("aria-describedby"), "password-length");
    await checkToggle(f, "new-password");
    await f.click(f.button("Show password"));
    await f.click(f.button("Sign in"));
    assert.equal(f.field().type, "password");
    assert.equal(f.field().value, "");
    assert.equal(f.field().autocomplete, "current-password");
  }));

test("switching away from password removes the field and switching back remasks stored form input", async () =>
  withFixture("", async f => {
    await f.click(f.button("Password"));
    await f.type(f.field(), marker);
    await f.click(f.button("Show password"));
    const before = f.field();
    await f.click(f.button("Email link"));
    assert.equal(f.field(), null);
    await f.click(f.button("Password"));
    assert.notEqual(f.field(), before);
    assert.equal(f.field().type, "password");
    assert.equal(f.field().value, marker);
  }));

test("mock recovery URL renders its own masked new-password control without auth", async () =>
  withFixture("?recovery=1", async f => {
    assert.equal(f.document.querySelector("h1").textContent, "Choose a new password.");
    assert.equal(f.document.querySelector('label[for="password"]').textContent, "New password");
    await checkToggle(f, "new-password");
  }));

test("restores global descriptors and closes fixture after pre-mount import throws", async () => {
  const keys = ["window", "document", "fetch", "IS_REACT_ACT_ENVIRONMENT"];
  const original = keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
  const problem = new ReferenceError("synthetic pre-mount import failure");
  let failedWindow;
  await assert.rejects(
    withFixture("", () => assert.fail("rendered after failed import"), {
      beforeImport(name, window) {
        if (name !== "next/navigation") return;
        failedWindow = window;
        assert.equal(globalThis.window, window);
        assert.equal(globalThis.document, window.document);
        assert.equal(Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT").value, true);
        throw problem;
      },
    }),
    error => error === problem,
  );
  assert.ok(failedWindow);
  assert.equal(failedWindow.document, undefined);
  assert.deepEqual(keys.map(key => Object.getOwnPropertyDescriptor(globalThis, key)), original);
});
