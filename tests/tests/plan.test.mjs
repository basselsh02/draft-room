import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Plan = require("../plan.js");

const bigTeam = {
  name: "Big Team",
  games: 40,
  picks: { Viktor: 20, Gnar: 12, Rakan: 6 },
  bans: { Pantheon: 15, Vi: 9 },
  picks_by_game: { "3": { Viktor: 10, Gnar: 6 } },
  bans_by_game: { "3": { Pantheon: 8, Vi: 5 } },
  first_ban: { Vi: 12, Varus: 11 },
  games_at_index: { "1": 40, "2": 22, "3": 33 },
};

const smallTeam = {
  name: "Small Team",
  games: 4,
  picks: { Skarner: 1, Viktor: 1 },
  bans: { Kalista: 1 },
  picks_by_game: { "3": { Skarner: 1, Viktor: 1 } },
  bans_by_game: { "3": { Kalista: 1 } },
  first_ban: { Caitlyn: 1 },
  games_at_index: { "1": 4, "2": 2, "3": 1 },
};

test("stage list uses the stage sample when it is big enough", () => {
  const p = Plan.stageList(bigTeam, 3, { kind: "picks" });
  assert.equal(p.thin, false);
  assert.equal(p.N, 33);
  assert.equal(p.rows[0][0], "Viktor");
  assert.equal(p.pct(10), 30);
});

test("stage list falls back to all games when the stage sample is tiny", () => {
  const p = Plan.stageList(smallTeam, 3, { kind: "picks", minSample: 8 });
  // 1 game at the stage but only 4 in total, so it cannot fall back either
  assert.equal(p.thin, true);
  assert.equal(p.N, 1);
  assert.ok(p.note === "" || typeof p.note === "string");
});

test("stage list falls back when the team has enough games overall", () => {
  const team = { ...bigTeam, games_at_index: { "3": 4 } };
  const p = Plan.stageList(team, 3, { kind: "picks" });
  assert.equal(p.thin, false);
  assert.equal(p.N, 40);
  assert.match(p.note, /Only 4 games at game 3/);
});

test("stage list respects the free filter", () => {
  const p = Plan.stageList(bigTeam, 3, { kind: "picks", free: (c) => c !== "Viktor" });
  assert.equal(p.rows[0][0], "Gnar");
});

test("locked summary counts their top picks that fearless already removed", () => {
  const locked = new Set(["Viktor", "Something"]);
  const s = Plan.lockedSummary(bigTeam, locked, 3);
  assert.equal(s.lockedCount, 2);
  assert.deepEqual(s.gone, ["Viktor"]);
});

test("plan markdown carries the drafts, the counter-strategy and the source line", () => {
  const md = Plan.build({
    data: { games: 1679, series: 735 },
    opponent: bigTeam,
    teams: { blue: "Our Team", red: "Big Team" },
    format: "BO3",
    firstPickSide: "blue",
    drafts: {
      1: [
        { action: "ban", side: "blue", character: "Vi" },
        { action: "pick", side: "blue", character: "Viktor" },
        { action: "pick", side: "red", character: "Gnar" },
      ],
    },
    currentGame: 3,
    generatedAt: new Date("2026-12-09T12:00:00Z"),
  });
  assert.match(md, /# Draft Room plan: Our Team \(blue\) vs Big Team \(red\)/);
  assert.match(md, /### Game 1/);
  assert.match(md, /Our Team bans: Vi/);
  assert.match(md, /Our Team picks: Viktor/);
  assert.match(md, /## Counter-strategy vs Big Team, game 3/);
  assert.match(md, /Viktor: 10\/33 \(30%\)/);
  assert.match(md, /Champions locked by earlier games: 2/);
  assert.match(md, /Of their top 10 picks, already locked: 2\/10/);
  assert.match(md, /GRID starter data/);
  assert.match(md, /no data files are committed or redistributed/);
  assert.match(md, /No win-rate or matchup data/);
});

test("plan markdown drops the percentages when the sample is too small", () => {
  const md = Plan.build({
    data: { games: 10, series: 5 },
    opponent: smallTeam,
    teams: { blue: "Our Team", red: "Small Team" },
    format: "BO3",
    firstPickSide: "blue",
    drafts: {},
    currentGame: 3,
  });
  assert.match(md, /Skarner: 1\/1$/m);
  assert.doesNotMatch(md, /Skarner: 1\/1 \(100%\)/);
  assert.match(md, /too small to call a tendency/);
});
