# Playtest round 2: Fill Rate v2

The same seven personas played v2 through the command-line version, mostly using seed 4242. All seven played the new scenario, "Line 2 keeps going down" (s4). Several also scripted strategies over 6 to 60 seeds to look for exploits.

## Scores

| Persona | Realism (r1 → r2) | Accuracy | Fun (r1 → r2) |
|---|---|---|---|
| Demand planner | 5 → 6.5 | 6 | 6 → 6.5 |
| Supply planner | 6 → 7 | 6 | 6 → 7 |
| Chief supply chain officer | 6 → 7.5 | 6 → 7 | 6 → 6.5 |
| DC leader | 5 → 7 | 5 → 6.5 | 6 → 7 |
| Plant manager | 6 → 7 | 6 → 7 | 6 → 7 |
| Sales leader | 6 → 7.5 | ~6 → 7 | 6 → 7 |
| Engineer | 6 → 7 | ~5 → 7 | 6 → 7 |

Every round-1 fix the testers checked held up:
- Temp crews now add capacity.
- The hidden resin cap is gone.
- Building inventory no longer counts as profit.
- Customer payments now come in late and suppliers are paid later (receivables and payables).
- The storm can miss.
- A blanket price rise no longer wins.
- Customer reads come back as ranges.
- The coach blames the right week for a shortage.

The engineer ran 1,800 fuzzed games and found no NaNs and no negative stock. Replays were identical, including after a save and reload.

## What they found

**Agreed by all seven: in the line 2 scenario (s4), fixing the root cause lost to patching it.** Results from one-move strategies:

| Tester | Seeds | Spares | Rebuild | Do nothing |
|---|---|---|---|---|
| Plant manager | 20 | 7438 | 6982 | 6613 |
| Engineer | 60 | 7660 | 7207 | 6776 |

- Preventive maintenance scored at or below doing nothing.
- Line 2 could break down during its own rebuild week (113 of 200 seeds).
- Spares also shortened stops on the foam line.
- The 8-week horizon gave a repaired line no value after the scenario ended.

**Bugs**

| Bug | Reported by |
|---|---|
| Resin was paid twice in the first 4 weeks of s1, s2 and s4, about $800k of phantom cash outflow | Engineer |
| Fill counted backorders twice, once as a new order and again when shipped | Engineer |
| The Memorial Day news named 16 and 18 oz cups, but only 16 oz demand rose | Five testers |
| Turning co-packing off and on restarted deliveries with no lead time | Engineer |
| Reloading the game link opened the brief, and "Start" overwrote the save | Engineer |
| The score could read "Profit $1.230M ✗ $1.230M" because of rounding | Engineer |
| The command-line version printed "lost cases −0" | Engineer |

**Scoring**
- **Running out was rewarded** (CSCO, engineer). Doing nothing in s4 reached 85% fill but scored 100 on cash and 97 on inventory days, and earned the working-capital star.
- **Low-effort week-1 moves scored near the top** (supply planner, plant manager). Examples: a 4-day week in the starter scenario; temps plus the promo forecast in the Fourth of July surge.

**Realism gaps**
- **Demand spikes.** Random swings of up to 2.2× in one week, with no story behind them, triggered share loss. That punishes chance, not decisions.
- **Safety stock suggestion.**
  - It came from one week of data and ignored supply risk: 0.2 weeks for the 16 oz cup on an unreliable line.
  - Nothing warned that extra safety stock can't be built when the lines are full.
- **Forecasting.**
  - No forecast value added: the game didn't show whether your overrides beat the statistical forecast.
  - The statistical forecast never learned from actuals.
- **Dock capacity never mattered**: peak shipments were 22k cases against a 26k cap. The promo chargeback ignored on-time delivery, so the DC shift and premium carriers were pure cost.
- **Allocation sat under the Price lever**, so the scenario that is short every week (s4) had no allocation rule.
- **Pricing.**
  - Distributors hardly reacted to price rises.
  - Surcharges never had to come off once resin eased.
- **Pre-build warning was misleading.** It said "12,000 won't fit" while about 4,500 were built, taken from other items' safety stock.
- **Last week.** Production in the final week never ships, so actions there do nothing.

## v3 changes

**Line 2 scenario (s4)**
- **Rebuild week:** no breakdowns can happen while line 2 is down for its rebuild.
- **Spares:** stops on line 2 only are 30% shorter (was 50%), and only until it's fixed. The week-1 news now says the spares are not in stock, which removes the contradiction.
- **Preventive maintenance:**
  - $4k and 8 hours a line (was $6k and 12).
  - Cuts line 2's stop odds by 40% (was 20%).
  - Lasts four weeks, including this one.
