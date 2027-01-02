"""Streams real files between real browsers.

Needs: both servers running, `pip install playwright`, Chrome, and FFmpeg.
Usage: python tests/e2e.py [http://localhost:3000]
"""
import asyncio
import os
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
SHOTS = os.getenv("SHOTS")
MEDIA = Path(tempfile.gettempdir()) / "scooch-media"
# brightness and loudness of what the viewer really receives
PROBE = """async () => { const v = document.querySelector('video'); const c = new OffscreenCanvas(64, 36).getContext('2d');
  const grab = () => { c.drawImage(v, 0, 0, 64, 36); return [...c.getImageData(0, 0, 64, 36).data]; };
  const a = v.videoWidth ? grab() : []; const s = v.srcObject, t0 = v.currentTime; let peak = 0;
  if (s?.getAudioTracks().length) { const ctx = new AudioContext(); const an = ctx.createAnalyser();
    ctx.createMediaStreamSource(s).connect(an); const buf = new Float32Array(an.fftSize);
    for (let i = 0; i < 10; i++) { await new Promise(r => setTimeout(r, 100)); an.getFloatTimeDomainData(buf); peak = Math.max(peak, ...buf.map(Math.abs)); } ctx.close(); }
  else await new Promise(r => setTimeout(r, 1000));
  const b = v.videoWidth ? grab() : []; let moved = 0; for (let i = 0; i < a.length; i++) moved += Math.abs(a[i] - b[i]);
  return { w: v.videoWidth, h: v.videoHeight, moved: Math.round(moved / (a.length || 1) * 10) / 10, peak: Math.round(peak * 100) / 100, advanced: v.currentTime - t0, muted: v.muted }; }"""
failures = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name, detail, flush=True)
    if not ok:
        failures.append(name)


def make_media():
    MEDIA.mkdir(exist_ok=True)

    def gen(name, size, seconds, *extra):
        path = MEDIA / name
        if not path.exists():
            subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"testsrc2=s={size}:r=30:d={seconds}", "-f", "lavfi",
                            "-i", f"sine=f=440:d={seconds}", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-ac", "2", *extra, str(path)], check=True)
    gen("film.mp4", "1920x1080", 120)
    gen("second.mkv", "1280x720", 40)
    gen("short.mp4", "1280x720", 5)
    gen("ac3.mkv", "1280x720", 30, "-c:a", "ac3")
    gen("dts.mkv", "1280x720", 30, "-c:a", "dca", "-strict", "-2")
    if not (MEDIA / "song.mp3").exists():
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=f=440:d=60", str(MEDIA / "song.mp3")], check=True)
    (MEDIA / "broken.mp4").write_bytes(b"not a video" * 1000)


