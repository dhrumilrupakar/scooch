import { Logo } from "./base";
import { Foot } from "./Foot";

// A page of plain writing: a title, the short version, then the parts.
export function Page({ title, short, parts }) {
  return (
    <div data-app="movies" className="min-h-dvh mx-auto max-w-3xl px-5">
      <main className="py-8">
        <Logo />
        <h1 className="display mt-16 text-[clamp(2.6rem,9vw,5rem)] text-balance">{title}</h1>
        <p className="mt-5 text-lg text-dim text-pretty">{short}</p>
        <dl className="mt-10">{parts.map(([name, text, links]) => (
          <div key={name} className="py-6 border-t border-line"><dt className="text-lg font-medium">{name}</dt><dd className="mt-1.5 text-dim leading-relaxed max-w-[65ch] text-pretty">{text}{links && <span className="mt-2 flex flex-wrap gap-x-5">{links.map(([label, url]) => <a key={url} href={url} className="underline underline-offset-4 hover:text-ink">{label}</a>)}</span>}</dd></div>))}</dl>
      </main>
      <footer className="border-t border-line py-6"><Foot /></footer>
    </div>
  );
}