- **Wear:** odds of a stop rise 7 points a week (was 6).
- **End-of-game reliability charge:** if line 2 is still failing when the scenario ends, half the margin on the next 4 weeks' expected lost output comes off profit. That is about $100k with no rebuild, or about $70k with spares.
- **Co-pack:** every restart needs 2 weeks' lead time, with at least 3 weeks of deliveries.
- **Memorial Day news** now matches the effect: 16 oz cups, weeks 6–8.

**Scoring and money**
- **Stock-out gate:** if fill ends more than 2 points under target, inventory days and cash earn at most 70 points, falling to 0 at 6 points under, and can't earn their star.
- **Resin no longer paid twice:** payables start at zero when the supplier isn't on payment terms.
- **Cash targets** were retuned to match: s1 $3.72M, s2 $3.35M, s4 $3.55M.
- **Fill counts each order once.** Backorders shipped later count as late, not as new orders.

**Demand and forecasting**
- **Demand swings** are capped at 1.7× and 0.5× of plan (was 2.2× and 0.45×).
- **One customer at a time:** an item can lose share with only one customer group (retail or distributor) per week.
- **The statistical forecast learns from actuals** through a slow level correction that skips promo, event and bullwhip weeks.
- **Forecast value added:** Items shows your plan's error next to the statistical forecast's, and whether your overrides helped.
- **Suggested safety stock:**
  - Appears after 3 weeks of actuals.
  - Covers forecast error over the 2 weeks between deciding and shipping (errors run in streaks).
  - On an unreliable line, also covers how much output its stops cost.
  - Warns when the lines had no spare hours to build more.

**DC and customers**
- **Dock capacity** is 18,500 cases a week, so the Fourth of July peak binds. The DC weekend shift adds 25%.
- **The promo chargeback** now judges retail fill × on-time, not fill alone.
- **Allocation** moved to the Inventory lever, so every scenario has it.

**Pricing**
- **Distributors also react** to price rises with no cost behind them.
- **Stale surcharges are punished.** During the resin shock, a price more than 2 points above what resin justifies for 2 weeks running triggers another buyer reaction. The coach tells you to bring it down.

**Smaller changes**
- **Temps ramp** 65% / 80% / 90% (was 55% / 75% / 90%).
- **The pre-build note** says it's the expected case, and that what gets built comes out of other items' safety stock.
- **The Tower** warns in the final week that production now ships after the scenario ends.
- **The score screen** shows how far profit missed by, the reliability charge, and the stock-out gate.
- **Saved games:** reloading the game link resumes the saved game, and starting a different game asks before replacing it.
- **The command-line version** shows forecast value added, the reliability charge and the gate.

## Calibration after v3 (40 seeds)

| Scenario | Strategy | Score | Stars |
|---|---|---|---|
| s1 Back-to-basics | do nothing | 6839 | 0.82 |
| | 4-day week only | 7397 | 1.32 |
| | good plan | 7649 | 1.75 |
| s2 Fourth of July | do nothing | 4672 | 0.45 |
| | price only | 4127 | 0.28 |
| | good plan (incl. DC shift) | 7769 | 1.82 |
| s3 Resin shock | do nothing | 5983 | 1.13 |
| | price only | 7414 | 1.50 |
| | good plan | 8270 | 2.23 |
| s4 Line 2 | do nothing | 5275 | 0.82 |
| | spares | 6205 | 1.27 |
| | spares + 2-week cycle | 6948 | 1.60 |
| | spares + Saturday OT | 7458 | 1.38 |
| | PM twice | 5942 | 1.13 |
| | rebuild + Saturday OT + forecast | 7942 | 1.95 |

In s4, rebuilding now beats every spares strategy the testers found, by 480 to 1,700 points.

## Still open
- **Shop-floor detail.** Changeovers aren't sequence-dependent, and stops and changeovers come off pooled line hours rather than a specific line. Trim and regrind aren't modelled, and EPS foam bead shares the polystyrene pool.
- **Promo over-forecast.** Planning to Sales' +180% instead of the customer's +145% read costs little. A write-down or retailer return after the promo would sharpen this.
- **Starter scenario (s1).** A 4-day week alone still earns about 1.3 stars. This is partly by design: the hint teaches it. Service is easy there, so the gap to expert play is mostly cost and inventory.
- **Seed variance.** Scores still vary a lot by seed. The challenge code keeps comparisons fair between friends.
