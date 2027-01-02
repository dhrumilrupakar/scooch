import Landing from "@/components/Landing";
import { OpenApp, SignedIn, SiteNotice } from "@/components/SignIn";

export const metadata = { title: "Scooch | Watch films together" };

const NOTES = [
  ["Nothing is uploaded", "Your browser reads the file from your disk and sends picture and sound to your friends, encrypted. If two networks refuse a direct connection, a relay can pass the stream along, but it can't read it."],
  ["Files that work", "MP4, MP3, WebM and many MKVs. When a file won't play, the room gives you one command that converts it on your own computer."],
  ["Subtitles and languages", "Subtitles and audio tracks inside your MP4 or MKV show up in the room. Everyone picks their own subtitles, and the host picks the audio."],
  ["How many can watch", "You send each person their own stream, so your upload speed decides. Allow about 8 Mbps per viewer at 1080p and 4 Mbps at 720p. Two or three viewers suits most homes, and a room holds eight."],
  ["Seeing each other", "Turn on your camera or microphone in the room and talk while you watch. Both are off until you choose. Headphones keep the film out of your microphone."],
  ["Browsers", "Host from Chrome or Edge on a computer. Friends can watch in any current browser, phones included."],
  ["If the connection drops", "Viewers reconnect by themselves. If you refresh, choose the same file and it carries on from where you were."],
];

export default function Movies() {
  return <>
    <SignedIn><OpenApp kind="movie"><SiteNotice /><Landing /></OpenApp></SignedIn>
    <section className="mx-auto max-w-6xl px-5 pb-24 pt-8">
      <dl>
        {NOTES.map(([title, text]) => (
          <div key={title} className="grid md:grid-cols-[1fr_2fr] gap-x-10 gap-y-1.5 py-6 border-t border-line">
            <dt className="wide text-lg font-semibold">{title}</dt>
            <dd className="text-dim max-w-[65ch] leading-relaxed text-pretty">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  </>;
}
