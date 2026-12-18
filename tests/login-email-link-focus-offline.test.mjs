import assert from "node:assert/strict";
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

async function withFixture(query, run, { beforeImport, shouldFail = false, expectedCalls = 1 } = {}) {
  const prev = new Map();
  let dom, root;
  try {
    dom = new JSDOM(
      '<!doctype html><html><head></head><body><div id="root"></div></body></html>',
      { url: "https://login-fixture.invalid/login" + query },
    );
    const { document, HTMLInputElement, Event } = dom.window;
    const signals = { client: 0, network: 0, route: 0, submit: 0, storage: 0, simulatedLink: 0 };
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
      "@/lib/supabase/client": { createClient: () => {
        signals.client++;
        return { auth: { signInWithOtp: async ({ email }) => {
          assert.equal(email, "fixture-only@example.invalid");
          signals.simulatedLink++;
          return { error: shouldFail ? new Error("synthetic provider rejection") : null };
        } } };
      } },
      "@/lib/auth/safe-redirect": { safeInternalRedirect: () => null },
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
    const rerender = () => React.act(() => { root.render(React.createElement(mod.exports.default)); });
    const type = (element, value) => React.act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await run({ document, button, click, type, Event, rerender });
    assert.deepEqual(signals, { client: expectedCalls, network: 0, route: 0, submit: expectedCalls, storage: 0, simulatedLink: expectedCalls });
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



async function sendLink(f) {
  const email=f.document.querySelector("#email");
  await f.type(email,"fixture-only@example.invalid");
  const send=f.document.querySelector("button[type=submit]");
  send.focus();
  assert.equal(f.document.activeElement,send);
  await React.act(async ()=> {
    send.form.dispatchEvent(new f.Event("submit",{bubbles:true,cancelable:true}));
  });
}

test("email confirmation and return move focus exactly once after a mocked acceptance", async () =>
  withFixture("", async f => {
    await sendLink(f);
    const heading=f.document.querySelector("h1");
    assert.equal(heading.textContent,"Check your email.");
    assert.ok(f.document.activeElement === heading, "focus must move to confirmation heading");
    assert.equal(heading.tabIndex,-1);

    const back=f.button("Use a different method");
    back.focus();
    await f.rerender();
    assert.ok(f.document.activeElement === back, "confirmation rerender must not steal focus");
    await f.click(back);
    assert.equal(f.document.querySelector("h1").textContent,"Sign in");
    const email=f.document.querySelector("#email");
    assert.ok(f.document.activeElement === email, "return must refocus email");
    assert.equal(email.value,"fixture-only@example.invalid");

    const other=f.button("Password");
    other.focus();
    await f.rerender();
    assert.ok(f.document.activeElement === other, "form rerender must not steal focus");
  }));

test("initial load and ordinary rerender preserve pre-existing focus without trying auth", async () => {
  let sentinel;
  await withFixture("", async f => {
    assert.ok(f.document.activeElement === sentinel, "initial form must not steal existing focus");
    await f.rerender();
    assert.ok(f.document.activeElement === sentinel, "initial form must not steal existing focus");
  }, {
    expectedCalls: 0,
    beforeImport(name, window) {
      if (name !== "next/navigation") return;
      sentinel=window.document.createElement("button");
      sentinel.textContent="Pre-existing focused element";
      window.document.body.append(sentinel);
      sentinel.focus();
    },
  });
});

test("mock rejection keeps the form and existing alert instead of focusing a confirmation", async () =>
  withFixture("", async f => {
    await sendLink(f);
    assert.equal(f.document.querySelector("h1").textContent,"Sign in");
    assert.match(f.document.querySelector('[role="alert"]').textContent,/couldn't send a sign-in link/);
    assert.ok(f.document.activeElement !== f.document.querySelector("h1"));
  }, {shouldFail:true}));
