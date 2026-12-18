"""Check the guest paper Assets UX on one reviewed public deployment."""

import argparse
import json
import re
from shutil import which
from urllib.parse import parse_qsl, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

HOST = "tidelight-rlmyev8ad-tidelight-latest.vercel.app"
DEPLOYMENT_ID = "dpl_9j2N4LvwCGSTZWfo3ReiMNhNJVK2"
PREVIEW_COMMIT = "aed0d631b323da7513d51cd4694f9212ea4db9c0"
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


def assert_no_guest_equity(region, expect, label):
    expect(region, f"{label}: guest starting capital was rendered").not_to_contain_text(
        re.compile(r"\b10,?000(?:\.00)?\b"), timeout=500,
    )
    for balance_label in BALANCE_LABELS:
        expect(
            region.get_by_text(balance_label, exact=True),
            f"{label}: guest balance label was rendered: {balance_label}",
        ).to_have_count(0, timeout=500)


def assert_guest_assets(page, expect):
    gate = page.get_by_role("button", name="Switch to full view and continue", exact=True)
    gate.click()
    collateral = page.get_by_role("heading", name="Risk & collateral", exact=True)
    expect(collateral).to_be_visible()
    collateral_panel = collateral.locator("xpath=ancestor::section[1]")
    collateral_prompt = collateral_panel.get_by_role("link", name=SIGN_IN, exact=True)
    expect(collateral_prompt).to_be_visible()
    expect(collateral_prompt).to_have_attribute("href", "/login")
    assert_no_guest_equity(collateral_panel, expect, "Risk & collateral")
    account = page.get_by_role("region", name="Account activity", exact=True)
    assets = account.get_by_role("tab", name="Assets", exact=True)
    assets.click()
    expect(assets).to_have_attribute("aria-selected", "true")
    prompt = account.get_by_role("link", name=SIGN_IN, exact=True)
    expect(prompt).to_be_visible()
    expect(prompt).to_have_attribute("href", "/login")
    assert_no_guest_equity(account, expect, "Account activity")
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
    verify_ready_status()
    rejected_approved_reads = []

    def route_read(route):
        request = route.request
        if not allowed_read(request.method, request.url):
            route.abort()
            return
        response = route.fetch(max_redirects=0, max_retries=0, timeout=8000)
        if 300 <= response.status < 400:
            rejected_approved_reads.append(urlsplit(request.url).path)
            route.abort()
            response.dispose()
            return
        try:
            route.fulfill(response=response)
        finally:
            response.dispose()

    with make_context(browser) as context:
        context.route("**/*", route_read)
        page = context.new_page()
        response = page.goto(URL, wait_until="domcontentloaded", timeout=20000)
        if response is None or response.status != 200 or page.url != URL:
            raise RuntimeError("Approved preview did not return a direct 200")
        evidence = assert_guest_assets(page, expect)
        if rejected_approved_reads or page.url != URL:
            raise RuntimeError("Unexpected approved-read redirect during acceptance")
        return {"mode": "live-preview", "host": HOST, "deployment": DEPLOYMENT_ID,
                "previewCommit": PREVIEW_COMMIT, "githubVercelStatusVerified": True, **evidence}


def run_fixture(browser, expect, corrupt_collateral=""):
    with make_context(browser) as context:
        context.route("**/*", lambda route: route.abort())
        page = context.new_page()
        page.set_content(f"""
          <button type="button" onclick="this.hidden=true;document.querySelector('main').hidden=false">Switch to full view and continue</button>
          <main hidden><section><h2>Risk &amp; collateral</h2><a href="/login">Sign in to view your paper balance</a>{corrupt_collateral}</section>
          <section aria-label="Account activity"><div role="tablist">
          <button type="button" role="tab" aria-selected="false" onclick="this.setAttribute('aria-selected','true');document.getElementById('notice').hidden=false">Assets</button>
          </div><a id="notice" href="/login" hidden>Sign in to view your paper balance</a></section></main>
        """)
        return {"mode": "synthetic-fixture", **assert_guest_assets(page, expect)}


def verify_corrupted_collateral_is_rejected(browser, expect):
    cases = {
        "fake_amount": ("<p>$10,000.00 USDT</p>", "guest starting capital was rendered"),
        "fake_label": ("<p>Available cash</p>", "guest balance label was rendered: Available cash"),
    }
    for fixture, expected_error in cases.values():
        try:
            run_fixture(browser, expect, fixture)
        except AssertionError as error:
            if "Risk & collateral:" not in str(error) or expected_error not in str(error):
                raise
        else:
            raise AssertionError("Corrupted collateral passed the guest acceptance check")
    return sorted(cases)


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
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
