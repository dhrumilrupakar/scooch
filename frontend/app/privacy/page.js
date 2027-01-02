import { Page } from "@/components/Page";

export const metadata = { title: "Privacy | Scooch and OpenGarage" };

const PARTS = [
  ["What goes through us", "Films, songs, pictures, cameras, microphones and chat travel directly between the people in a room, encrypted. We don't receive, see or store any of it. If two networks refuse a direct connection, a relay may pass the encrypted data along without being able to read it."],
  ["What we keep", "When you sign in with Google or Yahoo we keep your name, your email address and the account number they give us. While a room is open we keep its name, the names people chose, and a scrambled version of its password. Rooms disappear within 12 hours of the host leaving. The people who run the site can see the list of accounts, which rooms are open and who is in them, but not what you play, show or say there. They can send a room a message, remove someone from it, close it, sign someone out or block an account. What they do is written in a log that only they can read."],
  ["Where you’re signed in", "For each browser you sign in with we keep what kind it is, such as Chrome on Windows, when you signed in and when you last used it. We don’t keep your location or internet address with it. You can see the list on your account page and sign out any of them."],
  ["What we count", "Totals by the hour: how many rooms open, how long they last and how full they get, how many people join, come back or are turned away, whether and how fast they connect, and how often things like cameras, subtitles or YouTube songs are used. Your browser only reports that such a thing happened, never what was played. The totals don't say who did what. Your account remembers when you were last here, so that nobody is counted twice in a day."],
  ["Cookies", "One cookie keeps you signed in. It stops working after 30 days without a visit, and after 90 days in any case. Another lasts a few minutes while you sign in. There are no advertising or tracking cookies."],
  ["Other companies", "Google and Yahoo handle sign-in. Songs from YouTube play in YouTube's player, which has YouTube's own rules. The site runs on Vercel, with its database at Neon."],
  ["Connecting YouTube", "This is optional and uses YouTube API Services. If you connect, your browser asks YouTube for your playlists, liked videos and searches, and shows them to you. We can't change anything, and none of it is sent to or stored on our server. Songs you add are seen by the people in your room. Access ends when you press Disconnect or close the tab, and you can also remove it from your Google Account.",
    [["Google's privacy policy", "https://policies.google.com/privacy"], ["YouTube Terms of Service", "https://www.youtube.com/t/terms"], ["Remove access at Google", "https://myaccount.google.com/connections"]]],
  ["Deleting your account", "Open the menu with your initial at the top of the page, choose Account and devices, then Delete my account. Your name, email and list of devices are removed straight away."],
];

export default function Privacy() {
  return <Page title="Privacy" short="The short version: what you play and say stays between you and your friends." parts={PARTS} />;
}
