"""Front page, login, admin and YouTube, with Google and YouTube played by stand-ins.

Needs the website on port 3000 and  python tests/fake_login.py  in place of the usual API.
"""
import asyncio
import json
import os
import sys

from playwright.async_api import async_playwright

BASE = "http://localhost:3000"
SHOTS = os.getenv("SHOTS")
failures = []
GOOGLE = """window.google = { accounts: { oauth2: { hasGrantedAllScopes: () => window.granted !== false, revoke: (t) => { window.revoked = t; },
  initTokenClient: (o) => ({ requestAccessToken: () => { window.asked = o; setTimeout(() => o.callback({ access_token: 'yt-key', expires_in: 3600 }), 50); } }) } } };"""
# Behaves like YouTube's player: takes time to load, keeps its own clock, and counts jumps.
PLAYER = """window.YT = { Player: class { constructor(frame, { events }) { Object.assign(this, { events, at: 0, since: null, seeks: 0 }); window.yt = this; window.ytFrame = { src: frame.src, policy: frame.referrerPolicy };
  setTimeout(() => { events.onReady(); this.loaded(); }, 500); }
  loaded() { this.at = 0; this.since = null; setTimeout(() => this.playVideo(), 400 + Math.random() * 1500); }
  state(d) { this.events.onStateChange({ data: d }); } getCurrentTime() { return this.at + (this.since ? (performance.now() - this.since) / 1000 : 0); } getDuration() { return 200; }
  playVideo() { if (!this.since) { this.since = performance.now(); this.state(1); } } pauseVideo() { this.at = this.getCurrentTime(); this.since = null; this.state(2); }
  seekTo(t) { this.seeks++; this.at = t; if (this.since) this.since = performance.now(); } loadVideoById() { this.loaded(); } setVolume(v) { this.volume = v; } mute() {} unMute() {} destroy() {} } };
window.onYouTubeIframeAPIReady();"""


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name, detail, flush=True)
    if not ok:
        failures.append(name)


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.getenv("CHROME"), args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        errors = []

        async def person(**kw):
            context = await browser.new_context(**{"viewport": {"width": 1360, "height": 800}, **kw})
            await context.route("**/iframe_api", lambda r: r.fulfill(content_type="text/javascript", body=PLAYER))
            await context.route("https://www.youtube-nocookie.com/**", lambda r: r.fulfill(content_type="text/html", body="<body style='background:#222'>"))

            async def info(route):
                video = route.request.url.rsplit("/", 1)[1]
                if video == "blockedAAAA":
                    return await route.fulfill(status=409, content_type="application/json", body=json.dumps({"detail": "This video's owner doesn't allow it on other websites."}))
                await route.fulfill(content_type="application/json", body=json.dumps({"title": "Porch Light", "artist": "Nora Vale - Topic"}))
            await context.route("**/youtube/*", info)
            await context.route("https://accounts.google.com/gsi/client", lambda r: r.fulfill(content_type="text/javascript", body=GOOGLE))

            async def library(route):
                url, cors = route.request.url, {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*"}
                if route.request.method == "OPTIONS":
                    return await route.fulfill(status=204, headers=cors)
                assert route.request.headers["authorization"] == "Bearer yt-key"
                song = lambda t, **k: {"title": t, "thumbnails": {}, "channelTitle": "Nora Vale - Topic", **k}
                if "/playlists?" in url:
                    data = {"items": [{"id": "PL1", "snippet": {"title": "Late drives"}, "contentDetails": {"itemCount": 3}}]}
                elif "/playlistItems?" in url:
                    data = {"items": [{"snippet": song("Rain &amp; Rust", videoOwnerChannelTitle="Nora Vale - Topic", resourceId={"videoId": "dQw4w9WgXcQ"})}, {"snippet": song("Private video", resourceId={"videoId": "xxxxxxxxxxx"})}]}
                elif "/search?" in url:
                    return await route.fulfill(status=403, headers=cors, content_type="application/json", body=json.dumps({"error": {"errors": [{"reason": "quotaExceeded"}]}}))
                else:
                    data = {"items": []}
                await route.fulfill(headers=cors, content_type="application/json", body=json.dumps(data))
            await context.route("https://www.googleapis.com/**", library)
            page = await context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("dialog", lambda d: d.accept())
            return page

        async def sign_in(page, who):
            await page.get_by_role("link", name="Continue with Google").click()
            await page.get_by_role("link", name=who).click()

        async def shot(page, name):
            if SHOTS:
                await page.screenshot(path=f"{SHOTS}/{name}.png")

        maya, ben = await person(), await person()
        await maya.goto(BASE)
        await asyncio.sleep(2)
        await shot(maya, "front")
        check("strangers meet the front page, with whose it is", await maya.get_by_text("© 2027 Dhrumil Rupakar").count() == 1 and await maya.get_by_role("link", name="Choose a film").count() == 0)
        play = maya.get_by_role("button", name="Play", exact=True)
        look = "[...document.querySelectorAll('figure canvas')].map((c) => { const s = document.createElement('canvas'); s.width = 16; s.height = 9; const x = s.getContext('2d'); x.drawImage(c, 0, 0, 16, 9); return [...x.getImageData(0, 0, 16, 9).data]; })"
        before = await maya.evaluate(look)
        await play.click(); await asyncio.sleep(4); await maya.get_by_role("button", name="Pause", exact=True).click()
        after = await maya.evaluate(look)
        apart = max(abs(a - b) for other in after[1:] for a, b in zip(after[0], other))
        check("one play button moves all three screens", before[0] != after[0] and apart < 24, f"largest difference {apart} of 255")
        small = await person(**p.devices["Pixel 7"])
        await small.goto(BASE); await asyncio.sleep(2); await shot(small, "front-phone")
        await small.goto(f"{BASE}/music"); await small.get_by_text("Sign in to come in").wait_for(); await shot(small, "signin-phone")
        await maya.get_by_role("link", name="Play music").click()
        await maya.get_by_role("link", name="Maya").click()
        await maya.wait_for_url("**/music")
        await maya.get_by_role("button", name="Open the garage").wait_for()
        await asyncio.sleep(1)
        check("signing in returns you to the door you chose", await maya.get_by_label("Your name").input_value() == "Maya")
        await asyncio.sleep(2); await shot(maya, "music")
        await maya.get_by_role("button", name="Open the garage").click()
        await maya.wait_for_url("**/r/*")
        url = maya.url

        await ben.goto(url)
        await ben.get_by_text("Sign in to come in").wait_for()
        await sign_in(ben, "Spam")
        await ben.get_by_text("uses an email address from somewhere else").wait_for()
        check("a throwaway address is refused, with the reason", ben.url == url)
        await sign_in(ben, "Ben")
        await ben.get_by_role("button", name="Join room").click()
        check("an invite link survives signing in", ben.url == url)
        await ben.get_by_role("button", name="Add songs from this device").and_(ben.locator(":enabled")).wait_for(timeout=25000)

        box = ben.get_by_label("YouTube link")
        for link, answer in (("https://open.spotify.com/track/1", "Spotify and Apple Music links can't play here"), ("hello", "isn't a YouTube link"), ("https://youtu.be/blockedAAAA", "doesn't allow it on other websites")):
            await box.fill(link); await ben.get_by_role("button", name="Add", exact=True).click(); await ben.get_by_text(answer).wait_for(timeout=5000)
        check("links that can't work say why", True)
        await box.fill("https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc")
        await ben.get_by_role("button", name="Add", exact=True).click()
        await maya.locator("section h2", has_text="Porch Light").wait_for()
        await asyncio.sleep(14)
        times = await asyncio.gather(*(x.evaluate("[yt.getCurrentTime(), yt.seeks, performance.timeOrigin + performance.now()]") for x in (maya, ben)))
        gap = (times[0][0] - times[1][0]) - (times[0][2] - times[1][2]) / 1000
        check("YouTube plays together", abs(gap) < .9 and times[1][1] <= 2, f"{gap:.3f} s apart after {times[1][1]} jumps, {[[round(x, 2) for x in t] for t in times]}")
        await ben.evaluate("yt.at -= 6")  # an advert, say
        await asyncio.sleep(8)
        at = await asyncio.gather(*(x.evaluate("yt.getCurrentTime()") for x in (maya, ben)))
        check("someone who falls behind catches up", abs(at[0] - at[1]) < .9, f"{at[0] - at[1]:.2f} s apart")
        frame = await maya.evaluate("ytFrame")
        size = await maya.locator("iframe[title='YouTube player']").bounding_box()
        check("the player is visible, large enough and says which site it's on", size["width"] >= 356 and size["height"] >= 200 and frame["policy"] == "strict-origin-when-cross-origin", size)
        sent = []
        ben.on("request", lambda r: sent.append(r.post_data or "") if "/api/" in r.url else None)
        await ben.get_by_role("button", name="Browse your YouTube").click()
        await asyncio.sleep(.5)
        await ben.evaluate("window.granted = false")
        await ben.get_by_role("button", name="Connect YouTube").click()
        await ben.get_by_text("Leave the YouTube box ticked").wait_for()
        await ben.evaluate("window.granted = true")
        await ben.get_by_role("button", name="Connect YouTube").click()
        await ben.get_by_role("button", name="Late drives").click()
        await ben.get_by_text("Rain & Rust").wait_for()
        check("your own playlists can be browsed, without the private ones", await ben.get_by_text("Private video").count() == 0)
        check("only looking is asked for", await ben.evaluate("asked.scope") == "https://www.googleapis.com/auth/youtube.readonly")
        await shot(ben, "youtube-library")
        await ben.get_by_role("button", name="Add Rain & Rust").click()
        await maya.locator("ol li", has_text="Porch Light").wait_for()
        check("a song from a playlist joins the shared queue", True)
        await ben.get_by_label("Search YouTube").fill("rain")
        await ben.get_by_role("button", name="Search", exact=True).click()
        await ben.get_by_text("Searches have run out for today").wait_for()
        check("running out of searches is explained", True)
        check("the key never reaches our server", not any("yt-key" in x for x in sent), f"{len(sent)} requests")
        await ben.get_by_role("button", name="Disconnect").click()
        check("disconnecting hands the key back", await ben.evaluate("revoked") == "yt-key")
        await ben.get_by_role("button", name="Back to the queue").click()
        tap = maya.get_by_role("button", name="Tap the beat")
        handle = await tap.element_handle()
        for _ in range(8):
            await handle.dispatch_event("pointerdown"); await asyncio.sleep(.5)
        label = await handle.inner_text()
        check("tapping sets the beat", 105 <= int(label.split()[0]) <= 122, label)
        await shot(maya, "youtube")

        # the same person on a second device
        phone = await person(**p.devices["Pixel 7"])
        await phone.goto(BASE)
        await phone.get_by_role("link", name="Continue with Google").first.click()
        await phone.get_by_role("link", name="Ben").click()
        await phone.get_by_role("heading", name="OpenGarage").wait_for()
        check("signing in on the front page leads to the two apps", phone.url.rstrip("/") == BASE and await phone.get_by_text("Who are you watching with?").count() == 0)
        await phone.goto(f"{BASE}/movies"); await phone.get_by_role("button", name="Your account").wait_for()
        laptop = await ben.context.new_page()
        await laptop.goto(f"{BASE}/account")
        await laptop.get_by_text("Chrome on Android").wait_for()
        await shot(laptop, "account")
        await laptop.get_by_role("button", name="Sign out Chrome on Android").click()
        await laptop.get_by_text("Chrome on Android", exact=True).wait_for(state="detached")
        await phone.evaluate("Date.now = ((real) => () => real() + 120000)(Date.now); document.dispatchEvent(new Event('visibilitychange'))")
        await phone.get_by_text("Sign in to come in").wait_for()
        check("signing out a device from another one works, and that device notices", await ben.get_by_role("button", name="Tap the beat").count() == 1 or "/r/" in ben.url)

        other = await ben.context.new_page()
        await other.goto(f"{BASE}/admin")
        await other.get_by_text("There’s nothing here").wait_for()
        answer = await other.request.get(f"{BASE}/admin", max_redirects=0)
        check("and the server itself says it doesn't exist", answer.status == 404 and (await other.request.get(f"{BASE}/no-such-page")).status == 404)
        check("people who aren't admins don't get an admin page", True)
        admin = await maya.context.new_page()
        admin.on("dialog", lambda d: d.accept())
        await admin.goto(f"{BASE}/admin")
        await admin.get_by_text("In rooms right now").wait_for()
        figure = lambda label: admin.locator("dl > div", has=admin.get_by_text(label, exact=True)).locator("dd").first
        await admin.wait_for_function("document.querySelector('dl dd')?.textContent === '2'")
        check("the overview counts who is here and who got connected", await figure("Guests who connect").inner_text() == "100%", await figure("Guests who connect").inner_text())
        await shot(admin, "admin-overview")
        cards = lambda: admin.locator("[data-card]").evaluate_all("(all) => all.map((c) => c.dataset.card)")
        before = await cards()
        await admin.get_by_role("button", name="Customize").click()
        await admin.get_by_role("button", name="Later: What stands out").click()
        await admin.get_by_role("button", name="Remove: When people are here").click()
        await admin.get_by_role("button", name="Turned away").click()
        await admin.get_by_role("button", name="Done").click()
        await asyncio.sleep(1.5); await admin.reload(); await admin.get_by_text("In rooms right now").wait_for()
        after = await cards()
        check("the layout can be changed and is remembered", after[:2] == before[1::-1] and "clock" not in after and after[-1] == "refused", after)
        async with admin.expect_download() as saving: await admin.get_by_role("button", name="Download CSV").click()
        check("the numbers can be downloaded", (await saving.value).suggested_filename.endswith(".csv"))

        await admin.get_by_role("tab", name="Rooms").click()
        await admin.get_by_role("button", name="Manage ").click()
        await admin.get_by_role("dialog").get_by_text("ben@gmail.com").wait_for()
        await admin.get_by_role("button", name="Send a message").click()
        await admin.get_by_label("Message", exact=True).fill("Mind the neighbours"); await admin.get_by_role("button", name="Send message").click()
        await asyncio.gather(*(x.get_by_text("Mind the neighbours").wait_for(timeout=30000) for x in (maya, ben)))
        check("a message from an admin reaches everyone in the room", True)
        await asyncio.sleep(3); await shot(ben, "admin-message")
        check("and stays long enough to read", await ben.get_by_text("Mind the neighbours").is_visible())
        await admin.get_by_role("button", name="Lock", exact=True).click(); await admin.get_by_role("button", name="Unlock").wait_for()
        await shot(admin, "admin-room"); await admin.keyboard.press("Escape")

        await admin.get_by_role("tab", name="Controls").click()
        await admin.get_by_text("Cameras and microphones").click()
        await admin.get_by_text("Songs from YouTube").click()
        await admin.get_by_text("People can open new movie rooms").click()
        await admin.get_by_label("Notice for everyone").fill("Movies are back at nine")
        await admin.get_by_label("New accounts").select_option("closed")
        await admin.get_by_role("button", name="Save changes").click()
        await admin.get_by_text("Saved", exact=True).wait_for()
        await shot(admin, "admin-controls")
        await asyncio.gather(*(x.get_by_role("button", name="Turn on camera").first.wait_for(state="detached", timeout=30000) for x in (maya, ben)))
        check("cameras and YouTube can be switched off in open rooms", await ben.get_by_label("YouTube link").count() == 0)
        await other.goto(f"{BASE}/movies")
        await other.get_by_text("Scooch is taking a break").wait_for()
        check("an app can be switched off, with a notice", await other.get_by_text("Movies are back at nine").count() == 1)
        cy = await person()
        await cy.goto(BASE); await cy.get_by_role("link", name="Continue with Google").first.click(); await cy.get_by_role("link", name="Cy").click()
        await cy.get_by_text("New accounts aren’t open to everyone").wait_for()
        check("sign-up can be closed, and says so", True)

        await admin.get_by_role("tab", name="People").click()
        await admin.get_by_label("Find someone").fill("ben@")
        await admin.locator("li", has_text="maya@gmail.com").first.wait_for(state="detached")
        await admin.get_by_role("button", name="Manage Ben").click()
        await admin.get_by_role("button", name="Sign out everywhere").click()
        await admin.get_by_role("alertdialog").get_by_role("button", name="Sign out").click()
        await admin.get_by_text("No device").wait_for()
        await admin.get_by_role("alertdialog").wait_for(state="detached")
        await laptop.reload(); await laptop.get_by_text("Sign in to come in").wait_for()
        check("an admin can sign someone out", True)
        await admin.get_by_label("Block for").select_option("24")
        await admin.get_by_label("Reason").fill("Testing")
        await admin.get_by_role("button", name="Block", exact=True).click()
        await admin.get_by_role("alertdialog").get_by_role("button", name="Block").click()
        await admin.get_by_text("Reason: Testing").wait_for()
        await shot(admin, "admin-person")
        began = asyncio.get_event_loop().time()
        await ben.get_by_text("You’re no longer in this room").wait_for(timeout=30000)
        took = asyncio.get_event_loop().time() - began
        check("blocking someone removes them from the room they're in", took < 8, f"after {took:.1f} s")
        await admin.keyboard.press("Escape")
        await admin.get_by_role("tab", name="Rooms").click()
        await admin.get_by_role("button", name="Close all").click()
        await admin.get_by_role("alertdialog").get_by_role("button", name="Close every room").click()
        await maya.locator("h1", has_text="closed").wait_for(timeout=15000)
        check("an admin can close every room", True)
        await admin.get_by_role("tab", name="System").click()
        await admin.get_by_text("ben@gmail.com").first.wait_for()
        await shot(admin, "admin-system")
        check("everything an admin did is in the log", all([await admin.get_by_text(t).count() for t in ("every room", "for 24 hours: Testing", "signups: closed", "Mind the neighbours")]))
        check("no script errors", not errors, errors[:5])
        await browser.close()
    print(f"\n{len(failures)} failed" if failures else "\nAll passed")
    sys.exit(bool(failures))


asyncio.run(main())
