"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { handOver } from "@/lib/handoff";
import { loadName, saveName, saveSeat } from "@/lib/identity";
import { ACCEPT_SONGS, songType } from "@/lib/music/rules";
import { GarageDoor } from "./Doors";
import { JoinByCode } from "./JoinByCode";
import { AccountMenu } from "./SignIn";
import { ErrorText, Field, Logo } from "./ui";

export default function JamLanding() {
  const router = useRouter(), { user } = useAccount();
  const picker = useRef(null);
  const [songs, setSongs] = useState([]);
  const [form, setForm] = useState({ display_name: "", name: "", password: "" });
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const bind = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });
  useEffect(() => { setForm((f) => ({ ...f, display_name: f.display_name || loadName() || user?.name || "" })); }, [user]);

  function choose(files) {
    const good = [...files].filter((f) => songType(f.name));
    setError(good.length < files.length ? "Some files were left out. MP3, M4A, FLAC, WAV and OGG work." : "");
    setSongs((s) => [...s, ...good].slice(0, 60));
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const who = form.display_name.trim();
      const seat = await api("/rooms", { method: "POST", body: { kind: "music", display_name: who, name: form.name.trim() || `${who}'s garage`.slice(0, 60), password: form.password || null } });
      saveName(who); saveSeat(seat);
      handOver(songs);
      router.push(`/r/${seat.code}`);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  return (
    <div className="relative min-h-dvh flex flex-col bg-[#0d0704] overflow-clip"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files); }}>
      <GarageDoor open={busy || dragging || songs.length > 0} />
      <div className="absolute inset-0 bg-gradient-to-t from-[#0d0704] via-[#0d0704]/55 to-transparent" />
      <header className="relative z-20 h-20 px-5 sm:px-8 flex items-center justify-between gap-4"><Logo app="music" /><div className="flex items-center gap-2"><JoinByCode /><AccountMenu /></div></header>
      <main className="relative flex-1 flex flex-col justify-end mx-auto w-full max-w-6xl px-5 sm:px-8 pb-10 pt-32">
        <h1 className="sign text-[clamp(3.25rem,9vw,7.500rem)] !leading-[0.92] max-w-[10ch]">Pull up. Press play.</h1>
        <p className="mt-4 text-lg text-white/80 max-w-[50ch] text-pretty">Open a room, send the link, and everyone queues songs from their own phone or laptop. You all hear the same moment, and the lights follow it.</p>
        <form onSubmit={submit} className="mt-8 max-w-3xl">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="sm:flex-1"><Field label="Your name" required maxLength={32} autoComplete="nickname" {...bind("display_name")} /></div>
            <button type="button" className="btn-quiet" onClick={() => picker.current.click()}>{songs.length ? `${songs.length} ${songs.length === 1 ? "song" : "songs"} ready` : "Bring songs"}</button>
            <button className="btn-main" disabled={busy}>{busy ? "Opening…" : "Open the garage"}</button>
          </div>
          <input ref={picker} type="file" multiple accept={ACCEPT_SONGS} className="hidden" aria-label="Choose songs" onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
          <details className="mt-3"><summary className="inline-block text-sm text-white/70 hover:text-ink">Room name and password</summary>
            <div className="grid sm:grid-cols-2 gap-3 pt-3"><Field label="Room name" maxLength={60} placeholder="Sunday garage" {...bind("name")} /><Field label="Password" type="password" maxLength={128} autoComplete="new-password" {...bind("password")} /></div></details>
          <div className="mt-3"><ErrorText>{error}</ErrorText></div>
        </form>
      </main>
    </div>
  );
}
