"""Check a local signed-out Next production build with Python Playwright."""

from os import getenv
from shutil import which

from playwright.sync_api import expect, sync_playwright


def check_menu(page, width):
    dialog = page.locator(".tic-mobile-menu-panel")
    dock = page.locator(".tic-mobile-system-dock")
    toggle = page.locator(".tic-mobile-menu-toggle")
    close = dialog.locator(".tic-mobile-menu-close")
    if width > 1200:
        expect(toggle).to_be_hidden()
        expect(page.locator(".tic-platform-nav-links")).to_be_visible()
        return

    toggle.click()
    expect(close).to_be_focused()
    expect(dock).to_be_hidden()
    assert dialog.evaluate("e => e.scrollWidth === e.clientWidth")
    expect(dialog.locator(".tic-mobile-menu-items section")).to_have_count(2)
    expect(dialog.locator(".tic-mobile-menu-items section > a")).to_have_count(6)
    expect(dialog.locator('.tic-mobile-menu-items a[aria-current="page"]')).to_have_count(1)
    assert dialog.locator(".tic-mobile-menu-items").evaluate(
        """list => { const links = [...list.querySelectorAll("a")];
        return links[links.length - 1].getBoundingClientRect().bottom -
          links[0].getBoundingClientRect().top < 385; }"""
    ), "Developer links must not stretch across the drawer"
    first = dialog.locator(".tic-mobile-menu-items section > a").first
    title = dialog.locator(".tic-mobile-ecosystem")
    assert title.bounding_box()["y"] + title.bounding_box()["height"] <= first.bounding_box()["y"]

    trigger = dialog.locator(".tic-ecosystem-trigger")
    trigger.click()
    switcher = dialog.locator(".tic-ecosystem-panel")
    expect(switcher).to_be_visible()
    assert dialog.evaluate("e => e.scrollWidth === e.clientWidth")
    assert switcher.bounding_box()["y"] + switcher.bounding_box()["height"] <= first.bounding_box()["y"]
    destinations = switcher.locator(".tic-ecosystem-destinations a")
    expect(destinations).to_have_count(6)
    destinations.last.focus()
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    expect(switcher).to_be_hidden()
    expect(dialog).to_be_visible()

    for control in dialog.locator(".tic-mobile-menu-items section > a, .tic-mobile-menu-preferences button, .tic-mobile-menu-cta").all():
        control.scroll_into_view_if_needed()
        assert control.evaluate("""el => {
          const rect = el.getBoundingClientRect();
          return rect.height >= 44 && rect.left >= 0 && rect.right <= innerWidth &&
            el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        }"""), control.inner_text()
    footer = dialog.locator(".tic-mobile-menu-footer")
    assert footer.evaluate("""el => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight;
    }"""), "Utility controls and console should stay within the viewport"
    page.keyboard.press("Escape")
    expect(toggle).to_be_focused()
    if width <= 760:
        expect(dock).to_be_visible()

    toggle.click()
    expect(close).to_be_focused()
    expect(switcher).to_be_hidden()
    page.set_viewport_size({"width": 1363, "height": 860})
    expect(dialog).to_be_hidden()
    expect(page.locator(".tic-platform-nav-links")).to_be_visible()
    expect(page.locator("body")).not_to_have_css("overflow", "hidden")


def check():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (390, 844), (430, 932), (768, 1024), (920, 550), (1180, 800), (1363, 936)]:
            for path in ("/developers", "/developers/packages"):
                page = browser.new_page(
                    viewport={"width": width, "height": height},
                    is_mobile=width <= 430, has_touch=width <= 430, locale="en-US",
                )
                page.goto(f"http://127.0.0.1:{getenv('PORT', '3139')}{path}", wait_until="domcontentloaded")
                expect(page.locator("main h1").first).to_be_visible()
                check_menu(page, width)
                print(width, height, path, "OK", flush=True)
                page.close()
        browser.close()


if __name__ == "__main__":
    check()
