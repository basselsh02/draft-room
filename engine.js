/* Draft Room engine: draft order, fearless lockout, move legality.
   Browser global + Node export, so the rules can be unit tested. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DraftEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STEP_TAGS = [
    "ban-fp", "ban-op", "ban-fp", "ban-op", "ban-fp", "ban-op",
    "pick-fp", "pick-op", "pick-op", "pick-fp", "pick-fp", "pick-op",
    "ban-op", "ban-fp", "ban-op", "ban-fp",
    "pick-op", "pick-fp", "pick-fp", "pick-op",
  ];
  const STEPS_PER_GAME = STEP_TAGS.length;

  const other = (side) => (side === "blue" ? "red" : "blue");

  function makeOrder(firstPickSide) {
    const flip = firstPickSide !== "blue";
    return STEP_TAGS.map((tag) => {
      const [action, role] = tag.split("-");
      const isFirst = role === "fp";
      const side = isFirst ? (flip ? "red" : "blue") : (flip ? "blue" : "red");
      return { action, side, role };
    });
  }

  class Series {
    constructor({ format = "BO3", firstPickSide = "blue", teams = {}, rule = "global" } = {}) {
      this.format = format === "BO5" ? "BO5" : "BO3";
      this.firstPickSide = firstPickSide === "red" ? "red" : "blue";
      this.teams = teams;
      this.rule = rule === "team" ? "team" : "global";
      this.order = makeOrder(this.firstPickSide);
      this.games = { 1: [] };
      this.game = 1;
    }

    get maxGames() { return this.format === "BO5" ? 5 : 3; }

    gameDraft(gameIndex = this.game) { return this.games[gameIndex] || []; }

    step(gameIndex = this.game) { return this.gameDraft(gameIndex).length; }

    isComplete(gameIndex = this.game) { return this.step(gameIndex) >= STEPS_PER_GAME; }

    lockedPicks(before = this.game) {
      const locked = new Map();
      for (const key of Object.keys(this.games)) {
        const gi = Number(key);
        if (gi >= before) continue;
        for (const entry of this.games[key]) {
          if (entry.action !== "pick") continue;
          const mapKey = this.rule === "team" ? `${entry.character}::${entry.side}` : entry.character;
          if (!locked.has(mapKey)) locked.set(mapKey, gi);
        }
      }
      return locked;
    }

    lockedFor(side, gameIndex = this.game) {
      const locked = this.lockedPicks(gameIndex);
      if (this.rule === "global") return locked;
      const out = new Map();
      for (const [key, gi] of locked) {
        const [character, lockedSide] = key.split("::");
        if (lockedSide === side) out.set(character, gi);
      }
      return out;
    }

    usedInGame(gameIndex = this.game) {
      return new Set(this.gameDraft(gameIndex).map((d) => d.character));
    }

    currentStep(gameIndex = this.game) {
      const idx = this.step(gameIndex);
      return idx < STEPS_PER_GAME ? this.order[idx] : null;
    }

    check(character, gameIndex = this.game) {
      const step = this.currentStep(gameIndex);
      if (!step) return "the draft is complete";
      const locked = this.lockedFor(step.side, gameIndex);
      if (locked.has(character)) {
        return `${character} was picked in game ${locked.get(character)} and is locked by fearless draft`;
      }
      if (this.usedInGame(gameIndex).has(character)) {
        return `${character} is already used in game ${gameIndex}`;
      }
      return null;
    }

    draft(character, gameIndex = this.game) {
      const reason = this.check(character, gameIndex);
      if (reason) return { ok: false, reason };
      const step = this.currentStep(gameIndex);
      const draft = this.gameDraft(gameIndex);
      draft.push({ action: step.action, side: step.side, role: step.role, character });
      if (draft.length >= STEPS_PER_GAME && gameIndex < this.maxGames) {
        this.games[gameIndex + 1] = this.games[gameIndex + 1] || [];
        this.game = gameIndex + 1;
      }
      return { ok: true, step, game: this.game };
    }

    load(draftsByGame, { game } = {}) {
      this.games = {};
      for (const [gi, entries] of Object.entries(draftsByGame)) {
        this.games[Number(gi)] = entries.map((e, i) => ({
          action: e.action,
          side: e.side,
          role: this.order[i] ? this.order[i].role : null,
          character: e.character,
          team: e.team,
        }));
      }
      const keys = Object.keys(this.games).map(Number);
      this.game = game || (keys.length ? Math.min(this.maxGames, Math.max(...keys)) : 1);
    }
  }

  return { STEP_TAGS, STEPS_PER_GAME, makeOrder, Series, other };
});
