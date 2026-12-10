"""Extract draft (pick/ban) events from the organiser's GRID LoL series feeds.

Input : GRID_ROOT (the starter repo clone, never committed)
Output: data/<PART>.jsonl, one row per pick or ban, joined to meta/games.csv.

In a LoL feed the draft of game N appears before that game's series-started-game
event, so drafts are collected into blocks and each block is closed and bound to
the game announced by the next series-started-game event. Blocks are then joined
to meta/games.csv by game id, which carries the authoritative game_number.
"""
import zstandard as zstd, json, io, os, csv
from multiprocessing import Pool

ROOT = os.environ.get("GRID_ROOT", "grid-starter")
PART = os.environ.get("PART", "drafts")
OUT = os.environ.get("OUT", f"data/{PART}.jsonl")
START = int(os.environ.get("START", "0"))
END = int(os.environ.get("END", "100000"))

def load_games():
    games = {}
    with open(os.path.join(ROOT, "meta", "games.csv"), newline="", encoding="utf-8") as fh:
        for g in csv.DictReader(fh):
            if g.get("title") != "lol":
                continue
            games.setdefault(g["series_id"], []).append(g)
    for k in games:
        games[k].sort(key=lambda g: int(g["game_number"]))
    return games

GAMES = load_games()

def parse_series(args):
    sid, path, meta = args
    blocks = []
    cur = []
    dctx = zstd.ZstdDecompressor()
    try:
        with open(path, "rb") as fh, dctx.stream_reader(fh) as r:
            rd = io.TextIOWrapper(r, encoding="utf-8")
            for line in rd:
                if ("team-picked-character" not in line and "team-banned-character" not in line
                        and "series-started-game" not in line):
                    continue
                try:
                    env = json.loads(line)
                except Exception:
                    continue
                for ev in env.get("events", []):
                    t = ev.get("type", "")
                    if t == "series-started-game":
                        gs = ((ev.get("actor") or {}).get("stateDelta") or {}).get("games") or []
                        gid = gs[-1].get("id") if gs else None
                        if gid:
                            blocks.append((gid, cur))
                            cur = []
                        continue
                    if t not in ("team-picked-character", "team-banned-character"):
                        continue
                    actor = ev.get("actor") or {}
                    st = actor.get("state") or {}
                    tgt = ev.get("target") or {}
                    cur.append({
                        "action": "ban" if "banned" in t else "pick",
                        "side": st.get("side"),
                        "team_id": actor.get("id"),
                        "team": st.get("name"),
                        "character": (tgt.get("state") or {}).get("name") or tgt.get("id"),
                        "ts": env.get("occurredAt"),
                    })
    except Exception as e:
        return {"sid": sid, "error": str(e), "rows": [], "bad": 1}
    if cur:
        blocks.append((None, cur))
    games = GAMES.get(sid, [])
    by_id = {g["game_id"]: g for g in games}
    rows, bad = [], 0
    for idx, (gid, block) in enumerate(blocks):
        gm = by_id.get(gid)
        if gm is None:
            gm = games[idx] if idx < len(games) else {}
        if len(block) != 20:
            bad += 1
        for i, d in enumerate(block):
            d.update({
                "series_id": sid, "game_id": gm.get("game_id"),
                "game_index": int(gm["game_number"]) if gm.get("game_number") else None,
                "order": i + 1, "patch": gm.get("patch"),
                "tournament": meta.get("event"), "stage": meta.get("stage"),
                "scheduled_start": meta.get("scheduled_start"), "teams": meta.get("teams"),
                "winner_team_id": gm.get("winner_team_id"),
                "session_valid": gm.get("session_valid"),
            })
            rows.append(d)
    return {"sid": sid, "rows": rows, "bad": bad, "n_blocks": len(blocks), "n_games": len(games)}

def main():
    with open(os.path.join(ROOT, "lol", "series.csv"), newline="", encoding="utf-8") as fh:
        series = list(csv.DictReader(fh))
    meta = {s["series_id"]: s for s in series}
    series = series[START:END]
    tasks = [(s["series_id"], os.path.join(ROOT, s["file"]), meta[s["series_id"]]) for s in series]
    done = errs = bad_blocks = count_mismatch = 0
    with open(OUT, "w", encoding="utf-8") as out, Pool(2) as pool:
        for res in pool.imap_unordered(parse_series, tasks, chunksize=4):
            done += 1
            if res.get("error"):
                errs += 1
            bad_blocks += res.get("bad", 0)
            if res.get("n_blocks") != res.get("n_games"):
                count_mismatch += 1
            for row in res["rows"]:
                out.write(json.dumps(row) + "\n")
    print("done", done, "errors", errs, "blocks_not_20", bad_blocks,
          "series_block_vs_meta_mismatch", count_mismatch, flush=True)

if __name__ == "__main__":
    main()
