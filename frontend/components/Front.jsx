"use client";
import { useAccount } from "@/lib/account";
import { ErrorText } from "./base";
import { Foot } from "./Foot";
import { GoodToKnow } from "./GoodToKnow";
import { JoinByCode } from "./JoinByCode";
import { Light } from "./Light";
import { SiteNotice, startAt, useProblem } from "./SignIn";
import { Together } from "./Together";

const WIDE = "mx-auto w-full max-w-[86rem] px-5 sm:px-10";
const STEPS = [
  ["Sign in", "Use the Google account you already have. There’s no form to fill in and no new password."],
  ["Open a room", "Give it a name, and a password if you like. It holds you and up to eight friends."],
  ["Send the link", "Friends open it in their browser and sign in too. Nobody installs anything."],
  ["Press play", "Choose a film from your laptop, or let everyone add songs. Turn on your camera if you want to see faces."],
];
const NOTES = [
  ["Is it really free?", "Yes. There is no paid plan, no trial and no advertising of ours. Songs from YouTube play in YouTube’s own player, which may show YouTube’s adverts."],
  ["What do I need?", "To show a film, Chrome or Edge on a computer. To watch or listen, an up-to-date browser on a phone, tablet or computer."],
  ["Why do I have to sign in?", "So that every person in a room is a real account, and someone who misbehaves can be kept out. Gmail and Google Workspace addresses work. Throwaway addresses don’t."],
  ["Will it always connect?", "Nearly everywhere at home. Some offices, schools and mobile networks block direct connections between people, and then a film or a camera can’t get through. Another network usually solves it."],
  ["What may I play?", "Films and songs you have the right to share with the people in your room. Scooch gives you the room, not the rights."],
];

