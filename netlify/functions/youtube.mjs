// Netlify Function: free, full-length YouTube movies, anime and English-dubbed K-dramas for the Free Movie Theater.
// Needs YT_KEY (a YouTube Data API v3 key) in Netlify environment variables.
const dec = s => String(s || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const FOREIGN = /[^\u0000-\u024F\u2000-\u206F\u20A0-\u20CF\u2100-\u214F]|\b(hindi|tamil|telugu|malayalam|kannada|bengali|punjabi|urdu|korean|chinese|mandarin|cantonese|japanese|thai|turkish|arabic|persian|russian|spanish|español|pelicula|película|completa|french|français|film complet|german|deutsch|italian|italiano|portuguese|português|filme|dubbed|dub|eng ?subs?|english subtitles?|subtitled|with subtitles|bollywood|tollywood|kdrama|c-drama|dizi|marathi|gujarati|odia|bhojpuri|sinhala|nepali|indonesian|filipino|tagalog|vietnamese|nollywood|yoruba|hausa|swahili|bahraini|egyptian|lebanese|pakistani|bangla|south indian|full hd movie 20\d\d|new released|latest movie|hindi movie)\b/i;
const NOTMOVIE = /\b(explain(ed|s|ing)?|reviews?|reviewed|recap(ped|s)?|reactions?|react(s|ing|ed)?|breakdown|summari[sz]ed|summary|ending explained|in \d+ minutes|first time watching|watching for the first time|first watch|facts?|fun facts|things you (didn'?t|never) know|behind the scenes|trivia|analysis|commentary|podcast)\b/i;
const DUB = /\b(english\s*dub(bed)?|eng\s*dub(bed)?|dubbed\s*in\s*english|english\s*version|in\s*english\s*dub)\b|\bdub(bed)?\b[^|]*\benglish\b|\benglish\b[^|]*\bdub(bed)?\b/i;
const OFFICIAL = /angel studios|lifetime|filmrise|film rise|popcornflix|paramount movies|shout|movie central|grjngo|lionsgate|sony pictures|mgm|fear: free|bounce|tubi|pluto|crackle|kino lorber|cinedigm|cineverse|screambox|dark sky|gravitas|maverick|vertical entertainment|screen media|saban|magnolia|well go|cinema libre|hoopla|reeltime|movie zone|movies on demand|full movies by fawesome|fawesome/i;
const CHANNELS = '("Angel Studios"|Lifetime|FilmRise|Popcornflix|"Paramount Movies"|"Shout Factory"|Gravitas|Maverick|Fawesome)';
const GENRES = ["action", "comedy", "thriller", "drama", "horror", "family", "crime", "sci-fi", "romance", "western", "war", "adventure", "mystery", "sports"];
const PER_PAGE = 4;

export default async (req) => {
  const key = process.env.YT_KEY;
  const out = (body, status = 200, age = 0) => new Response(JSON.stringify(body), { status, headers: {
    "content-type": "application/json",
    "cache-control": age ? "public, max-age=" + Math.min(age, 3600) : "no-store",
    ...(age ? { "netlify-cdn-cache-control": "public, s-maxage=" + age + ", durable" } : {})
  } });
  if (!key) return out({ items: [], error: "no_key" }, 500);
  const sp = new URL(req.url).searchParams;
  const kind = sp.get("kind"), anime = kind === "anime", kd = kind === "kdrama", movies = !anime && !kd;
  const q = (sp.get("q") || "").replace(/[^\p{L}\p{N} '\-:&!?.,]/gu, " ").trim().slice(0, 60);
  const decade = [1980, 1990, 2000, 2010, 2020].includes(+sp.get("dec")) ? +sp.get("dec") : 0;
  const YEARS = decade ? Array.from({ length: 10 }, (_, i) => decade + i).filter(y => y < new Date().getFullYear()) : [];
  const inDec = t => { const m = String(t).match(/\b(19\d\d|20[0-3]\d)\b/g); return !!m && +m[0] >= decade && +m[0] < decade + 10; };
  const more = Math.max(0, Math.min(10, parseInt(sp.get("more") || "0", 10) || 0));

  const search = async (text, extra = {}) => {
    const url = new URL("https://www.googleapis.com/youtube/v3/search");
    const p = { part: "snippet", type: "video", videoDuration: "long", videoEmbeddable: "true", safeSearch: "moderate", regionCode: "US", relevanceLanguage: "en", maxResults: "50", q: text, key, ...extra };
    for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
    const r = await fetch(url);
    if (!r.ok) throw new Error("search " + r.status);
    const d = await r.json();
    return (d.items || []).filter(x => x.id && /^[A-Za-z0-9_-]{11}$/.test(x.id.videoId || ""))
      .map(x => ({ id: x.id.videoId, title: dec(x.snippet.title).slice(0, 120), channel: dec(x.snippet.channelTitle).slice(0, 60) }));
  };

  const find = (sp.get("find") || "").replace(/[^\p{L}\p{N} '\-:&!?.,]/gu, " ").trim().slice(0, 80);
  if (find) {
    try {
      const fy = (sp.get("y") || "").replace(/\D/g, "").slice(0, 4);
      const norm = t => String(t).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
      const want = norm(find);
      const res = await search(find + (fy ? " " + fy : "") + " full movie", { maxResults: "15" });
      const okChan = c => /youtube movies|movies (&|and) tv|^youtube$/i.test(c) || OFFICIAL.test(c);
      const pick = res.find(x => okChan(x.channel) && norm(x.title).includes(want) && !/trailer|teaser|clip|scene/i.test(x.title) && !NOTMOVIE.test(x.title));
      return out(pick ? { id: pick.id } : {}, 200, 86400);
    } catch (e) {
      return out({}, 200, 3600);
    }
  }

  try {
    let items = [], hasMore = false;
    if (kd) items = await search((q ? q + " " : "") + "korean drama english dubbed");
    else if (anime) items = await search((q ? q + " anime" : "anime") + " full episode", q ? {} : { order: "viewCount" });
    else if (q) items = await search(q + " full movie" + (decade ? " (" + YEARS.join("|") + ")" : ""));
    else {
      const gs = GENRES.slice(more * PER_PAGE, more * PER_PAGE + PER_PAGE);
      hasMore = (more + 1) * PER_PAGE < GENRES.length;
      const lists = await Promise.all(gs.map(g => search(g + " full movie " + (decade ? "(" + YEARS.join("|") + ")" : CHANNELS)).catch(() => [])));
      items = lists.flat();
    }
    const seen = new Set();
    items = items.filter(x => !seen.has(x.id) && seen.add(x.id));

    // Check each video: language, age restriction, embeddable, US availability.
    const info = {};
    for (let i = 0; i < items.length; i += 50) {
      const v = new URL("https://www.googleapis.com/youtube/v3/videos");
      v.searchParams.set("part", "snippet,contentDetails,status");
      v.searchParams.set("id", items.slice(i, i + 50).map(x => x.id).join(","));
      v.searchParams.set("key", key);
      try { const vr = await fetch(v); if (vr.ok) for (const x of (await vr.json()).items || []) info[x.id] = x; } catch (e) {}
    }
    items = items.filter(x => {
      const it = info[x.id];
      if (it) {
        const cd = it.contentDetails || {}, st = it.status || {}, rr = cd.regionRestriction || {};
        if (cd.contentRating && cd.contentRating.ytRating === "ytAgeRestricted") return false;
        if (st.embeddable === false || (st.privacyStatus && st.privacyStatus !== "public")) return false;
        if ((Array.isArray(rr.blocked) && rr.blocked.includes("US")) || (Array.isArray(rr.allowed) && !rr.allowed.includes("US"))) return false;
        const l = String((it.snippet && (it.snippet.defaultAudioLanguage || it.snippet.defaultLanguage)) || "").toLowerCase();
        if (!anime && l && !l.startsWith("en")) return false;
      }
      if (NOTMOVIE.test(x.title)) return false;
      if (!anime && !kd && !/lifetime|angel studios/i.test(x.channel) && (String(x.title).match(/\b20[2-9]\d\b/g) || []).some(y => +y >= new Date().getFullYear())) return false; // fake "new 2026" uploads
      if (kd) return DUB.test(x.title);
      if (anime) return true;
      if (FOREIGN.test(x.title)) return false;
      if (/\b(18\d\d|19[0-7]\d)\b/.test(x.title)) return false; // keep 1980 and newer
      if (decade) return inDec(x.title);
      if (!q && !OFFICIAL.test(x.channel)) return false;
      return true;
    });
    if (decade && !q) { const off = items.filter(x => OFFICIAL.test(x.channel)); if (off.length >= 12) items = off; }
    return out({ items, more: hasMore }, 200, q ? 21600 : 43200);
  } catch (e) {
    return out({ items: [], error: "lookup_failed" }, 502);
  }
};
