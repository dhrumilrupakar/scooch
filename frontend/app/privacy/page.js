import { Logo } from "@/components/base";

export const metadata = { title: "Privacy | Scooch and OpenGarage" };

const PARTS = [
  ["What goes through us", "Films, songs, pictures, cameras, microphones and chat travel directly between the people in a room, encrypted. We don't receive, see or store any of it. If two networks refuse a direct connection, a relay may pass the encrypted data along without being able to read it."],
  ["What we keep", "When you sign in with Google or Yahoo we keep your name, your email address and the account number they give us. While a room is open we keep its name, the names people chose, and a scrambled version of its password. Rooms disappear within 12 hours of the host leaving. The people who run the site can see that list of open rooms and accounts, and can close a room or block an account."],
  ["What we count", "How many rooms are opened, how many people join, and at what times, as totals. The totals don't say who did what."],
  ["Cookies", "One cookie keeps you signed in for 30 days, and one lasts a few minutes while you sign in. There are no advertising or tracking cookies."],
  ["Other companies", "Google and Yahoo handle sign-in. Songs from YouTube play in YouTube's player, which has YouTube's own rules. The site runs on Vercel, with its database at Neon."],
  ["Connecting YouTube", "This is optional and uses YouTube API Services. If you connect, your browser asks YouTube for your playlists, liked videos and searches, and shows them to you. We can't change anything, and none of it is sent to or stored on our server. Songs you add are seen by the people in your room. Access ends when you press Disconnect or close the tab, and you can also remove it from your Google Account.",
    [["Google's privacy policy", "https://policies.google.com/privacy"], ["YouTube Terms of Service", "https://www.youtube.com/t/terms"], ["Remove access at Google", "https://myaccount.google.com/connections"]]],
  ["Deleting your account", "Open the menu with your initial at the top of the page and choose Delete my account. Your name and email are removed straight away."],
];

export default function Privacy() {
  return (
    <main data-app="movies" className="min-h-dvh"><div className="mx-auto max-w-3xl px-5 py-8">
      <Logo />
      <h1 className="mt-10 text-4xl sm:text-5xl font-semibold">Privacy</h1>
      <p className="mt-4 text-lg text-dim">The short version: what you play and say stays between you and your friends.</p>
      <dl className="mt-10">{PARTS.map(([title, text, links]) => (
        <div key={title} className="py-6 border-t border-line"><dt className="wide text-lg font-semibold">{title}</dt><dd className="mt-1.5 text-dim leading-relaxed max-w-[65ch]">{text}{links && <span className="mt-2 flex flex-wrap gap-x-5">{links.map(([name, url]) => <a key={url} href={url} className="underline underline-offset-4 hover:text-ink">{name}</a>)}</span>}</dd></div>))}</dl>
    </div></main>
  );
}
