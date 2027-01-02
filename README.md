# Scooch and OpenGarage

**Live at [scooch-alpha.vercel.app](https://scooch-alpha.vercel.app)**

Two ways to spend an evening with friends, on one website:

- **Scooch** (`/movies`): play a film from your own laptop and watch it together.
- **OpenGarage** (`/music`): everyone queues songs from their own device, you all hear the same moment, and the room's lights, backgrounds and cameras move with the music.

Nothing is uploaded. Films, songs, cameras and chat go from browser to browser over WebRTC.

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

Open http://localhost:3000 in Chrome or Edge, choose a film, and open the invite link in a second tab. Pick **Join as a guest** there to see both sides at once.

## Put it on Vercel

1. Push this folder to a GitHub repository.
2. In Vercel, choose **Add New > Project** and import it. Keep the root directory as it is. If the framework preset isn't detected, set it to **Services**.
3. Connect a database. Any Postgres works. The quickest is Neon's free plan from the project's **Storage** tab: it sets `DATABASE_URL` for you and wakes by itself after idling. Supabase works too, but its free projects go offline after a quiet week until you resume them. Tables are created on first use.
4. Add a TURN relay (next section).
5. Redeploy, so the new settings take effect, then open `/api/health`. You want `"database": "postgres"` and `"turn": true`.

### Add a TURN relay

Some networks (offices, schools, many mobile carriers) refuse direct connections between browsers. Without a relay, friends on those networks can't connect. The relay is used only when a direct connection fails, and it can't decrypt the stream.

In the Cloudflare dashboard, create a TURN key under **Realtime**, then set `CLOUDFLARE_TURN_KEY_ID` and `CLOUDFLARE_TURN_API_TOKEN` in Vercel. As of January 2027 the first 1,000 GB each month is free; an hour of 1080p for one relayed viewer is roughly 3.5 GB. Any other TURN server works through `TURN_URLS`, `TURN_USERNAME` and `TURN_CREDENTIAL`.

### Turn on login

Without this the site is open to anyone with the address. Login uses Google and Yahoo accounts only, and refuses accounts built on addresses from elsewhere, throwaway ones included.

1. **Google:** in the Google Cloud console create a project, fill in the consent screen (scopes `openid`, `email`, `profile`) and publish it, then create an OAuth client of type *Web application* with the redirect address `https://YOUR-SITE/api/auth/google/callback`.
2. **Yahoo (optional):** create an app at developer.yahoo.com with the OpenID Connect permissions *Email* and *Profile*, and the redirect address `https://YOUR-SITE/api/auth/yahoo/callback`.
3. In Vercel, set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` (and the `YAHOO_` pair), then redeploy.

Set `ADMIN_EMAILS` to your own address to open `/admin`:

- **Overview:** what stands out, in sentences, and charts you can add, remove, widen and reorder. The sentences come from fixed rules in `lib/insights.js`, not from an AI service.
- **Rooms and People:** message, lock or close rooms, remove someone, sign out, block for a while or for good.
- **Controls:** who may sign up, who may open rooms, seats, limits, cameras, YouTube, and a notice with an end time.
- **System:** database speed and size, what is set up, and a log of everything admins did.

Admins see who is in a room, but can't see or hear what happens in it. Everyone else gets the ordinary "not found" page at that address, and the admin side asks for a fresh sign-in every 12 hours.

Once login is on, strangers see a front page that explains the site, and everything else asks them to sign in first.

**Sessions.** Each browser gets its own random key in a cookie that scripts can't read; the database only holds a scrambled copy. A browser is signed out after 30 days without a visit and after 90 days in any case. Ten can be signed in at once. People see theirs at `/account` and can sign out one or all others. Admins can sign somebody out everywhere. Changing this is a matter of the four numbers at the top of `backend/auth.py`.

### Let people browse their own YouTube (optional, free)

Pasting YouTube links works without this. To add a **Browse your YouTube** button to OpenGarage:

1. In the Google Cloud console create a project of its own, separate from login, and turn on the **YouTube Data API v3**.
2. Fill in the consent screen with the scope `youtube.readonly`, and publish it.
3. Create an OAuth client of type *Web application* with your site under **Authorized JavaScript origins**.
4. In Vercel, set `YOUTUBE_CLIENT_ID` to its client ID and redeploy. There is no secret to set.

Until Google has reviewed the project it shows a warning and allows 100 people in total. The whole site shares 100 searches and 10,000 other lookups a day.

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

Everyone can turn on a camera or microphone from the bar at the bottom of the room. Both start off, and turning one off releases the device. People connect to each other directly, separately from the film, so the call keeps going if the host drops out. Each person uses about 1 Mbps of upload for it, however many are in the room.

Headphones are best. Browsers filter the film's sound out of your microphone, but not perfectly when the speakers are loud.

## OpenGarage

- **Songs:** MP3, M4A, FLAC, WAV and OGG of any length and size. Songs are decoded in full, which keeps everyone in step to a few milliseconds; ones too long for memory play from disk, within about a tenth of a second. Lossless files over 30 MB travel as a 256 kbps Opus copy made on the owner's computer, unless the other browser can't play that. Songs stay in the browser's storage while the room is open, so you can go back to them, and are removed when it closes.
- **The player:** previous, next, 10 seconds back and forward, shuffle, repeat all and repeat one. The bar shows where the sound or YouTube's picture really is, not where it should be.
- **Links:** any number of YouTube and YouTube Music links in one paste, and whole public playlists, read by YouTube's own player, so no key is needed.
- **Playlists:** saved in the browser (`playlists.js`), with copies of the files you brought yourself.
- **The stage:** `layout.js` gives cameras a side of their own, so nothing ever covers the video. Drag a camera to another side, or use the Layout menu.
- **Timing:** each browser measures how far its clock is from the host's, decodes the whole song, and corrects small differences by playing up to 0.6% faster or slower. In tests three devices on one computer stayed within 10 ms.
- **YouTube:** plays in YouTube's own player, which has to stay visible. Its sound can't be analysed, so somebody taps the beat. Pressing YouTube's own picture works like our play button.
- **Lights:** every song is analysed once for beats, loudness and drops (`beats.worker.js`), and the room is drawn by a shader (`shaders.js`). *Calm lights* keeps the color and removes the flashing; it starts on for people whose system asks for reduced motion.
- **Cameras:** looks and backgrounds are added on your own device before anything is sent. The background model is served by this site.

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
| `backend/auth.py`, `backend/admin.py` | Sign-in, and what admins can do |
| `frontend/lib/hub.js`, `frontend/lib/guest.js` | Connections, chat and reconnecting, shared by both apps |
| `frontend/lib/host.js`, `frontend/lib/viewer.js` | Films: capture and sending, receiving and buffering |
| `frontend/lib/music/` | Music: queue, song transfer, timing, beats, lights, camera looks |
| `frontend/lib/rtc.js` | Quality levels, stereo sound, codec choice, statistics |
| `frontend/lib/sound.js` | Surround mixing, voice boost, audio track switching |
| `frontend/lib/subtitles.worker.js` | Finds subtitles inside MP4 and MKV files |
| `frontend/lib/faces.js` | Cameras and microphones, one connection per pair of people |
| `frontend/components/` | The interface |

## Tests

From this folder:

```bash
pip install pytest httpx playwright
pytest tests/test_api.py tests/test_auth.py
python tests/e2e_music.py  # OpenGarage: what each person hears is recorded and compared
python tests/e2e_site.py   # login, admin, YouTube; run tests/fake_login.py as the API for this one
python tests/e2e_viewing.py  # sound, subtitles, picture shape; also needs mkvmerge
python tests/e2e_faces.py  # cameras and microphones, with simulated devices
python tests/e2e.py        # streams real video between browsers; needs both servers, Chrome and FFmpeg
```

Set `CHROME` to your Chrome's path if Playwright doesn't find it.

## License

MIT. Uses [Mediabunny](https://mediabunny.dev) (MPL-2.0) to read audio tracks; its Dolby decoder is built from FFmpeg. Camera backgrounds use [MediaPipe](https://github.com/google-ai-edge/mediapipe) Selfie Segmentation (Apache-2.0).

## Copyright

© 2027 Dhrumil Rupakar. The code is under the MIT license. Scooch™ is a trademark of Dhrumil Rupakar, and the license does not cover the name.
