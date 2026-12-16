/* Plays scripted strategies over many seeds and prints average outcomes.
   node test/calibrate.js  — used to tune scenarios so that doing nothing scores poorly
   and a thoughtful plan can earn 3 stars. Exits non-zero if a sanity check fails. */
const FR = require('../engine.js');

const STRATS = {
  s1: {
    nothing: {},
    good: { 1: [{ type: 'fc', sku: 'C9', from: 1, to: 6, pct: -0.15 }, { type: 'ss', sku: 'C16', weeks: 0.6 }, { type: 'ss', sku: 'F12', weeks: 0.5 }], 2: [{ type: 'fc', sku: 'C18', from: 2, to: 6, pct: 0.08 }, { type: 'ss', sku: 'C9', weeks: 0.7 }], 3: [{ type: 'fc', sku: 'B12', from: 4, to: 5, pct: 0.4 }] }
  },
  s2: {
    nothing: {},
    good: {
      1: [{ type: 'fc', sku: 'C16', from: 5, to: 6, pct: 1.5 }, { type: 'prebuild', sku: 'C16', qty: 9000, until: 5 }, { type: 'weekend', group: 'cup', mode: 'sat' }],
      2: [{ type: 'overflow', pallets: 150 }, { type: 'fc', sku: 'C18', from: 6, to: 6, pct: 0.25 }],
      4: [{ type: 'weekend', group: 'cup', mode: 'satsun' }],
      7: [{ type: 'weekend', group: 'cup', mode: 'none' }]
    }
  },
  s3: {
    nothing: {},
    good: {
      1: [{ type: 'lock' }, { type: 'railcars', n: 2 }],
      2: [{ type: 'price', fam: 'party', pct: 0.06 }, { type: 'price', fam: 'clear', pct: 0.06 }, { type: 'altgrade' }],
      3: [{ type: 'spot', lb: 60000 }, { type: 'price', fam: 'foam', pct: 0.05 }],
      4: [{ type: 'spot', lb: 60000 }]
    }
  }
};

function play(scn, plan, seed) {
  const st = FR.newGame(scn, seed);
  while (!st.done) {
    (plan[st.week] || []).forEach(a => { const e = FR.apply(st, a); if (e) throw new Error(scn + ' w' + st.week + ' ' + JSON.stringify(a) + ': ' + e); });
    FR.endWeek(st);
  }
  return FR.score(st);
}

const f = (x, d = 1) => x.toFixed(d);
let bad = 0;
for (const scn of Object.keys(STRATS)) {
  for (const [name, plan] of Object.entries(STRATS[scn])) {
    const N = 40, acc = { total: 0, stars: 0, fill: 0, otif: 0, inv: 0, gm: 0, cpc: 0, cash: 0, gp: 0 };
    const starHist = [0, 0, 0, 0];
    for (let seed = 1; seed <= N; seed++) {
      const s = play(scn, plan, seed);
      acc.total += s.total; acc.stars += s.stars; starHist[s.stars]++;
      acc.fill += s.t.fill * 100; acc.otif += s.t.otif * 100; acc.inv += s.t.invDays; acc.gm += s.t.gm * 100; acc.cpc += s.t.cpc; acc.gp += s.t.gp; acc.cash += s.t.cash;
    }
    Object.keys(acc).forEach(k => acc[k] /= N);
    console.log(`${scn} ${name.padEnd(8)} score ${f(acc.total, 0)} stars ${f(acc.stars, 2)} [${starHist.join('/')}] fill ${f(acc.fill)} otif ${f(acc.otif)} inv ${f(acc.inv)} gm ${f(acc.gm)} gp ${f(acc.gp / 1e6, 3)}M cpc ${f(acc.cpc, 2)} cash ${f(acc.cash / 1e6, 2)}M`);
    if (name === 'good' && acc.stars < 1.5) { console.log('  ! good strategy should usually earn 2+ stars'); bad++; }
    if (name === 'nothing' && acc.stars > 1.5) { console.log('  ! doing nothing should not earn 2+ stars'); bad++; }
  }
}
process.exit(bad ? 1 : 0);
