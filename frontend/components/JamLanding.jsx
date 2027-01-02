"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { recheckAccount, useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { handOver } from "@/lib/handoff";
import { loadName, saveName, saveSeat } from "@/lib/identity";
import { ACCEPT_SONGS, MAX_QUEUE, songType } from "@/lib/music/rules";
import { Light } from "./Light";
import VariableProximity from "./react-bits/VariableProximity";
import { JoinByCode } from "./JoinByCode";
import { AccountMenu } from "./SignIn";
import { ErrorText, Field, Logo } from "./base";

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
    setSongs((s) => [...s, ...good].slice(0, MAX_QUEUE));
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const who = form.display_name.trim();
      const seat = await api("/rooms", { method: "POST", body: { kind: "music", display_name: who, name: form.name.trim() || `${who}'s garage`.slice(0, MAX_QUEUE), password: form.password || null } });
      saveName(who); saveSeat(seat);
      handOver(songs);
      router.push(`/r/${seat.code}`);
    } catch (err) { setError(err.message); setBusy(false); if (err.status === 401) recheckAccount(); }
  }

  return (
    <div className="relative min-h-dvh flex flex-col overflow-clip"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files); }}>
      <Light app="music" glow={busy || dragging || songs.length ? 1.7 : 1.3} className="[mask-image:linear-gradient(#000_78%,transparent)]" />
      <div className="absolute inset-0 shade [--at:10%_58%] pointer-events-none" />
      <header className="relative z-20 h-20 mx-auto w-full max-w-[86rem] px-5 sm:px-10 flex items-center justify-between gap-4"><Logo app="music" /><div className="flex items-center gap-3"><div className="hidden sm:block"><JoinByCode /></div><AccountMenu /></div></header>
      <main className="relative flex-1 flex flex-col justify-center mx-auto w-full max-w-[86rem] px-5 sm:px-10 pb-12 pt-6">
        <h1 className="display text-[clamp(3.75rem,9.5vw,8.5rem)] !leading-[0.9] max-w-[3.8em]">
          <VariableProximity label={dragging ? "Drop them here." : "Pull up. Press play."} className="display !leading-[0.9]" fromFontVariationSettings="'wght' 450, 'wdth' 86" toFontVariationSettings="'wght' 250, 'wdth' 86" radius={200} falloff="gaussian" />
        </h1>
        <p className="mt-6 text-lg text-ink/80 max-w-[44ch] text-pretty">Open a room and send the link. Everyone adds songs from their own phone or laptop, you all hear the same moment, and the lights follow it.</p>
        <form onSubmit={submit} aria-label="Your room" data-lens="" className="pane mt-9 max-w-4xl overflow-hidden rounded-[24px]"><div className="bg-black/30 p-5 sm:p-7">
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label="Your name" required maxLength={32} autoComplete="nickname" {...bind("display_name")} />
            <Field label="Room name" hint="optional" maxLength={60} placeholder="Sunday garage" {...bind("name")} />
            <Field label="Password" hint="optional" type="password" maxLength={128} autoComplete="new-password" {...bind("password")} />
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button className="btn-main !h-12 !px-6 w-full sm:w-auto" disabled={busy}>{busy ? "Opening…" : "Open the garage"}</button>
            <button type="button" className="btn-quiet !h-12 w-full sm:w-auto" onClick={() => picker.current.click()}>{songs.length ? `${songs.length} ${songs.length === 1 ? "song" : "songs"} ready, add more` : "Bring songs from this device"}</button>
            <ErrorText>{error}</ErrorText>
          </div>
          <input ref={picker} type="file" multiple accept={ACCEPT_SONGS} className="hidden" aria-label="Choose songs" onChange={(e) => { choose(e.target.files); e.target.value = ""; }} />
        </div></form>
      </main>
    </div>
  );
}
