"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "./base";
import { JoinByCode } from "./JoinByCode";
import { Cinema, GarageDoor } from "./Places";
import { AccountMenu, SiteNotice } from "./SignIn";

// Two rooms side by side. Whichever you lean towards wakes up: the screen brightens, the garage door rolls up.
export default function Doors() {
  const [near, setNear] = useState(null);
  useEffect(() => { api("/health", { timeout: 30000 }).catch(() => {}); }, []); // wakes an idle server before it is needed
  const lean = (which) => ({ onPointerEnter: () => setNear(which), onPointerLeave: () => setNear(null), onFocus: () => setNear(which), onBlur: () => setNear(null) });
  return (
    <div data-app="movies" className="min-h-dvh flex flex-col">
      <SiteNotice />
      <header className="shrink-0 px-5 sm:px-8 pt-5 pb-5 flex items-start justify-between gap-6">
        <div><p className="wide font-bold text-[19px]">scooch</p>
          <h1 className="mt-1.5 text-lg sm:text-xl font-medium text-white/85 text-balance" style={{ fontStretch: "100%" }}>Watch films and play music with friends, wherever they are.</h1></div>
        <AccountMenu />
      </header>
      <main className="flex-1 grid md:grid-cols-2 gap-2 px-2">
        <Door href="/movies" {...lean("movies")} place={<Cinema bright={near === "movies"} />} shade="from-[#07080c]" action="Watch a film"
          name={<span className="wide text-4xl sm:text-5xl xl:text-6xl font-semibold">Scooch</span>}>Play a film from your laptop. Everyone sees it at once, and you can see each other.</Door>
        <Door app="music" href="/music" {...lean("music")} place={<GarageDoor open={near === "music"} />} shade="from-[#0d0704]" action="Play music"
          name={<span className="sign text-5xl sm:text-6xl xl:text-7xl">OpenGarage</span>}>Everyone adds songs from their own phone or laptop. The room moves with the music.</Door>
      </main>
      <section aria-label="Join a room" className="shrink-0 px-5 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-x-10 gap-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 w-full sm:w-auto"><h2 className="font-semibold" style={{ fontStretch: "100%", letterSpacing: 0 }}>Got an invite?</h2><JoinByCode /></div>
        <nav className="flex gap-6 text-sm text-dim"><a href="/privacy" className="py-2 hover:text-ink">Privacy</a><a href="https://github.com/dhrumilrupakar/scooch" className="py-2 hover:text-ink">Source code</a></nav>
      </section>
    </div>
  );
}

function Door({ href, app, place, shade, name, action, children, ...lean }) {
  return (
    <Link href={href} data-app={app} {...lean} className="group relative flex min-h-[38dvh] overflow-hidden rounded-2xl outline-offset-[-4px]">
      {place}
      <div className={`relative mt-auto w-full p-6 sm:p-9 pt-28 bg-gradient-to-t ${shade} via-black/55 to-transparent`}>
        <h2 className="!tracking-normal">{name}</h2>
        <p className="mt-2 text-white/80 max-w-[38ch] text-pretty">{children}</p>
        <span className="btn-main mt-5 group-hover:opacity-100">{action}<span className="transition-transform duration-200 group-hover:translate-x-0.5"><Icon name="send" size={18} /></span></span>
      </div>
    </Link>
  );
}
