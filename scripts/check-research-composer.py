"""Verify the local Pro Research Room composer in signed-out Chromium without submitting a question."""

from shutil import which
from urllib.parse import urlencode

from playwright.sync_api import expect, sync_playwright

BASE = "http://127.0.0.1:3131"
QUESTION = "What changed for NVDA after its latest earnings, and which risks could alter the view?"


def dimensions(field):
    return field.evaluate("""el => ({
        height: el.clientHeight, content: el.scrollHeight,
        width: el.clientWidth, text: el.scrollWidth,
        size: parseFloat(getComputedStyle(el).fontSize)
    })""")


def check():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (360, 740), (390, 844), (430, 932), (768, 1024), (1363, 936)]:
            page = browser.new_page(viewport={"width": width, "height": height},
                                    is_mobile=width < 600, has_touch=width < 600, locale="en-US")
            page.goto(BASE + "/research")
            full = page.get_by_role("button", name="Full workspace view")
            full.click()
            expect(full).to_have_attribute("aria-pressed", "true")
            page.goto(BASE + "/flow?" + urlencode({"question": QUESTION}))
            field = page.locator("#flow-question")
            expect(field).to_have_value(QUESTION)
            expect(field).to_be_editable()
            expect(field).to_be_in_viewport(ratio=1)
            expect(page.locator(".flow-room .flow-form-row > button")).to_be_in_viewport(ratio=1)
            prefilled = dimensions(field)
            assert prefilled["content"] <= prefilled["height"] + 1, (width, prefilled)
            assert prefilled["size"] >= 16
            field.fill("")
            empty = dimensions(field)
            assert empty["height"] <= 64, (width, empty)
            field.fill("What changed for NVIDIA?")
            assert dimensions(field)["height"] <= empty["height"] + 1
            field.fill("A" * 500)
            long = dimensions(field)
            assert long["height"] <= height * .4 + 1 and long["content"] > long["height"], (width, long)
            assert long["text"] <= long["width"] + 1
            expect(field).to_have_value("A" * 500)
            field.fill("")
            assert dimensions(field)["height"] == empty["height"]
            assert page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1")
            page.close()
            print(f"{width}px: {empty['height']} empty, {prefilled['height']} prefilled, {long['height']} capped")
        browser.close()


if __name__ == "__main__":
    check()
