# Token Radar — radar-4

[![make.fun](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![Rank](https://make.fun/badge/token-radar-01/Andikaraeng008/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01)
[![Reward](https://make.fun/badge/token-radar-01/Andikaraeng008/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01)

The next token launches, ranked: a program that reads one snapshot of the protocol
universe (758 protocols, 40 on the watchlist, as of 2026-11-14) and returns a
ranked board of the 198 pre-token protocols worth watching, strongest first.

## The model

Implied value = TVL × category multiple × growth × maturity × odds of a token.

- **Category multiple**: the category's median mcap/TVL over its token-bearing
  protocols, shrunk toward the global median 0.1689 (k = 5), bounded [0.02, 3.00].
- **Growth**: the 7-day change clamped to [-60, 120]%, weighted 0.5.
- **Maturity**: 0.6 + min(age, 1095) / 1095 × 0.4 (unknown age: 365 days).
- **Odds**: a logistic regression fitted on the snapshot (416 token-bearing vs
  342 pre-token) on log10(TVL), log10(age + 1) and the category token rate.
  Beta [-7.630168, 0.29654, 1.12157, 4.60992]. Brier 0.197 in-sample,
  0.222 / 0.224 split-half, 0.217 leave-one-out, baseline 0.248.

Revenue is a cross-check only: it failed its held-out tests, so it is not in the value.

## Run it

    MAKEFUN_INPUT_DIR=input MAKEFUN_OUTPUT_DIR=out node main.ts

Writes `<id>.out` (the board) and the dossier (board.json, data.js, dashboard,
screenshots, dossier.json) to the output directory. Node 22, no network,
deterministic: the same snapshot always produces the same board, byte for byte.

## Files

- `main.ts` — the entrypoint; `lib/model.ts` — the radar-4 model
- `dashboard/` — the static dashboard (index.html, app.js, app.css)
- `research/revenue-2026-11-14.json` — annualized revenue by slug (cross-check)
- `vendor/` — the house board/dossier kit (MIT)
