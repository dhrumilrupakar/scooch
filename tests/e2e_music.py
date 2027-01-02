"""OpenGarage with real browsers: what each person hears is recorded and compared.

Needs the same setup as tests/e2e.py, plus numpy.
"""
import asyncio
import io
import json
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path

import numpy as np
from PIL import Image
from playwright.async_api import async_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000"
SHOTS = os.getenv("SHOTS")
DIR = Path(tempfile.gettempdir()) / "scooch-music"
failures = []

# Listens in on everything sent to the speakers, noting the time each piece will be heard.
RECORDER = """(() => { const connect = AudioNode.prototype.connect; window.heard = [];
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !this.tapped) { this.tapped = true; const ctx = this.context, tap = ctx.createScriptProcessor(4096, 2, 1); window.ctx = ctx;
      tap.onaudioprocess = (e) => { if (!window.recording) return; const s = ctx.getOutputTimestamp();
        const wall = performance.timeOrigin + s.performanceTime + (e.playbackTime - s.contextTime) * 1000;
        window.heard.push({ wall, rate: ctx.sampleRate, data: Array.from(e.inputBuffer.getChannelData(0).filter((_, i) => i % 4 === 0)) }); };
      connect.call(this, tap); connect.call(tap, to); }
    return connect.call(this, to, ...rest); }; })()"""
MOVING = """async () => { const v = [...document.querySelectorAll('figure video')], t = v.map(x => x.currentTime); await new Promise(r => setTimeout(r, 1200));
  return v.filter((x, i) => x.videoWidth > 2 && x.currentTime > t[i]).map(x => x.getAttribute('aria-label').replace("'s camera", '')).sort(); }"""
COLOR = """() => { const v = document.querySelector('figure video[aria-label="Ben\\'s camera"]'), c = Object.assign(document.createElement('canvas'), { width: 64, height: 48 }); const x = c.getContext('2d'); x.drawImage(v, 0, 0, 64, 48);
  const d = x.getImageData(0, 0, 64, 48).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += Math.max(d[i], d[i+1], d[i+2]) - Math.min(d[i], d[i+1], d[i+2]); return s / (d.length / 4); }"""


def make_songs():
    DIR.mkdir(exist_ok=True)
    rate, rng = 44100, np.random.default_rng(3)
    for name, bpm, seconds, drop in (("one", 128, 240, 20), ("two", 96, 14, 5), ("three", 150, 40, 12)):
        if (DIR / f"{name}.mp3").exists():
            continue
        t = np.arange(seconds * rate) / rate
        phase = (t % (60 / bpm))
        x = .5 * np.sin(2 * np.pi * (55 + 60 * np.exp(-phase * 30)) * phase) * np.exp(-phase * 12) * np.where(t > drop, 1, .15)
        # slowly wandering noise makes every moment of the song unique, so recordings can be lined up
        x += .15 * np.convolve(rng.normal(size=len(t)), np.ones(40) / 6, "same")
        with wave.open(str(DIR / "x.wav"), "wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes((np.clip(x, -1, 1) * 30000).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(DIR / "x.wav"), "-metadata", f"title=Song {name}", "-metadata", "artist=The Testers", str(DIR / f"{name}.mp3")], check=True)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x2266dd:s=1600x900", "-frames:v", "1", str(DIR / "wall.png")], check=True)
    (DIR / "notes.txt").write_text("not a song")


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name, detail, flush=True)
    if not ok:
        failures.append(name)


async def record(pages, seconds=4):
    for p in pages:
        await p.evaluate("window.heard = []; window.recording = true")
    await asyncio.sleep(seconds)
    out = []
    for p in pages:
        pieces = json.loads(await p.evaluate("(window.recording = false, JSON.stringify(window.heard))"))
        rate = pieces[0]["rate"] / 4 if pieces else 1
        out.append((pieces[0]["wall"] if pieces else 0, rate, np.concatenate([x["data"] for x in pieces]) if pieces else np.zeros(1)))
    return out


def apart(a, b):
    """Milliseconds by which b hears the song later than a."""
    (ta, ra, xa), (tb, rb, xb) = a, b
    if min(np.abs(xa).max(), np.abs(xb).max()) < .01:
        return None
    grid = np.arange(max(ta, tb) + 200, min(ta + len(xa) / ra * 1000, tb + len(xb) / rb * 1000) - 200, .1)  # every 0.1 ms
    sa, sb = (np.interp(grid, t + np.arange(len(x)) / r * 1000, x) for t, r, x in ((ta, ra, xa), (tb, rb, xb)))
    sa, sb = sa - sa.mean(), sb - sb.mean()
    n = 2 ** int(np.ceil(np.log2(len(grid) * 2)))
    c = np.fft.irfft(np.conj(np.fft.rfft(sa, n)) * np.fft.rfft(sb, n), n)
    k = int(np.argmax(np.abs(c)))
    return round((k if k < n / 2 else k - n) * .1, 1)


