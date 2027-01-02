// Finds YouTube and YouTube Music in whatever someone pastes: one link, several, or a whole message around them.
export const isVideo = (id) => typeof id === "string" && /^[\w-]{11}$/.test(id);

function read(text) {
  try {
    const url = new URL(/^https?:/i.test(text) ? text : `https://${text}`), host = url.hostname.toLowerCase().replace(/^(www|m|music|gaming)\./, "");
    if (host === "google.com" && url.searchParams.get("q")) return read(url.searchParams.get("q")); // a link copied from a search result
    if (!["youtu.be", "youtube.com", "youtube-nocookie.com"].includes(host)) return null;
    if (url.pathname === "/attribution_link") return read(`https://youtube.com${url.searchParams.get("u") ?? ""}`);
    const [, kind, id] = url.pathname.match(/^\/(shorts|embed|live|v|e|watch)\/([^/?&]+)/) ?? [];
    const video = host === "youtu.be" ? url.pathname.split("/")[1] : url.searchParams.get("v") ?? id, list = url.searchParams.get("list") ?? url.pathname.match(/^\/browse\/VL([\w-]+)/)?.[1];
    const found = { video: isVideo(video) ? video : null, list: /^[\w-]{10,}$/.test(list || "") ? list : null, tall: kind === "shorts" };
    return found.video || found.list ? found : null;
  } catch { return null; }
}

// Everything playable in the text: { videos: [{video, tall}], lists: [id] }. A song opened from a playlist means the song.
export function findLinks(text) {
  const videos = [], lists = [];
  for (const piece of text.split(/[\s,<>"']+/).filter(Boolean)) {
    const found = isVideo(piece) && /[\d_-]|[a-z][A-Z]/.test(piece) ? { video: piece } : /[./]/.test(piece) ? read(piece.replace(/[).;!]+$/, "")) : null;
    if (found?.video) { if (!videos.some((v) => v.video === found.video)) videos.push({ video: found.video, tall: Boolean(found.tall) }); }
    else if (found?.list && !lists.includes(found.list)) lists.push(found.list);
  }
  return { videos, lists };
}
