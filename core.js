export const ROLE_ORDER = ["top", "jungle", "mid", "bottom", "support"];

export const ROLE_LABELS = {
  top: "上路",
  jungle: "打野",
  mid: "中路",
  bottom: "下路",
  support: "辅助",
  unknown: "未知"
};

export function normalizeRole(value = "") {
  const role = String(value).toLowerCase().replace(/[^a-z]/g, "");
  if (["top", "toplevel"].includes(role)) return "top";
  if (["jungle", "jg", "jungler"].includes(role)) return "jungle";
  if (["mid", "middle", "midlane"].includes(role)) return "mid";
  if (["bottom", "bot", "adc", "carry", "botlane"].includes(role)) return "bottom";
  if (["support", "sup", "utility"].includes(role)) return "support";
  return "unknown";
}

export function safeArray(value) {
  return Array.isArray(value) ? value : [];
}

export function getLiveEvents(payload) {
  const events = safeArray(payload?.data?.schedule?.events ?? payload?.schedule?.events);
  return events.filter((event) => {
    const slug = String(event?.league?.slug ?? "").toLowerCase();
    const name = String(event?.league?.name ?? "").toLowerCase();
    const state = String(event?.state ?? "").toLowerCase();
    return (slug === "lpl" || name.includes("lpl") || name.includes("英雄联盟职业联赛"))
      && ["inprogress", "in_progress", "live"].includes(state);
  });
}

export function pickCurrentGame(eventDetails) {
  const match = eventDetails?.data?.event?.match ?? eventDetails?.event?.match ?? {};
  const games = safeArray(match.games);
  return games.find((game) => ["inprogress", "in_progress", "live"].includes(String(game?.state).toLowerCase()))
    ?? games.find((game) => String(game?.state).toLowerCase() === "unstarted")
    ?? games.at(-1)
    ?? null;
}

export function makeChampionResolver(championPayload) {
  const data = championPayload?.data ?? championPayload?.champions?.data ?? {};
  const byKey = new Map();
  const byId = new Map();
  Object.values(data).forEach((champion) => {
    if (!champion) return;
    byKey.set(String(champion.key), champion.name);
    byId.set(String(champion.id).toLowerCase(), champion.name);
  });

  return (championId) => {
    if (championId === null || championId === undefined || championId === "") return "待公布";
    const raw = String(championId);
    return byKey.get(raw) ?? byId.get(raw.toLowerCase()) ?? prettifyChampion(raw);
  };
}

