"""Check the corporate-action evidence UX on one reviewed public deployment."""

import argparse
import json
import re
from shutil import which
from urllib.parse import parse_qsl, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

HOST = "tidelight-l5qwgaduf-tidelight-latest.vercel.app"
DEPLOYMENT_ID = "dpl_DzLfbMdATSgc7EbmFd2BQLuwfTCK"
PREVIEW_COMMIT = "a81b829844e4f76d8fb29be9a50852b0bbe7a105"
PATH = "/markets/corporate-actions"
URL = f"https://{HOST}{PATH}"
FILTERED = URL + "?contract=EWYUSDT"
GITHUB_STATUS = f"https://api.github.com/repos/TidelightOrg/tidelight/commits/{PREVIEW_COMMIT}/status"
VERCEL_STATUS_TARGET = "https://vercel.com/tidelight-latest/tidelight/" + DEPLOYMENT_ID.removeprefix("dpl_")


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
    if parsed.path == PATH:
        if len(parsed.query) > 100:
            return False
        query = parse_qsl(parsed.query, keep_blank_values=True)
        keys = [key for key, _ in query]
        return len(set(keys)) == len(keys) and all(
            key == "contract" and value == "EWYUSDT"
            or key == "_rsc" and re.fullmatch(r"[A-Za-z0-9_-]{1,32}", value)
            for key, value in query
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


def verify_filter(page, expect, navigations, filter_requests, live):
    nav = page.get_by_role("navigation", name="Filter by contract")
    cards = page.get_by_role("article")
    expect(cards).to_have_count(3, timeout=15000)
    expect(nav.get_by_role("link", name="All contracts", exact=True)).to_have_attribute("aria-current", "page")
    if live:
        expect(page.locator("html")).to_have_attribute("data-experience", "mini", timeout=15000)
    nav.get_by_role("link", name="EWYUSDT", exact=True).click()
    expect(page).to_have_url(FILTERED)
    expect(cards).to_have_count(1)
    expect(nav.get_by_role("link", name="EWYUSDT", exact=True)).to_have_attribute("aria-current", "page")
    expect(cards.get_by_text("EWYUSDT · Bitget", exact=True)).to_be_visible()
    expect(cards.locator("dl > div").filter(has=page.get_by_text("Amount in the notice", exact=True))).to_contain_text("USD 16.08 per share")
    expect(cards.get_by_text("Payment not verified", exact=True)).to_be_visible()
    expect(cards.get_by_role("heading", name="Exchange result", exact=True)).to_have_count(0)
    expect(cards.get_by_text("Exchange result verified", exact=True)).to_have_count(0)
    expect(cards.get_by_role("link", name=re.compile("Exchange result record", re.I))).to_have_count(0)
    if len(navigations) != 1:
        raise AssertionError("full-document reload is not proof of app router hydration")
    if live and not filter_requests:
        raise AssertionError("no successful client route request observed")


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


def verify_case(browser, expect, live=False, negative=None):
    navigations, filter_requests, denied_reads = [], [], []
    with make_context(browser) as context:
        def handle(route):
            request = route.request
            if not allowed_read(request.method, request.url):
                route.abort()
                return
            if request.is_navigation_request():
                navigations.append(request.url)
            if not live:
                if request.url == URL:
                    outcome = "" if negative != "false-result" else "<h3>Exchange result</h3>"
                    hydration = "" if negative != "full-reload" else "location.href=link.href;return;"
                    route.fulfill(content_type="text/html; charset=utf-8", body=f"""
                    <nav aria-label="Filter by contract"><a aria-current="page" href="{URL}">All contracts</a>
                    <a href="{FILTERED}" id="link">EWYUSDT</a></nav>
                    <article aria-label="EWY" id="ewy"><p>EWYUSDT · Bitget</p><dl><div><dt>Amount in the notice</dt>
                    <dd>USD 16.08 per share</dd></div></dl><p>Payment not verified</p>{outcome}</article>
                    <article aria-label="META">METAUSDT</article><article aria-label="CYPH">CYPHUSDT</article>
                    <script>let link=document.getElementById("link");link.addEventListener("click",e=>{{
                    e.preventDefault();{hydration}history.pushState(null,"",link.href);
                    document.querySelector('[aria-current]').removeAttribute("aria-current");
                    link.setAttribute("aria-current","page");
                    document.querySelectorAll("article:not(#ewy)").forEach(x=>x.remove());}});</script>""")
                elif request.url == FILTERED:
                    route.fulfill(content_type="text/html; charset=utf-8", body="<h1>Unhydrated fixture</h1>")
                else:
                    route.abort()
                return
            response = None
            try:
                response = route.fetch(max_redirects=0, max_retries=0, timeout=8000)
                if 300 <= response.status < 400:
                    denied_reads.append("redirect")
                    route.abort()
                    return
                if 200 <= response.status < 300 and not request.is_navigation_request():
                    parsed = urlsplit(request.url)
                    if parsed.path == PATH and dict(parse_qsl(parsed.query)).get("contract") == "EWYUSDT":
                        filter_requests.append(True)
                route.fulfill(response=response)
            except Exception:
                denied_reads.append("read-error")
                route.abort()
            finally:
                if response:
                    response.dispose()

        context.route("**/*", handle)
        page = context.new_page()
        response = page.goto(URL, wait_until="domcontentloaded", timeout=20000)
        if response is None or response.status != 200 or page.url != URL:
            raise AssertionError("initial archive not reached")
        verify_filter(page, expect, navigations, filter_requests, live)
        if "redirect" in denied_reads:
            raise AssertionError("approved path attempted a redirect")


def verify_offline_guard():
    good = [URL, FILTERED, FILTERED + "&_rsc=abc1", f"https://{HOST}/_next/static/chunks/test.js"]
    bad = [URL + "?contract=METAUSDT", FILTERED + "&contract=EWYUSDT", FILTERED + "&next=/login",
           URL + "?_rsc=%2Flogin", f"https://{HOST}/login", f"https://{HOST}/_next/static/../api/trade",
           f"https://example.test{PATH}", URL + "#extra", f"https://guest@{HOST}{PATH}"]
    assert all(allowed_read("GET", item) for item in good)
    assert all(not allowed_read("GET", item) for item in bad)
    assert not allowed_read("POST", FILTERED)
    assert allowed_read("HEAD", FILTERED)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live-preview", action="store_true")
    args = parser.parse_args()
    verify_offline_guard()
    from playwright.sync_api import expect, sync_playwright
    with sync_playwright() as playwright, launch_browser(playwright) as browser:
        if args.live_preview:
            verify_ready_status()
            try:
                verify_case(browser, expect, live=True)
            except Exception:
                raise SystemExit("live archive filter acceptance failed") from None
            print(json.dumps({"mode": "live-preview", "commit": PREVIEW_COMMIT, "deployment": DEPLOYMENT_ID,
                              "hydratedFilter": True, "paymentUnverified": True, "separateAnnouncedAmount": True}))
            return
        verify_case(browser, expect)
        for negative in ("false-result", "full-reload"):
            try:
                verify_case(browser, expect, negative=negative)
            except AssertionError:
                pass
            else:
                raise AssertionError("invalid synthetic fixture accepted: " + negative)
        print("offline URL guards and positive/negative browser fixtures passed")


if __name__ == "__main__":
    main()
