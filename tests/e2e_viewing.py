"""Surround sound, audio tracks, subtitles and picture shape, as a viewer receives them.

Needs the same setup as tests/e2e.py, plus MKVToolNix (mkvmerge).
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
MEDIA = Path(tempfile.gettempdir()) / "scooch-viewing"
CHANNELS = {"left": 300, "right": 400, "speech": 1000, "back left": 500, "second track": 2000}
# how loud each test tone is, in dB, in what the viewer receives
EARS = """async (tones) => { const s = document.querySelector('main video').srcObject; const c = new AudioContext({ sampleRate: 48000 });
  const a = c.createAnalyser(); a.fftSize = 32768; a.smoothingTimeConstant = 0; c.createMediaStreamSource(s).connect(a);
  await new Promise(r => setTimeout(r, 1500)); const d = new Float32Array(a.frequencyBinCount); a.getFloatFrequencyData(d); await c.close();
  return Object.fromEntries(Object.entries(tones).map(([k, f]) => { const i = Math.round(f / (48000 / 32768)); return [k, Math.round(Math.max(d[i - 1], d[i], d[i + 1]))]; })); }"""
# milliseconds between the picture flashing white and its subtitle appearing
TIMING = """async () => { const v = document.querySelector('main video'), c = new OffscreenCanvas(4, 4).getContext('2d', { willReadFrequently: true });
  const pic = [], sub = []; let p = null, s = null; const t0 = performance.now();
  while (performance.now() - t0 < 10000) { c.drawImage(v, 0, 0, 4, 4); const a = c.getImageData(1, 1, 1, 1).data[0] > 128, b = !!document.querySelector('[data-subtitle]');
    const n = performance.now() - t0; if (p !== null && a && !p) pic.push(n); if (s !== null && b && !s) sub.push(n); p = a; s = b; await new Promise(r => setTimeout(r, 15)); }
  const d = pic.map(t => sub.map(x => x - t).sort((a, b) => Math.abs(a) - Math.abs(b))[0]).sort((a, b) => a - b); return Math.round(d[d.length >> 1]); }"""
TEXT = "document.querySelector('[data-subtitle]')?.innerText ?? ''"
failures = []


def check(name, ok, detail=""):
    print(("PASS " if ok else "FAIL ") + name, detail, flush=True)
    if not ok:
        failures.append(name)


def stamp(s):
    return f"{int(s // 3600):02}:{int(s % 3600 // 60):02}:{int(s % 60):02},{round(s * 1000) % 1000:03}"


def make_media():
    MEDIA.mkdir(exist_ok=True)
    os.chdir(MEDIA)
    for code, word in (("en", "English"), ("fr", "Français")):
        Path(f"{code}.srt").write_text("".join(f"{i + 1}\n{stamp(i * 2 + .2)} --> {stamp(i * 2 + 1.9)}\n<i>{word}</i> {i + 1}\n\n" for i in range(60)))
    if Path("nocues.mkv").exists():
        return
    run = lambda *a: subprocess.run([str(x) for x in a], check=True, stdout=subprocess.DEVNULL)
    tone = lambda f: f"0.25*sin(2*PI*{f}*t)"
    source = ["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "color=black:s=640x360:r=24:d=120,drawbox=color=white:t=fill:enable='between(mod(t\\,2)\\,0.2\\,1.9)'",
              "-f", "lavfi", "-i", "aevalsrc=" + "|".join(map(tone, (300, 400, 1000, 60, 500, 600))) + ":c=5.1:s=48000:d=120", "-f", "lavfi", "-i", "sine=f=2000:d=120:r=48000",
              "-i", "en.srt", "-i", "fr.srt", "-map", "0:v", "-map", "1:a", "-map", "2:a", "-map", "3", "-map", "4", "-c:v", "libx264", "-preset", "ultrafast", "-g", "48", "-pix_fmt", "yuv420p",
              "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=fra", "-metadata:s:s:0", "language=eng", "-metadata:s:s:1", "language=fra", "-ac:a:1", "2"]
    run(*source, "-c:a", "aac", "-b:a:0", "384k", "-c:s", "mov_text", "film.mp4")
    run(*source, "-c:a:0", "eac3", "-b:a:0", "384k", "-c:a:1", "aac", "-c:s:0", "srt", "-c:s:1", "ass", "film.mkv")
    run("mkvmerge", "-q", "-o", "packed.mkv", "--compression", "3:zlib", "--compression", "4:zlib", "film.mkv")
    run("mkvmerge", "-q", "-o", "nocues.mkv", "--no-cues", "film.mkv")


async def main():
    make_media()
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.getenv("CHROME"))
        errors = []

        async def person(**kw):
            page = await (await browser.new_context(**{"viewport": {"width": 1280, "height": 760}, **kw})).new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type in ("error",) or "failed" in m.text else None)
            return page

        async def join(page, name):
            await page.goto(url)
            await page.get_by_label("Your name").fill(name)
            await page.get_by_role("button", name="Join room").click()
            await page.get_by_text("connection").filter(has_text="●").wait_for(timeout=25000)

        async def menu(page, name):
            await page.mouse.move(400, 300)
            panel = page.locator("[data-radix-popper-content-wrapper] [role=dialog]")
            if await panel.count():
                await page.keyboard.press("Escape")
                await panel.wait_for(state="detached")
            await page.get_by_role("button", name=name, exact=True).click()
            return panel

        async def pick(page, name, item):
            await (await menu(page, name)).get_by_role("button", name=item).first.click()

        async def open_file(name):
            await host.set_input_files('input[aria-label="Choose a video or audio file"]', str(MEDIA / name))
            await asyncio.sleep(4)

        async def reads(page, word, seconds=12):
            for _ in range(seconds * 5):
                if word in await page.evaluate(TEXT):
                    return True
                await asyncio.sleep(0.2)
            return False

        host = await person()
        await host.goto(BASE + "/movies")
        await host.set_input_files("input[type=file]", str(MEDIA / "film.mp4"))
        await host.get_by_label("Your name").fill("Dana")
        await host.get_by_role("button", name="Open the room").click()
        await host.wait_for_url("**/r/*")
        url = host.url
        ben = await person()
        await join(ben, "Ben")
        await asyncio.sleep(5)

        for name in ("film.mp4", "film.mkv"):
            if name != "film.mp4":
                await open_file(name)
            heard = await ben.evaluate(EARS, CHANNELS)
            check(f"{name}: speech reaches viewers, above the music", heard["speech"] > -40 and heard["speech"] >= heard["left"] + 3, heard)
            await pick(host, "Sound", "As recorded")
            await asyncio.sleep(3)
            plain = await ben.evaluate(EARS, CHANNELS)
            check(f"{name}: 'clearer voices' lifts speech over music", heard["speech"] - heard["left"] > plain["speech"] - plain["left"], plain)
            await pick(host, "Sound", "Clearer voices")
            await pick(host, "Sound", "French")
            await asyncio.sleep(3)
            heard = await ben.evaluate(EARS, CHANNELS)
            check(f"{name}: switching the audio track", heard["second track"] > -40 and heard["speech"] < -80, heard)
            await pick(host, "Sound", "English")

        await ben.evaluate("localStorage.removeItem('subtitles')")
        check("no subtitles until someone wants them", await ben.evaluate(TEXT) == "")
        await pick(host, "Subtitles", "English")
        check("viewers first see what the host sees", await reads(ben, "English") and await reads(host, "English"))
        await pick(ben, "Subtitles", "French")
        check("each person can read their own language", await reads(ben, "Français") and await reads(host, "English"))
        delay = await ben.evaluate(TIMING)
        check("subtitles match the picture", abs(delay) < 180, f"{delay} ms")
        await host.evaluate("document.querySelector('main video').currentTime = 80")
        await asyncio.sleep(4)
        number = int((await ben.evaluate(f"(async () => {{ for (;;) {{ const t = {TEXT}; if (t) return t; await new Promise(r => setTimeout(r, 50)); }} }})()")).split()[-1])
        check("and follow a jump", 41 <= number <= 46, number)

        for name in ("film.mp4", "packed.mkv", "nocues.mkv"):
            await open_file(name)
            check(f"{name}: language is remembered for the next film", await reads(ben, "Français") and await reads(host, "English"))
        late = await person()
        await join(late, "Late")
        check("someone who joins later gets them too", await reads(late, "English"))
        await ben.reload()
        await ben.get_by_text("connection").filter(has_text="●").wait_for(timeout=25000)
        check("they survive a refresh", await reads(ben, "Français"))
        await pick(ben, "Subtitles", "Off")
        await asyncio.sleep(2.5)
        check("turning them off", await ben.evaluate(TEXT) == "" and await reads(host, "English"))
        (MEDIA / "extra.srt").write_bytes("1\n00:00:00,000 --> 00:02:00,000\nCafé outside\n".encode("windows-1252"))
        await host.set_input_files('input[aria-label="Choose a subtitle file"]', str(MEDIA / "extra.srt"))
        check("a separate subtitle file", await reads(host, "Café outside") and await reads(late, "Café outside"))

        box = lambda page: page.evaluate("(() => { const v = document.querySelector('main video'), r = v.getBoundingClientRect(); return [Math.round(r.width / r.height * 100) / 100, getComputedStyle(v).objectFit]; })()")
        await pick(ben, "Picture shape", "21:9")
        check("picture shape changes", (await box(ben))[0] == 2.33, await box(ben))
        await pick(ben, "Picture shape", "Fill the screen")
        check("for that person only", (await box(ben))[1] == "cover" and (await box(late))[1] == "contain")
        await ben.reload()
        await ben.get_by_text("connection").filter(has_text="●").wait_for(timeout=25000)
        check("and is remembered", (await box(ben))[1] == "cover")

        phone = await person(**p.devices["Pixel 7"])
        await join(phone, "Sam")
        await asyncio.sleep(3)
        opened = await menu(phone, "Subtitles")
        await asyncio.sleep(.5)
        fits = await opened.evaluate("m => { const r = m.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; }")
        if SHOTS:
            await phone.screenshot(path=f"{SHOTS}/viewing-phone.png")
        check("menus fit on a phone", fits)
        check("no script errors", not errors, errors[:4])
        await browser.close()
    print(f"\n{len(failures)} failed" if failures else "\nAll passed")
    sys.exit(bool(failures))


asyncio.run(main())
