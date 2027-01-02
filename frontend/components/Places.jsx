"use client";
import { Logo } from "./base";
import { Light } from "./Light";

// Everything that isn't a room or a start page: signing in, joining, endings. A pane of glass over the app's light.
export function Scene({ title, children, app = "movies" }) {
  return (
    <div data-app={app} className="relative min-h-dvh flex flex-col overflow-clip">
      <Light app={app} />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
      <header className="relative h-20 shrink-0 px-5 sm:px-10 flex items-center"><Logo app={app} /></header>
      <main className="relative flex-1 grid place-items-center px-4 pb-24">
        <div data-lens="" className="pane relative w-full max-w-md overflow-hidden rounded-[32px]">
          <div className="space-y-5 bg-black/55 p-7 sm:p-9">
            <h1 className={`${app === "music" ? "sign text-5xl" : "display text-[2.6rem] !leading-[1.04]"} text-balance break-words`}>{title}</h1>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

export const Loading = ({ children = "One moment…" }) => (
  <main className="min-h-dvh grid place-content-center justify-items-center gap-7 text-dim"><span className="drop" aria-hidden="true" /><p role="status">{children}</p></main>
);
