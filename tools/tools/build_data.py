"""Build the app's data file from the extracted draft events.

Reads : data/drafts.jsonl, meta/characters.csv, meta/teams.csv
Writes: site/data.json  (aggregates plus a small series excerpt for the demo)
"""
import json, csv, os, collections

ROOT = os.environ.get("GRID_ROOT", "grid-starter")
DRAFTS = os.environ.get("DRAFTS", "data/drafts.jsonl")
OUT = os.environ.get("OUT", "data.json")
DEMO_SERIES = 24
PER_GAME = 20

rows = [json.loads(l) for l in open(DRAFTS, encoding="utf-8")]
by_game = collections.defaultdict(list)
for r in rows:
    by_game[(r["series_id"], r["game_index"])].append(r)
complete_games = {k: sorted(v, key=lambda r: r["order"]) for k, v in by_game.items() if len(v) == PER_GAME}

teams = {}
with open(os.path.join(ROOT, "meta", "teams.csv"), newline="", encoding="utf-8") as fh:
    for t in csv.DictReader(fh):
        if t.get("title") == "lol":
            teams[t["team_id"]] = t["name"]

chars = []
with open(os.path.join(ROOT, "meta", "characters.csv"), newline="", encoding="utf-8") as fh:
    for c in csv.DictReader(fh):
        if c.get("title") == "lol":
            chars.append({"name": c["name"], "games": int(c["games_played"] or 0)})
chars.sort(key=lambda c: -c["games"])

def blank():
    return {"games": 0, "series": set(), "picks": collections.Counter(),
            "picks_by_game": collections.defaultdict(collections.Counter),
            "bans": collections.Counter(), "bans_by_game": collections.defaultdict(collections.Counter),
            "first_pick": collections.Counter(), "first_ban": collections.Counter(),
            "distinct_picks_by_game": collections.defaultdict(list)}

stats = collections.defaultdict(blank)
series_meta = {}
for (sid, gi), evs in complete_games.items():
    first = evs[0]
    series_meta[sid] = {"series_id": sid, "tournament": first["tournament"], "stage": first["stage"],
                        "start": first["scheduled_start"], "teams": first["teams"]}
    for e in evs:
        t = e["team_id"]
        if t is None:
            continue
        s = stats[t]
        if e["action"] == "pick":
            s["picks"][e["character"]] += 1
            s["picks_by_game"][gi][e["character"]] += 1
        else:
            s["bans"][e["character"]] += 1
            s["bans_by_game"][gi][e["character"]] += 1
    for t in {e["team_id"] for e in evs}:
        stats[t]["games"] += 1
        stats[t]["series"].add(sid)
    picks = [e for e in evs if e["action"] == "pick"]
    if picks:
        stats[picks[0]["team_id"]]["first_pick"][picks[0]["character"]] += 1
    bans = [e for e in evs if e["action"] == "ban"]
    if bans:
        stats[bans[0]["team_id"]]["first_ban"][bans[0]["character"]] += 1
    for t in {e["team_id"] for e in evs}:
        stats[t]["distinct_picks_by_game"][gi].append(len({e["character"] for e in picks if e["team_id"] == t}))

out_teams = []
for tid, s in stats.items():
    if s["games"] < 4:
        continue
    out_teams.append({
        "team_id": tid, "name": teams.get(tid, tid),
        "games": s["games"], "series": len(s["series"]),
        "picks": dict(s["picks"].most_common(40)),
        "picks_by_game": {str(k): dict(v.most_common(20)) for k, v in s["picks_by_game"].items()},
        "bans": dict(s["bans"].most_common(40)),
        "bans_by_game": {str(k): dict(v.most_common(20)) for k, v in s["bans_by_game"].items()},
        "first_pick": dict(s["first_pick"].most_common(10)),
        "first_ban": dict(s["first_ban"].most_common(10)),
        "games_at_index": {str(k): len(v) for k, v in sorted(s["distinct_picks_by_game"].items()) if v},
        "distinct_picks_by_game": {str(k): round(sum(v) / len(v), 2)
                                   for k, v in sorted(s["distinct_picks_by_game"].items()) if v},
    })
out_teams.sort(key=lambda t: -t["games"])

demo = []
for sid in sorted(series_meta, key=lambda x: series_meta[x]["start"] or "", reverse=True):
    games = sorted({gi for (s, gi) in complete_games if s == sid})
    if len(games) < 2 or len(games) > 5:
        continue
    demo.append({**series_meta[sid],
                 "games": [{"game_index": gi,
                            "draft": [{"action": e["action"], "side": e["side"], "team": e["team"],
                                       "team_id": e["team_id"], "character": e["character"]}
                                      for e in complete_games[(sid, gi)]]} for gi in games]})
    if len(demo) >= DEMO_SERIES:
        break

data = {"source": "GRID Sky's The Limit 2026 LoL feeds, aggregates only",
        "games": len(complete_games), "series": len(series_meta),
        "champions": chars, "teams": out_teams, "demo_series": demo}
with open(OUT, "w", encoding="utf-8") as fh:
    json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
print("teams", len(out_teams), "games", len(complete_games), "series", len(series_meta),
      "demo", len(demo), "size_kb", round(os.path.getsize(OUT) / 1024))
