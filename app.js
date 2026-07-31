import {
  ROLE_LABELS,
  getLiveEvents,
  makeChampionResolver,
  buildMatchModel,
  formatMatch,
  DEMO_MODEL
} from "./core.js";

const PUBLIC_ESPORTS_KEY = "0TvQnueqKa5mxJntVWt0w4LpLfEkrV1Ta8rQBb9Z";
const state = {
  models: [],
  championResolver: (id) => String(id || "待公布"),
  refreshTimer: null,
  refreshing: false,
  installPrompt: null,
  demo: false
};

const els = {
  matches: document.querySelector("#matches"),
  emptyState: document.querySelector("#emptyState"),
  notice: document.querySelector("#notice"),
  statusDot: document.querySelector("#statusDot"),
  statusText: document.querySelector("#statusText"),
  updatedText: document.querySelector("#updatedText"),
  refreshButton: document.querySelector("#refreshButton"),
  interval: document.querySelector("#refreshInterval"),
  includePlayers: document.querySelector("#includePlayers"),
  demoButton: document.querySelector("#demoButton"),
  emptyDemoButton: document.querySelector("#emptyDemoButton"),
  installButton: document.querySelector("#installButton"),
  template: document.querySelector("#matchTemplate")
};

function getSettings() {
  try { return JSON.parse(localStorage.getItem("lpl-copy-settings") || "{}"); }
  catch { return {}; }
}

function saveSettings() {
  localStorage.setItem("lpl-copy-settings", JSON.stringify({
    interval: els.interval.value,
    includePlayers: els.includePlayers.checked
  }));
}

function loadSettings() {
  const saved = getSettings();
  if (saved.interval) els.interval.value = saved.interval;
  if (typeof saved.includePlayers === "boolean") els.includePlayers.checked = saved.includePlayers;
}

async function fetchJson(url, options = {}, timeout = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const type = response.headers.get("content-type") || "";
    if (!type.includes("json")) throw new Error("返回内容不是 JSON");
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function proxyRequest(action, params = {}) {
  const query = new URLSearchParams({ action, ...params });
  return fetchJson(`/api/lpl?${query}`);
}

async function directRequest(action, params = {}) {
  const headers = { "x-api-key": PUBLIC_ESPORTS_KEY };
  if (action === "live") {
    return fetchJson("https://esports-api.lolesports.com/persisted/gw/getLive?hl=zh-CN", { headers });
  }
  if (action === "event") {
    return fetchJson(`https://esports-api.lolesports.com/persisted/gw/getEventDetails?hl=zh-CN&id=${encodeURIComponent(params.id)}`, { headers });
  }
  if (action === "window") {
    return fetchJson(`https://feed.lolesports.com/livestats/v1/window/${encodeURIComponent(params.gameId)}`);
  }
  if (action === "champions") {
    const versions = await fetchJson("https://ddragon.leagueoflegends.com/api/versions.json");
    const version = versions[0];
    return fetchJson(`https://ddragon.leagueoflegends.com/cdn/${version}/data/zh_CN/champion.json`);
  }
  throw new Error("不支持的直连操作");
}

async function apiRequest(action, params = {}) {
  try {
    return await proxyRequest(action, params);
  } catch (proxyError) {
    console.warn("代理请求失败，尝试浏览器直连：", proxyError);
    return directRequest(action, params);
  }
}

function setStatus(type, text, detail = "") {
  els.statusDot.className = `status-dot ${type === "ok" ? "ok" : type === "error" ? "error" : ""}`;
  els.statusText.textContent = text;
  els.updatedText.textContent = detail;
}

function setNotice(message = "") {
  els.notice.textContent = message;
  els.notice.classList.toggle("hidden", !message);
}

function formatClock(date = new Date()) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false
  }).format(date);
}