// What someone sees before they have an account: what this is, how it works, and the way in.
export default function Front() {
  const problem = useProblem();
  return (
    <div data-app="movies" className="relative overflow-clip">
      <Light split className="!h-dvh [mask-image:linear-gradient(#000_55%,transparent)]" />
      <div className="absolute inset-x-0 top-0 h-dvh shade [--at:18%_48%] [mask-image:linear-gradient(#000_70%,transparent)] pointer-events-none" />
      <SiteNotice />
      <header className={`${WIDE} relative z-20 h-20 flex items-center justify-between gap-6`}>
        <p className="wide font-medium text-xl">scooch</p>
        <nav className="flex items-center gap-1 sm:gap-3 text-sm"><a href="#how" className="hidden sm:block px-3 py-2.5 text-ink/80 hover:text-ink">How it works</a><a href="#privacy" className="hidden sm:block px-3 py-2.5 text-ink/80 hover:text-ink">Your privacy</a><Enter short /></nav>
      </header>
      <main className="relative">
        <section className={`${WIDE} min-h-[calc(100dvh-5rem)] flex flex-col justify-center pt-6 pb-20`}>
          <h1 className="display text-[clamp(3rem,8.4vw,7.75rem)] max-w-[10ch]">Press play together.</h1>
          <p className="mt-6 text-lg sm:text-xl text-ink/85 max-w-[42ch] text-pretty">Watch films and play music with friends who are somewhere else. It all comes from your own device, so nothing is uploaded.</p>
          <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-4"><Enter /><span className="text-sm text-ink/75 max-w-[48ch]">Free. We only see your name and email address.</span></div>
          <div className="mt-4 max-w-md"><ErrorText>{problem}</ErrorText></div>
          <div className="mt-12 max-w-sm"><p className="mb-2.5 text-sm text-ink/80">Got an invite?</p><JoinByCode /></div>
        </section>

        <section aria-labelledby="films" className={`${WIDE} pt-10 sm:pt-16 pb-24 sm:pb-36`}>
          <div className="grid lg:grid-cols-[1.25fr_1fr] gap-x-16 gap-y-5 items-end mb-10 sm:mb-14">
            <h2 id="films" className="display text-4xl sm:text-6xl max-w-[13ch] text-balance">You press play. It plays for everyone.</h2>
            <p className="text-dim max-w-[46ch] text-pretty">That’s Scooch, for film nights. Pick a file on your laptop and friends watch it live, with their own subtitles, and with your faces and voices alongside if you want them. Try the button.</p>
          </div>
          <Together />
          <div className="mt-10"><Enter to="/movies">Watch a film</Enter></div>
        </section>

        <section data-app="music" aria-labelledby="songs" className="border-y border-line">
          <div className={`${WIDE} py-20 sm:py-32 grid lg:grid-cols-[1.35fr_1fr] gap-x-16 gap-y-10 items-center`}>
            <div className="grid grid-cols-3 gap-3">
              {[["garage", "col-span-3"], ["tunnel", ""], ["rain", ""], ["aurora", ""]].map(([id, size]) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={id} src={`/scenes/large/${id}.webp`} alt="" loading="lazy" width="960" height="540" className={`w-full object-cover rounded-[14px] brightness-90 saturate-[0.7] ${size ? "aspect-[2/1]" : "aspect-video"} ${size}`} />))}
            </div>
            <div>
              <h2 id="songs" className="sign text-5xl sm:text-7xl">OpenGarage</h2>
              <p className="mt-5 text-lg text-ink/85 max-w-[38ch] text-pretty">The same idea, for music. Everyone adds songs from their files or YouTube and votes on what comes next.</p>
              <p className="mt-4 text-dim max-w-[44ch] text-pretty">You all hear the same moment, and the room keeps time: its lights, its background and the look of your cameras follow the beat. Calm lights turns the flashing off.</p>
              <div className="mt-8"><Enter to="/music">Play music</Enter></div>
            </div>
          </div>
        </section>

        <section id="how" aria-labelledby="how-title" className={`${WIDE} py-20 sm:py-32 scroll-mt-4`}>
          <h2 id="how-title" className="display text-4xl sm:text-6xl">How an evening goes</h2>
          <ol className="mt-10 sm:mt-14 grid sm:grid-cols-2 lg:grid-cols-4 gap-x-10">{STEPS.map(([name, text], i) => (
            <li key={name} className="border-t border-line pt-5 pb-9"><p className="text-xl"><span className="text-dim tabular-nums">{i + 1}</span><span className="ml-3">{name}</span></p><p className="mt-2.5 text-dim text-pretty max-w-[40ch]">{text}</p></li>))}</ol>
        </section>

        <section id="privacy" aria-labelledby="privacy-title" className="bg-panel scroll-mt-4">
          <div className={`${WIDE} py-20 sm:py-28`}>
            <h2 id="privacy-title" className="display text-4xl sm:text-6xl max-w-[15ch] text-balance">We introduce you, then get out of the way</h2>
            <div className="mt-10 sm:mt-14 grid md:grid-cols-2 gap-x-16 gap-y-10">
              <Side title="Stays between you and your friends">Your films, your songs, your cameras and microphones, and everything you write in the chat. It travels directly from one browser to another, encrypted, and never reaches our server.</Side>
              <Side title="What we keep">Your name and email address, which browsers you’re signed in with, and the names of rooms while they’re open. You can sign out any device or delete your account yourself. <a href="/privacy" className="text-ink underline underline-offset-4 hover:no-underline">Read all of it</a></Side>
            </div>
          </div>
        </section>

        <GoodToKnow items={NOTES} />

        <section className={`${WIDE} pb-24 sm:pb-32`}>
          <div className="border-t border-line pt-12 sm:pt-16 flex flex-wrap items-end justify-between gap-x-12 gap-y-7"><h2 className="display text-4xl sm:text-6xl max-w-[12ch]">Who are you watching with?</h2><Enter /></div>
        </section>
      </main>
      <footer className="border-t border-line"><div className={`${WIDE} py-6`}><Foot /></div></footer>
    </div>
  );
}

const Side = ({ title, children }) => <div className="border-t border-line pt-5"><h3 className="text-xl">{title}</h3><p className="mt-2.5 text-dim leading-relaxed max-w-[54ch] text-pretty">{children}</p></div>;

// The way in: sign in first, then on to where you were going. Without login set up, it simply opens.
function Enter({ to = "/", short, children }) {
  const { loading, required, providers = [] } = useAccount(), small = short ? "!h-10 !px-4 text-sm" : to === "/" ? "!h-12 !px-6" : "";
  if (!loading && !required) return <a className={`${to === "/" ? "btn-main" : "btn-quiet"} ${small}`} href={to === "/" ? "/movies" : to}>{children ?? (short ? "Open" : "Open Scooch")}</a>;
  const ways = loading ? [{ id: "google", label: "Google" }] : providers;
  if (short || to !== "/") return <a className={`btn-quiet ${small}`} href={startAt(ways[0].id, to)}>{children ?? "Sign in"}</a>;
  return <span className="flex flex-wrap gap-3">{ways.map((p, i) => <a key={p.id} className={`${i ? "btn-quiet" : "btn-main"} ${small}`} href={startAt(p.id, to)}>Continue with {p.label}</a>)}</span>;
}
