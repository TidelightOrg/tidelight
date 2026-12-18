import argparse, json, re, shutil
from datetime import datetime
from email.utils import parsedate_to_datetime
from urllib.parse import parse_qsl, urlsplit

HOST = "tidelight-5sgkel0i5-tidelight-latest.vercel.app"
HEAD = "7857a9e354461ecc6893d71b6aa677250c3bb35d"
DEPLOYMENT = "dpl_73Z1zGmynY3xoSQMB2d6va12kdeu"
DOC = f"https://{HOST}/futures?symbol=NVDAUSDT"
API = "/api/market/instrument-context/NVDAUSDT"
EXPECTED = [
 ("Nasdaq Trading Schedule", "https://www.nasdaq.com/market-activity/stock-market-holiday-schedule"),
 ("Nasdaq U.S. Holiday & Trading Hours", "https://www.nasdaq.com/holiday-trading-hours"),
 ("Nasdaq 2027 Trading Calendar", "https://www.nasdaq.com/docs/2027-trading-calendar"),
 ("Nasdaq 23/5 Launch Alert", "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-77"),
 ("Nasdaq Christmas 2026 Equity Hours Alert", "https://www.nasdaqtrader.com/TraderNews.aspx?id=ETA2026-79"),
 ("Nasdaq Equity 1 Trading Hours Rule", "https://listingcenter.nasdaq.com/rulebook/nasdaq/rules/nasdaq-equity-1"),
]
DISCLAIMER = "The underlying cash-equity session does not define Bitget perpetual availability, replay eligibility, or order eligibility."

def allow(method, url):
    try:
        p = urlsplit(url)
        q = parse_qsl(p.query, keep_blank_values=True, strict_parsing=True, max_num_fields=2)
    except ValueError:
        return False
    if method not in {"GET", "HEAD"} or p.scheme != "https" or p.netloc != HOST or p.fragment:
        return False
    if p.path == "/futures":
        return ("symbol", "NVDAUSDT") in q and (len(q) == 1 or len(q) == 2 and any(
            k == "_rsc" and re.fullmatch(r"[A-Za-z0-9_-]{1,32}", v) for k, v in q))
    if p.path == API:
        return not p.query
    return (not p.query and bool(re.fullmatch(r"/_next/static/[A-Za-z0-9_./-]{1,512}", p.path))
            and all(x not in ("", ".", "..") for x in p.path.split("/")[3:]))

def evidence(raw, headers):
    if len(raw) > 65536 or headers.get("content-type", "").split(";")[0] != "application/json":
        raise AssertionError("evidence format")
    d = json.loads(raw)
    s = d["underlyingSession"]
    age = (parsedate_to_datetime(headers["date"]) - datetime.fromisoformat(d["evaluatedAt"].replace("Z", "+00:00"))).total_seconds()
    assert -5 <= age <= 300 and s["evaluatedAt"] == d["evaluatedAt"], "evidence clock"
    assert d["instrument"]["symbol"] == "NVDAUSDT" and s["venueId"] == "XNAS", "evidence identity"
    assert s["provenance"]["calendar"]["sourceUrls"] == [url for _, url in EXPECTED], "evidence sources"

def assess(page, expect, width):
    region = page.get_by_role("region", name="Issuer and venue context", exact=True).filter(visible=True)
    expect(region).to_have_count(1, timeout=4000)
    expect(region.get_by_text(DISCLAIMER, exact=False)).to_be_visible(timeout=2000)
    region.get_by_role("link", name=re.compile("^ISO 10383 venue mapping")).focus(timeout=2000)
    for name, url in EXPECTED:
        link = region.get_by_role("link", name=name + ", opens in a new tab", exact=True)
        expect(link).to_have_attribute("href", url, timeout=2000)
        expect(link).to_have_attribute("target", "_blank", timeout=2000)
        page.keyboard.press("Tab")
        expect(link).to_be_focused(timeout=2000)
        assert link.evaluate("""el => {const s=getComputedStyle(el),r=el.getBoundingClientRect();
          return el.matches(':focus-visible') && s.outlineStyle==='solid' && parseFloat(s.outlineWidth)>=2 &&
          parseFloat(s.outlineOffset)>=3 && !['transparent','rgba(0, 0, 0, 0)'].includes(s.outlineColor) &&
          s.overflowWrap==='anywhere' && r.left>=-1 && r.right<=innerWidth+1;}"""), "focus style"
    if width == 390:
        assert region.evaluate("(el)=>el.scrollWidth<=el.clientWidth+1"), "mobile overflow"

