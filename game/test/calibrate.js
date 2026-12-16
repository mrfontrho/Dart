/* Plays scripted strategies over many seeds and prints average outcomes.
   node test/calibrate.js — tunes scenarios so doing nothing scores poorly, a price-only
   exploit does not win, and a thoughtful plan can earn 3 stars. Also runs regression checks.
   Exits non-zero if a check fails. */
const FR = require('../engine.js');

const STRATS = {
  s1: {
    nothing: {},
    short: { 1: [{ type: 'weekend', group: 'cup', mode: 'short' }, { type: 'weekend', group: 'foam', mode: 'short' }] },
    bloat: { 1: [{ type: 'ss', sku: 'C16', weeks: 3 }, { type: 'ss', sku: 'C18', weeks: 3 }, { type: 'ss', sku: 'F12', weeks: 3 }] },
    good: {
      1: [{ type: 'collab', sku: 'C9' }, { type: 'fc', sku: 'C9', from: 1, to: 6, pct: -0.15 }, { type: 'weekend', group: 'cup', mode: 'short' }],
      2: [{ type: 'ss', sku: 'F12', weeks: 0.7 }, { type: 'weekend', group: 'foam', mode: 'short' }, { type: 'ss', sku: 'C16', weeks: 0.8 }],
      3: [{ type: 'fc', sku: 'B12', from: 4, to: 5, pct: 0.4 }, { type: 'fc', sku: 'C18', from: 3, to: 6, pct: 0.12 }, { type: 'ss', sku: 'C18', weeks: 1.2 }]
    }
  },
  s2: {
    nothing: {},
    price: { 1: [{ type: 'price', fam: 'foam', pct: 0.1 }, { type: 'price', fam: 'clear', pct: 0.1 }] },
    good: {
      1: [{ type: 'collab', sku: 'C16' }, { type: 'fc', sku: 'C16', from: 5, to: 6, pct: 1.45 }, { type: 'prebuild', sku: 'C16', qty: 9000, until: 5 }],
      2: [{ type: 'weekend', group: 'cup', mode: 'sat' }, { type: 'fc', sku: 'C18', from: 6, to: 6, pct: 0.15 }, { type: 'overflow', pallets: 150 }],
      4: [{ type: 'premium', on: true }, { type: 'fc', sku: 'C16', from: 7, to: 7, pct: -0.18 }, { type: 'dcshift', on: true }],
      5: [{ type: 'weekend', group: 'cup', mode: 'none' }],
      7: [{ type: 'premium', on: false }, { type: 'dcshift', on: false }]
    }
  },
  s3: {
    nothing: {},
    price: { 1: [{ type: 'price', fam: 'party', pct: 0.1 }, { type: 'price', fam: 'clear', pct: 0.1 }, { type: 'price', fam: 'foam', pct: 0.1 }] },
    good: {
      1: [{ type: 'railcars', n: 1 }],
      2: [{ type: 'resinpri', to: 'margin' }, { type: 'spot', lb: 80000, if: 'storm' }, { type: 'altgrade', if: 'storm' }],
      3: [{ type: 'price', fam: 'party', pct: 0.08, if: 'storm' }, { type: 'price', fam: 'clear', pct: 0.05, if: 'storm' }, { type: 'spot', lb: 80000, if: 'storm' }],
      4: [{ type: 'spot', lb: 80000, if: 'storm' }],
      5: [{ type: 'spot', lb: 60000, if: 'storm' }]
    }
  },
  s4: {
    nothing: {},
    spares: { 1: [{ type: 'spares' }] },
    sparescyc: { 1: [{ type: 'spares' }, { type: 'cycle', group: 'cup', every: 2 }] },
    sparessat: { 1: [{ type: 'spares' }, { type: 'weekend', group: 'cup', mode: 'sat' }] },
    pm: { 1: [{ type: 'pm', group: 'cup' }], 4: [{ type: 'pm', group: 'cup' }] },
    good: {
      1: [{ type: 'rebuild' }, { type: 'weekend', group: 'cup', mode: 'sat' }],
      3: [{ type: 'weekend', group: 'cup', mode: 'none' }],
      4: [{ type: 'fc', sku: 'C16', from: 6, to: 8, pct: 0.1 }]
    }
  }
};

function play(scn, plan, seed) {
  const st = FR.newGame(scn, seed);
  while (!st.done) {
    (plan[st.week] || []).forEach(a => {
      if (a.if === 'storm' && !st.storm) return;
      const b = Object.assign({}, a); delete b.if;
      const e = FR.apply(st, b); if (e) throw new Error(scn + ' w' + st.week + ' ' + JSON.stringify(a) + ': ' + e);
    });
    FR.endWeek(st);
  }
  return FR.score(st);
}

