// Someone's own YouTube: their playlists, liked videos, and search. Google hands the key straight to
// this tab. It allows looking only, lives in memory, and never reaches our server or anyone in the room.
const LIBRARY = "https://accounts.google.com/gsi/client", API = "https://www.googleapis.com/youtube/v3/", SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
let loading, key = null;

export const loadGoogle = () => (loading ??= new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement("script"), { src: LIBRARY, onload: resolve,
    onerror: () => { loading = null; reject(new Error("Google's sign-in didn't load. An ad blocker or your network may be stopping it.")); } }));
}));

export const connected = () => Boolean(key && key.until > Date.now());

// Has to follow a click directly, or the browser blocks the window. Load the library beforehand.
export function connect(clientId) {
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) return reject(new Error("Google's sign-in is still loading. Try again in a moment."));
    window.google.accounts.oauth2.initTokenClient({
      client_id: clientId, scope: SCOPE,
      callback: (answer) => {
        if (answer.error) return reject(new Error(answer.error === "access_denied" ? "YouTube wasn't connected." : "Google didn't allow that. Try again."));
        if (!window.google.accounts.oauth2.hasGrantedAllScopes(answer, SCOPE)) return reject(new Error("Leave the YouTube box ticked in Google's window, or we can't see your playlists."));
        key = { token: answer.access_token, until: Date.now() + (Number(answer.expires_in) - 60) * 1000 };
        resolve();
      },
      error_callback: ({ type }) => reject(new Error(type === "popup_failed_to_open" ? "Your browser blocked Google's window. Allow pop-ups for this site and try again." : "YouTube wasn't connected.")),
    }).requestAccessToken();
  });
}
export function disconnect() {
  if (key) window.google?.accounts.oauth2.revoke(key.token, () => {});
  key = null;
}

async function ask(what, query) {
  if (!connected()) { key = null; throw Object.assign(new Error("Connect YouTube again to go on."), { expired: true }); }
  let response;
  try { response = await fetch(`${API}${what}?${new URLSearchParams(query)}`, { headers: { Authorization: `Bearer ${key.token}` } }); }
  catch { throw new Error("YouTube didn't answer. Check your connection."); }
  if (response.ok) return response.json();
  const reason = (await response.json().catch(() => null))?.error?.errors?.[0]?.reason ?? "";
  if (response.status === 401) { key = null; throw Object.assign(new Error("Connect YouTube again to go on."), { expired: true }); }
  if (/quota|rateLimit/i.test(reason) || response.status === 429) throw new Error(what === "search" ? "Searches have run out for today. Your playlists and pasted links still work." : "YouTube's limit for today is used up. Pasted links still work.");
  if (reason === "channelNotFound") return { items: [] }; // a Google account that never used YouTube
  throw new Error("YouTube couldn't show that. Try again.");
}

// The API writes titles for web pages, with &amp; and friends.
const plain = (text) => new DOMParser().parseFromString(text || "", "text/html").documentElement.textContent;
const entry = (video, s, channel) => ({ video, title: plain(s.title), artist: plain(channel).replace(/ - Topic$/, ""), image: s.thumbnails?.default?.url });

export async function playlists(page) {
  const { items, nextPageToken } = await ask("playlists", { part: "snippet,contentDetails", mine: true, maxResults: 50, ...(page && { pageToken: page }) });
  return { next: nextPageToken, items: items.map((p) => ({ id: p.id, title: p.snippet.title, count: p.contentDetails.itemCount, image: p.snippet.thumbnails?.default?.url })) };
}
export async function videosIn(playlist, page) {
  const { items, nextPageToken } = await ask("playlistItems", { part: "snippet", playlistId: playlist, maxResults: 50, ...(page && { pageToken: page }) });
  return { next: nextPageToken, items: items.filter((i) => i.snippet.videoOwnerChannelTitle) // private and deleted ones have no owner
    .map((i) => entry(i.snippet.resourceId.videoId, i.snippet, i.snippet.videoOwnerChannelTitle)) };
}
export async function liked(page) {
  const { items, nextPageToken } = await ask("videos", { part: "snippet,status", myRating: "like", maxResults: 50, ...(page && { pageToken: page }) });
  return { next: nextPageToken, items: items.filter((v) => v.status?.embeddable !== false).map((v) => entry(v.id, v.snippet, v.snippet.channelTitle)) };
}
export async function search(words) {
  const { items } = await ask("search", { part: "snippet", q: words, type: "video", videoEmbeddable: true, maxResults: 20 });
  return { items: items.map((i) => entry(i.id.videoId, i.snippet, i.snippet.channelTitle)) };
}
