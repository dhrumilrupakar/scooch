# Scooch

**Live at [scooch-alpha.vercel.app](https://scooch-alpha.vercel.app)**

Play a video from your own laptop and watch it together with friends. The file is never uploaded: picture and sound go from your browser to theirs over WebRTC.

## Run it on your computer

You need Node 20+ and Python 3.12+. No accounts and no database setup.

Terminal 1, the API:

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --port 8000
```

Terminal 2, the website:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000 in Chrome or Edge, choose a film, and open the invite link in a second tab. Pick **Join as a viewer** there to see both sides at once.

## Put it on Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New > Project** and import it. Keep the root directory as it is. If the framework preset isn't detected, set it to **Services**.
3. Connect a database. Any Postgres works. The quickest is Neon's free plan from the project's **Storage** tab: it sets `DATABASE_URL` for you and wakes by itself after idling. Supabase works too, but its free projects go offline after a quiet week until you resume them. Tables are created on first use.
4. Add a TURN relay (next section).
5. Redeploy, so the new settings take effect, then open `/api/health`. You want `"database": "postgres"` and `"turn": true`.

### Add a TURN relay

Some networks (offices, schools, many mobile carriers) refuse direct connections between browsers. Without a relay, friends on those networks can't connect. The relay is used only when a direct connection fails, and it can't decrypt the stream.

In the Cloudflare dashboard, create a TURN key under **Realtime**, then set `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` in Vercel. As of January 2027 the first 1,000 GB each month is free; an hour of 1080p for one relayed viewer is roughly 3.5 GB. Any other TURN server works through `TURN_URLS`, `TURN_USERNAME` and `TURN_CREDENTIAL`.

## Good to know when hosting

- **Use Chrome or Edge on a computer.** Safari can't capture a playing file. Firefox is untested for hosting.
- **Your upload speed sets the limit.** Each viewer gets their own stream: about 8 Mbps at 1080p, 4.5 at 720p, 30 at 4K. A room holds up to 8 viewers, but a full one needs roughly 36 Mbps of upload even at 720p.
- **Viewers see a re-encoded live stream**, not the original file, about one to two seconds behind you.
- **Dolby (AC3, E-AC3) sound works. DTS and TrueHD don't**, because browsers can't decode them. The room detects that and shows an FFmpeg command that fixes the file on your computer.
- **Share only what you have the right to share.**

## Sound, subtitles and picture

- **Voices:** surround films keep their speech in a separate center channel, which WebRTC silently drops. Scooch mixes it back in, lifts it above the music, and evens out loud and quiet scenes. The host can switch this off under *Sound*.
- **Audio tracks:** the host picks the language for everyone.
- **Subtitles:** read from inside MP4 and MKV files (SRT, ASS, WebVTT, MP4 timed text), or from a separate file. Each person picks their own language and size. Picture-based subtitles (PGS, VobSub) are listed but can't be shown.
- **Picture shape:** original, fill, zoom, stretch, 16:9, 21:9 or 4:3, for each person separately.

## Cameras and microphones

Everyone can turn on a camera or microphone from the top of the room. Both start off, and turning one off releases the device. People connect to each other directly, separately from the film, so the call keeps going if the host drops out. Each person uses about 1 Mbps of upload for it, however many are in the room.

Headphones are best. Browsers filter the film's sound out of your microphone, but not perfectly when the speakers are loud.

## How it works

```
Host's laptop                                     Each viewer
file > <video> > captureStream ====== WebRTC ======> <video>
                  chat, controls == data channel ==>
      \                                             /
       \------ FastAPI on Vercel + Postgres ------/
               rooms, passwords, connection setup
```

- **The server only introduces people.** Once connected, video, chat and controls no longer touch it, so a film keeps playing through a server outage.
- **Connection setup uses a database mailbox instead of WebSockets.** Messages stay until the receiver confirms them, so a dropped request can't lose one. It also suits Vercel, where sockets close at the function time limit.
- **Recovery is always a fresh connection.** One code path covers Wi-Fi drops, refreshes and sleeping laptops.
- **Viewers keep a 1.2-second buffer**, which leaves time to resend lost packets before they're needed.

| Path | What it holds |
|---|---|
| `backend/main.py` | API routes and access rules |
| `backend/db.py` | Postgres, or SQLite on your computer |
| `frontend/lib/host.js` | File capture, one connection per viewer, chat relay |
| `frontend/lib/viewer.js` | Receiving, buffering, reconnecting |
| `frontend/lib/rtc.js` | Quality levels, stereo sound, codec choice, statistics |
| `frontend/lib/sound.js` | Surround mixing, voice boost, audio track switching |
| `frontend/lib/subtitles.worker.js` | Finds subtitles inside MP4 and MKV files |
| `frontend/lib/faces.js` | Cameras and microphones, one connection per pair of people |
| `frontend/components/` | The interface |

## Tests

From this folder:

```bash
pip install pytest httpx playwright
pytest tests/test_api.py
python tests/e2e_viewing.py  # sound, subtitles, picture shape; also needs mkvmerge
python tests/e2e_faces.py  # cameras and microphones, with simulated devices
python tests/e2e.py        # streams real video between browsers; needs both servers, Chrome and FFmpeg
```

Set `CHROME` to your Chrome's path if Playwright doesn't find it.

## License

MIT. Uses [Mediabunny](https://mediabunny.dev) (MPL-2.0) to read audio tracks; its Dolby decoder is built from FFmpeg.
