// Netlify Function: looks up a movie or show on TMDB and where to watch it in the US.
// Set ONE of these in Netlify > Site configuration > Environment variables:
//   TMDB_TOKEN = your TMDB "API Read Access Token" (long token)   <- recommended
//   TMDB_KEY   = your TMDB "API Key" (short key)
const API = "https://api.themoviedb.org/3";
const IMG = "https://image.tmdb.org/t/p/";
const TYPES = { flatrate: "Subscription", free: "Free", ads: "Free with ads", rent: "Rent", buy: "Buy" };

async function tmdb(path, params = {}) {
  const token = process.env.TMDB_TOKEN, key = process.env.TMDB_KEY;
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const headers = { accept: "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  else if (key) url.searchParams.set("api_key", key);
  else throw new Error("No TMDB key set");
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error("TMDB " + r.status);
  return r.json();
}

export default async (req) => {
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 80);
  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" }
  });
  if (new URL(req.url).searchParams.get("list") === "now_playing") {
    try {
      const get = (path, page) => tmdb(path, { region: "US", language: "en-US", page: String(page) }).catch(() => ({ results: [] }));
      const [now, soon] = await Promise.all([
        Promise.all([1, 2, 3].map(p => get("/movie/now_playing", p))),
        Promise.all([1, 2, 3].map(p => get("/movie/upcoming", p)))
      ]);
      const today = new Date().toISOString().slice(0, 10);
      const limit = new Date(Date.now() + 15 * 864e5).toISOString().slice(0, 10);
      const seen = new Set(), movies = [];
      const add = (m, upcoming) => {
        if (!m.release_date || seen.has(m.id)) return;
        if (upcoming ? !(m.release_date > today && m.release_date <= limit) : m.release_date > today) return;
        seen.add(m.id);
        movies.push({ title: m.title, date: m.release_date, soon: upcoming, poster: m.poster_path ? IMG + "w185" + m.poster_path : "" });
      };
      for (const p of now) for (const m of p.results || []) add(m, false);
      for (const p of soon) for (const m of p.results || []) add(m, true);
      movies.sort((a, b) => (a.soon !== b.soon ? (a.soon ? 1 : -1) : a.soon ? (a.date < b.date ? -1 : 1) : (a.date < b.date ? 1 : -1)));
      return new Response(JSON.stringify({ movies }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=21600" } });
    } catch (e) {
      return json({ movies: [] }, 502);
    }
  }
  if (!q) return json({ found: false });
  const sp = new URL(req.url).searchParams;
  const type = sp.get("type"), year = (sp.get("y") || "").replace(/\D/g, "").slice(0, 4), posterOnly = sp.get("poster") === "1";
  try {
    let hit = null;
    if (type === "movie" || type === "tv") {
      const base = { query: q, include_adult: "false", language: "en-US" };
      if (year && type === "movie") {
        const sy = await tmdb("/search/movie", { ...base, year });
        hit = (sy.results || [])[0] || null;
      }
      if (!hit) {
        const sn = await tmdb("/search/" + type, base);
        hit = (sn.results || [])[0] || null;
      }
      if (hit) hit.media_type = type;
    } else {
      const s = await tmdb("/search/multi", { query: q, include_adult: "false", language: "en-US" });
      hit = (s.results || []).find(x => x.media_type === "movie" || x.media_type === "tv") || null;
    }
    if (!hit) return json({ found: false });
    if (posterOnly) return json({ found: true, poster: hit.poster_path ? IMG + "w342" + hit.poster_path : "" });
    const wp = await tmdb(`/${hit.media_type}/${hit.id}/watch/providers`);
    const us = (wp.results && wp.results.US) || {};
    const seen = new Set(), providers = [];
    for (const [k, label] of Object.entries(TYPES)) {
      for (const p of us[k] || []) {
        const id = p.provider_id + ":" + k;
        if (seen.has(id)) continue;
        seen.add(id);
        providers.push({ name: p.provider_name, logo: p.logo_path || "", type: label });
      }
    }
    const date = hit.release_date || hit.first_air_date || "";
    return json({
      found: true,
      title: hit.title || hit.name || q,
      year: date.slice(0, 4),
      poster: hit.poster_path ? IMG + "w342" + hit.poster_path : "",
      providers
    });
  } catch (e) {
    return json({ found: false, error: "lookup_failed" }, 502);
  }
};
