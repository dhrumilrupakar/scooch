"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Icon } from "./base";
import { JoinByCode } from "./JoinByCode";
import { Light } from "./Light";
import { AccountMenu, SiteNotice } from "./SignIn";

// Two panes of glass over one body of light. Whichever you lean towards, the light flows to that side.
export default function Doors() {
  const [near, setNear] = useState(0);
  useEffect(() => { api("/health", { timeout: 30000 }).catch(() => {}); }, []); // wakes an idle server before it is needed
  const lean = (side) => ({ onPointerEnter: () => setNear(side), onPointerLeave: () => setNear(0), onFocus: () => setNear(side), onBlur: () => setNear(0) });
  return (
    <div data-app="movies" className="relative min-h-dvh flex flex-col overflow-clip">
      <Light split near={near} />
      <div className="absolute inset-0 shade [--at:20%_38%] pointer-events-none" />
      <SiteNotice />
      <header className="relative z-20 shrink-0 h-20 px-5 sm:px-10 flex items-center justify-between gap-6">
        <p className="wide font-semibold text-xl">scooch</p>
        <div className="flex items-center gap-3"><div className="hidden md:block"><JoinByCode /></div><AccountMenu /></div>
      </header>
      <main className="relative flex-1 flex flex-col justify-end px-3 sm:px-6">
        <div className="px-2 sm:px-4 pt-8 pb-8 sm:pb-12 my-auto">
          <h1 className="display text-[clamp(3.25rem,9.5vw,8.5rem)] max-w-[10ch]">Press play together.</h1>
          <p className="mt-5 text-lg sm:text-xl text-white/85 max-w-[40ch] text-pretty">Watch films and play music with friends, wherever they are.</p>
        </div>
        <div className="grid md:grid-cols-2 gap-3 sm:gap-4">
          <Door href="/movies" {...lean(-1)} action="Watch a film" name="Scooch">Play a film from your laptop. Everyone sees it at once, and you can see each other.</Door>
          <Door href="/music" app="music" {...lean(1)} action="Play music" name="OpenGarage">Everyone adds songs from their own phone or laptop. The room moves with the music.</Door>
        </div>
      </main>
      <footer className="relative shrink-0 px-5 sm:px-10 py-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-3">
        <div className="md:hidden w-full"><p className="mb-2 font-medium">Got an invite?</p><JoinByCode /></div>
        <nav className="flex gap-6 text-sm text-white/75"><a href="/privacy" className="py-2 hover:text-white">Privacy</a><a href="https://github.com/dhrumilrupakar/scooch" className="py-2 hover:text-white">Source code</a></nav>
      </footer>
    </div>
  );
}

function Door({ href, app, name, action, children, ...lean }) {
  return (
    <Link href={href} data-app={app} data-lens="" {...lean} className="pane group relative flex flex-col sm:flex-row md:flex-col xl:flex-row xl:items-end justify-between gap-5 rounded-[32px] !bg-transparent p-6 sm:p-8 min-h-[13rem] transition-transform duration-700 ease-out hover:-translate-y-1">
      <span aria-hidden="true" className="absolute inset-0 rounded-[32px] bg-gradient-to-t from-black/60 to-black/10" />
      <span className="relative block self-end sm:self-auto md:self-start xl:self-end w-full">
        <h2 className={app ? "sign text-5xl sm:text-6xl" : "display text-[2.6rem] sm:text-[3.3rem]"}>{name}</h2>
        <span className="mt-3 block text-white/85 max-w-[36ch] text-pretty">{children}</span></span>
      <span className="btn-main relative shrink-0 self-start sm:self-end md:self-start xl:self-end">{action}<span className="transition-transform duration-500 ease-out group-hover:translate-x-1"><Icon name="send" size={18} /></span></span>
    </Link>
  );
}
