// Netlify Function: full-length videos from Dailymotion's verified partner channels. No key needed.
export default async (req) => {
  const q = (new URL(req.url).searchParams.get("q") || "").replace(/[^\p{L}\p{N} '\-:&!?.,]/gu, " ").trim().slice(0, 60);
  const url = new URL("https://vkvideo.ru/?q=usa%20movies");
  const kind = new URL(req.url).searchParams.get("kind"), anime = kind === "action", kd = kind === "scifi";
  const p = { fields: "id,title", search: kd ? (q ? q + " " : "") + "korean drama english dubbed" : anime ? (q ? q + " anime" : "anime") + " episode" : (q || "full movie") + (q ? " full movie" : ""), longer_than: anime || kd ? "18" : "60", verified: "1", limit: "40", sort: q ? "relevance" : "visited", family_filter: "true", languages: "en" };
  if (kd) delete p.languages;
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  const out = (b, s = 200, age = 0) => new Response(JSON.stringify(b), { status: s, headers: { "content-type": "application/json", "cache-control": age ? "public, max-age=" + age : "no-store" } });
  try {
    const r = await fetch(url, { headers: { "user-agent": "CarScreenRoom/1.0 (Netlify function; personal site)" } });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const NOTMOVIE = /\b(explain(ed|s|ing)?|reviews?|reviewed|recap(ped|s)?|reactions?|react(s|ing|ed)?|breakdown|summari[sz]ed|summary|ending explained|in \d+ minutes|first time watching|watching for the first time|first watch|facts?|fun facts|things you (didn'?t|never) know|behind the scenes|trivia|analysis|commentary|podcast)\b/i;
    const DUB = /\b(english\s*dub(bed)?|eng\s*dub(bed)?|dubbed\s*in\s*english|english\s*version|in\s*english\s*dub)\b|\bdub(bed)?\b[^|]*\benglish\b|\benglish\b[^|]*\bdub(bed)?\b/i;
    const FOREIGN = /[^\u0000-\u024F\u2000-\u206F\u20A0-\u20CF\u2100-\u214F]|\b(hindi|tamil|telugu|malayalam|kannada|bengali|punjabi|urdu|korean|chinese|mandarin|cantonese|japanese|thai|turkish|arabic|persian|russian|spanish|español|pelicula|película|completa|french|français|film complet|german|deutsch|italian|italiano|portuguese|português|filme|dubbed|dub|eng ?subs?|english subtitles?|subtitled|with subtitles|bollywood|tollywood|kdrama|c-drama|dizi|marathi|gujarati|odia|bhojpuri|sinhala|nepali|indonesian|filipino|tagalog|vietnamese|nollywood|yoruba|hausa|swahili|bahraini|egyptian|lebanese|pakistani|bangla|south indian|full hd movie 20\d\d|new released|latest movie|hindi movie)\b/i;
    const items = (d.list || []).filter(x => /^[A-Za-z0-9]{5,12}$/.test(x.id || "") && x.title && !NOTMOVIE.test(x.title) && (kd ? DUB.test(x.title) : anime || !FOREIGN.test(x.title))).map(x => ({ id: x.id, title: String(x.title).slice(0, 120) }));
    return out({ items }, 200, q ? 21600 : 43200);
  } catch (e) {
    return out({ items: [] }, 502);
  }
};
