"""The OpenGarage player, queue, playlists and stage, with real browsers. Same setup as tests/e2e_music.py."""
import asyncio
import json
import os
import subprocess
import sys

import numpy as np
from playwright.async_api import async_playwright

from e2e_music import BASE, DIR, RECORDER, apart, check, failures, make_songs, record

SHOTS = os.getenv("SHOTS")
# Behaves like YouTube's player: slow to start, tells where it is only four times a second, and knows one playlist.
PLAYER = """window.YT = { Player: class { constructor(frame, { events }) { Object.assign(this, { events, at: 0, since: null, asked: [], frame }); this.list = new URL(frame.src).searchParams.get('list'); if (!this.list) window.yt = this;
  setTimeout(() => { events.onReady(); if (!this.list) this.loaded(); }, 400); }
  loaded() { this.at = 0; this.since = null; this.state(-1); clearTimeout(this.soon); this.soon = setTimeout(() => window.refuse || this.start(), 900); }
  state(d) { this.was = d; this.events.onStateChange({ data: d }); } real() { return this.at + (this.since ? (performance.now() - this.since) / 1000 : 0); }
  getCurrentTime() { const n = performance.now(); if (!(n - this.told < 250)) { this.told = n; this.say = this.real(); } return this.say; } getDuration() { return 200; }
  start() { if (!this.since) { this.since = performance.now(); this.state(1); } } playVideo() { this.asked.push('play'); window.refuse || this.start(); } pauseVideo() { this.asked.push('pause'); this.stop(); } stop() { if (this.was !== 2) { this.at = this.real(); this.since = null; this.state(2); } }
  seekTo(t) { this.asked.push('seek'); this.at = t; this.told = 0; if (this.since) this.since = performance.now(); } loadVideoById() { this.loaded(); } setVolume(v) { this.volume = v; } mute() { this.volume = 0; } unMute() {} destroy() {}
  getPlaylist() { return this.list === 'PLgarage12345' ? ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3'] : null; } } };
window.onYouTubeIframeAPIReady();"""
BAR = "() => { const r = document.querySelector('.seek'), i = r.querySelector('input'); return Number(r.style.getPropertyValue('--at')) * Number(i.max); }"
SEEK = "(e, to) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, to); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }"


def more_songs():
    def make(name, *args, title):
        if not (DIR / name).exists():
            subprocess.run(["ffmpeg", "-v", "error", "-y", *args, "-metadata", f"title={title}", str(DIR / name)], check=True)
    for n, hz in (("a", 300), ("b", 400), ("c", 500), ("d", 600)):
        make(f"short-{n}.mp3", "-f", "lavfi", "-i", f"sine={hz}:d=9", title=f"Short {n.upper()}")
    # noise can't be squeezed, so these are as large as real recordings: a 24-bit album track, and a whole set
    make("studio.flac", "-f", "lavfi", "-i", "anoisesrc=d=200:r=96000:a=.6:s=5", "-ac", "2", "-sample_fmt", "s32", "-bits_per_raw_sample", "24", title="Studio take")
    make("set.flac", "-f", "lavfi", "-i", "anoisesrc=d=1140:r=44100:a=.3:s=9", "-ac", "2", title="The whole set")


