"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function JoinByCode() {
  const router = useRouter();
  const [error, setError] = useState("");
  function submit(e) {
    e.preventDefault();
    const text = new FormData(e.currentTarget).get("code").trim().toLowerCase();
    const code = text.match(/\/r\/([a-z0-9]+)/)?.[1] ?? text.replace(/[\s-]/g, "");
    if (!/^[a-z0-9]{8}$/.test(code)) return setError("Room codes have 8 letters and numbers.");
    router.push(`/r/${code}`);
  }
  return (
    <form onSubmit={submit} className="relative flex gap-1.5">
      <input name="code" aria-label="Room code or link" placeholder="Room code or link" className="field !h-10 !text-sm w-36 sm:w-52" required
        autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={() => setError("")} />
      <button className="btn-quiet !h-10 !text-sm">Join</button>
      {error && <p role="alert" className="absolute right-0 top-12 text-sm text-bad whitespace-nowrap">{error}</p>}
    </form>
  );
}
