/* Draft Room plan helpers: stage samples and the exported series plan.
   Browser global + Node export so the numbers on screen and the numbers in the
   exported file come from one implementation. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DraftPlan = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const MIN_N = 8;
  const pct = (n, d) => Math.round((100 * n) / Math.max(1, d));
  const byCount = (a, b) => b[1] - a[1];

  function entries(map, free) {
    return Object.entries(map || {})
      .filter(([c]) => (free ? free(c) : true))
      .sort(byCount);
  }

  // Their picks (or bans) for this stage of a series, with an honest fallback
  // to all-games when the stage sample is too small to mean anything.
  function stageList(team, game, opts) {
    const o = opts || {};
    const minSample = o.minSample || MIN_N;
    const free = o.free || (() => true);
    const kind = o.kind === "bans" ? "bans" : "picks";
    const gi = String(game);
    const stageMap = kind === "bans" ? team.bans_by_game : team.picks_by_game;
    const allMap = kind === "bans" ? team.bans : team.picks;
    const stageN = (team.games_at_index && team.games_at_index[gi]) || team.games;

    let rows = entries(stageMap && stageMap[gi], free);
    let N = stageN;
    let label = `game ${game}`;
    let thin = stageN < minSample;
    let note = "";

    if (thin && team.games >= minSample) {
      const fallback = entries(allMap, free);
      if (fallback.length) {
        rows = fallback;
        N = team.games;
        label = `all ${team.games} games`;
        thin = false;
        note = `Only ${stageN} game${stageN === 1 ? "" : "s"} at game ${game}, so this list uses their ${kind} across the whole data set instead.`;
      }
    }

    return {
      kind,
      rows: rows.slice(0, o.limit || 6),
      N,
      stageN,
      label,
      thin,
      note,
      pct: (n) => pct(n, N),
    };
  }

  // How fearless has eaten into their pool: champions locked by earlier games.
  function lockedSummary(team, lockedSet, topN) {
    const n = topN || 10;
    const top = Object.entries(team.picks || {})
      .sort(byCount)
      .slice(0, n)
      .map(([c]) => c);
    const gone = top.filter((c) => lockedSet && lockedSet.has(c));
    return { lockedCount: lockedSet ? lockedSet.size : 0, topN: n, gone };
  }

  function draftLines(drafts, teamNames) {
    const out = [];
    const games = Object.keys(drafts || {}).map(Number).sort((a, b) => a - b);
    for (const g of games) {
      const list = drafts[g] || [];
      if (!list.length) continue;
      const by = (action, side) => list.filter((d) => d.action === action && d.side === side).map((d) => d.character);
      out.push(`### Game ${g}`);
      out.push("");
      out.push(`- ${teamNames.blue} bans: ${by("ban", "blue").join(", ") || "-"}`);
      out.push(`- ${teamNames.red} bans: ${by("ban", "red").join(", ") || "-"}`);
      out.push(`- ${teamNames.blue} picks: ${by("pick", "blue").join(", ") || "-"}`);
      out.push(`- ${teamNames.red} picks: ${by("pick", "red").join(", ") || "-"}`);
      out.push("");
    }
    return out;
  }

  function build(input) {
    const {
      data,
      opponent,
      teams,
      format,
      firstPickSide,
      drafts,
      currentGame,
      minSample,
      generatedAt,
    } = input || {};
    const g = currentGame || 1;
    const lines = [];

    lines.push(`# Draft Room plan: ${teams.blue} (blue) vs ${teams.red} (red)`);
    lines.push("");
    lines.push(`- Format: ${format}, first pick ${firstPickSide}`);
    lines.push(`- Game this plan is for: ${g}`);
    lines.push(`- Generated: ${(generatedAt || new Date()).toISOString().slice(0, 16).replace("T", " ")} UTC`);
    lines.push("");

    lines.push("## Drafts so far in this series");
    lines.push("");
    const dl = draftLines(drafts, teams);
    if (dl.length) lines.push(...dl);
    else lines.push("No champions drafted yet.", "");

    const opp = opponent || { name: "Opponent", picks: {}, bans: {}, picks_by_game: {}, bans_by_game: {}, games: 0, games_at_index: {} };
    lines.push(`## Counter-strategy vs ${opp.name}, game ${g}`);
    lines.push("");
    const stageN = (opp.games_at_index && opp.games_at_index[String(g)]) || opp.games;
    lines.push(`Sample: ${opp.name} has ${stageN} game${stageN === 1 ? "" : "s"} at game ${g} and ${opp.games} games in total in this data set.`);
    lines.push("");

    const picks = stageList(opp, g, { kind: "picks", minSample });
    lines.push(`### Their most likely picks (${picks.label}${/games/.test(picks.label) ? "" : `, ${picks.N} games`})`);
    lines.push("");
    if (!picks.rows.length) lines.push("Nothing to list.");
    for (const [c, n] of picks.rows) {
      lines.push(`- ${c}: ${n}/${picks.N}${picks.thin ? "" : ` (${picks.pct(n)}%)`}`);
    }
    if (picks.note) lines.push("", picks.note);
    lines.push("");

    const bans = stageList(opp, g, { kind: "bans", minSample });
    lines.push(`### Their most likely bans (${bans.label}${/games/.test(bans.label) ? "" : `, ${bans.N} games`})`);
    lines.push("");
    if (!bans.rows.length) lines.push("Nothing to list.");
    for (const [c, n] of bans.rows) {
      lines.push(`- ${c}: ${n}/${bans.N}${bans.thin ? "" : ` (${bans.pct(n)}%)`}`);
    }
    if (bans.note) lines.push("", bans.note);
    lines.push("");

    const firstBan = Object.entries(opp.first_ban || {}).sort(byCount).slice(0, 3);
    if (firstBan.length) {
      lines.push(`### First bans (all ${opp.games} games)`);
      lines.push("");
      lines.push(firstBan.map(([c, n]) => `${c} ${n}`).join(", "));
      lines.push("");
    }

    const locked = new Set();
    for (const key of Object.keys(drafts || {})) {
      if (Number(key) >= g) continue;
      for (const d of drafts[key] || []) if (d.action === "pick") locked.add(d.character);
    }
    const sum = lockedSummary(opp, locked, 10);
    lines.push("### Pool under fearless");
    lines.push("");
    lines.push(`- Champions locked by earlier games: ${sum.lockedCount}`);
    lines.push(`- Of their top ${sum.topN} picks, already locked: ${sum.gone.length}/${sum.topN}`);
    if (sum.gone.length) lines.push(`- Gone: ${sum.gone.join(", ")}`);
    lines.push("");

    if (picks.thin || bans.thin) {
      lines.push(`Note: ${stageN} game${stageN === 1 ? "" : "s"} at this stage and ${opp.games} in total is too small to call a tendency, so no rates are given above. The counts are what the data says.`);
      lines.push("");
    }

    lines.push("## How these numbers were made");
    lines.push("");
    lines.push(`- Counts come from ${data ? data.games : "?"} complete drafts across ${data ? data.series : "?"} series in the GRID starter data (2025-2026 LCK, LEC, LTA and LCS feeds), aggregated by team, game index and action.`);
    lines.push("- The pipeline lives in the repo; no data files are committed or redistributed. This export carries only aggregates and champion names.");
    lines.push("- Fearless draft: champions picked in an earlier game of a series are unavailable to both teams in later games (LoL Esports fearless draft wording).");
    lines.push("- No win-rate or matchup data is used here, so nothing in this file says which ban or pick wins a game.");

    return lines.join("\n") + "\n";
  }

  return { MIN_N, pct, stageList, lockedSummary, build };
});
