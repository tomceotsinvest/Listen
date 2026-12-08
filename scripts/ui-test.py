"""Drives the real UI in Chromium against the mock server and screenshots each step.
Usage: python3 scripts/ui-test.py STUDY_ID_WITH_RESULTS OUTDIR"""
import sys, os, re
from playwright.sync_api import sync_playwright

BASE = "http://localhost:3000"
RES_ID = sys.argv[1]
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)
errors = []

def shot(page, name, full=True):
    page.screenshot(path=f"{OUT}/{name}.png", full_page=full)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1)
    page = ctx.new_page()
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type in ("error",) else None)
    page.on("requestfailed", lambda r: errors.append(f"requestfailed: {r.url}"))

    # 1 list
    page.goto(BASE + "/"); page.wait_for_selector(".study-row"); shot(page, "01-list")

    # 2 new study -> audience
    page.get_by_role("button", name="New study").click()
    page.wait_for_selector("textarea")
    page.locator("textarea").first.fill("UK adults who watch Netflix and have thought about cancelling a streaming subscription")
    # step 1: saved GWI audience picker
    page.get_by_role("button", name="Search").click()
    page.wait_for_selector(".aud-opt")
    page.locator(".aud-opt", has_text="Streaming cancellers").click()
    page.locator(".banner.ok", has_text="Streaming cancellers").wait_for()
    shot(page, "02-step1")
    page.get_by_role("button", name="Define audience").click()
    # step 2: objective and topics (no GWI evidence on this page)
    page.wait_for_selector("text=Research objective", timeout=20000)
    page.get_by_label("Research objective").fill("Understand what makes UK viewers keep or cancel a streaming subscription, and how they feel about ads.")
    page.get_by_label("Add your own topic").fill("Ad tiers")
    page.get_by_role("button", name="Add", exact=True).click()
    page.wait_for_selector(".topic-row")
    assert page.locator("text=GWI suggests focusing on").count() == 0
    shot(page, "02-step2")
    page.get_by_role("button", name="Next: add context").click()
    # Context page: suggestions, written read, tiles
    page.wait_for_selector("text=GWI suggests focusing on", timeout=20000)
    page.locator(".chip-btn").first.click()
    page.wait_for_selector("text=The audience in short", timeout=20000)
    page.wait_for_selector(".tile", timeout=20000)
    shot(page, "02-audience")
    n_before = page.locator(".tile:not(.add)").count()
    page.locator(".tile-tick input").first.uncheck(force=True)
    page.wait_for_selector("text=selected for the guide")
    page.get_by_placeholder("For example: price sensitivity").fill("price sensitivity")
    page.get_by_role("button", name="Add GWI data", exact=True).click()
    page.wait_for_function("n => document.querySelectorAll('.tile:not(.add)').length > n", arg=n_before, timeout=20000)
    shot(page, "02b-audience-more")
    page.get_by_role("button", name="Build discussion guide").click()
    page.wait_for_selector("text=Opening message", timeout=30000)
    shot(page, "03-guide")

    # edit a question => dirty save bar
    q = page.locator(".q-card textarea[aria-label='Question Q1']")
    q.fill("Think about the last time you sat down to watch something. What did you pick, and what made you pick it?")
    page.wait_for_selector(".sticky-save", state="visible")
    shot(page, "03b-guide-dirty", full=False)
    page.get_by_role("button", name="Save changes").click()
    page.wait_for_selector("text=Opening message")

    # 4 signoff
    page.get_by_role("button", name="Continue to sign-off").click()
    page.wait_for_selector("text=Sign off")
    for cb in page.locator(".card .check input[type=checkbox]").all(): cb.check()
    page.get_by_placeholder("Your full name").fill("Tom")
    shot(page, "04-signoff")
    page.get_by_role("button", name=re.compile("Approve guide version")).click()
    page.wait_for_selector("text=Signed off by Tom")

    # 5 deliver
    page.get_by_role("button", name="Continue to delivery").click()
    page.wait_for_selector("text=Study on Prolific")
    page.get_by_role("button", name="Create draft on Prolific").click()
    page.wait_for_selector("text=Draft created on Prolific")
    shot(page, "05-deliver-draft")
    # publish blocked without confirm
    page.get_by_role("button", name="Publish study").click()
    page.wait_for_selector("text=Confirm that you understand")
    page.locator("label.check input[type=checkbox]").last.check()
    page.get_by_role("button", name="Publish study").click()
    page.wait_for_selector("text=Live on Prolific")
    shot(page, "05b-deliver-live")

    # preview interview on the new study
    sid = re.search(r"/s/([a-z0-9]+)/", page.url).group(1)
    ip = ctx.new_page()
    ip.on("pageerror", lambda e: errors.append(f"pageerror(i): {e}"))
    ip.on("console", lambda m: errors.append(f"console.{m.type}(i): {m.text}") if m.type == "error" else None)
    ip.goto(f"{BASE}/i?study={sid}&preview=1"); ip.wait_for_selector("text=Before you start")
    ip.screenshot(path=f"{OUT}/06-consent.png", full_page=True)
    # must tick consent
    ip.get_by_role("button", name="Start the conversation").click()
    ip.wait_for_selector("text=Please tick the box")
    ip.locator("label.check input").check()
    ip.get_by_role("button", name="Start the conversation").click()
    ip.wait_for_selector(".msg.a", timeout=10000)
    ip.get_by_placeholder("Type your answer").fill("Yes, I watched something last night")
    ip.keyboard.press("Enter")
    ip.wait_for_selector(".msg.a >> nth=1", timeout=10000)
    for ans in ["Mostly on my phone in the evenings, I scroll for ages. The price keeps going up though and it is expensive.", "Because my friend told me it was good and I love crime dramas"]:
        n = ip.locator(".msg.a").count()
        ip.get_by_placeholder("Type your answer").fill(ans)
        ip.keyboard.press("Enter")
        ip.wait_for_function("n => document.querySelectorAll('.msg.a').length > n", arg=n, timeout=10000)
    ip.screenshot(path=f"{OUT}/07-chat.png", full_page=False)
    # mobile view of chat
    m = b.new_context(viewport={"width": 390, "height": 800}, device_scale_factor=1).new_page()
    m.goto(f"{BASE}/i?study={sid}&preview=1"); m.wait_for_selector("text=Before you start")
    m.screenshot(path=f"{OUT}/07b-consent-mobile.png", full_page=True)

    # results for the simulated study
    page.goto(f"{BASE}/#/s/{RES_ID}/results"); page.wait_for_selector("text=Question by question", timeout=15000)
    shot(page, "08-results")
    page.locator("tr.click").first.click()
    page.wait_for_selector(".drawer")
    page.screenshot(path=f"{OUT}/09-transcript.png", full_page=False)

    # preview must NOT appear in results of its own study
    page.goto(f"{BASE}/#/s/{sid}/results"); page.wait_for_selector("text=No completed interviews yet")
    print("preview excluded from results: ok")
    b.close()

print("ERRORS:", errors if errors else "none")
