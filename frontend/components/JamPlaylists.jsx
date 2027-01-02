"use client";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { playlists } from "@/lib/music/playlists";
import { Confirm, ErrorText, Icon, Spinner } from "./base";

const count = (n) => `${n} ${n === 1 ? "song" : "songs"}`;

// Save what's chosen (or everything in the room) under a name, new or existing.
export function SavePlaylist({ session, chosen, onDone }) {
  const [lists, setLists] = useState([]), [into, setInto] = useState(""), [name, setName] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useEffect(() => { playlists.all().then(setLists, (e) => setError(e.message)); }, []);
  async function save(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const { kept, left } = await session.music.savePlaylist(into ? lists.find((l) => l.id === into) : { name }, chosen);
      toast.success("Playlist saved", { description: `${count(kept)} in it.${left ? ` ${count(left)} that other people brought as files stayed out.` : ""}` });
      onDone();
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <form onSubmit={save} className="mx-3 mb-3 shrink-0 space-y-3 rounded-[16px] bg-white/6 p-4">
      <p className="font-medium">Save {count(chosen.length)} as a playlist</p>
      {lists.length > 0 && <select aria-label="Save into" className="field !h-10 !text-sm [&>option]:bg-[#1d1511]" value={into} onChange={(e) => setInto(e.target.value)}><option value="">A new playlist</option>{lists.map((l) => <option key={l.id} value={l.id}>Add to {l.name}</option>)}</select>}
      {!into && <input className="field !h-10 !text-sm" aria-label="Playlist name" placeholder="Late drives" required maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
      <ErrorText>{error}</ErrorText>
      <div className="flex gap-2"><button className="btn-main !h-10 flex-1 text-sm" disabled={busy}>{busy ? "Saving…" : "Save playlist"}</button><button type="button" className="btn-quiet !h-10 text-sm" onClick={onDone}>Cancel</button></div>
    </form>
  );
}

export function Playlists({ session, state, connected, onClose }) {
  const { jam } = state, everything = [...(jam.now ? [jam.now.song] : []), ...jam.queue];
  const [lists, setLists] = useState(null), [open, setOpen] = useState(null), [saving, setSaving] = useState(false), [deleting, setDeleting] = useState(null), [error, setError] = useState("");
  const load = () => playlists.all().then((all) => { setLists(all); setOpen((o) => o && all.find((l) => l.id === o.id)); }, (e) => { setLists([]); setError(e.message); });
  useEffect(() => { load(); }, []);
  const add = async (songs) => { setError(""); try { const n = await session.music.addSaved(songs); toast.success(`${count(n)} added`); } catch (e) { setError(e.message); } };
  const without = async (i) => { await playlists.save({ ...open, songs: open.songs.filter((_, j) => j !== i) }).catch((e) => setError(e.message)); load(); };
  return (
    <section aria-label="Playlists" className="flex-1 min-h-0 flex flex-col">
      <div className="shrink-0 flex items-center gap-1 pl-2 pr-3 pb-2">
        <button className="icon-btn" aria-label={open ? "Back to playlists" : "Back to the queue"} onClick={() => (open ? setOpen(null) : onClose())}><Icon name="back" size={18} /></button>
        <h3 className="flex-1 min-w-0 truncate font-semibold">{open?.name ?? "Playlists"}</h3>
        {open && <><button className="btn-quiet !h-9 !px-3.5 text-sm" disabled={!connected || !open.songs.length} onClick={() => add(open.songs)}>Add all</button>
          <button className="h-9 px-2 text-sm text-dim hover:text-bad" onClick={() => setDeleting(open)}>Delete</button></>}
      </div>
      <div className="px-4 empty:hidden"><ErrorText>{error}</ErrorText></div>
      {saving ? <SavePlaylist session={session} chosen={everything} onDone={() => { setSaving(false); load(); }} />
        : !open && everything.length > 0 && <div className="shrink-0 px-4 pb-3"><button className="btn-quiet w-full" onClick={() => setSaving(true)}><Icon name="plus" size={18} />Save what’s in the room</button></div>}
      <ul className="flex-1 min-h-0 overflow-y-auto px-2 pb-4">
        {!lists && <li className="p-3"><Spinner /></li>}
        {lists && !open && lists.map((l) => (
          <li key={l.id} className="flex items-center gap-2 rounded-[16px] px-2 py-1.5 hover:bg-white/8">
            <button className="min-w-0 flex-1 py-1 text-left" onClick={() => setOpen(l)}><span className="block truncate font-medium">{l.name}</span><span className="block text-sm text-dim">{count(l.songs.length)}</span></button>
            <button className="btn-quiet !h-10 !px-3.5 text-sm" aria-label={`Add all of ${l.name}`} disabled={!connected || !l.songs.length} onClick={() => add(l.songs)}>Add all</button></li>))}
        {lists && !open && !lists.length && <li className="px-2 py-5 text-dim text-pretty">No playlists yet. Save what’s in the room, or select songs in the queue and save those.</li>}
        {open?.songs.map((s, i) => (
          <li key={s.file ?? s.video} className="flex items-center gap-1 rounded-[16px] px-2 py-1.5 hover:bg-white/8">
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{s.title}</p><p className="truncate text-sm text-dim">{[s.artist, s.video ? "YouTube" : "File"].filter(Boolean).join(", ")}</p></div>
            <button className="icon-btn" aria-label={`Take ${s.title} out of the playlist`} title="Take out" onClick={() => without(i)}><Icon name="close" size={16} /></button>
            <button className="icon-btn !bg-white/8 hover:!bg-white/16" aria-label={`Add ${s.title}`} disabled={!connected} onClick={() => add([s])}><Icon name="plus" size={18} /></button></li>))}
      </ul>
      <p className="shrink-0 px-4 pb-4 text-sm text-dim text-pretty">Playlists stay in this browser, with copies of your own files. Nobody else sees them.</p>
      <Confirm open={Boolean(deleting)} onOpenChange={(o) => !o && setDeleting(null)} title={`Delete “${deleting?.name}”?`} action="Delete playlist" onConfirm={async () => { await playlists.remove(deleting.id); setOpen(null); load(); }}>Its copies of your files go too. The originals on your computer stay where they are.</Confirm>
    </section>
  );
}
