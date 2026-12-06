// Netlify Function: free public-domain movies from the Internet Archive's Feature Films collection.
// No key needed. ?q=title searches; no q returns the most popular films.
export default async (req) => {
  const q = (new URL(req.url).searchParams.get("q") || "").replace(/[^\p{L}\p{N} '\-]/gu, " ").trim().slice(0, 60);
  const dec = [1980, 1990, 2000, 2010, 2020].includes(+new URL(req.url).searchParams.get("dec")) ? +new URL(req.url).searchParams.get("dec") : 0;
  let query = "collection:(feature_films) AND mediatype:(movies) AND year:[" + (dec || 1980) + " TO " + (dec ? dec + 9 : 2100) + "] AND language:(english OR eng OR English)";
  if (q) query += " AND title:(" + q + ")";
  const url = new URL("https://archive.org/advancedsearch.php");
  url.searchParams.set("q", query);
  for (const f of ["identifier", "title", "year"]) url.searchParams.append("fl[]", f);
  url.searchParams.append("sort[]", "downloads desc");
  url.searchParams.set("rows", q ? "60" : "150");
  url.searchParams.set("output", "json");
  try {
    const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "CarScreenRoom/1.0 (Netlify function; personal site)" } });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const items = ((d.response && d.response.docs) || [])
      .filter(x => x.identifier && /^[A-Za-z0-9._-]+$/.test(x.identifier) && x.title)
      .map(x => ({ id: x.identifier, title: String(Array.isArray(x.title) ? x.title[0] : x.title).slice(0, 120), year: String(x.year || "").slice(0, 4) }))
      .filter(x => { const y = +x.year; return y >= (dec || 1980) && y <= (dec ? dec + 9 : 2100); });
    return new Response(JSON.stringify({ items }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=" + (q ? 3600 : 86400) } });
  } catch (e) {
    return new Response(JSON.stringify({ items: [] }), { status: 502, headers: { "content-type": "application/json" } });
  }
};
