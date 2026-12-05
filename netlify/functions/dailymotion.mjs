// Netlify Function: full-length videos from Dailymotion's verified partner channels. No key needed.
export default async (req) => {
  const q = (new URL(req.url).searchParams.get("q") || "").replace(/[^\p{L}\p{N} '\-:&!?.,]/gu, " ").trim().slice(0, 60);
  const url = new URL("https://api.dailymotion.com/videos");
  const anime = new URL(req.url).searchParams.get("kind") === "anime";
  const p = { fields: "id,title", search: anime ? (q ? q + " anime" : "anime") + " episode" : (q || "full movie") + (q ? " full movie" : ""), longer_than: anime ? "18" : "60", verified: "1", limit: "40", sort: q ? "relevance" : "visited", family_filter: "true" };
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  const out = (b, s = 200, age = 0) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": age ? "public, max-age=" + age : "no-store" } });
  try {
    const r = await fetch(url, { headers: { "user-agent": "CarScreenRoom/1.0 (Netlify function; personal site)" } });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const items = (d.list || []).filter(x => /^[A-Za-z0-9]{5,12}$/.test(x.id || "") && x.title).map(x => ({ id: x.id, title: String(x.title).slice(0, 120) }));
    return out({ items }, 200, q ? 21600 : 43200);
  } catch (e) {
    return out({ items: [] }, 502);
  }
};