function renderRoster(list, roster) {
  list.replaceChildren(...roster.map((pick) => {
    const li = document.createElement("li");
    const role = document.createElement("span");
    role.className = "role-pill";
    role.textContent = ROLE_LABELS[pick.role] || "未知";
    const text = document.createElement("div");
    text.className = "pick-text";
    const champion = document.createElement("strong");
    champion.textContent = pick.champion;
    const player = document.createElement("small");
    player.textContent = pick.player;
    text.append(champion, player);
    li.append(role, text);
    return li;
  }));
}

async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.append(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  textarea.remove();
  if (!ok) throw new Error("复制失败");
}

function toast(message) {
  document.querySelector(".toast")?.remove();
  const node = document.createElement("div");
  node.className = "toast";
  node.textContent = message;
  document.body.append(node);
  setTimeout(() => node.remove(), 1800);
}

function render() {
  els.matches.replaceChildren();
  els.emptyState.classList.toggle("hidden", state.models.length > 0);

  state.models.forEach((model) => {
    const fragment = els.template.content.cloneNode(true);
    const card = fragment.querySelector(".match-card");
    fragment.querySelector(".game-label").textContent = `第 ${model.gameNumber} 局`;
    fragment.querySelector(".match-title").textContent = `${model.blue.code} vs ${model.red.code}`;
    fragment.querySelector(".series-line").textContent = `${model.blockName} · 系列赛 ${model.blue.score}-${model.red.score}`;
    fragment.querySelector(".blue-team").textContent = model.blue.name;
    fragment.querySelector(".red-team").textContent = model.red.name;
    renderRoster(fragment.querySelector(".blue-roster"), model.blue.roster);
    renderRoster(fragment.querySelector(".red-roster"), model.red.roster);

    const textarea = fragment.querySelector(".copy-text");
    const formatButtons = [...fragment.querySelectorAll(".format-button")];
    let format = "compact";
    const updateCopyText = () => {
      textarea.value = formatMatch(model, { format, includePlayers: els.includePlayers.checked });
    };
    updateCopyText();

    formatButtons.forEach((button) => {
      button.addEventListener("click", () => {
        format = button.dataset.format;
        formatButtons.forEach((item) => item.classList.toggle("active", item === button));
        updateCopyText();
      });
    });

    fragment.querySelector(".copy-button").addEventListener("click", async () => {
      try { await copyText(textarea.value); toast("已复制到剪贴板"); }
      catch { textarea.focus(); textarea.select(); toast("请长按选择并复制"); }
    });

    const shareButton = fragment.querySelector(".share-button");
    if (!navigator.share) shareButton.classList.add("hidden");
    shareButton.addEventListener("click", async () => {
      try { await navigator.share({ title: `${model.blue.code} vs ${model.red.code}`, text: textarea.value }); }
      catch (error) { if (error?.name !== "AbortError") toast("分享未完成"); }
    });

    card.dataset.eventId = model.eventId;
    els.matches.append(fragment);
  });
}

function saveSnapshot(models) {
  try { localStorage.setItem("lpl-copy-last-snapshot", JSON.stringify(models)); } catch {}
}

function loadSnapshot() {
  try {
    const models = JSON.parse(localStorage.getItem("lpl-copy-last-snapshot") || "[]");
    if (Array.isArray(models) && models.length) {
      state.models = models;
      render();
      setNotice("当前显示上次成功获取的数据，恢复网络后会自动更新。请勿将其视为实时状态。");
      setStatus("error", "正在使用离线快照", `快照时间 ${formatClock(new Date(models[0].updatedAt))}`);
    }
  } catch {}
}

async function loadChampionData() {
  try {
    const payload = await apiRequest("champions");
    state.championResolver = makeChampionResolver(payload);
  } catch (error) {
    console.warn("英雄中文名加载失败，将显示数据源原始名称：", error);
  }
}

