import JamLanding from "@/components/JamLanding";
import { OpenApp, SignedIn, SiteNotice } from "@/components/SignIn";

export const metadata = { title: "OpenGarage | Play music together" };

const NOTES = [
  ["Songs from your files", "MP3, M4A, FLAC, WAV and OGG, up to 15 minutes each. Songs go from your browser straight to your friends' browsers for as long as the room is open, and are never stored on our servers. Share music you have the right to share."],
  ["Songs from YouTube", "Paste a YouTube or YouTube Music link. It plays in YouTube's own player, which stays on screen. The lights can't hear it, so tap the beat and they'll keep time."],
  ["In time with each other", "Everyone's device plays the same moment of the song. Wireless earphones add a delay of their own, which browsers don't always report."],
  ["The queue", "Anyone in the room can add songs and vote. The most wanted song plays next. The host runs the player and the lights, or opens them up to everyone."],
  ["Your camera", "Turn it on and pick a look that moves with the beat, or put yourself in the room. It's all done on your own device."],
  ["Flashing lights", "The room moves with the music and some effects flash. Turn on calm lights in the room's menu to keep the color and lose the flashing."],
];

export default function Music() {
  return <SignedIn><OpenApp kind="music">
    <SiteNotice />
    <JamLanding />
    <section className="bg-[#0d0704] px-5 sm:px-8 pb-24 pt-10"><dl className="mx-auto max-w-6xl">
      {NOTES.map(([title, text]) => (
        <div key={title} className="grid md:grid-cols-[1fr_2fr] gap-x-10 gap-y-1.5 py-6 border-t border-white/12">
          <dt className="sign text-2xl">{title}</dt><dd className="text-white/70 max-w-[65ch] leading-relaxed text-pretty">{text}</dd>
        </div>))}
    </dl></section>
  </OpenApp></SignedIn>;
}
