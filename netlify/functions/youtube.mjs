// Netlify Function: finds long, embeddable YouTube videos (free movies) for the Free Movie Theater.
// Set YT_KEY in Netlify > Project configuration > Environment variables (a YouTube Data API v3 key).
const dec = s => String(s || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export default async (req) => {
  const key = process.env.YT_KEY;
  const out = (body, status = 200, age = 0) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": age ? "public, max-age=" + age : "no-store" } });
  if (!key) return out({ items: [], error: "no_key" }, 500);
  const q = (new URL(req.url).searchParams.get("q") || "").replace(/[^\p{L}\p{N} '\-:&!?.,]/gu, " ").trim().slice(0, 60);
  const kind = new URL(req.url).searchParams.get("kind"), anime = kind === "anime", kd = kind === "kdrama";
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  const p = { part: "snippet", type: "video", videoDuration: "long", videoEmbeddable: "true", safeSearch: "moderate", regionCode: "US", relevanceLanguage: "en", maxResults: "40", q: kd ? (q ? q + " " : "") + "korean drama english dubbed" : anime ? (q ? q + " anime" : "anime") + " full episode" : q ? q + " full movie" : "full movie (FilmRise|Popcornflix|\"Paramount Movies\"|\"Shout Factory\"|\"Movie Central\"|\"Grjngo\")", key };
  if (kd) p.maxResults = "50";
  if (!q && !anime && !kd) { p.maxResults = "50"; p.publishedAfter = "2021-01-01T00:00:00Z"; }
  if (!q && anime) p.order = "viewCount";
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const items = (d.items || []).filter(x => x.id && /^[A-Za-z0-9_-]{11}$/.test(x.id.videoId || ""))
      .map(x => ({ id: x.id.videoId, title: dec(x.snippet.title).slice(0, 120), channel: dec(x.snippet.channelTitle).slice(0, 60) }));
    const OFFICIAL = /filmrise|popcornflix|paramount movies|shout|movie central|grjngo|lionsgate|sony pictures|mgm|fear: free|bounce|tubi|pluto|crackle|kino lorber|cinedigm|cineverse|screambox|dark sky/i;
    const FOREIGN = /[^\u0000-\u024F\u2000-\u206F\u20A0-\u20CF\u2100-\u214F]|\b(hindi|tamil|telugu|malayalam|kannada|bengali|punjabi|urdu|korean|chinese|mandarin|cantonese|japanese|thai|turkish|arabic|persian|russian|spanish|español|pelicula|película|completa|french|français|film complet|german|deutsch|italian|italiano|portuguese|português|filme|dubbed|dub|eng ?subs?|english subtitles?|subtitled|with subtitles|bollywood|tollywood|kdrama|c-drama|dizi|marathi|gujarati|odia|bhojpuri|sinhala|nepali|indonesian|filipino|tagalog|vietnamese|nollywood|yoruba|hausa|swahili|bahraini|egyptian|lebanese|pakistani|bangla|south indian|full hd movie 20\d\d|new released|latest movie|hindi movie)\b/i;
    if (items.length) {
      const v = new URL("https://www.googleapis.com/youtube/v3/videos");
      v.searchParams.set("part", "snippet,contentDetails,status"); v.searchParams.set("id", items.map(x => x.id).join(",")); v.searchParams.set("key", key);
      try {
        const vr = await fetch(v);
        if (vr.ok) {
          const vd = await vr.json(), lang = {};
          const blocked = new Set();
          for (const x of vd.items || []) {
            lang[x.id] = String((x.snippet && (x.snippet.defaultAudioLanguage || x.snippet.defaultLanguage)) || "").toLowerCase();
            const cd = x.contentDetails || {}, st = x.status || {};
            const rr = cd.regionRestriction || {};
            if ((cd.contentRating && cd.contentRating.ytRating === "ytAgeRestricted") || st.embeddable === false || st.privacyStatus !== "public" ||
                (Array.isArray(rr.blocked) && rr.blocked.includes("US")) || (Array.isArray(rr.allowed) && !rr.allowed.includes("US"))) blocked.add(x.id);
          }
          for (let i = items.length - 1; i >= 0; i--) { const l = lang[items[i].id]; if (blocked.has(items[i].id) || (!anime && l && !l.startsWith("en"))) items.splice(i, 1); }
        }
      } catch (e) {}
    }
    const DUB = /\b(english\s*dub(bed)?|eng\s*dub(bed)?|dubbed\s*in\s*english|english\s*version|in\s*english\s*dub)\b|\bdub(bed)?\b[^|]*\benglish\b|\benglish\b[^|]*\bdub(bed)?\b/i;
    let list = kd ? items.filter(x => DUB.test(x.title)) : anime ? items : items.filter(x => !FOREIGN.test(x.title));
    if (!q && !anime && !kd) list = list.filter(x => OFFICIAL.test(x.channel));
    return out({ items: list }, 200, q ? 21600 : 43200);
  } catch (e) {
    return out({ items: [], error: "lookup_failed" }, 502);
  }
};
