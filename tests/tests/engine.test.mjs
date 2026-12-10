import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { Series, makeOrder, STEPS_PER_GAME } = require("../engine.js");

test("draft order for a blue first pick matches the order the leagues use", () => {
  const order = makeOrder("blue").map((s) => `${s.action}-${s.side[0]}`);
  assert.deepEqual(order, [
    "ban-b","ban-r","ban-b","ban-r","ban-b","ban-r",
    "pick-b","pick-r","pick-r","pick-b","pick-b","pick-r",
    "ban-r","ban-b","ban-r","ban-b",
    "pick-r","pick-b","pick-b","pick-r",
  ]);
});

test("red first pick mirrors the order", () => {
  const order = makeOrder("red").map((s) => `${s.action}-${s.side[0]}`);
  assert.deepEqual(order, [
    "ban-r","ban-b","ban-r","ban-b","ban-r","ban-b",
    "pick-r","pick-b","pick-b","pick-r","pick-r","pick-b",
    "ban-b","ban-r","ban-b","ban-r",
    "pick-b","pick-r","pick-r","pick-b",
  ]);
});

test("each side gets five bans and five picks", () => {
  for (const fp of ["blue", "red"]) {
    const order = makeOrder(fp);
    const blue = order.filter((s) => s.side === "blue");
    assert.equal(blue.filter((s) => s.action === "ban").length, 5);
    assert.equal(blue.filter((s) => s.action === "pick").length, 5);
  }
});

test("a champion cannot be used twice in the same game", () => {
  const s = new Series();
  assert.equal(s.draft("Ashe").ok, true);
  const second = s.draft("Ashe");
  assert.equal(second.ok, false);
  assert.match(second.reason, /already used in game 1/);
});

test("a champion picked in game 1 is locked in game 2 for both teams", () => {
  const s = new Series();
  for (let i = 0; i < STEPS_PER_GAME; i++) {
    assert.equal(s.draft(`C${i}`).ok, true, `step ${i} should be legal`);
  }
  assert.equal(s.isComplete(1), true);
  assert.equal(s.game, 2);
  assert.equal(s.lockedFor("blue", 2).size, 10);
  // steps 1-6 are bans; C6 is the first pick of game 1
  assert.equal(s.check("C6", 2), "C6 was picked in game 1 and is locked by fearless draft");
  assert.equal(s.draft("C6").ok, false);
  assert.equal(s.check("C0", 2), null, "a game 1 ban does not lock the champion");
});

test("bans do not lock a champion for later games, only picks do", () => {
  const s = new Series();
  s.draft("Ashe");
  assert.equal(s.gameDraft(1)[0].action, "ban");
  assert.equal(s.lockedFor("blue", 2).has("Ashe"), false);
});

test("the soft team-only rule locks a champion only for the team that picked it", () => {
  const s = new Series({ rule: "team" });
  for (let i = 0; i < STEPS_PER_GAME; i++) s.draft(`C${i}`);
  const draft = s.gameDraft(1);
  const bluePicks = draft.filter((d) => d.action === "pick" && d.side === "blue").map((d) => d.character).sort();
  const redPicks = draft.filter((d) => d.action === "pick" && d.side === "red").map((d) => d.character).sort();
  assert.equal(bluePicks.length, 5);
  assert.equal(redPicks.length, 5);
  const blueLocked = s.lockedFor("blue", 2);
  assert.deepEqual([...blueLocked.keys()].sort(), bluePicks);
  assert.equal(blueLocked.has(redPicks[0]), false);
});

test("a BO3 stops after game 3, a BO5 keeps going to game 5", () => {
  const bo3 = new Series({ format: "BO3" });
  for (let g = 1; g <= 3; g++) for (let i = 0; i < STEPS_PER_GAME; i++) assert.equal(bo3.draft(`G${g}C${i}`).ok, true);
  assert.equal(bo3.game, 3);
  assert.equal(bo3.currentStep(), null);
  assert.equal(bo3.draft("Late").ok, false);

  const bo5 = new Series({ format: "BO5" });
  for (let g = 1; g <= 4; g++) for (let i = 0; i < STEPS_PER_GAME; i++) bo5.draft(`H${g}C${i}`);
  assert.equal(bo5.game, 5);
});

test("loading a recorded series keeps the lockouts consistent", () => {
  const s = new Series({ format: "BO3" });
  const order = makeOrder("blue");
  const mk = (chars) => chars.map((c, i) => ({ action: order[i].action, side: order[i].side, character: c }));
  s.load({ 1: mk(Array.from({ length: 20 }, (_, i) => `A${i}`)) }, { game: 2 });
  assert.equal(s.lockedFor("blue", 2).size, 10);
  assert.equal(s.check("A6", 2), "A6 was picked in game 1 and is locked by fearless draft");
  assert.equal(s.check("A0", 2), null, "a game 1 ban does not lock the champion");
});

test("a full game advances the series and the next game starts empty", () => {
  const s = new Series({ format: "BO3", firstPickSide: "blue" });
  const pool = ["A","B","C","D","E","F","G","H","I","J","K","L","M","N","O","P","Q","R","S","T"];
  for (const c of pool) {
    const r = s.draft(c);
    assert.equal(r.ok, true);
  }
  assert.equal(s.game, 2);
  assert.equal(s.gameDraft(2).length, 0);
  assert.equal(s.step(), 0);
  assert.equal(s.lockedPicks(2).size, 10); // five picks each side, bans do not lock
});
