"""Cameras and microphones, with simulated devices, while a film is playing.

Needs the same setup as tests/e2e.py.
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
FILM = os.getenv("FILM") or str(Path(tempfile.gettempdir()) / "scooch-media" / "light.mp4")
# names of everyone whose camera picture is really moving on this page
MOVING = """async () => { const v = [...document.querySelectorAll('figure video')], t = v.map(x => x.currentTime);
  await new Promise(r => setTimeout(r, 1200));
  return v.filter((x, i) => x.videoWidth > 2 && x.currentTime > t[i]).map(x => x.getAttribute('aria-label').replace("'s camera", '')).sort(); }"""
LOUD = """async () => { let peak = 0; const ctx = new AudioContext(); const all = [...document.querySelectorAll('audio')].filter(a => a.srcObject);
  const ans = all.map(a => { const n = ctx.createAnalyser(); ctx.createMediaStreamSource(a.srcObject).connect(n); return n; }); const b = new Float32Array(2048);
  const heard = all.map(() => 0);
  for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); ans.forEach((n, k) => { n.getFloatTimeDomainData(b); heard[k] = Math.max(heard[k], ...b.map(Math.abs)); }); }
  ctx.close(); return heard.filter(x => x > 0.005).length; }"""
FPS = """async () => { const v = document.querySelector('main video'); const n = () => v.getVideoPlaybackQuality().totalVideoFrames;
  const a = n(); await new Promise(r => setTimeout(r, 5000)); return (n() - a) / 5; }"""
failures = []

if not Path(FILM).exists():  # small on purpose: several browsers share this one computer
    Path(FILM).parent.mkdir(exist_ok=True)
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=480x270:r=24:d=300", "-f", "lavfi", "-i", "sine=f=300:d=300",
                    "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-ac", "2", FILM], check=True)


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name, detail, flush=True)
    if not ok:
        failures.append(name)


async def until(page, names, seconds=25):
    for _ in range(seconds):
        seen = await page.evaluate(MOVING)
        if seen == sorted(names):
            return seen
    return seen


async def main():
    async with async_playwright() as p:
        exe = os.getenv("CHROME")
        fake = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]
        browser = await p.chromium.launch(executable_path=exe, args=fake)
        errors = []

        async def person(b=browser, **kw):
            page = await (await b.new_context(**{"viewport": {"width": 1280, "height": 760}, **kw})).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load" not in m.text else None)
            return page

        async def join(page, url, name):
            await page.goto(url)
            await page.get_by_label("Your name").fill(name)
            await page.get_by_role("button", name="Join room").click()
            await page.get_by_text("connection").filter(has_text="●").wait_for(timeout=25000)

        async def turn(page, what, on=True):
            await page.locator("footer").get_by_role("button", name=f"Turn {'on' if on else 'off'} {what}").click()

        async def shot(page, name):
            if SHOTS:
                await page.screenshot(path=f"{SHOTS}/{name}.png")

        host = await person()
        await host.goto(BASE + "/movies")
        await host.set_input_files("input[type=file]", FILM)
        await host.get_by_label("Your name").fill("Dana")
        await host.get_by_role("button", name="Open the room").click()
        await host.wait_for_url("**/r/*")
        url = host.url
        ben, sam = await person(), await person(**p.devices["Pixel 7"])
        await join(ben, url, "Ben")
        await join(sam, url, "Sam")
        check("nothing is on by default", not await ben.evaluate(MOVING) and await ben.locator("figure").count() == 0)

        before = [await x.evaluate(FPS) for x in (ben, sam)]
        await turn(ben, "camera")
        check("one camera reaches the host and the other viewer",
              await until(host, ["Ben"]) == ["Ben"] and await until(sam, ["Ben"]) == ["Ben"] and await until(ben, ["Ben"]) == ["Ben"])
        await turn(host, "camera")
        await turn(sam, "camera")
        everyone = ["Ben", "Dana", "Sam"]
        seen = [await until(x, everyone) for x in (host, ben, sam)]
        check("everyone sees everyone", all(s == everyone for s in seen), seen)
        for page in (host, ben, sam):
            await turn(page, "microphone")
        await asyncio.sleep(4)
        heard = [await x.evaluate(LOUD) for x in (host, ben, sam)]
        check("everyone hears everyone else, but not themselves", heard == [2, 2, 2], heard)
        fps = [await x.evaluate(FPS) for x in (ben, sam)]
        check("the film stays smooth with three cameras on", min(fps) > 0.8 * min(before), {"before": before, "with cameras": fps})
        await shot(host, "faces-host"); await shot(ben, "faces-viewer"); await shot(sam, "faces-phone")

        await ben.mouse.move(400, 400)
        await ben.get_by_role("button", name="Full screen").click()
        await asyncio.sleep(1)
        check("cameras float over the film in full screen", await until(ben, everyone) == everyone)
        await ben.mouse.move(420, 420)
        await shot(ben, "faces-full")
        await ben.keyboard.press("Escape")
        await ben.evaluate("document.fullscreenElement && document.exitFullscreen()")
        await asyncio.sleep(0.5)
        await ben.get_by_role("button", name="Close chat").click()
        await asyncio.sleep(0.5)
        check("cameras float when the chat is hidden", await until(ben, everyone) == everyone)
        await ben.get_by_role("button", name="Chat", exact=True).click()

        await turn(ben, "camera", on=False)
        check("turning a camera off removes the picture but keeps the voice",
              await until(host, ["Dana", "Sam"]) == ["Dana", "Sam"] and await host.evaluate(LOUD) == 2)
        await turn(ben, "camera")
        check("and it comes back", await until(host, everyone) == everyone)

        await sam.reload()
        await sam.get_by_text("connection").filter(has_text="●").wait_for(timeout=25000)
        check("after a refresh your camera stays off until you choose",
              await until(host, ["Ben", "Dana"]) == ["Ben", "Dana"] and await until(sam, ["Ben", "Dana"]) == ["Ben", "Dana"])
        await turn(sam, "camera")
        await until(ben, everyone)

        for page in (host, ben, sam):  # the host's tab vanishes, and the server with it
            await page.route("**/api/**", lambda route: route.abort())
        await host.goto("about:blank")
        await asyncio.sleep(12)
        seen = await ben.evaluate(MOVING)
        check("friends still see each other while the host is gone", "Sam" in seen and "Ben" in seen, seen)
        for page in (host, ben, sam):
            await page.unroute("**/api/**")
        await host.goto(url)
        await host.set_input_files("input[type=file]", FILM)
        check("cameras return with the host", await until(host, ["Ben", "Sam"], 50) == ["Ben", "Sam"])
        await turn(host, "camera")
        check("and the host's too", await until(ben, everyone) == everyone)

        late = await person()
        await join(late, url, "Late")
        check("someone who joins late sees everyone without a camera of their own", await until(late, everyone) == everyone)

        strict = await p.chromium.launch(executable_path=exe, args=["--use-fake-device-for-media-stream", "--deny-permission-prompts"])
        shy = await person(strict)
        await shy.goto(url)
        await late.get_by_role("button", name="Leave").click()
        await late.get_by_role("alertdialog").get_by_role("button", name="Leave").click()
        await asyncio.sleep(1)
        await shy.get_by_label("Your name").fill("Shy")
        await shy.get_by_role("button", name="Join room").click()
        await shy.get_by_text("connection").filter(has_text="●").wait_for(timeout=25000)
        await turn(shy, "camera")
        await shy.get_by_text("Your browser is blocking the camera").wait_for(timeout=8000)
        check("a blocked camera is explained", await until(shy, everyone) == everyone)
        await shot(shy, "faces-blocked")

        await host.get_by_role("button", name="here, show people").click()
        await host.get_by_role("button", name="Remove Ben").click()
        await host.get_by_role("alertdialog").get_by_role("button", name="Remove").click()
        check("removing someone removes their camera", await until(sam, ["Dana", "Sam"]) == ["Dana", "Sam"])
        check("no script errors", not errors, errors[:5])
        await browser.close(); await strict.close()
    print(f"\n{len(failures)} failed" if failures else "\nAll passed")
    sys.exit(bool(failures))


asyncio.run(main())
