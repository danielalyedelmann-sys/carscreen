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

const PRIORITY = ["free", "ads", "flatrate", "rent", "buy"];
async function bestProvider(type, id) {
  try {
    const wp = await tmdb(`/${type}/${id}/watch/providers`);
    const us = (wp.results && wp.results.US) || {};
    const link = typeof us.link === "string" && us.link.startsWith("https://www.themoviedb.org/") ? us.link : "https://www.themoviedb.org/" + type + "/" + id + "/watch?locale=US";
    for (const k of PRIORITY) { const p = (us[k] || [])[0]; if (p) return { name: p.provider_name, type: TYPES[k], logo: p.logo_path || "", link }; }
  } catch (e) {}
  return null;
}

async function ytFree(type, id) {
  try {
    const wp = await tmdb(`/${type}/${id}/watch/providers`);
    const us = (wp.results && wp.results.US) || {};
    return [...(us.free || []), ...(us.ads || [])].some(p => /^youtube/i.test(String(p.provider_name)));
  } catch (e) { return null; }
}

export default async (req) => {
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 80);
  const json = (body, status = 200) => new Response(JSON.stringify(body), {
    status, headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" }
  });
  if (new URL(req.url).searchParams.get("list") === "youtube_free") {
    try {
      const tv = new URL(req.url).searchParams.get("kind") === "tv", t = tv ? "tv" : "movie";
      const pl = await tmdb("/watch/providers/" + t, { watch_region: "US", language: "en-US" });
      const ids = (pl.results || []).filter(p => /^youtube( free)?$/i.test(String(p.provider_name).trim())).map(p => p.provider_id);
      if (!ids.length) return json({ movies: [] });
      const page = Math.max(1, Math.min(10, parseInt(new URL(req.url).searchParams.get("page") || "1", 10) || 1));
      const today = new Date().toISOString().slice(0, 10);
      const dkey = tv ? "first_air_date" : "primary_release_date";
      const pages = await Promise.all([page * 2 - 1, page * 2].map(p => tmdb("/discover/" + t, {
        watch_region: "US", with_watch_providers: ids.join("|"), with_watch_monetization_types: "free|ads",
        sort_by: "popularity.desc", "vote_count.gte": tv ? "20" : "50", with_original_language: "en",
        [dkey + ".gte"]: "1980-01-01", [dkey + ".lte"]: today,
        include_adult: "false", language: "en-US", page: String(p)
      }).catch(() => ({ results: [], total_pages: 0 }))));
      const seenIds = new Set();
      const raw = pages.flatMap(p => p.results || []).filter(m => !seenIds.has(m.id) && seenIds.add(m.id));
      const ok = await Promise.all(raw.map(m => ytFree(t, m.id)));
      const movies = raw.filter((m, i) => ok[i] !== false).map(m => ({
        title: m.title || m.name, year: (m.release_date || m.first_air_date || "").slice(0, 4), poster: m.poster_path ? IMG + "w342" + m.poster_path : ""
      })).filter(m => m.title);
      const more = (pages[1].total_pages || 0) > page * 2;
      return new Response(JSON.stringify({ movies, more }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600", "netlify-cdn-cache-control": "public, s-maxage=43200, durable" } });
    } catch (e) {
      return json({ movies: [] }, 502);
    }
  }
  if (new URL(req.url).searchParams.get("list") === "free_movies") {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const pages = await Promise.all([1, 2].map(page => tmdb("/discover/movie", {
        watch_region: "US", with_watch_monetization_types: "free|ads", sort_by: "vote_average.desc", "vote_count.gte": "400",
        with_original_language: "en", "primary_release_date.gte": "1980-01-01", "primary_release_date.lte": today,
        include_adult: "false", language: "en-US", page: String(page)
      }).catch(() => ({ results: [] }))));
      const seenIds = new Set(); const list = pages.flatMap(p => p.results || []).filter(m => !seenIds.has(m.id) && seenIds.add(m.id)).slice(0, 30);
      const withP = await Promise.all(list.map(async m => ({ m, p: await bestProvider("movie", m.id) })));
      const movies = withP.filter(x => x.p && (x.p.type === "Free" || x.p.type === "Free with ads")).slice(0, 20).map(({ m, p }) => ({
        title: m.title, year: (m.release_date || "").slice(0, 4), poster: m.poster_path ? IMG + "w342" + m.poster_path : "", provider: p
      }));
      return new Response(JSON.stringify({ movies }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600", "netlify-cdn-cache-control": "public, s-maxage=43200, durable" } });
    } catch (e) {
      return json({ movies: [] }, 502);
    }
  }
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
    if (posterOnly) return json({ found: true, poster: hit.poster_path ? IMG + "w342" + hit.poster_path : "", provider: sp.get("watch") === "1" ? await bestProvider(hit.media_type, hit.id) : null, ytfree: sp.get("ytcheck") === "1" ? await ytFree(hit.media_type, hit.id) : undefined });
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
