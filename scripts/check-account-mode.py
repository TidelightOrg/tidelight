"""Exercise sign-up controls locally; no authentication form is submitted."""

from os import getenv
from shutil import which

from playwright.sync_api import expect, sync_playwright


def check():
    base = f"http://127.0.0.1:{getenv('PORT', '3147')}/login"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=which("chromium"))
        for width, height in [(320, 568), (360, 740), (390, 844), (430, 932), (768, 1024), (1363, 936)]:
            mobile = width <= 430
            page = browser.new_page(
                viewport={"width": width, "height": height},
                is_mobile=mobile, has_touch=mobile, locale="en-US",
            )
            submissions = []
            page.on("request", lambda request: submissions.append(request.method) if request.method == "POST" else None)
            page.goto(base, wait_until="domcontentloaded")
            email = page.get_by_label("Email address", exact=True)
            password = page.locator("#password")
            hint = page.get_by_text("At least 8 characters", exact=True)
            expect(email).not_to_be_focused()
            email.fill("draft@example.invalid")
            switch = page.get_by_role("button", name="Create an account", exact=True)
            if mobile:
                switch.tap()
            else:
                switch.press("Enter")
            expect(page.get_by_role("heading", name="Create your account")).to_be_visible()
            expect(email).to_be_focused()
            expect(email).to_have_value("draft@example.invalid")
            expect(password).to_have_attribute("autocomplete", "new-password")
            expect(password).to_have_attribute("minlength", "8")
            expect(password).to_have_accessible_description("At least 8 characters")
            expect(hint).to_be_in_viewport()
            email.press("Tab")
            expect(password).to_be_focused()
            password.fill("draft")
            expect(hint).to_be_visible()
            expect(page.get_by_role("button", name="Create account", exact=True)).to_be_in_viewport()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            page.get_by_role("button", name="Sign in", exact=True).click()
            expect(email).to_be_focused()
            expect(email).to_have_value("draft@example.invalid")
            expect(password).to_have_value("")
            expect(password).to_have_attribute("autocomplete", "current-password")
            expect(hint).to_have_count(0)
            expect(password).not_to_have_attribute("aria-describedby", "password-length")
            assert not submissions
            print(width, height, "OK", flush=True)
            page.close()
        browser.close()


if __name__ == "__main__":
    check()
