"""Check the guest paper Assets UX on one reviewed public deployment."""

import argparse
import json
import re
from shutil import which
from urllib.parse import parse_qsl, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

HOST = "tidelight-fvpkv4s2c-tidelight-latest.vercel.app"
DEPLOYMENT_ID = "dpl_5kmMF5VVh9s3akVJSoP7q3ony1oR"
PREVIEW_COMMIT = "b60137aa75b64d263526d0a17444196c88bb3560"
URL = f"https://{HOST}/futures"
SIGN_IN = "Sign in to view your paper balance"
GITHUB_STATUS = f"https://api.github.com/repos/TidelightOrg/tidelight/commits/{PREVIEW_COMMIT}/status"
VERCEL_STATUS_TARGET = "https://vercel.com/tidelight-latest/tidelight/" + DEPLOYMENT_ID.removeprefix("dpl_")
BALANCE_LABELS = ("Account equity", "Available cash", "Reserved margin", "Cash + reserved margin", "Cash + Reserved Margin")


def allowed_read(method, url):
    try:
        parsed = urlsplit(url)
    except ValueError:
        return False
    if (
        method not in {"GET", "HEAD"}
        or parsed.scheme != "https"
        or parsed.netloc != HOST
        or parsed.fragment
    ):
        return False
    if parsed.path == "/futures":
        query = parse_qsl(parsed.query, keep_blank_values=True)
        return not query or (
            len(query) == 1
            and query[0][0] == "_rsc"
            and re.fullmatch(r"[A-Za-z0-9_-]{1,32}", query[0][1]) is not None
        )
    return (
        not parsed.query
        and re.fullmatch(r"/_next/static/[A-Za-z0-9_./-]{1,512}", parsed.path)
        is not None
        and not any(segment in {"", ".", ".."} for segment in parsed.path.split("/")[3:])
    )


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def approved_status(payload):
    return (
        payload.get("sha") == PREVIEW_COMMIT
        and any(
            entry.get("context") == "Vercel – tidelight"
            and entry.get("state") == "success"
            and entry.get("target_url") == VERCEL_STATUS_TARGET
            for entry in payload.get("statuses", [])
        )
    )


def verify_ready_status():
    request = Request(GITHUB_STATUS, headers={"Accept": "application/vnd.github+json"})
    with build_opener(NoRedirect()).open(request, timeout=8) as response:
        raw = response.read(65537)
        if response.status != 200 or len(raw) > 65536 or not approved_status(json.loads(raw)):
            raise RuntimeError("Exact commit lacks the approved Tidelight Latest Vercel success status")


SAFE_STAGES = frozenset({
    "preview-status", "preview-navigation", "workspace-hydration", "workspace-control",
    "workspace-selection", "collateral-render", "collateral-prompt", "collateral-numeric",
    "collateral-labels", "assets-selection", "assets-prompt", "assets-numeric", "assets-labels",
})


class AcceptanceFailure(AssertionError):
    def __init__(self, stage):
        self.stage = stage if stage in SAFE_STAGES else "unknown"
        super().__init__(self.stage)


def checked(stage, operation):
    try:
        return operation()
    except Exception:
        raise AcceptanceFailure(stage) from None


def assert_no_guest_equity(region, expect, kind):
    checked(f"{kind}-numeric", lambda: expect(region).not_to_contain_text(
        re.compile(r"\b10,?000(?:\.00)?\b"), timeout=500,
    ))
    for label in BALANCE_LABELS:
        checked(f"{kind}-labels", lambda: expect(region.get_by_text(label, exact=True)).to_have_count(0, timeout=500))


def assert_guest_assets(page, expect, hydration_timeout=15000):
    html = page.locator("html")
    checked("workspace-hydration", lambda: expect(html).to_have_attribute(
        "data-experience", "mini", timeout=hydration_timeout,
    ))
    gate = page.get_by_role("button", name="Switch to full view and continue", exact=True)
    checked("workspace-control", lambda: expect(gate).to_have_count(1))
    checked("workspace-control", gate.click)
    checked("workspace-selection", lambda: expect(html).to_have_attribute("data-experience", "pro", timeout=10000))
    full = page.get_by_label("Full workspace view", exact=True).filter(visible=True)
    checked("workspace-selection", lambda: expect(full).to_have_count(1))
    checked("workspace-selection", lambda: expect(full).to_have_attribute("aria-pressed", "true"))
    collateral = page.get_by_role("heading", name="Risk & collateral", exact=True)
    checked("collateral-render", lambda: expect(collateral).to_be_visible(timeout=10000))
    collateral_panel = collateral.locator("xpath=ancestor::section[1]")
    collateral_prompt = collateral_panel.get_by_role("link", name=SIGN_IN, exact=True)
    checked("collateral-prompt", lambda: expect(collateral_prompt).to_be_visible())
    checked("collateral-prompt", lambda: expect(collateral_prompt).to_have_attribute("href", "/login"))
    assert_no_guest_equity(collateral_panel, expect, "collateral")
    account = page.get_by_role("region", name="Account activity", exact=True)
    assets = account.get_by_role("tab", name="Assets", exact=True)
    checked("assets-selection", assets.click)
    checked("assets-selection", lambda: expect(assets).to_have_attribute("aria-selected", "true"))
    prompt = account.get_by_role("link", name=SIGN_IN, exact=True)
    checked("assets-prompt", lambda: expect(prompt).to_be_visible())
    checked("assets-prompt", lambda: expect(prompt).to_have_attribute("href", "/login"))
    assert_no_guest_equity(account, expect, "assets")
    return {"collateral": SIGN_IN, "assets": SIGN_IN, "assetsSelected": True,
            "noCollateralBalance": True, "noAssetsBalance": True}