export function prettifyChampion(value) {
  return String(value)
    .replace(/^champion[_-]?/i, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim() || "待公布";
}

function teamById(teams, id) {
  if (!id) return null;
  return safeArray(teams).find((team) => String(team?.id) === String(id)) ?? null;
}

function sideTeamId(game, feedMeta, side) {
  const fromGame = safeArray(game?.teams).find((team) => String(team?.side).toLowerCase() === side)?.id;
  const meta = side === "blue" ? feedMeta?.blueTeamMetadata : feedMeta?.redTeamMetadata;
  return fromGame ?? meta?.esportsTeamId ?? null;
}

function normalizeRoster(teamMetadata, resolveChampion) {
  const participants = safeArray(teamMetadata?.participantMetadata).map((participant) => ({
    participantId: participant?.participantId,
    player: participant?.summonerName || participant?.playerName || "待公布",
    champion: resolveChampion(participant?.championId),
    role: normalizeRole(participant?.role)
  }));

  return ROLE_ORDER.map((role) => participants.find((item) => item.role === role) ?? {
    participantId: null,
    player: "待公布",
    champion: "待公布",
    role
  });
}

export function buildMatchModel({ event, eventDetails, windowPayload, resolveChampion, now = new Date() }) {
  const eventNode = eventDetails?.data?.event ?? eventDetails?.event ?? {};
  const match = eventNode?.match ?? event?.match ?? {};
  const game = pickCurrentGame(eventDetails) ?? {};
  const feed = windowPayload?.data ?? windowPayload ?? {};
  const metadata = feed?.gameMetadata ?? {};
  const teams = safeArray(match?.teams?.length ? match.teams : event?.match?.teams);

  const blueId = sideTeamId(game, metadata, "blue");
  const redId = sideTeamId(game, metadata, "red");
  const blueTeam = teamById(teams, blueId) ?? teams[0] ?? {};
  const redTeam = teamById(teams, redId) ?? teams[1] ?? {};
  const latestFrame = safeArray(feed?.frames).at(-1) ?? {};

  return {
    eventId: eventNode?.id ?? event?.id ?? match?.id ?? "unknown",
    gameId: game?.id ?? metadata?.gameId ?? "unknown",
    gameNumber: game?.number ?? 1,
    blockName: eventNode?.blockName ?? event?.blockName ?? "LPL",
    state: game?.state ?? event?.state ?? "inProgress",
    updatedAt: now.toISOString(),
    blue: {
      id: blueTeam?.id ?? blueId,
      name: blueTeam?.name ?? blueTeam?.code ?? "蓝色方",
      code: blueTeam?.code ?? blueTeam?.name ?? "BLUE",
      score: Number(blueTeam?.result?.gameWins ?? 0),
      roster: normalizeRoster(metadata?.blueTeamMetadata, resolveChampion),
      live: latestFrame?.blueTeam ?? null
    },
    red: {
      id: redTeam?.id ?? redId,
      name: redTeam?.name ?? redTeam?.code ?? "红色方",
      code: redTeam?.code ?? redTeam?.name ?? "RED",
      score: Number(redTeam?.result?.gameWins ?? 0),
      roster: normalizeRoster(metadata?.redTeamMetadata, resolveChampion),
      live: latestFrame?.redTeam ?? null
    }
  };
}

function rosterLine(team, includePlayers, compact = false) {
  const parts = team.roster.map((pick) => {
    const role = compact ? ROLE_LABELS[pick.role].replace("路", "") : ROLE_LABELS[pick.role];
    return includePlayers
      ? `${role} ${pick.player}·${pick.champion}`
      : `${role} ${pick.champion}`;
  });
  return parts.join(compact ? " / " : "\n");
}

export function formatMatch(model, { format = "compact", includePlayers = true, locale = "zh-CN" } = {}) {
  const stamp = new Intl.DateTimeFormat(locale, {
    month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false
  }).format(new Date(model.updatedAt));
  const score = `${model.blue.code} ${model.blue.score}-${model.red.score} ${model.red.code}`;

  if (format === "full") {
    return [
      `【LPL｜${model.blockName}｜第${model.gameNumber}局】`,
      `比赛：${model.blue.name} vs ${model.red.name}（${score}）`,
      "",
      `蓝色方：${model.blue.name}`,
      rosterLine(model.blue, includePlayers, false),
      "",
      `红色方：${model.red.name}`,
      rosterLine(model.red, includePlayers, false),
      "",
      `更新时间：${stamp}`
    ].join("\n");
  }

  return [
    `LPL｜${model.blue.code} vs ${model.red.code}｜G${model.gameNumber}｜${score}`,
    `蓝方 ${model.blue.code}：${rosterLine(model.blue, includePlayers, true)}`,
    `红方 ${model.red.code}：${rosterLine(model.red, includePlayers, true)}`,
    `更新 ${stamp}`
  ].join("\n");
}

export const DEMO_MODEL = {
  eventId: "demo-event",
  gameId: "demo-game",
  gameNumber: 2,
  blockName: "2026 Split 3 · 常规赛",
  state: "inProgress",
  updatedAt: new Date().toISOString(),
  blue: {
    id: "blg", name: "Bilibili Gaming", code: "BLG", score: 1,
    roster: [
      { role: "top", player: "Bin", champion: "雷克顿" },
      { role: "jungle", player: "Xun", champion: "悟空" },
      { role: "mid", player: "knight", champion: "阿兹尔" },
      { role: "bottom", player: "Elk", champion: "卡莎" },
      { role: "support", player: "ON", champion: "洛" }
    ]
  },
  red: {
    id: "tes", name: "Top Esports", code: "TES", score: 0,
    roster: [
      { role: "top", player: "369", champion: "奎桑提" },
      { role: "jungle", player: "Kanavi", champion: "蔚" },
      { role: "mid", player: "Creme", champion: "奥莉安娜" },
      { role: "bottom", player: "JackeyLove", champion: "伊泽瑞尔" },
      { role: "support", player: "Crisp", champion: "芮尔" }
    ]
  }
};
