// Whose site this is, at the bottom of every page that isn't a room.
export const SOURCE = "https://github.com/dhrumilrupakar/scooch";
export const Foot = () => (
  <div className="flex w-full flex-wrap items-center justify-between gap-x-10 gap-y-1 text-sm text-dim">
    <p className="py-2 text-pretty">© 2027 Dhrumil Rupakar. Scooch™ is a trademark of Dhrumil Rupakar.</p>
    <nav className="flex flex-wrap gap-x-6">{[["/privacy", "Privacy"], ["/copyright", "Copyright"], [SOURCE, "Source code"]].map(([url, name]) => <a key={url} href={url} className="py-2 hover:text-ink">{name}</a>)}</nav>
  </div>
);
