"""Run with Python Playwright against a signed-out local next start build on port 3127."""

from re import compile as pattern
from shutil import which
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

BASE = "http://127.0.0.1:3127"
FILING = "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/nvda-20261025.htm"
RELEASE = "https://nvidianews.nvidia.com/news/nvidia-announces-financial-results-for-third-quarter-fiscal-2027/"
QUESTION = "What changed for NVDA after its latest earnings, and which risks could alter the view?"


def check_layout(page, content, floating):
    assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
    if not floating:
        return
    left = page.get_by_role("navigation", name="Product help and feedback")
    right = page.get_by_role("button", name="Ask Tide for help")
    expect(left).to_be_visible()
    expect(right).to_be_visible()
    box = content.bounding_box()
    page.wait_for_function(
        """edge => document.querySelector('.tide-guide-launcher').getBoundingClientRect().left >= edge""",
        arg=box["x"] + box["width"], timeout=3000,
    )
    feedback = left.bounding_box()
    assert feedback["x"] + feedback["width"] <= box["x"], "Feedback obscures content"
    assert right.bounding_box()["x"] >= box["x"] + box["width"], "Tide obscures content"


def check_handoff(page):
    page.goto(BASE + "/")
    action = page.get_by_role("link", name="Ask a market question", exact=True)
    for path, field in (("/research", "#research-question"), ("/flow", "#flow-question")):
        expect(action).to_have_attribute("href", pattern(r"^" + path + r"\?question="))
        action.click()
        expect(page.locator(field)).to_have_value(QUESTION)
        expect(page.locator(field)).to_be_editable()
        url = urlsplit(page.url)
        assert url.path == path and parse_qs(url.query) == {"question": [QUESTION]}
        if path == "/research":
            full = page.get_by_role("button", name="Full workspace view")
            full.click()
            expect(full).to_have_attribute("aria-pressed", "true")
            page.goto(BASE + "/")


def check_guide_transition(page):
    page.goto(BASE + "/")
    guide = page.get_by_role("button", name="Ask Tide for help")
    guide.click()
    expect(page.get_by_role("dialog", name="Tide, Tidelight product guide")).to_be_visible()
    page.keyboard.press("Escape")
    page.get_by_role("link", name="Getting started", exact=True).first.click()
    expect(page).to_have_url(BASE + "/guide")
    expect(page.get_by_role("link", name="Try an example question").first).to_be_visible()
    expect(guide).to_be_in_viewport(ratio=1)
    page.go_back()
    expect(page).to_have_url(BASE + "/")
    page.set_viewport_size({"width": 1440, "height": 844})
    check_layout(page, page.get_by_role("region", name="What could change the outlook for NVIDIA?"), True)


def check_dragged_guide(page):
    page.set_viewport_size({"width": 1363, "height": 560})
    page.keyboard.press("Control+Home")
    wrapper = page.locator(".tide-guide")
    guide = page.locator(".tide-guide-launcher")
    expect(guide).to_be_visible()
    page.wait_for_function("() => document.querySelector('.tide-guide-launcher').getBoundingClientRect().y < 30")
    origin = guide.bounding_box()
    x, y = origin["x"] + 20, origin["y"] + 20
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x - 220, y + 210, steps=12)
    page.mouse.up()
    dragged = wrapper.bounding_box()
    assert dragged["x"] < x - 150 and dragged["y"] > 180
    guide.click()
    expect(page.get_by_role("dialog", name="Tide, Tidelight product guide")).to_be_visible()
    page.set_viewport_size({"width": 1440, "height": 600})
    page.keyboard.press("Escape")
    expect(guide).to_have_attribute("aria-expanded", "false")
    expect(guide).to_be_in_viewport(ratio=1)
    after = wrapper.bounding_box()
    assert abs(after["x"] - dragged["x"]) <= 1 and abs(after["y"] - dragged["y"]) <= 1, (dragged, after)


def check():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width in (320, 360, 390, 430, 768, 781, 801, 1024, 1363, 1440):
            mobile = width < 600
            page = browser.new_page(
                viewport={"width": width, "height": 844},
                is_mobile=mobile, has_touch=mobile, locale="en-US",
            )
            page.goto(BASE + "/")
            example = page.get_by_role("region", name="What could change the outlook for NVIDIA?")
            expect(example).to_contain_text("$115.8B")
            expect(example).to_contain_text("36%")
            check_layout(page, example, width > 800)
            summary = example.get_by_text("View sources", exact=True)
            filing = example.locator("a", has_text="SEC quarterly filing")
            expect(filing).to_be_hidden()
            assert summary.bounding_box()["height"] >= 44
            if mobile:
                summary.tap()
            else:
                summary.press("Enter")
            expect(filing).to_be_visible()
            expect(filing).to_have_attribute("href", FILING)
            expect(example.get_by_role("link", name="NVIDIA earnings release", exact=True)).to_have_attribute("href", RELEASE)
            check_layout(page, example, width > 800)
            link = page.get_by_role("link", name="Read the NVIDIA report", exact=True)
            if mobile:
                link.tap()
            else:
                link.press("Enter")
            expect(page).to_have_url(BASE + "/replay/nvidia-fy27-q3")
            title = page.get_by_role("heading", name="NVIDIA Q3 FY2027: what could change the outlook?", exact=True)
            expect(title).to_be_in_viewport()
            expect(page.get_by_role("heading", name="What could change the outlook", exact=True)).to_be_attached()
            expect(page.get_by_role("link", name="SEC filing: quarterly summary", exact=True)).to_have_attribute("href", FILING)
            check_layout(page, page.get_by_role("article"), width > 780)
            if width == 801:
                check_guide_transition(page)
            if width in (390, 1363):
                check_handoff(page)
            if width == 1363:
                check_dragged_guide(page)
            page.close()
            print(f"{width}px passed", flush=True)
        browser.close()


if __name__ == "__main__":
    check()