async def main():
    make_songs()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.getenv("CHROME"), args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        errors = []

        async def person(**kw):
            context = await browser.new_context(**{"viewport": {"width": 1000, "height": 640}, **kw})
            await context.add_init_script(RECORDER)
            page = await context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load" not in m.text else None)
            return page

        async def join(page, url, name):
            await page.goto(url)
            await page.get_by_label("Your name").fill(name)
            await page.get_by_role("button", name="Join room").click()
            opener = page.locator("footer").get_by_role("button", name="Up next")
            await opener.wait_for()
            await asyncio.sleep(.5)
            if await opener.get_attribute("aria-pressed") == "false":  # closed at first on phones
                await opener.click()
            await page.get_by_role("button", name="Add songs from this device").and_(page.locator(":enabled")).wait_for(timeout=25000)

        title = lambda page, text: page.locator("section h2", has_text=text).wait_for(timeout=30000)
        files = lambda *names: [str(DIR / n) for n in names]
        picker = lambda page: page.get_by_label("Choose songs")

        async def shot(page, name):
            if SHOTS:
                await page.screenshot(path=f"{SHOTS}/{name}.png")

        host = await person()
        await host.goto(f"{BASE}/music")
        await picker(host).set_input_files(files("one.mp3"))
        await host.get_by_label("Your name").fill("Dana")
        await host.get_by_role("button", name="Open the garage").click()
        await host.wait_for_url("**/r/*")
        url = host.url
        await title(host, "Song one")
        check("a song brought along starts by itself, with its own title", True)
        ben = await person()
        await join(ben, url, "Ben")
        await title(ben, "Song one")
        await ben.get_by_text("The Testers, from Dana").wait_for(timeout=30000)
        await asyncio.sleep(6)
        gap = apart(*await record([host, ben]))
        check("a latecomer drops into the same moment", gap is not None and abs(gap) < 40, f"{gap} ms apart")

        await picker(ben).set_input_files(files("two.mp3", "three.mp3", "notes.txt"))
        await ben.get_by_text("isn't a song this room can play").wait_for()
        await host.get_by_role("button", name="Vote for Song three, 0 votes").wait_for(timeout=20000)
        await host.get_by_text("On its way").first.wait_for(state="detached", timeout=20000)
        check("anyone can add songs, and other files are turned away politely", True)
        order = lambda page: page.locator("ol li p.font-medium").all_inner_texts()
        await ben.get_by_role("button", name="Vote for Song three, 0 votes").click()
        for page in (host, ben):  # Ben hears back from the host a moment later
            await page.get_by_role("button", name="Vote for Song three, 1 vote").wait_for()
        check("votes move a song up for everyone", await order(host) == ["Song three", "Song two"] == await order(ben), await order(host))
        check("guests don't get the player by default", await ben.get_by_role("button", name="Skip").count() == 0 and await ben.get_by_role("button", name="Room look").count() == 0)

        await host.get_by_role("button", name="Pause").click()
        await asyncio.sleep(1.5)
        quiet = await record([host, ben], 1.5)
        check("pause is silent for everyone", all(np.abs(x[2]).max() < .003 for x in quiet), [float(np.abs(x[2]).max().round(4)) for x in quiet])
        await host.get_by_role("button", name="Play", exact=True).click()
        await host.get_by_label("Position in the song").evaluate("e => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(e, 40); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }")
        await asyncio.sleep(4)
        gap = apart(*await record([host, ben]))
        check("after a jump they are together again", gap is not None and abs(gap) < 40, f"{gap} ms apart")

        phone = await person(**p.devices["Pixel 7"])
        await join(phone, url, "Sam")
        await asyncio.sleep(3)
        await shot(phone, "jam-phone")

        await host.get_by_role("button", name="Room look").click()
        for name in ("Night drive", "Lights", "Arcade", "Effects", "Lasers", "Mirror ball"):
            if name in ("Lights", "Effects"):
                await host.get_by_role("tab", name=name).click()
                continue
            await host.get_by_role("button", name=name).click()
        await asyncio.sleep(2.5)
        await shot(host, "jam-look")
        look = lambda page: page.evaluate("() => JSON.stringify([...document.querySelectorAll('#room canvas[aria-hidden]')].length)")
        check("the room is drawn", await look(ben) == "1")
        walls = [np.asarray(Image.open(io.BytesIO(await ben.screenshot())).convert("RGB"), float)[100:300, 100:500]]
        await host.get_by_role("tab", name="Place").click()
        await host.get_by_label("Choose a background picture").set_input_files(files("wall.png"))
        await asyncio.sleep(4)
        await shot(ben, "jam-picture")
        walls.append(np.asarray(Image.open(io.BytesIO(await ben.screenshot())).convert("RGB"), float)[100:300, 100:500])
        change = float(np.abs(walls[1] - walls[0]).mean())
        check("a picture reaches everyone's wall", change > 15, f"picture changed by {change:.0f} of 255")
        await host.get_by_role("button", name="The garage").click()
        await host.keyboard.press("Escape")

        await ben.locator("footer").get_by_role("button", name="Turn on camera").click()
        for _ in range(20):
            seen = await host.evaluate(MOVING)
            if seen == ["Ben"]:
                break
        check("cameras work here too", seen == ["Ben"], seen)
        before = await host.evaluate(COLOR)
        await ben.get_by_label("Camera look").click()
        await ben.get_by_role("button", name="Black and white").click()
        await asyncio.sleep(4)
        after = await host.evaluate(COLOR)
        check("a camera look is what others receive", before > 25 and after < 12, {"color before": round(before), "after": round(after)})
        check("and the camera keeps moving", await host.evaluate(MOVING) == ["Ben"])
        await ben.get_by_role("button", name="Blurred").click()
        await asyncio.sleep(12)
        check("a background can be put behind you", await host.evaluate(MOVING) == ["Ben"] and await ben.get_by_text("Backgrounds don't work").count() == 0)
        await ben.keyboard.press("Escape")
        await shot(host, "jam-host")
        lag = await ben.evaluate("async () => { let worst = 0, t = performance.now(); for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 25)); worst = Math.max(worst, performance.now() - t - 25); t = performance.now(); } return Math.round(worst); }")
        check("the page stays responsive meanwhile", lag < 900, f"longest wait {lag} ms, without a graphics card")
        await ben.locator("footer").get_by_role("button", name="Turn off camera").click()

        await host.get_by_role("button", name="Skip").click()
        await title(ben, "Song three")
        await asyncio.sleep(5)
        gap = apart(*await record([host, phone]))
        check("a guest's own song plays for everyone", gap is not None and abs(gap) < 40, f"{gap} ms apart, host and phone")

        await host.get_by_label("Room settings").click()
        await host.get_by_text("Let everyone run the room").click()
        await host.keyboard.press("Escape")
        await ben.get_by_role("button", name="Skip").click()
        await title(host, "Song two")
        check("the host can let everyone run the room", True)

        await host.reload()
        await title(host, "Song two")
        await host.mouse.click(300, 300)
        await asyncio.sleep(5)
        pair = await record([host, ben], 2.5)
        gap = apart(*pair)
        check("after the host refreshes, the song and queue are still there", gap is not None and abs(gap) < 60, f"{gap} ms apart")
        await host.get_by_text("The garage is quiet").wait_for(timeout=25000)
        await ben.get_by_text("The garage is quiet").wait_for(timeout=5000)
        check("the last song ends and the room goes quiet", True)

        await ben.get_by_role("button", name="Chat", exact=True).click()
        await ben.get_by_label("Message").fill("what a set")
        await ben.keyboard.press("Enter")
        await host.get_by_role("button", name="Chat", exact=True).click()
        await host.get_by_role("log").get_by_text("what a set").wait_for(timeout=5000)
        check("chat works", True)
        await host.get_by_role("button", name="Close room").click()
        await host.get_by_role("alertdialog").get_by_role("button", name="Close room").click()
        await ben.get_by_text("The host closed the garage").wait_for(timeout=10000)
        check("closing the room tells everyone", True)
        await asyncio.sleep(1)
        kept = await host.evaluate("() => new Promise(r => { const q = indexedDB.open('opengarage', 1); q.onsuccess = () => { const c = q.result.transaction('songs').objectStore('songs').count(); c.onsuccess = () => r(c.result); }; })")
        check("closing the room clears its songs off the device", kept == 0, f"{kept} kept")
        check("no script errors", not errors, errors[:5])
        await browser.close()
    print(f"\n{len(failures)} failed" if failures else "\nAll passed")
    sys.exit(bool(failures))


if __name__ == "__main__":
    asyncio.run(main())
