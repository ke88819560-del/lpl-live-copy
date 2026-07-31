import test from "node:test";
import assert from "node:assert/strict";
import {
  getLiveEvents,
  makeChampionResolver,
  buildMatchModel,
  formatMatch,
  normalizeRole
} from "../core.js";

test("只保留正在直播的 LPL 事件", () => {
  const payload = { data: { schedule: { events: [
    { state: "inProgress", league: { slug: "lpl" }, id: "1" },
    { state: "completed", league: { slug: "lpl" }, id: "2" },
    { state: "inProgress", league: { slug: "lck" }, id: "3" }
  ] } } };
  assert.deepEqual(getLiveEvents(payload).map((event) => event.id), ["1"]);
});

test("角色别名可以归一化", () => {
  assert.equal(normalizeRole("ADC"), "bottom");
  assert.equal(normalizeRole("JG"), "jungle");
  assert.equal(normalizeRole("utility"), "support");
});

test("构建红蓝方阵容并输出可复制文字", () => {
  const resolver = makeChampionResolver({ data: {
    Renekton: { id: "Renekton", key: "58", name: "雷克顿" },
    Vi: { id: "Vi", key: "254", name: "蔚" }
  } });
  const event = { state: "inProgress", blockName: "常规赛", match: { id: "100", teams: [
    { id: "1", name: "Blue Team", code: "BLU", result: { gameWins: 1 } },
    { id: "2", name: "Red Team", code: "RED", result: { gameWins: 0 } }
  ] } };
  const details = { data: { event: { id: "100", blockName: "常规赛", match: {
    teams: event.match.teams,
    games: [{ id: "99999999", number: 2, state: "inProgress", teams: [{ id: "1", side: "blue" }, { id: "2", side: "red" }] }]
  } } } };
  const windowPayload = { gameMetadata: {
    blueTeamMetadata: { esportsTeamId: "1", participantMetadata: [{ role: "top", summonerName: "A", championId: "58" }] },
    redTeamMetadata: { esportsTeamId: "2", participantMetadata: [{ role: "jungle", summonerName: "B", championId: "Vi" }] }
  }, frames: [] };
  const model = buildMatchModel({ event, eventDetails: details, windowPayload, resolveChampion: resolver, now: new Date("2026-08-01T00:00:00Z") });
  assert.equal(model.blue.roster[0].champion, "雷克顿");
  assert.equal(model.red.roster[1].champion, "蔚");
  assert.match(formatMatch(model), /蓝方 BLU/);
  assert.match(formatMatch(model), /雷克顿/);
});
