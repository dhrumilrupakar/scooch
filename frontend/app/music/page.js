import { Gallery } from "@/components/Gallery";
import { GoodToKnow } from "@/components/GoodToKnow";
import JamLanding from "@/components/JamLanding";
import { OpenApp, SignedIn, SiteNotice } from "@/components/SignIn";

export const metadata = { title: "OpenGarage | Play music together" };

const NOTES = [
  ["Songs from your files", "MP3, M4A, FLAC, WAV and OGG, of any length and size. Songs go from your browser straight to your friends' browsers for as long as the room is open, and are never stored on our servers. Share music you have the right to share."],
  ["Songs from YouTube", "Paste YouTube or YouTube Music links, several at once if you like, or a whole playlist. They play in YouTube's own player, which stays on screen. The lights can't hear them, so tap the beat and they'll keep time."],
  ["In time with each other", "Everyone's device plays the same moment of the song. Wireless earphones add a delay of their own, which browsers don't always report."],
  ["The queue", "Anyone in the room can add songs and vote. The most wanted song plays next. The host runs the player, with shuffle and repeat, and the lights, or opens them up to everyone."],
  ["Large files", "FLAC and WAV files over 30 MB reach your friends as a lighter copy that sounds the same to nearly everyone, so nobody waits for minutes. You hear the original."],
  ["Playlists", "Save the queue, or the songs you pick from it, under a name and bring them back another evening. Playlists stay in your own browser."],
  ["Your camera", "Turn it on and pick a look that moves with the beat, or put yourself in the room. It's all done on your own device."],
  ["Flashing lights", "The room moves with the music and some effects flash. Turn on calm lights in the room's menu to keep the color and lose the flashing."],
];

export default function Music() {
  return <div data-app="music"><SignedIn><OpenApp kind="music">
    <SiteNotice />
    <JamLanding />
    <Gallery />
    <GoodToKnow items={NOTES} />
  </OpenApp></SignedIn></div>;
}