def launch_browser(playwright):
    chrome = which("google-chrome") or which("chromium")
    if not chrome:
        raise RuntimeError("Chrome or Chromium is not installed")
    return playwright.chromium.launch(executable_path=chrome, headless=True)


def make_context(browser):
    context = browser.new_context(
        viewport={"width": 1366, "height": 900}, locale="en-US",
        service_workers="block", accept_downloads=False,
    )
    context.route_web_socket("**/*", lambda websocket: websocket.close())
    context.set_default_timeout(10000)
    return context


def run_preview(browser, expect):
    checked("preview-status", verify_ready_status)
    diagnostics = {"approvedRedirects": 0, "approvedReadErrors": 0, "approvedHttpErrors": 0,
                   "blockedRequests": 0, "pageErrors": 0}

    def route_read(route):
        request = route.request
        if not allowed_read(request.method, request.url):
            diagnostics["blockedRequests"] += 1
            route.abort()
            return
        try:
            response = route.fetch(max_redirects=0, max_retries=0, timeout=8000)
        except Exception:
            diagnostics["approvedReadErrors"] += 1
            route.abort()
            return
        if 300 <= response.status < 400:
            diagnostics["approvedRedirects"] += 1
            route.abort()
            response.dispose()
            return
        if response.status >= 400:
            diagnostics["approvedHttpErrors"] += 1
        try:
            route.fulfill(response=response)
        finally:
            response.dispose()

    with make_context(browser) as context:
        context.route("**/*", route_read)
        page = context.new_page()

        def count_page_error(_error):
            diagnostics["pageErrors"] += 1

        page.on("pageerror", count_page_error)
        try:
            response = checked("preview-navigation", lambda: page.goto(URL, wait_until="domcontentloaded", timeout=20000))
            if response is None or response.status != 200 or page.url != URL:
                raise AcceptanceFailure("preview-navigation")
            evidence = assert_guest_assets(page, expect)
            if diagnostics["approvedRedirects"] or page.url != URL:
                raise AcceptanceFailure("preview-navigation")
        except Exception as error:
            stage = error.stage if isinstance(error, AcceptanceFailure) else "unknown"
            print(json.dumps({"mode": "live-preview-failure-counts", "stage": stage, **diagnostics}, sort_keys=True), flush=True)
            raise AcceptanceFailure(stage) from None
        return {"mode": "live-preview", "host": HOST, "deployment": DEPLOYMENT_ID,
                "previewCommit": PREVIEW_COMMIT, "githubVercelStatusVerified": True, **evidence}


def run_fixture(browser, expect, corrupt_collateral="", hydrated=True, duplicate_visible=False):
    with make_context(browser) as context:
        context.route("**/*", lambda route: route.abort())
        page = context.new_page()
        duplicate_visibility = "" if duplicate_visible else " hidden"
        page.set_content(f"""
          <button type="button" aria-label="Full workspace view" aria-pressed="false">Full</button>
          <button type="button" aria-label="Full workspace view" aria-pressed="false"{duplicate_visibility}>Full</button>
          <button type="button" onclick="this.hidden=true;document.querySelector('main').hidden=false;document.documentElement.dataset.experience='pro';document.querySelector('[aria-label=&quot;Full workspace view&quot;]').setAttribute('aria-pressed','true')">Switch to full view and continue</button>
          <main hidden><section><h2>Risk &amp; collateral</h2><a href="/login">Sign in to view your paper balance</a>{corrupt_collateral}</section>
          <section aria-label="Account activity"><div role="tablist">
          <button type="button" role="tab" aria-selected="false" onclick="this.setAttribute('aria-selected','true');document.getElementById('notice').hidden=false">Assets</button>
          </div><a id="notice" href="/login" hidden>Sign in to view your paper balance</a></section></main>
        """)
        if hydrated:
            page.evaluate("document.documentElement.dataset.experience = 'mini'")
        evidence = assert_guest_assets(page, expect, hydration_timeout=500)
        return {"mode": "synthetic-fixture", **evidence}


def verify_corrupted_collateral_is_rejected(browser, expect):
    cases = {
        "fake_amount": ("<p>$10,000.00 USDT</p>", "collateral-numeric"),
        "fake_label": ("<p>Available cash</p>", "collateral-labels"),
    }
    for fixture, expected_error in cases.values():
        try:
            run_fixture(browser, expect, fixture)
        except AcceptanceFailure as error:
            if error.stage != expected_error:
                raise
        else:
            raise AssertionError("Corrupted collateral passed the guest acceptance check")
    return sorted(cases)


def verify_ssr_without_hydration_is_rejected(browser, expect):
    try:
        run_fixture(browser, expect, hydrated=False)
    except AcceptanceFailure as error:
        if error.stage != "workspace-hydration":
            raise
    else:
        raise AssertionError("An SSR-only Full view gate passed the browser check")
    return True


def verify_two_visible_controls_are_rejected(browser, expect):
    try:
        run_fixture(browser, expect, duplicate_visible=True)
    except AcceptanceFailure as error:
        if error.stage != "workspace-selection":
            raise
    else:
        raise AssertionError("Two visible Full controls passed the browser check")
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live-preview", action="store_true")
    args = parser.parse_args()
    from playwright.sync_api import expect, sync_playwright

    with sync_playwright() as playwright, launch_browser(playwright) as browser:
        if args.live_preview:
            result = run_preview(browser, expect)
        else:
            result = run_fixture(browser, expect)
            result["corruptedCollateralRejected"] = verify_corrupted_collateral_is_rejected(browser, expect)
            result["unhydratedGateRejected"] = verify_ssr_without_hydration_is_rejected(browser, expect)
            result["twoVisibleFullControlsRejected"] = verify_two_visible_controls_are_rejected(browser, expect)
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
