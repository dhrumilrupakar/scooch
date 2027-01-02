import { SOURCE } from "@/components/Foot";
import { Page } from "@/components/Page";

export const metadata = { title: "Copyright and trademarks | Scooch and OpenGarage" };

const PARTS = [
  ["This website", "© 2027 Dhrumil Rupakar. That covers the words, the pictures and the design of Scooch and OpenGarage."],
  ["The Scooch name", "Scooch™ and its logo are trademarks of Dhrumil Rupakar. Please don’t use them for another product or in a way that suggests we made or approve of it. Saying that something works with Scooch is fine."],
  ["The OpenGarage name", "Here, OpenGarage is the music part of Scooch. It has no connection with the garage door controller of the same name, or with the people who make it."],
  ["The code", "The program behind the site is open source under the MIT licence, so anyone may use, change and share it as long as the copyright notice stays with it. The licence covers the code, not the Scooch name.",
    [["Read the code", SOURCE], ["Read the licence", `${SOURCE}/blob/main/LICENSE`]]],
  ["Other people’s names", "Google, YouTube and YouTube Music are trademarks of Google LLC. Yahoo, Spotify, Apple Music and other names belong to their owners. We aren’t connected with, or approved by, any of them."],
  ["What you play", "Films and songs belong to the people who made them. Using Scooch doesn’t give you any rights to them, so only play what you’re allowed to share with the people in your room. Files go straight from your device to your friends, and we never hold a copy."],
  ["Something looks wrong?", "If a room or something on this site breaks your rights, tell us which one and why. We can close a room and block the account behind it. Reports on GitHub can be read by anyone, so leave out private details.",
    [["Report it on GitHub", `${SOURCE}/issues/new`]]],
];

export default function Copyright() {
  return <Page title="Copyright and trademarks" short="Who owns the name, the code and the things you play." parts={PARTS} />;
}
