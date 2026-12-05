// Netlify Function: finds long, embeddable YouTube videos (free movies) for the Free Movie Theater.
// Set YT_KEY in Netlify > Project configuration > Environment variables (a YouTube Data API v3 key).
const dec = s => String(s || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export default async (req) => {
  const key = process.env.YT_KEY;
  const out = (body, status = 200, age = 0) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": age ? "public, max-age=" + age : "no-store" } });
  if (!key) return out({ items: [], error: "no_key" }, 500);
  const q = (new URL(req.url).searchParams.get("q") || "").replace(/[^\p{L}\p{N} '\-:&!?.,]/gu, " ").trim().slice(0, 60);
  const anime = new URL(req.url).searchParams.get("kind") === "anime";
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  const p = { part: "snippet", type: "video", videoDuration: "long", videoEmbeddable: "true", safeSearch: "moderate", regionCode: "US", relevanceLanguage: "en", maxResults: "40", q: anime ? (q ? q + " anime" : "anime") + " full episode" : (q || "free full movie") + " full movie", key };
  if (!q) p.order = "viewCount";
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const items = (d.items || []).filter(x => x.id && /^[A-Za-z0-9_-]{11}$/.test(x.id.videoId || ""))
      .map(x => ({ id: x.id.videoId, title: dec(x.snippet.title).slice(0, 120), channel: dec(x.snippet.channelTitle).slice(0, 60) }));
    return out({ items }, 200, q ? 21600 : 43200);
  } catch (e) {
    return out({ items: [], error: "lookup_failed" }, 502);
  }
};
