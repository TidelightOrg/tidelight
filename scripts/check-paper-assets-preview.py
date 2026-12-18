"""Check the guest paper Assets UX on one reviewed public deployment."""

import argparse
import json
import re
from shutil import which
from urllib.parse import parse_qsl, urlsplit

HOST = "tidelight-8spf51kf5-tidelight-latest.vercel.app"
DEPLOYMENT_ID = "dpl_981gQ7JiLvsFU1wU2TxiQtXL4CjK"
PREVIEW_COMMIT = "c3392f02428572d410eac2f52c0777a8b46b81f7"
URL = f"https://{HOST}/futures"
SIGN_IN = "Sign in to view your paper balance"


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


def assert_guest_assets(page, expect):
    gate = page.get_by_role("button", name="Switch to full view and continue", exact=True)
    gate.click()
    collateral = page.get_by_role("heading", name="Risk & collateral", exact=True)
    expect(collateral).to_be_visible()
    expect(collateral.locator("xpath=ancestor::section[1]").get_by_role("link", name=SIGN_IN, exact=True)).to_be_visible()
    account = page.get_by_role("region", name="Account activity", exact=True)
    assets = account.get_by_role("tab", name="Assets", exact=True)
    assets.click()
    expect(assets).to_have_attribute("aria-selected", "true")
    prompt = account.get_by_role("link", name=SIGN_IN, exact=True)
    expect(prompt).to_be_visible()
    expect(prompt).to_have_attribute("href", "/login")
    expect(account.get_by_text("Available cash", exact=True)).to_have_count(0)
    expect(account.get_by_text("Account equity", exact=True)).to_have_count(0)
    expect(account).not_to_contain_text(re.compile(r"\b10,?000(?:\.00)?\b"))
    return {"collateral": SIGN_IN, "assets": SIGN_IN, "assetsSelected": True}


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
                "previewCommit": PREVIEW_COMMIT, **evidence}


def run_fixture(browser, expect):
    with make_context(browser) as context:
        context.route("**/*", lambda route: route.abort())
        page = context.new_page()
        page.set_content("""
          <button type="button" onclick="this.hidden=true;document.querySelector('main').hidden=false">Switch to full view and continue</button>
          <main hidden><section><h2>Risk &amp; collateral</h2><a href="/login">Sign in to view your paper balance</a></section>
          <section aria-label="Account activity"><div role="tablist">
          <button type="button" role="tab" aria-selected="false" onclick="this.setAttribute('aria-selected','true');document.getElementById('notice').hidden=false">Assets</button>
          </div><a id="notice" href="/login" hidden>Sign in to view your paper balance</a></section></main>
        """)
        return {"mode": "synthetic-fixture", **assert_guest_assets(page, expect)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live-preview", action="store_true")
    args = parser.parse_args()
    from playwright.sync_api import expect, sync_playwright

    with sync_playwright() as playwright, launch_browser(playwright) as browser:
        result = run_preview(browser, expect) if args.live_preview else run_fixture(browser, expect)
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()