def run(browser, expect, width, live, fault=None):
    errors, samples = [], []
    stage = "navigation"
    def route(r):
        request = r.request
        if not live or not allow(request.method, request.url):
            return r.abort()
        try:
            response = r.fetch(max_redirects=0, max_retries=0, timeout=8000)
            try:
                if 300 <= response.status < 400 or "set-cookie" in response.headers: raise AssertionError("redirect or cookie")
                if urlsplit(request.url).path == API:
                    assert response.status == 200
                    evidence(response.body(), response.headers)
                    samples.append(True)
                r.fulfill(response=response)
            finally: response.dispose()
        except Exception:
            errors.append(True)
            r.abort()
    try:
        with browser.new_context(viewport={"width":width,"height":900}, locale="en-US",service_workers="block",accept_downloads=False) as c:
            c.route("**/*", route)
            c.route_web_socket("**/*", lambda ws: ws.close())
            p = c.new_page()
            if live:
                response=p.goto(DOC, wait_until="domcontentloaded", timeout=18000)
                assert response.status == 200 and p.url == DOC
                stage = "hydration"
                expect(p.locator("html")).to_have_attribute("data-experience","mini",timeout=12000)
                gate=p.get_by_role("button",name="Switch to full view and continue",exact=True).filter(visible=True)
                expect(gate).to_have_count(1)
                gate.click()
                expect(p.locator("html")).to_have_attribute("data-experience","pro",timeout=9000)
                expect(p.get_by_label("Full workspace view",exact=True).filter(visible=True)).to_have_attribute("aria-pressed","true")
            else:
                links = "".join(f'<p><a aria-label="{n}, opens in a new tab" target="_blank" href="{u if fault!="wrong-url" else "/wrong"}">{n}</a></p>' for n,u in EXPECTED)
                focus = "" if fault=="no-focus" else "a:focus-visible{outline:2px solid green;outline-offset:3px}"
                p.set_content(f'<style>a{{overflow-wrap:anywhere;outline:none}}{focus}</style><section aria-label="Issuer and venue context"><p>{DISCLAIMER}</p><a href="/iso">ISO 10383 venue mapping</a>{links}</section>')
            stage = "accessibility"
            assess(p,expect,width)
            stage = "live-evidence"
            if live: assert samples and not errors and p.url == DOC
    except Exception:
        raise RuntimeError(stage) from None

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--live",action="store_true")
    parser.add_argument("--approved-exact-pin",action="store_true")
    a=parser.parse_args()
    if a.live and not a.approved_exact_pin: parser.error("Verify exact Vercel pin first")
    from playwright.sync_api import expect,sync_playwright
    chrome=shutil.which("chromium") or shutil.which("google-chrome")
    if not chrome: raise SystemExit("No authorized local Chromium")
    with sync_playwright() as pw, pw.chromium.launch(executable_path=chrome, args=["--disable-background-networking", "--disable-sync"]) as b:
        for w in (390,1366): run(b,expect,w,a.live)
        if not a.live:
            for fault in ("wrong-url","no-focus"):
                try: run(b,expect,390,False,fault)
                except RuntimeError as e:
                    if str(e)!="accessibility": raise
                else: raise AssertionError("Negative fixture passed")
    print(json.dumps({"mode":"live" if a.live else "offline-fixture","head":HEAD if a.live else None,"widths":[390,1366]}))