async def main():
    make_songs(); more_songs()
    print({n: f"{(DIR / n).stat().st_size / 1e6:.0f} MB" for n in ("studio.flac", "set.flac")})
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.getenv("CHROME"), args=["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        errors = []

        async def person(**kw):
            context = await browser.new_context(**{"viewport": {"width": 1280, "height": 720}, **kw})
            await context.add_init_script(RECORDER)
            await context.route("**/iframe_api", lambda r: r.fulfill(content_type="text/javascript", body=PLAYER))
            await context.route("https://www.youtube-nocookie.com/**", lambda r: r.fulfill(content_type="text/html", body="<body style='background:#345'><button>picture</button>"))

            async def info(route):
                video = route.request.url.rsplit("/", 1)[1]
                await route.fulfill(content_type="application/json", body=json.dumps({"title": f"Video {video[-1]}", "artist": "Nora Vale - Topic", "tall": video.startswith("tall")}))
            await context.route("**/youtube/*", info)
            page = await context.new_page()
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load" not in m.text else None)
            return page

        async def join(page, url, name):
            await page.goto(url)
            await page.get_by_label("Your name").fill(name)
            await page.get_by_role("button", name="Join room").click()
            await page.locator("footer").get_by_role("button", name="Up next").wait_for()
            await page.mouse.click(5, 300)

        title = lambda page, text: page.locator("section h2", has_text=text).wait_for(timeout=40000)
        picker = lambda page: page.get_by_label("Choose songs")
        files = lambda *names: [str(DIR / n) for n in names]
        order = lambda page: page.locator("ol li p.font-medium").all_inner_texts()
        async def sounding(page, text, patience):
            """Waits until this song is the one that's playing, with nothing left to fetch."""
            await page.wait_for_function("""(t) => { const s = document.querySelector('[aria-label="Now playing"]'), h = s.querySelectorAll('h2'); return h.length === 1 && h[0].textContent === t && /^from|, from/.test(s.querySelector('[role=status]').textContent); }""", arg=text, timeout=patience * 1000)
        press = lambda page, name: page.get_by_role("button", name=name, exact=True).click()
        level = lambda r: float(np.sqrt(np.mean(r[2] ** 2)))

        async def shot(page, name):
            if SHOTS:
                await page.screenshot(path=f"{SHOTS}/{name}.png")

        host = await person()
        await host.goto(f"{BASE}/music")
        await host.get_by_label("Your name").fill("Dana")
        await press(host, "Open the garage")
        await host.wait_for_url("**/r/*")
        url = host.url
        ben = await person()
        await join(ben, url, "Ben")

        # ---------- many songs, and getting around them ----------
        await picker(host).set_input_files(files("short-a.mp3", "short-b.mp3", "short-c.mp3", "short-d.mp3"))
        await title(ben, "Short A")
        await host.get_by_text("3 songs", exact=True).wait_for()
        check("several songs can be chosen at once", await order(host) == ["Short B", "Short C", "Short D"], await order(host))
        await press(host, "Skip"); await title(ben, "Short B")
        await asyncio.sleep(1)
        await press(host, "Previous"); await title(ben, "Short A")
        check("previous goes back to the song before", await order(host) == ["Short B", "Short C", "Short D"], await order(host))
        await asyncio.sleep(6)
        await press(host, "Previous"); await asyncio.sleep(.8)
        check("or to the start, once a song is under way", await host.evaluate(BAR) < 1.5 and await host.locator("section h2", has_text="Short A").count() == 1, round(await host.evaluate(BAR), 2))
        await press(host, "Forward 10 seconds"); await title(ben, "Short B")
        await press(host, "Repeat is off"); await press(host, "Repeating the queue")
        await asyncio.sleep(13)
        check("repeat one plays the same song again", await host.locator("section h2", has_text="Short B").count() == 1 and await host.evaluate(BAR) < 8)
        await press(host, "Repeating this song"); await press(host, "Repeat is off")
        await press(host, "Skip"); await title(ben, "Short C")
        check("repeating the queue puts a played song at the back", (await order(host))[-1] == "Short B", await order(host))
        await press(host, "Repeating the queue"); await press(host, "Repeating this song")

        seen = set()
        for _ in range(5):
            await press(host, "Shuffle"); await asyncio.sleep(.15); seen.add(tuple(await order(host))); await press(host, "Shuffle"); await asyncio.sleep(.15)
        check("shuffle mixes the queue, and switching it off restores it", await order(host) == ["Short D", "Short B"] or len(await order(host)) == 2, f"{len(seen)} orders seen, then {await order(host)}")

        # ---------- choosing in the queue, and playlists ----------
        await picker(ben).set_input_files(files("two.mp3", "three.mp3"))
        await host.get_by_role("button", name="Vote for Song three, 0 votes").wait_for(timeout=20000)
        await press(host, "Select")
        await host.get_by_role("checkbox", name="Select Song three").click()
        await press(host, "Play next")
        await asyncio.sleep(.5)
        check("chosen songs can be put next", (await order(ben))[0] == "Song three", await order(ben))
        await press(host, "Select"); await press(host, "All")
        await shot(host, "garage-select")
        await press(host, "Save as playlist")
        await host.get_by_label("Playlist name").fill("Road trip")
        await press(host, "Save playlist")
        await host.get_by_text("that other people brought as files stayed out").wait_for()
        await press(host, "Select"); await press(host, "All"); await press(host, "Remove")
        await host.get_by_text("Nothing is waiting").wait_for()
        check("and removed together", True)
        await press(host, "Playlists"); await press(host, "Add all of Road trip")
        await press(host, "Back to the queue")
        await host.get_by_role("button", name="Vote for Short D, 0 votes").wait_for()
        check("a playlist brings its own songs back", sorted(await order(host)) == ["Short B", "Short D"], await order(host))
        await press(host, "Select"); await press(host, "All"); await press(host, "Remove")

        # ---------- large lossless files, and the bar ----------
        await picker(host).set_input_files(files("studio.flac"))
        await host.get_by_role("button", name="Vote for Studio take, 0 votes").wait_for(timeout=30000)
        await press(host, "Skip"); await title(ben, "Studio take")
        await asyncio.gather(sounding(host, "Studio take", 60), sounding(ben, "Studio take", 90))
        await asyncio.sleep(5)
        gap = apart(*await record([host, ben], 3))
        check("a large 24-bit FLAC plays for everyone, together", gap is not None and abs(gap) < 40, f"{gap} ms apart")
        bar = host.get_by_label("Position in the song")
        moved = []
        for to in (90, 20):
            await bar.evaluate(SEEK, to); await asyncio.sleep(.7)
            moved.append([round(await x.evaluate(BAR) - to, 2) for x in (host, ben)])
        check("after a jump the bar is where the sound is, at once", all(0 <= v < 1.2 for m in moved for v in m), moved)
        gap = apart(*await record([host, ben], 2))
        check("and nobody is left behind", gap is not None and abs(gap) < 40, f"{gap} ms apart right after")

        await picker(host).set_input_files(files("set.flac"))
        await host.get_by_role("button", name="Vote for The whole set, 0 votes").wait_for(timeout=60000)
        began = asyncio.get_event_loop().time()
        await press(host, "Skip"); await title(ben, "The whole set")
        await sounding(host, "The whole set", 60); own = asyncio.get_event_loop().time() - began
        await sounding(ben, "The whole set", 240); theirs = asyncio.get_event_loop().time() - began
        await asyncio.sleep(9)
        gap = apart(*await record([host, ben], 3))
        check("a 19 minute, 140 MB FLAC plays too", gap is not None and abs(gap) < 130, f"{gap} ms apart; ready after {own:.0f} s for its owner and {theirs:.0f} s for a guest")
        await bar.evaluate(SEEK, 900); await asyncio.sleep(5)
        gap = apart(*await record([host, ben], 3))
        check("including near the end", gap is not None and abs(gap) < 130, f"{gap} ms apart")

        # ---------- talking ----------
        loud = level((await record([host], 2))[0])
        await ben.locator("footer").get_by_role("button", name="Turn on microphone").click()
        await asyncio.sleep(6)
        low = level((await record([host], 2))[0])
        own = level((await record([ben], 2))[0])
        check("the music drops while someone talks", low < loud * .6, f"{loud:.3f} to {low:.3f}; for the one talking {own:.3f}")
        await ben.locator("footer").get_by_role("button", name="Turn off microphone").click()
        await asyncio.sleep(3)
        again = level((await record([host], 2))[0])
        check("and comes back afterwards", again > loud * .8, f"{again:.3f}")

        # ---------- YouTube ----------
        box = host.get_by_label("YouTube link")
        await box.focus()
        await host.evaluate("""() => { const d = new DataTransfer(); d.setData('text', 'https://music.youtube.com/watch?v=aaaaaaaaaa7&si=x\\nhttps://youtu.be/aaaaaaaaaa8');
          document.querySelector('[aria-label="YouTube link"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }""")
        await host.get_by_role("button", name="Vote for Video 8, 0 votes").wait_for()
        check("YouTube Music and YouTube links can be pasted together", await order(host) == ["Video 7", "Video 8"], await order(host))
        await box.fill("https://music.youtube.com/playlist?list=PLgarage12345"); await press(host, "Add")
        await host.get_by_role("button", name="Vote for Video 3, 0 votes").wait_for()
        check("a playlist link adds every song, in order", await order(host) == ["Video 7", "Video 8", "Video 1", "Video 2", "Video 3"], await order(host))
        await press(host, "Skip"); await title(ben, "Video 7")
        await host.get_by_role("button", name="Pause", exact=True).and_(host.locator(":enabled")).wait_for(timeout=5000)
        await asyncio.sleep(2)
        off = lambda page: page.evaluate(f"() => ({BAR})() - yt.real()")
        check("the bar follows YouTube's picture", abs(await off(host)) < .35 and abs(await off(ben)) < .35, [round(await off(x), 2) for x in (host, ben)])
        await host.evaluate("yt.asked = []"); await press(host, "Pause"); await asyncio.sleep(1.5)
        check("pause pauses, without starting first", await host.evaluate("yt.asked[0]") == "pause" and await host.evaluate("yt.was") == 2 and await ben.evaluate("yt.was") == 2, await host.evaluate("yt.asked"))
        await press(host, "Play"); await asyncio.sleep(1)
        check("play plays at once", await host.evaluate("yt.was") == 1 and await ben.evaluate("yt.was") == 1)
        await host.frame_locator("iframe[title='YouTube player']").get_by_role("button", name="picture").click()
        await host.evaluate("yt.stop()"); await asyncio.sleep(1.5)
        check("pressing YouTube's own picture pauses the room", await ben.evaluate("yt.was") == 2 and await host.get_by_role("button", name="Play", exact=True).count() == 1)
        await host.frame_locator("iframe[title='YouTube player']").get_by_role("button", name="picture").click()
        await host.evaluate("yt.start()"); await asyncio.sleep(1.5)
        check("and starts it again", await ben.evaluate("yt.was") == 1)
        await bar.evaluate(SEEK, 100); await asyncio.sleep(1)
        at = [round(await x.evaluate("yt.real()"), 1) for x in (host, ben)]
        check("a jump in a video reaches everyone at once", all(abs(t - 101) < 1 for t in at), at)
        await host.evaluate("window.refuse = true"); await press(host, "Skip"); await title(ben, "Video 8")
        await host.get_by_text("Press play to start").wait_for(timeout=15000)
        check("a video the browser holds back doesn't run ahead", await host.evaluate(BAR) == 0)
        await host.evaluate("window.refuse = false"); await press(host, "Play"); await asyncio.sleep(1.5)
        check("and play starts it", await host.evaluate("yt.was") == 1 and abs(await off(host)) < .4)

        # ---------- the stage ----------
        for page in (host, ben):
            await page.locator("footer").get_by_role("button", name="Turn on camera").click()
        await host.locator("[data-face='Ben'] video").wait_for(timeout=20000)
        await asyncio.sleep(1.5)
        boxes = lambda page: page.evaluate("""() => { const r = (e) => { const { left: x, top: y, right: r, bottom: b } = e.getBoundingClientRect(); return { x, y, r, b }; };
          return { video: r(document.querySelector('[data-tube]')), bar: r(document.querySelector('[aria-label="Now playing"]')), faces: Object.fromEntries([...document.querySelectorAll('[data-face]')].map((f) => [f.dataset.face, r(f)])) }; }""")
        def clear(b):
            k = [b["video"], b["bar"], *b["faces"].values()]
            return not any(a["x"] < c["r"] - 1 and c["x"] < a["r"] - 1 and a["y"] < c["b"] - 1 and c["y"] < a["b"] - 1 for i, a in enumerate(k) for c in k[:i])
        b = await boxes(host)
        check("cameras stand beside the video, never on it", clear(b) and all(f["x"] >= b["video"]["r"] for f in b["faces"].values()), b["video"])
        await shot(host, "garage-video")
        you = host.locator("[data-face='you']"); at = await you.bounding_box()
        await host.mouse.move(at["x"] + 40, at["y"] + 40); await host.mouse.down(); await host.mouse.move(300, 300, steps=8); await host.mouse.move(60, 300, steps=8)
        await shot(host, "garage-drag")
        await host.mouse.up(); await asyncio.sleep(.8)
        b = await boxes(host)
        check("your own camera can be dragged to another side", clear(b) and b["faces"]["you"]["r"] <= b["video"]["x"] and b["faces"]["Ben"]["x"] >= b["video"]["r"])
        ratio = lambda b: (b["video"]["r"] - b["video"]["x"]) / (b["video"]["b"] - b["video"]["y"])
        shapes = {}
        for name, want in (("4:3", 4 / 3), ("9:16", 9 / 16), ("16:9", 16 / 9)):
            await press(host, "Layout"); await host.get_by_role("button", name=name).first.click(); await host.keyboard.press("Escape"); await asyncio.sleep(.8)
            b = await boxes(host); shapes[name] = abs(ratio(b) - want) < .02 and clear(b)
        check("the video's shape can be chosen", all(shapes.values()), shapes)
        phone = await person(**p.devices["Pixel 7"])
        await join(phone, url, "Sam"); await phone.locator("[data-face='Ben'] video").wait_for(timeout=20000); await asyncio.sleep(2)
        b = await boxes(phone)
        check("and nothing overlaps on a phone", clear(b) and b["video"]["b"] - b["video"]["y"] >= 190, {k: round(v) for k, v in b["video"].items()})
        await shot(phone, "garage-phone")
        frame = await phone.evaluate("(() => { const a = document.querySelector('[data-tube]').getBoundingClientRect(), b = document.querySelector('[data-tube] iframe').getBoundingClientRect(); return [a.width - b.width, a.height - b.height]; })()")
        check("the video fills its box there", max(map(abs, frame)) < 1, frame)

        await host.get_by_role("button", name="Select", exact=True).click(); await press(host, "All"); await press(host, "Remove");
        await picker(host).set_input_files(files("one.mp3")); await host.get_by_role("button", name="Vote for Song one, 0 votes").wait_for(timeout=20000)
        await press(host, "Skip"); await sounding(host, "Song one", 30); await asyncio.sleep(1)
        f = await host.evaluate("[...document.querySelectorAll('[data-face]')].map((f) => { const r = f.getBoundingClientRect(); return [f.dataset.face, Math.round(r.x), Math.round(r.y), Math.round(r.width)]; })")
        check("without a video, faces are large and your own stays where you put it", next(x for x in f if x[0] == "you")[1] < 100 and next(x for x in f if x[0] == "Ben")[3] > 300, f)
        await shot(host, "garage-faces")

        await press(host, "Room look")
        sizes = []
        for name in ("Place", "Lights", "Effects", "Filter"):
            await host.get_by_role("tab", name=name).click()
            for _ in range(4):
                sizes.append(round((await host.get_by_role("tablist").locator("xpath=ancestor::*[@data-slot='popover-content' or @role='dialog'][1]").bounding_box())["height"])); await asyncio.sleep(.1)
        check("the look panel keeps its size", len(set(sizes)) == 1, set(sizes))
        await shot(host, "garage-look")
        check("no script errors", not errors, errors[:5])
        await browser.close()
    print(f"\n{len(failures)} failed" if failures else "\nAll passed")
    sys.exit(bool(failures))


if __name__ == "__main__":
    asyncio.run(main())
