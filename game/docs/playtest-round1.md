# Playtest round 1 (v1) — summary

Seven AI playtesters, each with a role persona, played all three scenarios through the CLI (several also through the phone UI).

| Persona | Realism | Fun | Best scores (s1 / s2 / s3) |
|---|---|---|---|
| Demand planner | 5 | 6 | 8516 / 8924 / 9171 |
| Supply planner | 6 | 6 | 8198 / 8987 / 8552 |
| Chief supply chain officer | 6 | 6 | 8051 / 9145 / 8222 |
| DC leader | 5 | 6 | 7482 / 9149 / 9083 |
| Plant manager | 6 | 6 | 8180 / 9273 / 9220 |
| Sales leader | 6 | 6 | 7906 / 8959 / 8605 |
| Engineer | 6 | 6 | 8706 / 8940 avg / 9192 avg |

## Bugs (reported by 3+ testers marked ★)
- ★ Temp weekend crew reduced capacity (temp hours subtracted, never added).
- ★ Hidden resin cap in s2, which has no sourcing lever; coach advised spot buys the player could not make.
- ★ Pre-build silently produced nothing when lines were full (lowest priority, no warning).
- ★ Coach blamed capacity for shortages that were forecast misses.
- Second railcar order overwrote the first; customer read could be wasted and undone; preview refused at 0 actions; displayed price lagged a week; favourable variance shown as a cost; cash rounding showed a miss as a hit; outlook rewrote past weeks; game lost on reload; slider lost focus; toast covered buttons.

## Model and design issues
- ★ Price was a free win: +12% everywhere, 2-week notice, no retailer reaction, muted elasticity before the storm.
- ★ The s3 storm was billed at 60% but always hit; s3 was solved in week 1.
- ★ Absorption costing rewarded building inventory (higher safety stock raised profit and lowered cost/case).
- Demand noise had no persistence; promos had no event-level error, post-promo dip or cannibalisation; customer read was a free oracle.
- No forecast accuracy (WMAPE, bias); safety stock inflated by promo forecasts.
- No way to cut labor, schedule maintenance or choose run cycles; changeovers not modelled per line.
- DC had unlimited throughput, flat per-case freight, congestion only above 100%.
- No customer allocation or resin priority; no retail share loss; cash ignored receivables and payables.
- Later weeks were quiet; s1 barely rewarded good play.

## What v2 changes
See the commit "Fill Rate v2" and `docs/playtest-round2.md`.
