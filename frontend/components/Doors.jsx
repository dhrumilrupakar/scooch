"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { JoinByCode } from "./JoinByCode";
import { Light } from "./Light";
import { AccountMenu, SiteNotice } from "./SignIn";

// Two names over one body of dark liquid. Whichever you lean towards, the light drifts to that side.
export default function Doors() {
  const [near, setNear] = useState(0);
  useEffect(() => { api("/health", { timeout: 30000 }).catch(() => {}); }, []); // wakes an idle server before it is needed
  const lean = (side) => ({ onPointerEnter: () => setNear(side), onPointerLeave: () => setNear(0), onFocus: () => setNear(side), onBlur: () => setNear(0) });
  return (
    <div data-app="movies" className="relative min-h-dvh flex flex-col overflow-clip">
      <Light split near={near} />
      <div className="absolute inset-0 shade [--at:20%_38%] pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-[24rem] bg-gradient-to-t from-bg/75 via-bg/50 to-transparent pointer-events-none" />
      <SiteNotice />
      <header className="relative z-20 shrink-0 h-20 px-5 sm:px-10 flex items-center justify-between gap-6">
        <p className="wide font-medium text-xl">scooch</p>
        <div className="flex items-center gap-3"><div className="hidden md:block"><JoinByCode /></div><AccountMenu /></div>
      </header>
      <main className="relative flex-1 flex flex-col justify-end px-5 sm:px-10">
        <div className="pt-8 pb-8 sm:pb-12 my-auto">
          <h1 className="display text-[clamp(2.9rem,6.6vw,6rem)] max-w-[11ch]">Press play together.</h1>
          <p className="mt-5 text-lg text-ink/80 max-w-[40ch] text-pretty">Watch films and play music with friends, wherever they are.</p>
        </div>
        <div className="grid md:grid-cols-2 border-t border-line">
          <Door href="/movies" {...lean(-1)} action="Watch a film" name="Scooch">Play a film from your laptop. Everyone sees it at once, and you can see each other.</Door>
          <Door href="/music" app="music" {...lean(1)} action="Play music" name="OpenGarage">Everyone adds songs from their own phone or laptop. The room moves with the music.</Door>
        </div>
      </main>
      <footer className="relative shrink-0 px-5 sm:px-10 py-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
        <div className="md:hidden w-full"><p className="mb-2 font-medium">Got an invite?</p><JoinByCode /></div>
        <nav className="flex gap-6 text-sm text-dim"><a href="/privacy" className="py-2 hover:text-ink">Privacy</a><a href="https://github.com/dhrumilrupakar/scooch" className="py-2 hover:text-ink">Source code</a></nav>
      </footer>
    </div>
  );
}

function Door({ href, app, name, action, children, ...lean }) {
  return (
    <Link href={href} data-app={app} {...lean} className="group relative flex items-end justify-between gap-6 !bg-transparent py-7 sm:py-9 max-md:not-first:border-t md:not-first:border-l border-line md:not-first:pl-10 md:first:pr-10">
      <span className="block min-w-0">
        <h2 className={app ? "sign text-[2.6rem] sm:text-5xl" : "display text-4xl sm:text-[2.75rem]"}>{name}</h2>
        <span className="mt-2.5 block text-ink/75 max-w-[38ch] text-pretty transition-colors duration-500 group-hover:text-ink">{children}</span></span>
      <span className="btn-quiet shrink-0 group-hover:!bg-ink group-hover:!text-bg">{action}</span>
    </Link>
  );
}