async def main():
    make_media()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.getenv("CHROME"))
        errors = []

        async def person(**kw):
            context = await browser.new_context(**{"viewport": {"width": 1280, "height": 760}, **kw})
            page = await context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
            return page

        async def shot(page, name):
            if SHOTS:
                await page.screenshot(path=f"{SHOTS}/{name}.png")

        async def connected(page, timeout=25000):
            await page.get_by_text("connection", exact=False).filter(has_text="●").first.wait_for(timeout=timeout)

        async def choose(page, name):
            await page.set_input_files("input[type=file]", str(MEDIA / name))

        async def join(page, url, name, password=None):
            await page.goto(url)
            await page.get_by_label("Your name").fill(name)
            if password:
                await page.get_by_label("Room password").fill(password)
            await page.get_by_role("button", name="Join room").click()

        host = await person()
        await host.goto(BASE + "/movies")
        await shot(host, "landing")
        await host.get_by_label("Your name").fill("Dana")
        await host.get_by_label("Room name").fill("Friday film night")
        await host.get_by_label("Password").fill("popcorn")
        await host.get_by_role("button", name="Open the room").click()
        await host.wait_for_url("**/r/*")
        url = host.url
        await host.get_by_text("Choose something to watch").wait_for()
        await shot(host, "host-empty")

        a = await person()
        await join(a, url, "Ben", "wrong")
        await a.get_by_text("That password isn't right.").wait_for()
        check("wrong password refused", True)
        await a.get_by_label("Room password").fill("popcorn")
        await a.get_by_role("button", name="Join room").click()
        await a.get_by_text("is choosing something to watch").wait_for(timeout=25000)
        check("viewer connects before a file is chosen", True)

        await choose(host, "film.mp4")
        await host.get_by_label("Volume").fill("0")  # the host's own volume must not affect viewers
        await asyncio.sleep(6)
        r = await a.evaluate(PROBE)
        check("video and sound arrive", r["moved"] > 0.5 and r["peak"] > 0.02 and r["w"] > 0, r)

        phone = await person(**p.devices["Pixel 7"])
        await join(phone, url, "Sam", "popcorn")
        await connected(phone)
        await asyncio.sleep(5)
        r = await phone.evaluate(PROBE)
        check("late joiner on a phone", r["moved"] > 0.5 and r["peak"] > 0.02, r)

        await a.get_by_role("textbox", name="Message").fill("Hello <b>everyone</b>")
        await a.get_by_role("button", name="Send").click()
        await phone.get_by_text("Hello <b>everyone</b>").wait_for(timeout=5000)
        await host.get_by_text("Hello <b>everyone</b>").wait_for(timeout=5000)
        check("chat reaches everyone, unformatted", True)
        await phone.get_by_role("button", name="React", exact=True).click()
        await phone.get_by_role("button", name="React 🔥").click()
        await phone.keyboard.press("Escape")
        await a.locator(".float-up").wait_for(timeout=5000)
        check("reactions", True)
        await shot(host, "host-playing"); await shot(a, "viewer-playing"); await shot(phone, "phone")

        check("viewer has no controls by default", await a.get_by_role("button", name="Pause", exact=True).count() == 0)
        await host.get_by_label("Room settings").click()
        await host.get_by_text("Viewers can play, pause and skip").click()
        await host.keyboard.press("Escape")
        await a.mouse.move(300, 300)
        await a.get_by_role("button", name="Pause", exact=True).click()
        await phone.get_by_text("Paused", exact=True).wait_for(timeout=5000)
        check("viewer can pause for everyone once allowed", await host.evaluate("document.querySelector('video').paused"))
        late = await person()
        await join(late, url, "Late", "popcorn")
        await connected(late)
        await asyncio.sleep(3)
        r = await late.evaluate(PROBE)
        check("joining while paused shows the picture", r["w"] > 0, r)
        await late.get_by_role("button", name="Leave").click()
        await late.get_by_role("alertdialog").get_by_role("button", name="Leave").click()
        await late.get_by_text("You left the room").wait_for()
        await a.mouse.move(310, 310)
        await a.get_by_role("button", name="Play", exact=True).click()
        before = await host.evaluate("document.querySelector('video').currentTime")
        await a.locator("body").click(position={"x": 300, "y": 300})
        await a.keyboard.press("ArrowRight")
        await asyncio.sleep(1.5)
        after = await host.evaluate("document.querySelector('video').currentTime")
        check("viewer can skip", after - before > 9, f"{before:.1f} to {after:.1f}")

        for name in ("second.mkv", "film.mp4"):
            await choose(host, name)
            await asyncio.sleep(5)
            r = await a.evaluate(PROBE)
            check(f"switching to {name}", r["moved"] > 0.5 and r["peak"] > 0.02, r)
        await choose(host, "song.mp3")
        await asyncio.sleep(4)
        r = await a.evaluate(PROBE)
        check("music only", r["peak"] > 0.02 and r["advanced"] > 0.5 and await a.get_by_text("song.mp3").count() > 0, r)
        await shot(a, "viewer-music")
        await choose(host, "short.mp4")
        await a.get_by_text("That's the end.").wait_for(timeout=15000)
        await host.mouse.move(300, 300)
        await host.get_by_role("button", name="Play again").click()
        await asyncio.sleep(2.5)
        r = await a.evaluate(PROBE)
        check("replay after the end", r["moved"] > 0.5, r)
        await choose(host, "ac3.mkv")
        await asyncio.sleep(5)
        r = await a.evaluate(PROBE)
        check("Dolby sound plays", r["peak"] > 0.02, r)
        await choose(host, "dts.mkv")
        await host.get_by_text("sound can't be played here").wait_for(timeout=15000)
        check("unsupported sound is explained", True)
        await shot(host, "host-ac3")
        await choose(host, "broken.mp4")
        await host.get_by_text("Your browser can't play").wait_for(timeout=8000)
        check("unplayable file is explained", True)

        await choose(host, "film.mp4")
        await asyncio.sleep(7)
        await a.reload()
        await connected(a)
        await asyncio.sleep(5)
        r = await a.evaluate(PROBE)
        check("viewer refresh returns to the same seat", r["moved"] > 0.5 and await host.get_by_role("button", name="3 here").count() == 1, r)

        # the host's connection to a viewer dies without a goodbye
        await host.reload()
        await host.get_by_text("to carry on from").wait_for(timeout=10000)
        await choose(host, "film.mp4")
        await host.get_by_role("button", name="Play", exact=True).or_(host.get_by_role("button", name="Pause", exact=True)).first.wait_for()
        await asyncio.sleep(2)  # it starts again by itself, unless the browser wants a click first
        if await host.evaluate("document.querySelector('video').paused"):
            await host.mouse.move(300, 300)
            await host.get_by_role("button", name="Play", exact=True).click()
        t = await host.evaluate("document.querySelector('video').currentTime")
        await connected(a, 40000)
        await asyncio.sleep(6)
        r = await a.evaluate(PROBE)
        check("host refresh: resumes and viewers return", r["moved"] > 0.5 and t > 4, {**r, "resumed_at": round(t, 1)})

        # the server disappears: the film must go on
        for page in (host, a, phone):
            await page.route("**/api/**", lambda route: route.abort())
        await asyncio.sleep(12)
        r = await a.evaluate(PROBE)
        check("film continues while the server is down", r["moved"] > 0.5 and r["peak"] > 0.02, r)
        for page in (host, a, phone):
            await page.unroute("**/api/**")
        await asyncio.sleep(10)

        await host.get_by_role("button", name="3 here").click()
        await shot(host, "host-people")
        row = host.get_by_role("listitem").filter(has_text="Ben")
        await row.get_by_role("button", name="Remove Ben").click()
        await host.get_by_role("alertdialog").get_by_role("button", name="Remove").click()
        await a.get_by_text("You’re no longer in this room").wait_for(timeout=8000)
        check("remove a viewer", True)
        second_tab = await host.context.new_page()
        await second_tab.goto(url)
        await second_tab.get_by_text("in another tab").wait_for(timeout=8000)
        check("second host tab is stopped", True)
        await second_tab.get_by_role("button", name="Join as a guest").click()
        await second_tab.get_by_label("Room password").fill("popcorn")
        await second_tab.get_by_role("button", name="Join room").click()
        await connected(second_tab)
        await second_tab.get_by_role("button", name="Leave").click()
        await second_tab.get_by_role("alertdialog").get_by_role("button", name="Leave").click()
        await second_tab.get_by_text("You left the room").wait_for()
        check("host can also watch as a viewer in a second tab", await host.evaluate("Object.keys(localStorage).some(k => k.startsWith('host:'))"))
        await host.get_by_role("button", name="Close room").click()
        await host.get_by_role("alertdialog").get_by_role("button", name="Close room").click()
        await phone.get_by_text("The host closed the room").wait_for(timeout=8000)
        check("closing the room ends it for everyone", True)
        unexpected = [e for e in errors if "Failed to load resource" not in e]
        check("no script errors", not unexpected, unexpected[:5])
        await browser.close()
    print(f"\n{len(failures)} failed" if failures else "\nAll passed")
    sys.exit(bool(failures))


asyncio.run(main())
