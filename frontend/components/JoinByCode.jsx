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
    <form onSubmit={submit} className="glass-deep relative flex flex-1 sm:flex-none items-center gap-1 rounded-full p-1">
      <input name="code" aria-label="Room code or link" placeholder="Room code or link" className="min-w-0 flex-1 sm:w-48 h-10 rounded-full bg-transparent px-4 text-base placeholder:text-white/75" required
        aria-describedby={error ? "code-problem" : undefined} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={() => setError("")} />
      <button className="btn-quiet !h-10">Join</button>
      {error && <p id="code-problem" role="alert" className="absolute z-30 left-0 bottom-full mb-2 md:bottom-auto md:top-full md:mt-2 glass-deep rounded-full px-4 py-2 text-sm text-bad whitespace-nowrap">{error}</p>}
    </form>
  );
}