const f = (x, d = 1) => x.toFixed(d);
let bad = 0;
const results = {};
for (const scn of Object.keys(STRATS)) {
  for (const [name, plan] of Object.entries(STRATS[scn])) {
    const N = 40, acc = { total: 0, stars: 0, fill: 0, otif: 0, inv: 0, profit: 0, cpc: 0, cash: 0 };
    const starHist = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const s = play(scn, plan, seed);
      acc.total += s.total; acc.stars += s.stars; starHist[s.stars]++;
      acc.fill += s.t.fill * 100; acc.otif += s.t.otif * 100; acc.inv += s.t.invDays; acc.profit += s.t.profit; acc.cpc += s.t.cpc; acc.cash += s.t.cash;
    }
    Object.keys(acc).forEach(k => acc[k] /= N);
    results[scn + name] = acc;
    console.log(`${scn} ${name.padEnd(8)} score ${f(acc.total, 0)} stars ${f(acc.stars, 2)} [${starHist.join('/')}] fill ${f(acc.fill)} otif ${f(acc.otif)} inv ${f(acc.inv)} profit ${f(acc.profit / 1e3, 0)}k cpc ${f(acc.cpc, 2)} cash ${f(acc.cash / 1e6, 2)}M`);
    if (name === 'good' && acc.stars < (scn === 's1' ? 1.7 : 1.8)) { console.log('  ! good strategy should average about 2+ stars'); bad++; }
    if (name !== 'good' && acc.stars > (scn === 's1' ? 1.35 : scn === 's2' ? 1.3 : 1.7)) { console.log('  ! ' + name + ' strategy should not average more than about 1 star'); bad++; }
  }
  const g = results[scn + 'good'], n = results[scn + 'nothing'];
  Object.keys(STRATS[scn]).filter(k => k !== 'good').forEach(k => { if (results[scn + k].total > g.total - 250) { console.log(`  ! ${scn}: ${k} comes within 250 points of good play`); bad++; } });
  if (g.total < n.total + (scn === 's3' ? 400 : 700)) { console.log(`  ! ${scn}: good play should clearly beat doing nothing`); bad++; }
}

/* regression checks from playtest round 1 */
const chk = (ok, msg) => { if (!ok) { console.log('  ! regression: ' + msg); bad++; } };
{
  const st = FR.newGame('s2', 4242);
  const base = FR.outlook(st).cup[1].cap;
  FR.apply(st, { type: 'weekend', group: 'cup', mode: 'temps' });
  FR.endWeek(st);
  chk(FR.outlook(st).cup[2].cap > base, 'temp crew must add capacity');
}
{
  const st = FR.newGame('s2', 4242);
  FR.apply(st, { type: 'weekend', group: 'cup', mode: 'satsun' }); FR.apply(st, { type: 'prebuild', sku: 'C16', qty: 20000, until: 5 });
  let limited = false; while (!st.done) { const r = FR.endWeek(st); if (r.resinLimited) limited = true; }
  chk(!limited, 'resin must never limit a scenario without a sourcing lever');
}
{
  const st = FR.newGame('s3', 5);
  FR.apply(st, { type: 'railcars', n: 1 }); FR.apply(st, { type: 'railcars', n: 2 });
  chk(st.resin.rail.reduce((a, o) => a + o.lb, 0) === 3 * FR.K.railcar, 'railcar orders must add up');
}
{
  const st = FR.newGame('s1', 9); FR.apply(st, { type: 'ss', sku: 'C16', weeks: 1 }); FR.apply(st, { type: 'ss', sku: 'C18', weeks: 1 }); FR.apply(st, { type: 'ss', sku: 'C9', weeks: 1 });
  chk(!FR.compare(st, { type: 'ss', sku: 'F12', weeks: 1.5 }).error, 'preview must work with 0 actions left');
}
{
  const st = FR.newGame('s2', 1); FR.apply(st, { type: 'collab', sku: 'C16' });
  chk(FR.undo(st) === null, 'customer read cannot be undone');
}
{
  const a = FR.newGame('s3', 77), b = FR.newGame('s3', 77);
  [a, b].forEach(st => { FR.apply(st, { type: 'lock' }); while (!st.done) FR.endWeek(st); });
  chk(JSON.stringify(FR.score(a)) === JSON.stringify(FR.score(b)), 'same seed and actions must give the same result');
}
{
  let hits = 0; for (let s = 1; s <= 200; s++) if (FR.newGame('s3', s).storm) hits++;
  chk(hits > 100 && hits < 160, 'storm should hit about 65% of seeds (got ' + hits + '/200)');
}
/* playtest round 2 */
{
  let both = 0; for (let s = 1; s <= 60; s++) { const st = FR.newGame('s4', s); FR.apply(st, { type: 'rebuild' }); FR.endWeek(st); const r = FR.endWeek(st); if (r.groups.cup.brk > 0) both++; }
  chk(both === 0, 'no breakdown during the rebuild week');
}
{
  const st = FR.newGame('s4', 3); FR.apply(st, { type: 'spares' }); let foam = 0; while (!st.done) foam += FR.endWeek(st).groups.foam.brk;
  const s2 = FR.newGame('s4', 3); let foam2 = 0; while (!s2.done) foam2 += FR.endWeek(s2).groups.foam.brk;
  chk(foam === foam2, 'spares only shorten stops on the worn line');
}
{
  const st = FR.newGame('s4', 5); FR.apply(st, { type: 'copack', on: true }); FR.endWeek(st); FR.endWeek(st);
  chk(!!FR.validate(st, { type: 'copack', on: false }), 'co-pack has a minimum term');
}
{
  const st = FR.newGame('s1', 4); FR.endWeek(st);
  chk(st.history[0].cashOut < 520000, 'resin is not paid twice in early weeks (cash out ' + Math.round(st.history[0].cashOut) + ')');
}
{
  let over = 0; for (let s = 1; s <= 40; s++) { const st = FR.newGame('s4', s); while (!st.done) FR.endWeek(st); st.history.forEach(h => { if (h.fill > 1.0001) over++; }); }
  chk(over === 0, 'fill never above 100%');
}
console.log(bad ? bad + ' check(s) failed' : 'all checks passed');
process.exit(bad ? 1 : 0);
