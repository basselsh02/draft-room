# Draft Room

A fearless-draft board for League of Legends, built on real professional draft data.

## What is in here
- `index.html` the page
- `engine.js` draft order, legality and the fearless lock set
- `plan.js` the counter-strategy plan builder and the Markdown export
- `data.json` aggregates computed from the GRID feeds, plus a small labelled excerpt of real series for the demo picker
- `tests/` 17 tests
- `tools/` the two data scripts that produce `data.json` (they need the GRID feeds, which are not in this repository)

The raw GRID feeds and the extracted per-pick dataset are not committed here. `data.json` holds aggregates and a small excerpt of real series only.

## Run it
The page fetches `data.json`, so it has to be served over http rather than opened as a file:
`python3 -m http.server 8000`, then open `http://localhost:8000/`.

To see the fearless lockout, add `?demo=2950569&game=3` to the URL. That loads a real series at game 3, with 20 champions locked.

## Tests
`node --test tests/engine.test.mjs tests/plan.test.mjs` (Node.js LTS). Expect `# pass 17`.

## In PyCharm Professional
`File > Open` this folder, run the tests from the IDE terminal, and use `Open in Browser` on `index.html` with the built-in web server.

## Data
Draft data from the official GRID esports feeds provided for the Sky's The Limit hackathon: 1,679 complete games, 735 series, 44 teams. The fearless rule follows the published LoL Esports wording: champions picked in previous games of a best-of series become unavailable for both teams in subsequent games.

Honest limit: this is aggregates over 1,679 games, not a prediction engine. Every rate on screen carries the count it came from, and rates built on fewer than 8 games are labelled as thin samples.
