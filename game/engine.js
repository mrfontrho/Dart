/* Fill Rate simulation engine. Pure functions over plain JSON state.
   Works in the browser (window.FR) and in Node (require). */
(function (root) {
'use strict';

/* ---------- Static data ---------- */
const SKUS = [
  { id: 'C16', name: '16 oz red party cup', short: '16 oz cup', grp: 'cup', fam: 'party', lb: 24, rate: 60, price: 50, pkg: 1.10, cv: 0.20, retail: 0.6, perPallet: 36, el: -1.4, base: 4000 },
  { id: 'C18', name: '18 oz red party cup', short: '18 oz cup', grp: 'cup', fam: 'party', lb: 27, rate: 55, price: 54, pkg: 1.15, cv: 0.35, retail: 0.6, perPallet: 32, el: -1.4, base: 1800 },
  { id: 'C9', name: '9 oz clear cup', short: '9 oz clear', grp: 'cup', fam: 'clear', lb: 13, rate: 70, price: 32.5, pkg: 0.90, cv: 0.25, retail: 0.4, perPallet: 48, el: -1.1, base: 2200 },
  { id: 'F12', name: '12 oz foam hot cup', short: '12 oz foam', grp: 'foam', fam: 'foam', lb: 5.5, rate: 65, price: 30, pkg: 1.00, cv: 0.15, retail: 0.1, perPallet: 24, el: -0.8, base: 3000 },
  { id: 'B12', name: '12 oz foam bowl', short: '12 oz bowl', grp: 'foam', fam: 'foam', lb: 9, rate: 50, price: 36, pkg: 1.00, cv: 0.40, retail: 0.1, perPallet: 30, el: -0.8, base: 1500 }
];
const GROUPS = {
  cup: { name: 'Cup thermoform lines', lines: 2, hours: 120, oee: 0.80, labor: 230, crew: 7 },
  foam: { name: 'Foam molding line', lines: 1, hours: 120, oee: 0.82, labor: 190, crew: 6 }
};
const K = {
  changeover: 4, scrap: 0.03, overhead: 62000, energy: 0.55, freight: 2.40,
  holdRate: 0.25 / 52, overflowSpot: 12, overflowBooked: 7, overflowHandling: 9,
  resinPrice: 0.95, contractLb: 210000, resinFlex: 1.3, silo: 450000, railcar: 190000, railcarWeek: 1050,
  spotPremium: 1.18, spotMax: 120000, tempRate: 36, tempTrain: 900, finePct: 0.03,
  carrierOT: 0.975, startCash: 3000000, actions: 3
};
const FAMS = { party: 'Party cups (16 & 18 oz)', clear: 'Clear cups (9 oz)', foam: 'Foam cups & bowls' };
const sku = id => SKUS.find(s => s.id === id);

/* ---------- Scenarios ---------- */
const SCENARIOS = [
  {
    id: 's1', name: 'Back-to-basics week', tier: 'Starter', weeks: 6, startLabel: 'Feb 16',
    levers: ['forecast', 'inventory'],
    story: 'It is a quiet stretch after the Super Bowl. Demand is near baseline, but inventory is out of balance: the 16 oz cup has barely a week of cover while 9 oz clear cups and foam bowls are sitting at 4–5 weeks. Safety stock is set to the same 1.0 week for every item, regardless of how volatile it is.',
    hint: 'Volatile items (18 oz cups, foam bowls) need more safety stock; stable ones (16 oz cups, foam hot cups) need less. Overstocked items drain on their own if you stop building them.',
    targets: { fill: 98.3, otif: 95, invDays: 13.5, gp: 700000, cpc: 32.0, cash: 3700000 },
    startCover: { C16: 0.9, C18: 1.0, C9: 4.5, F12: 1.2, B12: 4.0 },
    season: {}, lifts: [], warehouse: 1100, bias: { C9: 0.85, C18: 1.08 },
    events: [
      { week: 3, id: 'news', title: 'Distributor signs a new restaurant chain', body: 'Your largest foodservice distributor says bowl orders will run about 40% higher for weeks 4 and 5 while the chain stocks its stores. Your forecast does not include this yet.', fx: { trueLift: { sku: 'B12', weeks: [4, 5], mult: 1.4 } } }
    ]
  },
  {
    id: 's2', name: 'Fourth of July surge', tier: 'Starter', weeks: 8, startLabel: 'May 25',
    levers: ['forecast', 'inventory', 'labor', 'price'],
    story: 'Your biggest retailer confirmed a July 4th feature: end caps and a circular ad on 16 oz party cups in weeks 5 and 6. Sales says to plan for +180%. The retailer funds the feature with 8% off invoice, and if you ship less than 95% of feature orders in a week, it charges back $60k of ad funding for that week. Summer seasonality is already lifting party cups, the cup lines run 24/5, and the DC is at about 60% of its 950 pallet slots.',
    hint: 'Cup lines cannot make a 2.8× week. Build ahead in weeks 1–4, add weekend shifts, and watch warehouse space. The statistical forecast does not know about the promotion; you have to add it.',
    targets: { fill: 95, otif: 90, invDays: 14, gp: 1120000, cpc: 32.6, cash: 4000000 },
    startCover: { C16: 1.2, C18: 1.2, C9: 1.3, F12: 1.2, B12: 1.3 },
    season: { party: [1.10, 1.15, 1.20, 1.25, 1.30, 1.35, 1.10, 1.00], clear: [1.10, 1.10, 1.15, 1.20, 1.20, 1.25, 1.10, 1.00], foam: [0.95, 0.92, 0.90, 0.90, 0.88, 0.88, 0.90, 0.92] },
    promoPenalty: { sku: 'C16', weeks: [5, 6], minFill: 0.95, charge: 60000 },
    lifts: [{ sku: 'C16', weeks: [5, 6], sales: 2.8, truth: 2.45, posIntel: 2.5, net: -0.08 }, { sku: 'C18', weeks: [6], sales: 1.3, truth: 1.25, posIntel: 1.25, net: -0.05 }],
    warehouse: 950,
    events: [
      { week: 4, id: 'carrier', title: 'Carriers tighten up for the holiday', body: 'Truckload tender rejections are up to 14% and spot rates jumped. Expect freight +15% and slightly worse on-time pickup in weeks 5 and 6.', fx: { carrier: { weeks: [5, 6], ot: 0.945, freight: 1.15 } } }
    ]
  },
  {
    id: 's3', name: 'Resin shock', tier: 'Core', weeks: 8, startLabel: 'Aug 24',
    levers: ['forecast', 'inventory', 'labor', 'price', 'sourcing'],
    story: 'Back-to-school and football season are steady. Your polystyrene resin contract covers about 210,000 lb a week, roughly one railcar every 6 days. The weather service is tracking a tropical storm in the Gulf, near the petrochemical plants that make styrene.',
    hint: 'If the storm hits, resin gets expensive and scarce for weeks. Buying ahead costs cash and storage; waiting can cost volume. A surcharge recovers margin, but customers buy less, though less so when every competitor is raising prices too.',
    targets: { fill: 96, otif: 93, invDays: 14, gp: 1000000, cpc: 32.5, cash: 3880000 },
    startCover: { C16: 1.3, C18: 1.3, C9: 1.3, F12: 1.3, B12: 1.3 },
    season: { party: [1.05, 1.05, 1.00, 1.00, 1.05, 1.05, 1.00, 1.00], clear: [1, 1, 1, 1, 1, 1, 1, 1], foam: [1.0, 1.02, 1.04, 1.05, 1.05, 1.06, 1.06, 1.08] },
    lifts: [], warehouse: 1100, resinStart: 1.0, elMult: 0.4,
    events: [
      { week: 1, id: 'news', title: 'Tropical storm watch', body: 'Forecasters give the storm a 60% chance of making landfall near the Texas Gulf coast within 10 days. Your resin buyer says spot prices are already twitching.', fx: {} },
      { week: 2, id: 'shock', title: 'Hurricane shuts two styrene plants', body: 'The storm hit. Polystyrene resin is up 12% now and will reach about +22% for several weeks. Your supplier has declared force majeure and is allocating you 65% of contract volume for weeks 3 to 5, rising to 70% in week 6 and 80% in week 7.', fx: { resin: { index: { 2: 1.12, 3: 1.22, 4: 1.22, 5: 1.22, 6: 1.18, 7: 1.10, 8: 1.05 }, alloc: { 3: 0.65, 4: 0.65, 5: 0.65, 6: 0.7, 7: 0.8 } } } }
    ]
  }
];

/* ---------- Random ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }

const clone = o => JSON.parse(JSON.stringify(o));
const scnOf = st => SCENARIOS.find(s => s.id === st.scn);
const r0 = x => Math.round(x);

/* ---------- Game setup ---------- */
function newGame(scnId, seed) {
  const scn = SCENARIOS.find(s => s.id === scnId);
  if (!scn) throw new Error('Unknown scenario ' + scnId);
  seed = (seed >>> 0) || 1;
  const R = rng(seed * 7919 + scnId.charCodeAt(1));
  const W = scn.weeks + 3;
  const noise = {}, brk = { cup: [], foam: [] }, avail = [];
  SKUS.forEach(s => { noise[s.id] = []; for (let w = 0; w <= W; w++) noise[s.id].push(Math.max(0.45, Math.exp(s.cv * gauss(R) - s.cv * s.cv / 2))); });
  for (let w = 0; w <= W; w++) {
    ['cup', 'foam'].forEach(g => brk[g].push(R() < 0.09 ? r0(8 + R() * 22) : 0));
    avail.push(0.975 + R() * 0.025);
  }
  const st = {
    v: 1, scn: scnId, seed, week: 1, weeks: scn.weeks, actionsLeft: K.actions, done: false,
    rand: { noise, brk, avail },
    skus: {}, labor: { cup: { mode: 'none', next: null, tempsFrom: null, streak: 0 }, foam: { mode: 'none', next: null, tempsFrom: null, streak: 0 } },
    resin: { onHand: 0, avgCost: K.resinPrice * (scn.resinStart || 1), index: scn.resinStart || 1, alloc: 1, lock: null, spot: [], altFrom: null, railOrder: 0 },
    overflowBooked: 0, overflowPrev: 0, cash: K.startCash, prices: {}, priceQueue: [],
    mods: { trueLift: [], carrier: [] }, shareLost: {}, fsLowStreak: {}, bullwhip: {},
    intel: {}, history: [], log: [], news: [], undo: []
  };
  Object.keys(FAMS).forEach(f => { st.prices[f] = 0; });
  SKUS.forEach(s => {
    const fc = s.base * season(scn, s, 1);
    st.skus[s.id] = { onHand: r0(fc * (scn.startCover[s.id] || 1.2)), backlog: 0, ss: 1.0, prebuild: null, fcAdj: {}, avgCost: stdCost(s, K.resinPrice), baseMult: 1 };
  });
  st.resin.onHand = r0(0.8 * weeklyResinUse());
  pushEvents(st);
  return st;
}
function weeklyResinUse() { return SKUS.reduce((a, s) => a + s.base * s.lb / (1 - K.scrap), 0); }
function stdLaborPerCase(s) { const g = GROUPS[s.grp]; return g.labor / (s.rate * g.oee); }
const BASE_CASES = SKUS.reduce((a, s) => a + s.base, 0);
function stdCost(s, resinCost) { return s.lb / (1 - K.scrap) * resinCost + s.pkg + K.energy + stdLaborPerCase(s) + K.overhead / BASE_CASES; }

function season(scn, s, w) { const a = scn.season[s.fam]; if (!a) return 1; return a[Math.min(w, a.length) - 1]; }
function priceMult(st, s, w) { const scn = scnOf(st); const p = effPrice(st, s.fam, w); return Math.pow(1 + p, s.el * (scn.elMult || 1)); }
function effPrice(st, fam, w) { let p = 0; for (const q of st.priceQueue) if (q.fam === fam && q.eff <= w) p = q.pct; return p; }

/* statistical forecast: knows season, known price changes, lost share; not promos */
function statFc(st, s, w) { const scn = scnOf(st); return s.base * st.skus[s.id].baseMult * season(scn, s, w) * priceMult(st, s, w); }
function planFc(st, s, w) { const a = st.skus[s.id].fcAdj[w] || 0; return statFc(st, s, w) * (1 + a); }
function trueDemand(st, s, w) {
  const scn = scnOf(st);
  let m = 1;
  m *= (scn.bias || {})[s.id] || 1;
  scn.lifts.forEach(l => { if (l.sku === s.id && l.weeks.includes(w)) m *= l.truth; });
  st.mods.trueLift.forEach(l => { if (l.sku === s.id && l.weeks.includes(w)) m *= l.mult; });
  const bw = st.bullwhip[s.id];
  if (bw && bw.week === w) m *= bw.mult;
  return statFc(st, s, w) * m * st.rand.noise[s.id][w];
}
function ssTarget(st, s, w) {
  const k = st.skus[s.id];
  return k.ss * planFc(st, s, w);
}

/* ---------- Capacity ---------- */
function groupCapacity(st, g, w, expected) {
  const G = GROUPS[g], L = st.labor[g];
  const mode = L.mode;
  let sched = G.hours * G.lines, temp = 0, labor = G.hours * G.lines * G.labor, training = 0;
  if (mode === 'sat') { sched += 24 * G.lines; labor += 24 * G.lines * G.labor * 1.5; }
  if (mode === 'satsun') { sched += 48 * G.lines; labor += 24 * G.lines * G.labor * 1.5 + 24 * G.lines * G.labor * 2; }
  let ramp = 0;
  if (mode === 'temps') {
    const age = w - L.tempsFrom;
    ramp = age <= 0 ? 0.55 : age === 1 ? 0.75 : 0.9;
    temp = 48 * G.lines;
    labor += temp * G.crew * K.tempRate;
  }
  const fatigue = Math.min(0.08, Math.max(0, L.streak - 2) * 0.02);
  const oee = G.oee - fatigue;
  const brk = expected ? 0 : st.rand.brk[g][w] || 0;
  const av = expected ? 0.985 : st.rand.avail[w];
  return { sched, temp, ramp, oee, brk, av, labor, fatigue, mode };
}

/* ---------- Week simulation ---------- */
function simulateWeek(st, opts) {
  opts = opts || {};
  const expected = !!opts.expected;
  const scn = scnOf(st), w = st.week;
  const res = { week: w, skus: {}, groups: {}, causes: {} };

  /* resin price and allocation this week */
  const rx = st.mods.resin;
  st.resin.index = rx && rx.index[w] ? rx.index[w] : (rx ? (w > 8 ? 1.05 : st.resin.index) : (scn.resinStart || 1));
  st.resin.alloc = rx && rx.alloc[w] ? rx.alloc[w] : 1;
  const altOn = st.resin.altFrom != null && w >= st.resin.altFrom;
  const contractPrice = st.resin.lock && w <= st.resin.lock.until ? st.resin.lock.price : K.resinPrice * st.resin.index;
  const carrier = st.mods.carrier.find(c => c.weeks.includes(w));

  /* price changes become effective */
  Object.keys(FAMS).forEach(f => { st.prices[f] = effPrice(st, f, w); });

  /* MRP: requirement tiers */
  const need = {};
  SKUS.forEach(s => {
    const k = st.skus[s.id];
    /* production made this week reaches the DC at the weekend, so it covers next week */
    const proj = Math.max(0, k.onHand - planFc(st, s, w) - k.backlog);
    const nxt = planFc(st, s, w + 1);
    const sst = ssTarget(st, s, w + 1);
    const d = Math.max(0, nxt - proj);
    const ss = Math.max(0, nxt + sst - proj) - d;
    let pre = 0;
    if (k.prebuild && w < k.prebuild.until) pre = Math.max(0, nxt + sst + k.prebuild.qty - proj) - d - ss;
    need[s.id] = [d, ss, pre];
  });

  /* capacity per group, tiered allocation */
  const plan = {};
  ['cup', 'foam'].forEach(g => {
    const C = groupCapacity(st, g, w, expected);
    const gs = SKUS.filter(s => s.grp === g);
    const running = gs.filter(s => need[s.id][0] + need[s.id][1] + need[s.id][2] > 1);
    const coHours = running.length * K.changeover;
    let H = Math.max(0, (C.sched - C.temp - coHours - C.brk)) * C.oee * C.av + C.temp * C.oee * C.ramp * C.av;
    const H0 = H;
    gs.forEach(s => { plan[s.id] = 0; });
    const constrained = [false, false, false];
    for (let t = 0; t < 3; t++) {
      const hrs = gs.map(s => need[s.id][t] / s.rate);
      const tot = hrs.reduce((a, b) => a + b, 0);
      if (tot <= 0) continue;
      const f = Math.min(1, H / tot);
      if (f < 0.999) constrained[t] = true;
      gs.forEach((s, i) => { plan[s.id] += hrs[i] * f * s.rate; });
      H -= tot * f;
    }
    res.groups[g] = { capHours: H0, usedHours: H0 - H, util: H0 > 0 ? (H0 - H) / H0 : 0, sched: C.sched, labor: C.labor, mode: C.mode, fatigue: C.fatigue, brk: C.brk, constrained, coHours,
      capCases: H0 * (gs.reduce((a, s) => a + s.base * s.rate, 0) / gs.reduce((a, s) => a + s.base, 0)) };
    res.groups[g].training = 0;
  });

  /* resin receipts */
  const scrapCup = K.scrap + (altOn ? 0.015 : 0);
  const scrapOf = s => {
    let sc = s.grp === 'cup' ? scrapCup : K.scrap;
    const L = st.labor[s.grp];
    if (L.mode === 'temps') sc += 0.02 * (48 / (GROUPS[s.grp].hours + 48));
    sc += Math.min(0.02, Math.max(0, L.streak - 2) * 0.005);
    return sc;
  };
  const resinNeed = SKUS.reduce((a, s) => a + plan[s.id] * s.lb / (1 - scrapOf(s)), 0);
  const avgUse = weeklyResinUse();
  const request = Math.max(0, resinNeed + avgUse * 0.8 - st.resin.onHand);
  const contractCap = K.contractLb * (st.resin.alloc < 1 ? st.resin.alloc : K.resinFlex) + (altOn ? K.contractLb * 0.12 : 0);
  const contractIn = Math.min(request, contractCap);
  let spotIn = 0, spotCost = 0;
  st.resin.spot = st.resin.spot.filter(o => { if (o.arrive === w) { spotIn += o.lb; spotCost += o.lb * o.price; return false; } return true; });
  let railIn = 0, railCost = 0;
  if (st.resin.railOrder && st.resin.railArrive === w) { railIn = st.resin.railOrder * K.railcar; railCost = railIn * st.resin.railPrice; st.resin.railOrder = 0; }
  const receiptsLb = contractIn + spotIn + railIn;
  const receiptsCost = contractIn * contractPrice + spotCost + railCost;
  if (receiptsLb > 0) st.resin.avgCost = (st.resin.onHand * st.resin.avgCost + receiptsCost) / (st.resin.onHand + receiptsLb);
  st.resin.onHand += receiptsLb;

  /* resin constraint */
  let resinFactor = 1;
  if (resinNeed > st.resin.onHand) resinFactor = st.resin.onHand / resinNeed;
  res.resinLimited = resinFactor < 0.999;

  /* production */
  let resinUsed = 0, varCost = 0, absorbed = 0, made = 0;
  SKUS.forEach(s => {
    const gross = plan[s.id] * resinFactor;
    const sc = scrapOf(s);
    const good = gross;
    const lbUsed = good * s.lb / (1 - sc);
    resinUsed += lbUsed;
    const unitVar = s.lb / (1 - sc) * st.resin.avgCost + s.pkg + K.energy;
    const unitStd = unitVar + stdLaborPerCase(s) + K.overhead / BASE_CASES;
    varCost += good * (s.pkg + K.energy);
    absorbed += good * (stdLaborPerCase(s) + K.overhead / BASE_CASES);
    const k = st.skus[s.id];
    if (good > 0) k.avgCost = (k.onHand * k.avgCost + good * unitStd) / (k.onHand + good);
    k.pipe = good;
    made += good;
    res.skus[s.id] = { made: good, scrap: sc };
  });
  st.resin.onHand = Math.max(0, st.resin.onHand - resinUsed);

  /* demand and shipping */
  let ordered = 0, shipped = 0, revenue = 0, cogs = 0, fines = 0, otifCases = 0, lostCases = 0, lostMargin = 0, retailShort = 0;
  const otBase = carrier ? carrier.ot : K.carrierOT;
  SKUS.forEach(s => {
    const k = st.skus[s.id];
    const d = expected ? planFc(st._demand || st, s, w) : trueDemand(st, s, w);
    const ord = d + k.backlog;
    const shp = Math.min(ord, k.onHand);
    const short = ord - shp;
    const fill = ord > 0 ? shp / ord : 1;
    const promo = scnOf(st).lifts.find(l => l.sku === s.id && l.weeks.includes(w));
    const price = s.price * (1 + st.prices[s.fam]) * (1 + (promo && promo.net || 0));
    const rev = shp * price;
    const cg = shp * k.avgCost;
    k.onHand -= shp;
    const fsShare = 1 - s.retail;
    const newBack = short * fsShare * 0.5;
    const lost = short - newBack;
    const inFull = Math.pow(fill, 1.6);
    const dcFactor = (st.overflowPrev > 0 ? 0.99 : 1);
    const otif = inFull * otBase * dcFactor;
    const nonComp = ord * s.retail * (1 - otif);
    const fine = nonComp * k.avgCost * K.finePct;
    k.backlog = newBack;
    ordered += ord; shipped += shp; revenue += rev; cogs += cg; fines += fine; otifCases += ord * otif;
    lostCases += lost; lostMargin += lost * (price - k.avgCost);
    retailShort += short * s.retail;
    const madeHere = res.skus[s.id].made;
    let cause = null;
    if (fill < 0.97) {
      const p = planFc(st, s, w);
      if (res.resinLimited) cause = 'resin';
      else if (res.groups[s.grp].constrained[0] || res.groups[s.grp].constrained[1]) cause = 'capacity';
      else if (d > p * 1.05) cause = 'forecast';
      else cause = 'stock';
    }
    Object.assign(res.skus[s.id], { demand: d, ordered: ord, shipped: shp, short, lost, fill, otif, fine, rev, onHand: k.onHand, plan: planFc(st, s, w), cause, backlog: newBack, price });
    /* bullwhip and share loss (not in previews) */
    if (!expected) {
      if (fill < 0.9 && s.retail >= 0.4) st.bullwhip[s.id] = { week: w + 1, mult: 1.12, then: true };
      else if (st.bullwhip[s.id] && st.bullwhip[s.id].then && st.bullwhip[s.id].week === w) st.bullwhip[s.id] = { week: w + 1, mult: 0.93 };
      if (fill < 0.92 && fsShare >= 0.5) st.fsLowStreak[s.id] = (st.fsLowStreak[s.id] || 0) + 1; else st.fsLowStreak[s.id] = 0;
      if (st.fsLowStreak[s.id] >= 2 && !st.shareLost[s.id]) {
        st.shareLost[s.id] = w; k.baseMult *= 0.94;
        res.shareLoss = (res.shareLoss || []).concat(s.id);
      }
    }
  });

  /* promotion compliance chargeback */
  const pp = scnOf(st).promoPenalty;
  if (pp && pp.weeks.includes(w) && res.skus[pp.sku].fill < pp.minFill) { fines += pp.charge; res.promoMiss = pp; }

  /* this week's production arrives at the DC */
  SKUS.forEach(s => { const k = st.skus[s.id]; k.onHand += k.pipe || 0; k.pipe = 0; });

  /* warehouse */
  const pallets = SKUS.reduce((a, s) => a + st.skus[s.id].onHand / s.perPallet, 0);
  const cap = scnOf(st).warehouse;
  const over = Math.max(0, pallets - cap);
  const booked = st.overflowBooked;
  const spotPal = Math.max(0, over - booked);
  const moveIn = Math.max(0, over - st.overflowPrev);
  const storage = booked * K.overflowBooked + spotPal * K.overflowSpot + moveIn * K.overflowHandling * 2;
  st.overflowPrev = over;
  const invValue = SKUS.reduce((a, s) => a + st.skus[s.id].onHand * st.skus[s.id].avgCost, 0);
  const holding = invValue * K.holdRate;
  const railStored = Math.max(0, st.resin.onHand - K.silo);
  const railCars = Math.ceil(railStored / K.railcar);
  const railFee = railCars * K.railcarWeek;

  /* fixed costs and variance */
  const labor = res.groups.cup.labor + res.groups.foam.labor;
  const training = st._trainingDue || 0; st._trainingDue = 0;
  const variance = labor + K.overhead + training - absorbed;
  const freight = shipped * K.freight * (carrier ? carrier.freight : 1);

  const resinSpend = receiptsCost;
  const cashOut = resinSpend + varCost + labor + K.overhead + training + freight + storage + railFee;
  const cashIn = revenue - fines;
  if (!expected) st.cash += cashIn - cashOut; else st.cash += cashIn - cashOut;

  const cogsTotal = cogs + variance;
  const gp = revenue - fines - cogsTotal - freight - storage - railFee;
  const invCases = SKUS.reduce((a, s) => a + st.skus[s.id].onHand, 0);
  const fwd = SKUS.reduce((a, s) => a + planFc(st, s, w + 1) + planFc(st, s, w + 2), 0) / 14;
  Object.assign(res, {
    ordered, shipped, made, revenue, cogs: cogsTotal, cogsStd: cogs, variance, fines, freight, storage, holding, railFee, labor, training,
    resinSpend, receiptsLb, resinUsed, resinOnHand: st.resin.onHand, resinIndex: st.resin.index, resinAlloc: st.resin.alloc, resinAvg: st.resin.avgCost,
    fill: ordered ? shipped / ordered : 1, otif: ordered ? otifCases / ordered : 1, otifCases, lostCases, lostMargin, gp, gm: revenue ? gp / revenue : 0,
    cpc: shipped ? (cogsTotal + freight + storage + holding + railFee) / shipped : 0,
    invCases, invValue, invDays: fwd ? invCases / fwd : 0, pallets, warehouse: cap, overflow: over, cash: st.cash, cashIn, cashOut
  });
  return res;
}

/* ---------- Events ---------- */
function pushEvents(st) {
  const scn = scnOf(st);
  st.news = [];
  scn.events.filter(e => e.week === st.week).forEach(e => {
    st.news.push({ title: e.title, body: e.body });
    const fx = e.fx || {};
    if (fx.trueLift) st.mods.trueLift.push(fx.trueLift);
    if (fx.carrier) st.mods.carrier.push(fx.carrier);
    if (fx.resin) st.mods.resin = fx.resin;
  });
  if (!st.mods.resin && scn.id === 's3') st.mods.resin = null;
}

/* ---------- Actions ---------- */
function leverAvailable(st, lever) { return scnOf(st).levers.includes(lever); }

function validate(st, a) {
  if (st.done) return 'The scenario is over.';
  if (st.actionsLeft <= 0) return 'No actions left this week. End the week to continue.';
  const L = { ss: 'inventory', prebuild: 'inventory', overflow: 'inventory', fc: 'forecast', collab: 'forecast', weekend: 'labor', price: 'price', spot: 'sourcing', railcars: 'sourcing', lock: 'sourcing', altgrade: 'sourcing' }[a.type];
  if (!L) return 'Unknown action.';
  if (!leverAvailable(st, L)) return 'That lever is not available in this scenario.';
  if (a.sku && !sku(a.sku)) return 'Unknown item.';
  if (a.type === 'fc') { if (!(a.from >= st.week && a.to >= a.from && a.to <= st.weeks)) return 'Pick weeks from this week to the end of the scenario.'; if (a.pct < -0.5 || a.pct > 2.5) return 'Adjustment must be between −50% and +250%.'; }
  if (a.type === 'ss' && !(a.weeks >= 0 && a.weeks <= 4)) return 'Safety stock must be 0 to 4 weeks.';
  if (a.type === 'prebuild' && !(a.qty >= 0 && a.until > st.week && a.until <= st.weeks + 1)) return 'Pre-build must end in a later week.';
  if (a.type === 'weekend' && !['none', 'sat', 'satsun', 'temps'].includes(a.mode)) return 'Unknown shift option.';
  if (a.type === 'price' && !(a.pct >= -0.1 && a.pct <= 0.12)) return 'Price change must be between −10% and +12%.';
  if (a.type === 'spot' && !(a.lb > 0 && a.lb <= K.spotMax)) return 'Spot buys are limited to 120,000 lb a week.';
  if (a.type === 'lock' && st.resin.lock) return 'You already locked a contract price.';
  if (a.type === 'altgrade' && st.resin.altFrom != null) return 'The alternate grade is already being qualified.';
  if (a.type === 'railcars' && !(a.n >= 1 && a.n <= 4)) return 'Order 1 to 4 railcars.';
  if (a.type === 'collab' && st.intel[a.sku]) return 'You already have the customer read for this item.';
  return null;
}

function apply(st, a, record) {
  const err = validate(st, a);
  if (err) return err;
  if (record !== false) st.undo.push(JSON.stringify(Object.assign({}, st, { undo: [] })));
  const w = st.week;
  switch (a.type) {
    case 'fc': for (let x = a.from; x <= a.to; x++) st.skus[a.sku].fcAdj[x] = a.pct; break;
    case 'collab': {
      const scn = scnOf(st);
      const l = scn.lifts.find(x => x.sku === a.sku) || null;
      const m = st.mods.trueLift.find(x => x.sku === a.sku);
      st.intel[a.sku] = l ? { weeks: l.weeks, lift: l.posIntel, note: 'Retailer POS and store-order data point to about +' + r0((l.posIntel - 1) * 100) + '% in weeks ' + l.weeks.join(' & ') + ', not the +' + r0((l.sales - 1) * 100) + '% sales quoted.' }
        : m ? { weeks: m.weeks, lift: m.mult, note: 'The customer confirms about +' + r0((m.mult - 1) * 100) + '% in weeks ' + m.weeks.join(' & ') + '.' }
        : { note: 'The customer sees nothing unusual coming for this item.' };
      break;
    }
    case 'ss': st.skus[a.sku].ss = a.weeks; break;
    case 'prebuild': st.skus[a.sku].prebuild = a.qty > 0 ? { qty: a.qty, until: a.until } : null; break;
    case 'overflow': st.overflowBooked = a.pallets; break;
    case 'weekend': {
      const L = st.labor[a.group];
      if (a.mode === 'temps' && L.mode !== 'temps') { L.pendingTemps = w + 1; }
      else { L.mode = a.mode; L.pendingTemps = null; }
      break;
    }
    case 'price': st.priceQueue.push({ fam: a.fam, pct: a.pct, eff: w + 2 }); break;
    case 'spot': st.resin.spot.push({ lb: a.lb, price: K.resinPrice * resinIndexAt(st, w + 1) * K.spotPremium, arrive: w + 1 }); break;
    case 'railcars': st.resin.railOrder = a.n; st.resin.railArrive = w + 1; st.resin.railPrice = K.resinPrice * resinIndexAt(st, w) * 1.02; break;
    case 'lock': st.resin.lock = { price: K.resinPrice * resinIndexAt(st, w) * 1.03, until: Math.min(st.weeks, w + 6), from: w }; break;
    case 'altgrade': st.resin.altFrom = w + 2; break;
  }
  st.actionsLeft--;
  st.log.push({ week: w, a, text: describe(st, a) });
  return null;
}
function resinIndexAt(st, w) { const rx = st.mods.resin; if (rx && rx.index[w]) return rx.index[w]; return st.resin.index || 1; }

function undo(st) {
  if (!st.undo.length) return null;
  const prev = JSON.parse(st.undo.pop());
  prev.undo = st.undo;
  return prev;
}

function describe(st, a) {
  const n = a.sku ? sku(a.sku).short : '';
  switch (a.type) {
    case 'fc': return n + ' forecast ' + (a.pct >= 0 ? '+' : '') + r0(a.pct * 100) + '% for week' + (a.from === a.to ? ' ' + a.from : 's ' + a.from + '–' + a.to);
    case 'collab': return 'Asked the customer for a demand read on ' + n;
    case 'ss': return n + ' safety stock set to ' + a.weeks + ' wk';
    case 'prebuild': return a.qty ? 'Pre-build ' + a.qty.toLocaleString('en-US') + ' cases of ' + n + ' before week ' + a.until : 'Cancelled ' + n + ' pre-build';
    case 'overflow': return 'Booked ' + a.pallets + ' overflow pallet slots';
    case 'weekend': return GROUPS[a.group].name + ': ' + ({ none: 'no weekend shifts', sat: 'Saturday overtime', satsun: 'Saturday and Sunday overtime', temps: 'temp weekend crew' })[a.mode];
    case 'price': return FAMS[a.fam] + ' price ' + (a.pct >= 0 ? '+' : '') + r0(a.pct * 100) + '% from week ' + (st.week + 2);
    case 'spot': return 'Spot resin buy, ' + a.lb.toLocaleString('en-US') + ' lb';
    case 'railcars': return 'Bought ' + a.n + ' extra railcar' + (a.n > 1 ? 's' : '') + ' of resin';
    case 'lock': return 'Locked resin contract price for 6 weeks';
    case 'altgrade': return 'Started qualifying an alternate resin grade';
  }
  return a.type;
}

/* ---------- Advance a week ---------- */
function endWeek(st) {
  if (st.done) return null;
  /* labor state transitions */
  ['cup', 'foam'].forEach(g => {
    const L = st.labor[g];
    if (L.pendingTemps === st.week) { L.mode = 'temps'; L.tempsFrom = st.week; L.pendingTemps = null; st._trainingDue = (st._trainingDue || 0) + GROUPS[g].crew * GROUPS[g].lines * K.tempTrain; }
    L.streak = (L.mode === 'sat' || L.mode === 'satsun') ? L.streak + 1 : 0;
  });
  const res = simulateWeek(st);
  res.coach = coach(st, res);
  res.actions = st.log.filter(l => l.week === st.week).map(l => l.text);
  st.history.push(res);
  st.week++;
  st.actionsLeft = K.actions;
  st.undo = [];
  ['cup', 'foam'].forEach(g => { const L = st.labor[g]; if (L.pendingTemps === st.week) { /* starts this week */ } });
  if (st.week > st.weeks) { st.done = true; st.news = []; }
  else pushEvents(st);
  return res;
}

/* ---------- Projection ---------- */
function project(st, action, demandFrom) {
  const s = clone(st);
  if (demandFrom) s._demand = clone(demandFrom);
  s.undo = [];
  if (action) { const e = apply(s, action, false); if (e) return { error: e }; }
  const start = s.history.length;
  while (!s.done) {
    ['cup', 'foam'].forEach(g => { const L = s.labor[g]; if (L.pendingTemps === s.week) { L.mode = 'temps'; L.tempsFrom = s.week; L.pendingTemps = null; s._trainingDue = (s._trainingDue || 0) + GROUPS[g].crew * GROUPS[g].lines * K.tempTrain; } L.streak = (L.mode === 'sat' || L.mode === 'satsun') ? L.streak + 1 : 0; });
    const r = simulateWeek(s, { expected: true });
    s.history.push(r); s.week++;
    if (s.week > s.weeks) s.done = true;
  }
  return totals(s.history.slice(0)) ;
}

function compare(st, action) {
  const withA = clone(st); withA.undo = [];
  const e = apply(withA, action, false);
  if (e) return { error: e };
  const isFc = action.type === 'fc';
  return { base: project(st, null, isFc ? withA : null), with: project(withA) };
}

/* ---------- Totals and score ---------- */
function totals(H) {
  if (!H.length) return null;
  const sum = k => H.reduce((a, h) => a + h[k], 0);
  const rev = sum('revenue'), shipped = sum('shipped'), ordered = sum('ordered');
  const gp = sum('gp');
  const costs = sum('cogs') + sum('freight') + sum('storage') + sum('holding') + sum('railFee');
  return {
    weeks: H.length, fill: ordered ? shipped / ordered : 1, otif: ordered ? sum('otifCases') / ordered : 1,
    invDays: H.reduce((a, h) => a + h.invDays, 0) / H.length, gm: rev ? gp / rev : 0, cpc: shipped ? costs / shipped : 0,
    cash: H[H.length - 1].cash, revenue: rev, gp, fines: sum('fines'), lostCases: sum('lostCases'), lostMargin: sum('lostMargin'),
    storage: sum('storage'), labor: sum('labor'), freight: sum('freight'), shipped, ordered
  };
}

function score(st) {
  const t = totals(st.history);
  const T = scnOf(st).targets;
  if (!t) return null;
  /* 0 = poor, 70 = on target, 100 = excellent; linear between */
  const pts = (v, bad, tgt, top) => {
    const up = top > bad;
    if (up ? v >= top : v <= top) return 100;
    if (up ? v >= tgt : v <= tgt) return 70 + 30 * (v - tgt) / (top - tgt);
    if (up ? v <= bad : v >= bad) return 0;
    return 70 * (v - bad) / (tgt - bad);
  };
  const P = (w, v, t, bad, top, hit) => ({ w, v, t, s: pts(v, bad, t, top), hit });
  const parts = {
    fill: P(20, t.fill * 100, T.fill, T.fill - 10, Math.min(100, T.fill + 1.8), t.fill * 100 >= T.fill - 0.05),
    otif: P(15, t.otif * 100, T.otif, T.otif - 12, Math.min(100, T.otif + 3), t.otif * 100 >= T.otif - 0.05),
    gp: P(25, t.gp, T.gp, T.gp * 0.8, T.gp * 1.08, t.gp >= T.gp),
    cpc: P(15, t.cpc, T.cpc, T.cpc * 1.12, T.cpc * 0.96, t.cpc <= T.cpc + 0.005),
    invDays: P(15, t.invDays, T.invDays, T.invDays + 10, T.invDays - 4, t.invDays <= T.invDays + 0.05),
    cash: P(10, t.cash, T.cash, T.cash - 800000, T.cash + 250000, t.cash >= T.cash)
  };
  let total = 0; Object.values(parts).forEach(p => { total += p.w * p.s; });
  const stars = (parts.fill.hit && parts.otif.hit ? 1 : 0) + (parts.gp.hit && parts.cpc.hit ? 1 : 0) + (parts.invDays.hit && parts.cash.hit ? 1 : 0);
  return { total: r0(total), stars, parts, t };
}

/* ---------- Coach ---------- */
const money = x => (x < 0 ? '−' : '') + '$' + (Math.abs(x) >= 1e6 ? (Math.abs(x) / 1e6).toFixed(2) + 'M' : Math.abs(x) >= 1e4 ? r0(Math.abs(x) / 1000) + 'k' : r0(Math.abs(x)).toLocaleString('en-US'));
function coach(st, res) {
  const tips = [];
  const T = scnOf(st).targets;
  SKUS.forEach(s => {
    const x = res.skus[s.id];
    if (x.fill < 0.97 && x.short > 50) {
      const why = { resin: 'resin ran out, so the lines could not make what was planned', capacity: 'the ' + (s.grp === 'cup' ? 'cup lines' : 'foam line') + ' ran out of hours', forecast: 'demand came in at ' + r0(x.demand).toLocaleString('en-US') + ' cases against a plan of ' + r0(x.plan).toLocaleString('en-US'), stock: 'safety stock was too thin to absorb normal swings' }[x.cause] || 'stock ran short';
      tips.push({ w: x.short * (x.price - st.skus[s.id].avgCost) + x.fine, text: s.short + ' shipped ' + r0(x.fill * 100) + '%: ' + why + '. ' + r0(x.short).toLocaleString('en-US') + ' cases short' + (x.lost > 1 ? ', about ' + money(x.lost * (x.price - st.skus[s.id].avgCost)) + ' of margin lost' : '') + '.' });
    }
  });
  if (res.promoMiss) tips.push({ w: 2e7, text: 'You shipped under ' + r0(res.promoMiss.minFill * 100) + '% of feature orders, so the retailer charged back ' + money(res.promoMiss.charge) + ' of ad funding this week.' });
  if (res.shareLoss) res.shareLoss.forEach(id => tips.push({ w: 1e7, text: 'Your distributor moved part of its ' + sku(id).short + ' business to a competitor after two weeks of short shipments. Base demand is now 6% lower for good.' }));
  ['cup', 'foam'].forEach(g => {
    const G = res.groups[g];
    if ((G.mode === 'sat' || G.mode === 'satsun' || G.mode === 'temps') && G.util < 0.85) tips.push({ w: 40000 * (1 - G.util), text: GROUPS[g].name + ' only used ' + r0(G.util * 100) + '% of scheduled hours: you paid for weekend shifts you did not need this week.' });
    if (G.fatigue > 0) tips.push({ w: 30000, text: 'Crews on the ' + GROUPS[g].name.toLowerCase() + ' have worked ' + st.labor[g].streak + ' weeks of overtime in a row. Efficiency is down ' + r0(G.fatigue * 100) + ' points and scrap is rising.' });
    if (G.brk > 0) tips.push({ w: G.brk * 1500, text: 'A breakdown on the ' + GROUPS[g].name.toLowerCase() + ' cost ' + G.brk + ' hours of production.' });
  });
  if (res.storage > 2000) tips.push({ w: res.storage, text: 'The DC is over its ' + res.warehouse + ' pallet slots by ' + r0(res.overflow) + '. Outside storage and shuttles cost ' + money(res.storage) + ' this week' + (st.overflowBooked ? '' : '; pre-booking space is cheaper than spot overflow') + '.' });
  if (res.invDays > T.invDays + 6) tips.push({ w: (res.invDays - T.invDays) * 2500, text: 'You are holding ' + res.invDays.toFixed(1) + ' days of inventory against a ' + T.invDays + '-day target, which ties up ' + money(res.invValue) + ' of cash. Lower safety stock on stable items to release it.' });
  if (res.resinLimited) tips.push({ w: 2e6, text: 'Resin ran out mid-week and every line slowed down. Spot buys arrive in one week; extra railcars too.' });
  if (res.fines > 800) tips.push({ w: res.fines, text: 'Retailer OTIF fines were ' + money(res.fines) + ' (3% of cost on late or short cases). The bigger cost is the lost sales behind them.' });
  if (res.variance > 20000 && res.labor > 90000) tips.push({ w: res.variance / 2, text: 'Weekend labor pushed manufacturing variance to ' + money(res.variance) + '. That cost hits margin now, while absorbed overhead sits in inventory until it ships.' });
  if (!tips.length) tips.push({ w: 0, text: res.fill >= 0.98 ? 'Clean week: ' + (res.fill * 100).toFixed(1) + '% fill with ' + res.invDays.toFixed(1) + ' days of inventory. Look ahead to what could go wrong next.' : 'Steady week. Check your forward cover on the items with the biggest swings.' });
  tips.sort((a, b) => b.w - a.w);
  return tips.slice(0, 3).map(t => t.text);
}

/* ---------- Views for UI / CLI ---------- */
function outlook(st) {
  const out = {};
  ['cup', 'foam'].forEach(g => {
    const gs = SKUS.filter(s => s.grp === g);
    const rows = [];
    for (let w = 1; w <= st.weeks; w++) {
      const past = st.history[w - 1];
      const plan = gs.reduce((a, s) => a + planFc(st, s, w), 0);
      const hours = gs.reduce((a, s) => a + planFc(st, s, w) / s.rate, 0);
      const C = groupCapacity(st, g, w, true);
      const coH = gs.length * K.changeover;
      const capH = Math.max(0, C.sched - C.temp - coH) * C.oee * 0.985 + C.temp * C.oee * (C.ramp || 0.9) * 0.985;
      const avgRate = plan > 0 ? plan / hours : 60;
      rows.push({ w, plan, cap: capH * avgRate, shipped: past ? gs.reduce((a, s) => a + past.skus[s.id].shipped, 0) : null, demand: past ? gs.reduce((a, s) => a + past.skus[s.id].demand, 0) : null });
    }
    out[g] = rows;
  });
  return out;
}

function skuView(st) {
  return SKUS.map(s => {
    const k = st.skus[s.id], w = st.week;
    const fc = planFc(st, s, w);
    const last = st.history.length ? st.history[st.history.length - 1].skus[s.id] : null;
    return { id: s.id, name: s.name, short: s.short, grp: s.grp, onHand: k.onHand, cover: fc ? k.onHand / fc : 0, ss: k.ss, fc, stat: statFc(st, s, w), adj: k.fcAdj, prebuild: k.prebuild, backlog: k.backlog, lastFill: last ? last.fill : null, intel: st.intel[s.id] || null, price: s.price * (1 + st.prices[s.fam]) };
  });
}

function alerts(st) {
  const a = [];
  skuView(st).forEach(v => { if (v.cover < 0.6) a.push(v.short + ': only ' + v.cover.toFixed(1) + ' weeks of cover'); });
  const last = st.history[st.history.length - 1];
  if (last && last.pallets > last.warehouse * 0.9) a.push('DC at ' + r0(last.pallets / last.warehouse * 100) + '% of pallet slots');
  if (leverAvailable(st, 'sourcing')) { const wk = st.resin.onHand / weeklyResinUse(); if (wk < 0.8) a.push('Resin: ' + wk.toFixed(1) + ' weeks on hand'); }
  ['cup', 'foam'].forEach(g => { if (st.labor[g].streak >= 2) a.push(GROUPS[g].name + ': ' + st.labor[g].streak + ' straight weeks of overtime'); });
  return a;
}

const FR = { compare, SKUS, GROUPS, K, FAMS, SCENARIOS, newGame, apply, validate, undo, endWeek, project, totals, score, outlook, skuView, alerts, planFc, statFc, money, describe, weeklyResinUse, scnOf, clone, sku };
if (typeof module !== 'undefined' && module.exports) module.exports = FR; else root.FR = FR;
})(typeof window !== 'undefined' ? window : globalThis);
