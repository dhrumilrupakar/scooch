"use client";
import { useEffect, useState } from "react";
import { recheckAccount, useAccount } from "@/lib/account";
import { api } from "@/lib/api";
import { HostSession } from "@/lib/host";
import { JamGuest } from "@/lib/music/guest";
import { JamHost } from "@/lib/music/host";
import { claimSeat, clearSeat, clearViewerSeat, loadName, loadSeat, saveName, saveSeat } from "@/lib/identity";
import { canHost } from "@/lib/media";
import { ViewerSession } from "@/lib/viewer";
import JamRoom from "./JamRoom";
import Room from "./Room";
import { SignedIn } from "./SignIn";
import { ErrorText, Field } from "./base";
import { Loading, Scene } from "./Places";

// Decides what to show for a room link: the join form, the room itself, or why neither is possible.
export default function RoomGate({ code }) { return <SignedIn><Gate code={code} /></SignedIn>; }

const KINDS = { movie: { host: HostSession, viewer: ViewerSession }, music: { host: JamHost, viewer: JamGuest } };

function Gate({ code }) {
  const [seat, setSeat] = useState(undefined); // undefined = still looking
  const [session, setSession] = useState(null);
  const [blocked, setBlocked] = useState(null);

  useEffect(() => setSeat(loadSeat(code)), [code]);

  useEffect(() => {
    if (!seat) return;
    let cancelled = false, release, active;
    (async () => {
      if (!("RTCPeerConnection" in window)) return setBlocked("unsupported");
      if (seat.role === "host" && seat.kind !== "music" && !canHost()) return setBlocked("cant-host");
      release = await claimSeat(seat.id);
      if (cancelled) return release?.();
      if (!release) {
        if (seat.role === "host") return setBlocked("other-tab");
        clearViewerSeat(code); // a duplicated tab gets its own seat
        return setSeat(null);
      }
      active = new KINDS[seat.kind ?? "movie"][seat.role](seat);
      active.start();
      setSession(active);
    })();
    return () => { cancelled = true; active?.stop(); release?.(); setSession(null); };
  }, [seat, code]);

  if (blocked === "other-tab")
    return <Scene title="You're hosting this room in another tab"><p className="text-dim">Go back to that tab to control what plays. To see what your friends see, join here as a guest.</p>
      <button className="btn-main w-full" onClick={() => { setBlocked(null); setSeat(null); }}>Join as a guest</button></Scene>;
  if (blocked === "cant-host")
    return <Scene title="This browser can't stream files"><p className="text-dim">Create the room from Chrome or Edge on a computer. You can still watch other people's rooms here.</p><a href="/" className="btn-quiet">Back to start</a></Scene>;
  if (blocked === "unsupported")
    return <Scene title="This browser can't open rooms"><p className="text-dim">Open the link in an up-to-date Chrome, Edge, Firefox or Safari.</p></Scene>;
  if (seat === null) return <JoinForm code={code} onSeat={(s) => { saveSeat(s); setSeat(s); }} />;
  if (!session) return <Loading>Opening the room…</Loading>;
  const Kind = seat.kind === "music" ? JamRoom : Room;
  return <Kind session={session} onEnded={() => (seat.role === "host" ? clearSeat : clearViewerSeat)(code)} />;
}

function JoinForm({ code, onSeat }) {
  const { user } = useAccount();
  const [info, setInfo] = useState(null);
  const [failure, setFailure] = useState(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () => { setFailure(null); api(`/rooms/${encodeURIComponent(code)}`).then(setInfo, setFailure); };
  useEffect(() => { setName(loadName() || user?.name || ""); load(); }, [code]); // eslint-disable-line

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const seat = await api(`/rooms/${code}/join`, { method: "POST", body: { display_name: name.trim(), password: password || null } });
      saveName(name.trim());
      onSeat(seat);
    } catch (err) { setError(err.message); setBusy(false); if (err.status === 401) recheckAccount(); }
  }

  if (failure?.status === 404)
    return <Scene title="This room has closed"><p className="text-dim">Check the link with whoever sent it, or start a room of your own.</p><a className="btn-main" href="/">Start a room</a></Scene>;
  if (failure) return <Scene title="Couldn't open the room"><p className="text-dim">{failure.message}</p><button className="btn-main" onClick={load}>Try again</button></Scene>;
  if (!info) return <Loading>Finding the room…</Loading>;
  return (
    <Scene title={`Join “${info.name}”`} app={info.kind === "music" ? "music" : "movies"}>
      <p className="text-dim">{info.host_name} is {info.kind === "music" ? "playing music" : "showing a film"} and saved you a spot.{!info.host_online && " They’re away right now, but you can wait inside."}</p>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Your name" required maxLength={32} autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} />
        {info.has_password && <Field label="Room password" type="password" required autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />}
        <ErrorText>{error}</ErrorText>
        <button className="btn-main w-full" disabled={busy}>{busy ? "Joining…" : "Join room"}</button>
      </form>
    </Scene>
  );
}
