"""Run with Python Playwright against a signed-out local next start build on port 3127."""

from shutil import which
from playwright.sync_api import expect, sync_playwright


def check():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width in (320, 360, 390, 430, 1440):
            mobile = width < 600
            page = browser.new_page(
                viewport={"width": width, "height": 844},
                is_mobile=mobile, has_touch=mobile, locale="en-US",
            )
            page.goto("http://127.0.0.1:3127/", wait_until="domcontentloaded")
            link = page.get_by_role("link", name="Read the NVIDIA report", exact=True)
            if mobile:
                link.tap()
            else:
                link.press("Enter")
            expect(page).to_have_url("http://127.0.0.1:3127/replay/nvidia-fy27-q3")
            title = page.get_by_role("heading", name="NVIDIA Q3 FY2027: what could change the outlook?", exact=True)
            expect(title).to_be_in_viewport()
            expect(page.get_by_role("heading", name="What could change the outlook", exact=True)).to_be_attached()
            expect(page.get_by_role("link", name="SEC filing: quarterly summary", exact=True)).to_have_attribute("href", "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm")
            assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
            page.close()
        browser.close()


if __name__ == "__main__":
    check()
