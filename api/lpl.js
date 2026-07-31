const PUBLIC_ESPORTS_KEY = "0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z";
const ESPORTS_BASE = "https://esports-api.lolesports.com/persisted/gw";
const LIVE_BASE = "https://feed.lolesports.com/livestats/v1";
const API_KEY = process.env.LOLESPORTS_API_KEY || PUBLIC_ESPORTS_KEY;

let championCache = null;
let championCacheAt = 0;

function send(res, status, body, cache = "no-store") {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", cache);
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.status(status).send(JSON.stringify(body));
}

function validId(value) {
  return /^\d{8,24}$/.test(String(value || ""));
}

async function fetchJson(url, { headers = {}, timeout = 9000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { headers, signal: controller.signal });
    if (!response.ok) {
      const snippet = (await response.text()).slice(0, 180);
      throw new Error(`上游接口 HTTP ${response.status}: ${snippet}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function esports(endpoint, params = {}) {
  const query = new URLSearchParams({ hl: "zh-CN", ...params });
  return fetchJson(`${ESPORTS_BASE}/${endpoint}?${query}`, {
    headers: { "x-api-key": API_KEY }
  });
}

async function champions() {
  if (championCache && Date.now() - championCacheAt < 12 * 60 * 60 * 1000) return championCache;
  const versions = await fetchJson("https://ddragon.leagueoflegends.com/api/versions.json");
  const version = versions[0];
  const payload = await fetchJson(`https://ddragon.leagueoflegends.com/cdn/${version}/data/zh_CN/champion.json`);
  championCache = payload;
  championCacheAt = Date.now();
  return payload;
}

module.exports = async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }
  if (req.method !== "GET") return send(res, 405, { error: "仅支持 GET" });

  try {
    const action = String(req.query.action || "");
    if (action === "live") {
      return send(res, 200, await esports("getLive"), "public, s-maxage=5, stale-while-revalidate=10");
    }
    if (action === "event") {
      if (!validId(req.query.id)) return send(res, 400, { error: "无效的比赛 ID" });
      return send(res, 200, await esports("getEventDetails", { id: req.query.id }), "public, s-maxage=5, stale-while-revalidate=15");
    }
    if (action === "window") {
      if (!validId(req.query.gameId)) return send(res, 400, { error: "无效的小局 ID" });
      const query = new URLSearchParams();
      if (req.query.startingTime) query.set("startingTime", String(req.query.startingTime));
      const suffix = query.size ? `?${query}` : "";
      const payload = await fetchJson(`${LIVE_BASE}/window/${req.query.gameId}${suffix}`);
      return send(res, 200, payload, "public, s-maxage=3, stale-while-revalidate=7");
    }
    if (action === "details") {
      if (!validId(req.query.gameId)) return send(res, 400, { error: "无效的小局 ID" });
      const payload = await fetchJson(`${LIVE_BASE}/details/${req.query.gameId}`);
      return send(res, 200, payload, "public, s-maxage=3, stale-while-revalidate=7");
    }
    if (action === "champions") {
      return send(res, 200, await champions(), "public, s-maxage=43200, stale-while-revalidate=86400");
    }
    return send(res, 400, { error: "未知 action", supported: ["live", "event", "window", "details", "champions"] });
  } catch (error) {
    console.error(error);
    const status = error?.name === "AbortError" ? 504 : 502;
    return send(res, status, { error: error?.message || "数据源请求失败" });
  }
};