async function loadLiveMatch(event) {
  const matchId = event?.match?.id ?? event?.id;
  if (!matchId) throw new Error("直播事件缺少 match id");
  const details = await apiRequest("event", { id: matchId });
  const games = details?.data?.event?.match?.games ?? [];
  const game = games.find((item) => ["inprogress", "in_progress", "live"].includes(String(item?.state).toLowerCase()))
    ?? games.find((item) => String(item?.state).toLowerCase() === "unstarted")
    ?? games.at(-1);
  if (!game?.id) throw new Error("暂未拿到当前小局 ID");
  const windowPayload = await apiRequest("window", { gameId: game.id });
  return buildMatchModel({
    event,
    eventDetails: details,
    windowPayload,
    resolveChampion: state.championResolver,
    now: new Date()
  });
}

async function refresh({ manual = false } = {}) {
  if (state.refreshing) return;
  state.refreshing = true;
  state.demo = false;
  els.refreshButton.disabled = true;
  setStatus("loading", manual ? "正在手动刷新…" : "正在同步直播数据…", "连接 LoL Esports 数据源");

  try {
    const livePayload = await apiRequest("live");
    const events = getLiveEvents(livePayload);
    if (!events.length) {
      state.models = [];
      render();
      setNotice("");
      setStatus("ok", "当前没有 LPL 直播", `最后检查 ${formatClock()}`);
      return;
    }

    const results = await Promise.allSettled(events.map(loadLiveMatch));
    const models = results.filter((item) => item.status === "fulfilled").map((item) => item.value);
    const failures = results.filter((item) => item.status === "rejected");
    if (!models.length) throw failures[0]?.reason ?? new Error("未能解析直播对局");

    state.models = models;
    saveSnapshot(models);
    render();
    setNotice(failures.length ? `有 ${failures.length} 场直播暂未拿到阵容数据，系统会继续重试。` : "");
    setStatus("ok", `已同步 ${models.length} 场 LPL 直播`, `更新时间 ${formatClock()}`);
  } catch (error) {
    console.error(error);
    if (!state.models.length) loadSnapshot();
    if (!state.models.length) {
      state.models = [];
      render();
      setNotice("数据源暂时不可用。可先查看演示效果；部署代理后通常能避免浏览器跨域问题。");
      setStatus("error", "实时数据连接失败", error?.message || "未知错误");
    }
  } finally {
    state.refreshing = false;
    els.refreshButton.disabled = false;
  }
}

function scheduleRefresh() {
  clearInterval(state.refreshTimer);
  state.refreshTimer = setInterval(() => {
    if (!document.hidden && !state.demo) refresh();
  }, Number(els.interval.value));
}

function showDemo() {
  state.demo = true;
  state.models = [{ ...DEMO_MODEL, updatedAt: new Date().toISOString() }];
  render();
  setNotice("这是演示数据，仅用于预览排版与复制效果，不代表真实比赛。");
  setStatus("ok", "正在显示演示数据", `生成时间 ${formatClock()}`);
}

els.refreshButton.addEventListener("click", () => refresh({ manual: true }));
els.demoButton.addEventListener("click", showDemo);
els.emptyDemoButton.addEventListener("click", showDemo);
els.interval.addEventListener("change", () => { saveSettings(); scheduleRefresh(); });
els.includePlayers.addEventListener("change", () => { saveSettings(); render(); });
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !state.demo) refresh();
});
window.addEventListener("online", () => refresh());

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.installPrompt = event;
});
els.installButton.addEventListener("click", async () => {
  if (state.installPrompt) {
    state.installPrompt.prompt();
    await state.installPrompt.userChoice;
    state.installPrompt = null;
    return;
  }
  const isiOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  alert(isiOS
    ? "在 Safari 中点底部“分享”，再选择“添加到主屏幕”。"
    : "打开浏览器菜单，选择“安装应用”或“添加到主屏幕”。");
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(console.warn));
}

loadSettings();
loadSnapshot();

const previewDemo = new URLSearchParams(location.search).get("demo") === "1";
if (previewDemo) {
  showDemo();
} else {
  await loadChampionData();
  await refresh();
}
scheduleRefresh();
