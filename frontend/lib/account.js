"use client";
import { useSyncExternalStore } from "react";
import { api } from "./api";

// Who is signed in, asked once per visit. `required` is false while the site runs without login.
let state = { loading: true }, asked = false, askedAt = 0;
const listeners = new Set();
const set = (next) => { state = next; listeners.forEach((fn) => fn()); };
const loading = { loading: true };

export async function refreshAccount() {
  set({ loading: true });
  try { set({ loading: false, ...(await api("/auth/me", { timeout: 30000 })) }); }
  catch (error) { set({ loading: false, error }); }
}
// Asks again without disturbing the page. You may have been signed out from another device or tab.
export async function recheckAccount() {
  askedAt = Date.now();
  try { set({ loading: false, ...(await api("/auth/me")) }); } catch {} // offline says nothing about who you are
}
const comeBack = () => { // an open room carries on by itself, so nothing may pull it away
  if (!document.hidden && Date.now() - askedAt > 60_000 && !location.pathname.startsWith("/r/")) recheckAccount();
};
export function useAccount() {
  return useSyncExternalStore((fn) => {
    listeners.add(fn);
    if (!asked) { asked = true; askedAt = Date.now(); refreshAccount(); document.addEventListener("visibilitychange", comeBack); }
    return () => listeners.delete(fn);
  }, () => state, () => loading);
}
export const signOut = async () => { await api("/auth/logout", { method: "POST" }); location.assign("/"); };
export const deleteAccount = async () => { await api("/auth/me", { method: "DELETE" }); location.assign("/"); };
