"use client";
import { useSyncExternalStore } from "react";
import { api } from "./api";

// Who is signed in, asked once per visit. `required` is false while the site runs without login.
let state = { loading: true }, asked = false;
const listeners = new Set();
const set = (next) => { state = next; listeners.forEach((fn) => fn()); };
const loading = { loading: true };

export async function refreshAccount() {
  set({ loading: true });
  try { set({ loading: false, ...(await api("/auth/me", { timeout: 30000 })) }); }
  catch (error) { set({ loading: false, error }); }
}
export function useAccount() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    if (!asked) { asked = true; refreshAccount(); }
    return () => listeners.delete(fn);
  }, () => state, () => loading);
}
export const signOut = async () => { await api("/auth/logout", { method: "POST" }); location.assign("/"); };
export const deleteAccount = async () => { await api("/auth/me", { method: "DELETE" }); location.assign("/"); };
