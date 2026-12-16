/* Fill Rate simulation engine, v2. Pure functions over plain JSON state.
   Works in the browser (window.FR) and in Node (require). */
(function (root) {
'use strict';

/* ---------- Static data ---------- */
const SKUS = [
  { id: 'C16', name: '16 oz red party cup', short: '16 oz cup', grp: 'cup', fam: 'party', lb: 24, rate: 60, co: 4, price: 50, pkg: 1.10, cv: 0.20, retail: 0.6, perPallet: 36, el: -2.2, base: 4000 },
  { id: 'C18', name: '18 oz red party cup', short: '18 oz cup', grp: 'cup', fam: 'party', lb: 27, rate: 55, co: 4, price: 54, pkg: 1.15, cv: 0.32, retail: 0.6, perPallet: 32, el: -2.2, base: 1800 },
  { id: 'C9', name: '9 oz clear cup', short: '9 oz clear', grp: 'cup', fam: 'clear', lb: 13, rate: 70, co: 6, price: 32.5, pkg: 0.90, cv: 0.24, retail: 0.4, perPallet: 48, el: -1.8, base: 2200 },
  { id: 'F12', name: '12 oz foam hot cup', short: '12 oz foam', grp: 'foam', fam: 'foam', lb: 5.5, rate: 65, co: 3, price: 30, pkg: 1.00, cv: 0.15, retail: 0.1, perPallet: 24, el: -1.2, base: 3000 },
  { id: 'B12', name: '12 oz foam bowl', short: '12 oz bowl', grp: 'foam', fam: 'foam', lb: 9, rate: 50, co: 3, price: 36, pkg: 1.00, cv: 0.35, retail: 0.1, perPallet: 30, el: -1.2, base: 1500 }
];
const GROUPS = {
  cup: { name: 'Cup thermoform lines', lines: 2, hours: 120, oee: 0.80, labor: 230, crew: 7 },
  foam: { name: 'Foam molding line', lines: 1, hours: 120, oee: 0.82, labor: 190, crew: 6 }
};
const K = {
  scrap: 0.03, overhead: 62000, energy: 0.55, freightPallet: 80, premiumCase: 0.45,
  holdRate: 0.25 / 52, overflowSpot: 12, overflowBooked: 7, overflowHandling: 9,
  resinPrice: 0.95, contractLb: 210000, resinFlex: 1.3, silo: 450000, railcar: 190000, railcarWeek: 1050,
  spotPremium: 1.18, spotMax: 120000, tempRate: 36, tempTrain: 900, finePct: 0.03,
  carrierOT: 0.985, startCash: 3000000, actions: 3, dockCap: 18500, dcShift: 8500, pmCost: 4000,
  brkBase: 0.09, brkStreak: 0.03, brkPM: 0.02, arWeeks: 4, apWeeks: 4, noticeWeeks: 3,
  rebuildCost: 38000, rebuildHours: 48, sparesCost: 9000, copackCases: 2500, copackPremium: 8.5
};
const FAMS = { party: 'Party cups (16 & 18 oz)', clear: 'Clear cups (9 oz)', foam: 'Foam cups & bowls' };
const MODES = { none: 'No weekend shifts', short: '4-day week', sat: 'Saturday overtime', satsun: 'Saturday + Sunday overtime', temps: 'Temp weekend crew' };
const sku = id => SKUS.find(s => s.id === id);

/* ---------- Scenarios ---------- */
const SCENARIOS = [
  {
    id: 's1', name: 'Back-to-basics', tier: 'Starter', weeks: 6, startLabel: 'Feb 16',
    levers: ['forecast', 'inventory', 'labor'],
    story: 'It is a quiet stretch after the Super Bowl. Inventory is out of balance: the 16 oz cup has about a week of cover, while 9 oz clear cups and foam bowls sit at 4–5 weeks. Every item has the same 1.0 week safety stock, however volatile it is, and the cup lines are running a full 24/5 schedule.',
    hint: 'Set safety stock by each item\'s volatility, watch forecast accuracy, and question the statistical forecast when actuals keep missing in one direction. If the lines have little to make, a 4-day week saves labor.',
    targets: { fill: 98.4, otif: 96.2, invDays: 13.6, profit: 760000, cpc: 30.95, cash: 3720000 },
    startCover: { C16: 1.1, C18: 1.1, C9: 4.5, F12: 1.2, B12: 4.0 },
    season: {}, lifts: [], warehouse: 1100,
    shifts: [{ sku: 'C9', from: 1, mult: 0.85, intel: 'Your distributor lost a school-district contract in January. Expect 9 oz clear orders to run about 15% under last year from here on.' },
      { sku: 'C18', from: 3, mult: 1.12, intel: 'A regional grocery chain starts stocking 18 oz cups in week 3. Expect about +10–15% from then on.' }],
    events: [
      { week: 3, title: 'Distributor signs a new restaurant chain', body: 'Your largest foodservice distributor says bowl orders will run about 40% higher in weeks 4 and 5 while the chain stocks its stores. Your forecast does not include this yet.', fx: { trueLift: { sku: 'B12', weeks: [4, 5], mult: 1.4 } } },
      { week: 5, title: 'Monthly forecast review', body: 'Finance asks why 9 oz clear inventory is still high. Check forecast bias on the Items tab before the quarter closes.', fx: {} }
    ]
  },
  {
    id: 's2', name: 'Fourth of July surge', tier: 'Starter', weeks: 8, startLabel: 'May 25',
    levers: ['forecast', 'inventory', 'labor', 'price'],
    story: 'Your biggest retailer confirmed a July 4th feature: end caps and a circular ad on 16 oz party cups in weeks 5 and 6. Sales says plan for +180%. The retailer funds the feature with 8% off invoice and price is locked until it ends; if you ship under 95% of feature orders in a week, it charges back $60k of ad funding. Summer is already lifting party cups, the cup lines run 24/5, and the DC has 950 pallet slots.',
    hint: 'The cup lines cannot make a 2.5× week. Build ahead in weeks 1–4, add weekend shifts, and watch warehouse space and dock capacity. The statistical forecast does not know about the promotion: you have to add it.',
    targets: { fill: 95.5, otif: 90, invDays: 14, profit: 1050000, cpc: 32.6, cash: 3350000 },
    startCover: { C16: 1.3, C18: 1.2, C9: 1.3, F12: 1.2, B12: 1.3 },
    season: { party: [1.10, 1.15, 1.20, 1.25, 1.30, 1.35, 1.10, 1.00], clear: [1.10, 1.10, 1.15, 1.20, 1.20, 1.25, 1.10, 1.00], foam: [0.95, 0.92, 0.90, 0.90, 0.88, 0.88, 0.90, 0.92] },
    promoPenalty: { sku: 'C16', weeks: [5, 6], minFill: 0.95, charge: 60000 },
    priceLock: { fam: 'party', until: 6, why: 'Party cup pricing is locked under the feature agreement through week 6.' },
    lifts: [{ sku: 'C16', weeks: [5, 6], sales: 2.8, truth: 2.45, net: 0.08, dip: { week: 7, mult: 0.82 }, cannib: { sku: 'C18', mult: 0.92 } },
      { sku: 'C18', weeks: [6], sales: 1.3, truth: 1.22, net: 0.05 }],
    warehouse: 950,
    events: [
      { week: 2, title: 'Retail buyer wants a volume commitment', body: 'The buyer asks you to confirm you can ship the full feature. Sales already said yes. Asking the customer for its store-order read costs an action but beats guessing.', fx: {} },
      { week: 4, title: 'Carriers tighten up for the holiday', body: 'Truckload tender rejections are up to 14% and spot rates jumped. Expect freight +15% and worse on-time pickup in weeks 5 and 6, unless you pay for premium carrier coverage (Labor & logistics).', fx: { carrier: { weeks: [5, 6], ot: 0.94, freight: 1.15 } } }
    ]
  },
  {
    id: 's3', name: 'Resin shock', tier: 'Core', weeks: 8, startLabel: 'Aug 24',
    levers: ['forecast', 'inventory', 'labor', 'price', 'sourcing'],
    story: 'Back-to-school and football season are steady. Your polystyrene resin contract covers about 210,000 lb a week, roughly one railcar every 6 days, and pays net 30. Forecasters give a tropical storm a 65% chance of hitting the Gulf plants that make styrene next week. Resin prices are already up 4% on the risk.',
    hint: 'If the storm hits, resin gets expensive and scarce for weeks. Hedging costs money and cash whether or not it hits. If it does, a surcharge can recover cost, but only up to what resin actually adds; customers punish anything above that. When resin is short, decide which products get it.',
    targets: { fill: 97, otif: 95, invDays: 14, profit: 800000, cpc: 33.8, cash: 3450000 },
    targetsMiss: { fill: 98, otif: 96, invDays: 14, profit: 960000, cpc: 31.5, cash: 3850000 },
    startCover: { C16: 1.3, C18: 1.3, C9: 1.3, F12: 1.3, B12: 1.3 },
    season: { party: [1.05, 1.05, 1.00, 1.00, 1.05, 1.05, 1.00, 1.00], clear: [1, 1, 1, 1, 1, 1, 1, 1], foam: [1.0, 1.02, 1.04, 1.05, 1.05, 1.06, 1.06, 1.08] },
    lifts: [], warehouse: 1100, resinStart: 1.04, storm: 0.65,
    events: [
      { week: 1, title: 'Tropical storm watch', body: 'Forecasters give the storm a 65% chance of making landfall near the Texas Gulf coast next week. Resin is up 4% on the risk.', fx: {} },
      { week: 2, storm: true, title: 'Hurricane shuts two styrene plants', body: 'The storm hit. Polystyrene is up 12% now and will reach about +22% for several weeks. Your supplier declared force majeure: you get 65% of contract volume in weeks 3–5, 70% in week 6 and 80% in week 7.', fx: { resin: { index: { 2: 1.12, 3: 1.22, 4: 1.22, 5: 1.22, 6: 1.18, 7: 1.10, 8: 1.05 }, alloc: { 3: 0.65, 4: 0.65, 5: 0.65, 6: 0.7, 7: 0.8 } }, shock: true } },
      { week: 2, storm: false, title: 'The storm turned east', body: 'It missed the petrochemical plants. Resin prices are easing back below where they started, about −4% over the next few weeks.', fx: { resin: { index: { 2: 0.99, 3: 0.97, 4: 0.96, 5: 0.96, 6: 0.96, 7: 0.96, 8: 0.96 }, alloc: {} } } },
      { week: 5, storm: true, title: 'Competitors announce surcharges', body: 'Two competitors announced resin surcharges of 6–9% effective in two weeks. Retail buyers are grumbling but expect it.', fx: {} },
      { week: 4, storm: false, title: 'Buyers ask for price relief', body: 'With resin back down, your big-box buyer asks whether anything you raised in week 1 is coming back off.', fx: {} }
    ]
  },
  {
    id: 's4', name: 'Line 2 keeps going down', tier: 'Core', weeks: 8, startLabel: 'Apr 6',
    levers: ['forecast', 'inventory', 'labor'],
    story: 'Cup line 2 has stopped three times in five weeks: the trim press cam follower keeps failing and the sheet clamp drifts out of tolerance. Each stop costs 18–48 hours, and maintenance says the odds keep rising until someone fixes the root cause. Spring demand is building toward Memorial Day, and the 16 oz cup already runs tight.',
    hint: 'Preventive maintenance slows the wear for a few weeks; it does not fix a worn press. A rebuild costs two days of line 2 now to stop the losses later, and the plant has to keep running after week 8: a line still failing at the end is charged against your profit. Spare parts shorten each stop until it is fixed. A co-packer can cover 16 oz cups at a premium while you sort it out. Safety stock is your buffer against unreliable supply.',
    targets: { fill: 97, otif: 94, invDays: 13, profit: 1200000, cpc: 31.6, cash: 3550000 },
    startCover: { C16: 1.1, C18: 1.2, C9: 1.3, F12: 1.3, B12: 1.3 },
    season: { party: [1.12, 1.18, 1.24, 1.30, 1.36, 1.40, 1.44, 1.48], clear: [1.05, 1.08, 1.10, 1.12, 1.14, 1.16, 1.18, 1.20], foam: [1, 1, 1, 1, 1, 1, 1, 1] },
    lifts: [], warehouse: 1100,
    reliability: { group: 'cup', p: 0.55, grow: 0.07, min: 18, max: 48 },
    events: [
      { week: 1, title: 'Maintenance report on line 2', body: 'The cam follower and clamp are worn. Parts for a full rebuild are on the shelf. A rebuild takes line 2 down for 48 hours next week; after that, stops should fall to normal. Until then, expect a stop most weeks, and longer ones as wear gets worse. Separately, the spare cam followers and clamp kits that would shorten each repair are not in stock.', fx: {} },
      { week: 4, title: 'Memorial Day orders open', body: 'Retail orders for 16 oz cups for the Memorial Day run-up (weeks 6–8) are coming in about 10% above forecast. 18 oz orders look normal.', fx: { trueLift: { sku: 'C16', weeks: [6, 7, 8], mult: 1.1 } } }
    ]
  }
];

/* ---------- Random ---------- */
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function gauss(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function arNoise(R, cv, n) {
  const rho = 0.45, out = []; let z = gauss(R);
  for (let i = 0; i < n; i++) { if (i) z = rho * z + Math.sqrt(1 - rho * rho) * gauss(R); out.push(Math.min(1.7, Math.max(0.5, Math.exp(cv * z - cv * cv / 2)))); }
  return out;
}

const clone = o => JSON.parse(JSON.stringify(o));
const scnOf = st => SCENARIOS.find(s => s.id === st.scn);
const r0 = x => Math.round(x);
const fin = x => typeof x === 'number' && isFinite(x);

/* ---------- Game setup ---------- */
function newGame(scnId, seed) {
  const scn = SCENARIOS.find(s => s.id === scnId);
  if (!scn) throw new Error('Unknown scenario ' + scnId);
  seed = (seed >>> 0) || 1;
  const R = rng(seed * 7919 + scnId.charCodeAt(1));
  const W = scn.weeks + 4;
  const noise = {}, brk = { cup: [], foam: [] }, avail = [];
  SKUS.forEach(s => { noise[s.id] = arNoise(R, s.cv, W + 1); });
  for (let w = 0; w <= W; w++) {
    ['cup', 'foam'].forEach(g => brk[g].push([R(), R()]));
    avail.push(0.975 + R() * 0.025);
  }
  const promo = scn.lifts.map(() => { const e = Math.max(-0.3, Math.min(0.3, 0.12 * gauss(R))); return { e, z: [gauss(R), gauss(R), gauss(R)] }; });
  promo.forEach((P, i) => { const n = scn.lifts[i].weeks.length; const sp = P.z.slice(0, n).map(z => 1 + 0.15 * z); const t = sp.reduce((a, b) => a + b, 0); P.split = sp.map(x => x / t * n); delete P.z; });
  const storm = scn.storm ? R() < scn.storm : null;
  const intelR = SKUS.map(() => R());
  const st = {
    v: 2, scn: scnId, seed, week: 1, weeks: scn.weeks, actionsLeft: K.actions, done: false,
    rand: { noise, brk, avail, promo, intelR }, storm,
    skus: {}, labor: {}, cycle: { cup: 1, foam: 1 }, pmUntil: { cup: 0, foam: 0 }, pmNow: { cup: false, foam: false },
    rel: scn.reliability ? { rebuildWeek: null, fixedFrom: null, spares: false, copackFrom: null, copackOn: false } : null,
    resin: { onHand: 0, avgCost: K.resinPrice * (scn.resinStart || 1), index: scn.resinStart || 1, alloc: 1, lock: null, spot: [], rail: [], altFrom: null, ordered: 0, pri: 'prorata' },
    dc: { shift: false, premium: false }, allocPri: 'prorata',
    overflowBooked: 0, overflowNext: null, overflowPrev: 0, cash: K.startCash, ar: [], ap: [], prices: {}, priceQueue: [],
    mods: { trueLift: [], carrier: [], resin: null }, flags: {}, shareLost: {}, lowStreak: {}, bullwhip: {},
    intel: {}, history: [], log: [], news: [], undo: []
  };
  ['cup', 'foam'].forEach(g => { st.labor[g] = { mode: 'none', tempsFrom: null, pendingTemps: null, streak: 0 }; });
  Object.keys(FAMS).forEach(f => { st.prices[f] = 0; });
  SKUS.forEach(s => {
    const fc = s.base * season(scn, s, 1);
    st.skus[s.id] = { onHand: r0(fc * (scn.startCover[s.id] || 1.2)), backlog: 0, ss: 1.0, prebuild: null, fcAdj: {}, avgStd: stdCost(s, K.resinPrice), avgVar: varCost(s, K.resinPrice, K.scrap), baseMult: 1, baseHist: [], lvl: 1 };
  });
  const use = weeklyResinUse();
  st.resin.onHand = r0(0.8 * use);
  st.resin.ordered = use;
  const baseRev = SKUS.reduce((a, s) => a + s.base * season(scn, s, 1) * s.price, 0);
  for (let i = 0; i < K.arWeeks; i++) st.ar.push(baseRev);
  for (let i = 0; i < K.apWeeks; i++) st.ap.push(scn.levers.includes('sourcing') ? use * K.resinPrice : 0);
  pushEvents(st);
  return st;
}
function weeklyResinUse() { return SKUS.reduce((a, s) => a + s.base * s.lb / (1 - K.scrap), 0); }
function stdLaborPerCase(s) { const g = GROUPS[s.grp]; return g.labor / (s.rate * g.oee); }
const BASE_CASES = SKUS.reduce((a, s) => a + s.base, 0);
function varCost(s, resinCost, scrap) { return s.lb / (1 - scrap) * resinCost + s.pkg + K.energy; }
function stdCost(s, resinCost) { return varCost(s, resinCost, K.scrap) + stdLaborPerCase(s) + K.overhead / BASE_CASES; }
function targetsOf(st) { const scn = scnOf(st); return st.storm === false && scn.targetsMiss ? scn.targetsMiss : scn.targets; }

function season(scn, s, w) { const a = scn.season[s.fam]; if (!a) return 1; return a[Math.max(0, Math.min(w, a.length) - 1)]; }
function effPrice(st, fam, w, known) { let p = 0; for (const q of st.priceQueue) if (q.fam === fam && q.eff <= w && (!known || q.eff + 2 <= known)) p = q.pct; return p; }
function elMult(st) { return st.flags.shock ? 0.4 : 1; }
function priceMult(st, s, w, known) { return Math.pow(1 + effPrice(st, s.fam, w, known), s.el * elMult(st)); }
function baseMultAt(st, s, known) { let m = 1; st.skus[s.id].baseHist.forEach(h => { if (!known || h.from + 2 <= known) m *= h.mult; }); return m; }

/* statistical forecast: knows season; learns price changes and share losses 2 weeks after they happen; knows nothing of promos or hidden shifts */
/* the statistical forecast also learns slowly from actuals (exponential smoothing on a level factor) */
function statFc(st, s, w) { const scn = scnOf(st); return s.base * baseMultAt(st, s, st.week) * season(scn, s, w) * priceMult(st, s, w, st.week) * (st.skus[s.id].lvl || 1); }
function planFc(st, s, w) { const a = st.skus[s.id].fcAdj[w] || 0; return statFc(st, s, w) * (1 + a); }
function trueMult(st, s, w) {
  const scn = scnOf(st);
  let m = 1;
  (scn.shifts || []).forEach(x => { if (x.sku === s.id && w >= x.from) m *= x.mult; });
  scn.lifts.forEach((l, i) => {
    const k = l.weeks.indexOf(w);
    if (l.sku === s.id && k >= 0) { const P = st.rand.promo[i]; m *= 1 + (l.truth * (1 + P.e) - 1) * P.split[k]; }
    if (l.dip && l.sku === s.id && l.dip.week === w) m *= l.dip.mult;
    if (l.cannib && l.cannib.sku === s.id && l.weeks.includes(w)) m *= l.cannib.mult;
  });
  st.mods.trueLift.forEach(l => { if (l.sku === s.id && l.weeks.includes(w)) m *= l.mult; });
  const bw = st.bullwhip[s.id];
  if (bw && bw.week === w) m *= bw.mult;
  return m;
}
function trueDemand(st, s, w) {
  const promoWeek = scnOf(st).lifts.some(l => l.sku === s.id && l.weeks.includes(w));
  const nz = st.rand.noise[s.id][w];
  return s.base * baseMultAt(st, s) * season(scnOf(st), s, w) * priceMult(st, s, w) * trueMult(st, s, w) * (promoWeek ? Math.sqrt(nz) : nz);
}
/* safety stock is weeks of baseline (statistical) forecast, so promos do not inflate it */
function ssTarget(st, s, w) { const k = st.skus[s.id]; return (k.ss + (st.cycle[s.grp] === 2 ? 0.5 : 0)) * statFc(st, s, w); }

/* ---------- Capacity ---------- */
function breakdownOdds(st, g, w) {
  const scn = scnOf(st), rel = scn.reliability, L = st.labor[g];
  let p = K.brkBase + K.brkStreak * L.streak;
  if (rel && rel.group === g && st.rel.rebuildWeek === w) return 0;
  if (rel && rel.group === g && !(st.rel.fixedFrom && w >= st.rel.fixedFrom)) {
    p = rel.p + rel.grow * (w - 1) + K.brkStreak * L.streak;
    if (st.pmUntil[g] >= w) p *= 0.6;
  } else if (st.pmUntil[g] >= w) p = K.brkPM;
  return Math.min(0.95, p);
}
function groupCapacity(st, g, w, expected) {
  const G = GROUPS[g], L = st.labor[g], scn = scnOf(st), rel = scn.reliability;
  const mode = L.mode;
  let sched = G.hours * G.lines, temp = 0, labor = G.hours * G.lines * G.labor, ramp = 0;
  if (mode === 'short') { sched -= 24 * G.lines; labor -= 24 * G.lines * G.labor * 0.85; }
  if (mode === 'sat') { sched += 24 * G.lines; labor += 24 * G.lines * G.labor * 1.5; }
  if (mode === 'satsun') { sched += 48 * G.lines; labor += 24 * G.lines * G.labor * 1.5 + 24 * G.lines * G.labor * 2; }
  if (mode === 'temps') {
    const age = w - L.tempsFrom;
    ramp = age <= 0 ? 0.65 : age === 1 ? 0.8 : 0.9;
    temp = 48 * G.lines;
    sched += temp;
    labor += temp * G.crew * K.tempRate;
  }
  const pm = st.pmNow[g] && w === st.week ? 8 * G.lines : 0;
  const rebuild = rel && rel.group === g && st.rel.rebuildWeek === w ? K.rebuildHours : 0;
  const fatigue = Math.min(0.08, Math.max(0, L.streak - 2) * 0.02);
  const oee = G.oee - fatigue;
  const p = breakdownOdds(st, g, w);
  const d = st.rand.brk[g][w] || [1, 0];
  let hrs;
  if (rel && rel.group === g && !(st.rel.fixedFrom && w >= st.rel.fixedFrom)) hrs = r0((rel.min + d[1] * (rel.max - rel.min)) * (1 + 0.04 * (w - 1)));
  else hrs = r0(8 + d[1] * 22);
  if (st.rel && st.rel.spares && rel && rel.group === g && !(st.rel.fixedFrom && w >= st.rel.fixedFrom)) hrs = r0(hrs * 0.7);
  const brk = expected ? (rel && rel.group === g ? r0(p * hrs) : 0) : (d[0] < p ? hrs : 0);
  const av = expected ? 0.985 : st.rand.avail[w];
  const gs = SKUS.filter(s => s.grp === g);
  const coHours = gs.reduce((a, s) => a + s.co, 0) * (st.cycle[g] === 2 ? 0.5 : 1);
  const regular = Math.max(0, sched - temp - coHours - brk - pm - rebuild);
  const H = regular * oee * av + temp * oee * ramp * av;
  return { sched, temp, ramp, oee, brk, av, labor, fatigue, mode, coHours, pm, rebuild, H, pBrk: p };
}
function avgRate(g) { const gs = SKUS.filter(s => s.grp === g); return gs.reduce((a, s) => a + s.base, 0) / gs.reduce((a, s) => a + s.base / s.rate, 0); }

/* ---------- Week simulation ---------- */
function simulateWeek(st, opts) {
  opts = opts || {};
  const expected = !!opts.expected || !!opts.sample, sample = opts.sample || null;
  const scn = scnOf(st), w = st.week;
  const res = { week: w, skus: {}, groups: {} };
  const sourcing = scn.levers.includes('sourcing');

  /* resin price and allocation this week */
  const rx = st.mods.resin;
  st.resin.index = rx && rx.index[w] ? rx.index[w] : (rx ? st.resin.index : (scn.resinStart || 1));
  st.resin.alloc = rx && rx.alloc[w] ? rx.alloc[w] : 1;
  const altOn = st.resin.altFrom != null && w >= st.resin.altFrom;
  const contractPrice = st.resin.lock && w >= st.resin.lock.from && w <= st.resin.lock.until ? st.resin.lock.price : K.resinPrice * st.resin.index;
  const carrier = st.mods.carrier.find(c => c.weeks.includes(w));
  if (st.overflowNext != null && st.overflowNext.week <= w) { st.overflowBooked = st.overflowNext.pallets; st.overflowNext = null; }

  /* price changes become effective; buyer reaction to unjustified increases */
  Object.keys(FAMS).forEach(f => {
    const np = effPrice(st, f, w);
    if (np !== st.prices[f] && !expected) {
      const just = justified(st, f, w);
      const excess = Math.max(0, np - Math.max(st.prices[f], just));
      if (excess > 0.005) {
        SKUS.filter(s => s.fam === f).forEach(s => { const m = 1 - Math.min(0.2, excess * (1.5 * s.retail + 0.8 * (1 - s.retail))); st.skus[s.id].baseMult *= m; st.skus[s.id].baseHist.push({ from: w, mult: m }); });
        res.priceBacklash = (res.priceBacklash || []).concat({ fam: f, excess });
      }
    }
    st.prices[f] = np;
    /* a surcharge left in place after resin eases: buyers notice after 2 weeks */
    if (!expected && st.flags.shock && np > 0) {
      const over = np - justified(st, f, w);
      st.overStreak = st.overStreak || {};
      st.overStreak[f] = over > 0.02 ? (st.overStreak[f] || 0) + 1 : 0;
      if (st.overStreak[f] >= 2) {
        st.overStreak[f] = 0;
        SKUS.filter(s => s.fam === f).forEach(s => { const m = 1 - Math.min(0.1, over * 0.5 * (1.5 * s.retail + 0.8 * (1 - s.retail))); st.skus[s.id].baseMult *= m; st.skus[s.id].baseHist.push({ from: w, mult: m }); });
        res.priceBacklash = (res.priceBacklash || []).concat({ fam: f, excess: over, stale: true });
      }
    }
  });

  /* MRP: tiers are [next-week demand gap, firm pre-build, safety stock top-up] */
  const need = {};
  SKUS.forEach(s => {
    const k = st.skus[s.id];
    /* production made this week reaches the DC at the weekend, so it covers next week */
    const proj = Math.max(0, k.onHand - planFc(st, s, w) - k.backlog) + copackFor(st, s, w);
    const nxt = planFc(st, s, w + 1);
    const sst = ssTarget(st, s, w + 1);
    const preQ = k.prebuild && w < k.prebuild.until ? k.prebuild.qty : 0;
    const d = Math.max(0, nxt - proj);
    const pre = Math.max(0, nxt + preQ - proj) - d;
    const ss = Math.max(0, nxt + sst + preQ - proj) - d - pre;
    need[s.id] = [d, pre, ss];
  });

  /* capacity per group, tiered allocation */
  const plan = {};
  ['cup', 'foam'].forEach(g => {
    const C = groupCapacity(st, g, w, expected);
    const gs = SKUS.filter(s => s.grp === g);
    let H = C.H;
    gs.forEach(s => { plan[s.id] = 0; });
    const constrained = [false, false, false];
    for (let t = 0; t < 3; t++) {
      const hrs = gs.map(s => need[s.id][t] / s.rate);
      const tot = hrs.reduce((a, b) => a + b, 0);
      if (tot <= 0) continue;
      const f = Math.min(1, H / tot);
      if (f < 0.999) constrained[t] = true;
      gs.forEach((s, i) => { plan[s.id] += hrs[i] * f * s.rate; if (t === 1 && f < 0.98 && need[s.id][1] > 50) { res.preShort = res.preShort || {}; res.preShort[s.id] = r0(need[s.id][1] * (1 - f)); } });
      H -= tot * f;
    }
    res.groups[g] = { capHours: C.H, usedHours: C.H - H, sched: C.sched, labor: C.labor, mode: C.mode, fatigue: C.fatigue, brk: C.brk, pm: C.pm, rebuild: C.rebuild, constrained, coHours: C.coHours, capCases: C.H * avgRate(g), pBrk: C.pBrk };
  });

  /* resin receipts: contract volume ordered last week arrives now */
  const scrapOf = s => {
    let sc = K.scrap + (s.grp === 'cup' && altOn ? 0.015 : 0);
    const L = st.labor[s.grp];
    if (L.mode === 'temps') sc += 0.02 * (48 / (GROUPS[s.grp].hours + 48));
    sc += Math.min(0.02, Math.max(0, L.streak - 2) * 0.005);
    return sc;
  };
  const resinNeed = SKUS.reduce((a, s) => a + plan[s.id] * s.lb / (1 - scrapOf(s)), 0);
  const contractCap = K.contractLb * (st.resin.alloc < 1 ? st.resin.alloc : K.resinFlex) + (altOn ? K.contractLb * 0.12 : 0);
  /* without a sourcing lever the supplier flexes to whatever you need */
  const contractIn = !sourcing ? Math.max(0, resinNeed - st.resin.onHand) : Math.min(st.resin.ordered, contractCap);
  let spotIn = 0, spotCost = 0, railIn = 0, railCost = 0;
  st.resin.spot = st.resin.spot.filter(o => { if (o.arrive === w) { spotIn += o.lb; spotCost += o.lb * o.price; return false; } return true; });
  st.resin.rail = st.resin.rail.filter(o => { if (o.arrive === w) { railIn += o.lb; railCost += o.lb * o.price; return false; } return true; });
  const receiptsLb = contractIn + spotIn + railIn;
  const contractCost = contractIn * contractPrice;
  if (receiptsLb > 0) st.resin.avgCost = (st.resin.onHand * st.resin.avgCost + contractCost + spotCost + railCost) / (st.resin.onHand + receiptsLb);
  st.resin.onHand += receiptsLb;

  /* resin constraint: allocate scarce resin by priority */
  const factor = {};
  SKUS.forEach(s => { factor[s.id] = 1; });
  if (resinNeed > st.resin.onHand + 1) {
    res.resinLimited = true;
    const lbOf = s => plan[s.id] * s.lb / (1 - scrapOf(s));
    if (st.resin.pri === 'prorata') { const f = st.resin.onHand / resinNeed; SKUS.forEach(s => { factor[s.id] = f; }); }
    else {
      const order = SKUS.slice().sort((a, b) => st.resin.pri === 'margin' ? marginPerLb(st, b) - marginPerLb(st, a) : ((a.fam === 'party' ? 0 : 1) - (b.fam === 'party' ? 0 : 1)) || marginPerLb(st, b) - marginPerLb(st, a));
      let left = st.resin.onHand;
      order.forEach(s => { const n = lbOf(s); factor[s.id] = n > 0 ? Math.max(0, Math.min(1, left / n)) : 1; left -= n * factor[s.id]; });
    }
  }

  /* production (ships next week) and co-packed cases */
  let resinUsed = 0, varSpend = 0, absorbed = 0, copackCost = 0;
  SKUS.forEach(s => {
    const good = plan[s.id] * factor[s.id];
    const sc = scrapOf(s);
    resinUsed += good * s.lb / (1 - sc);
    const uVar = varCost(s, st.resin.avgCost, sc);
    const uStd = uVar + stdLaborPerCase(s) + K.overhead / BASE_CASES;
    varSpend += good * (s.pkg + K.energy) + (sourcing ? 0 : good * s.lb / (1 - sc) * st.resin.avgCost);
    absorbed += good * (stdLaborPerCase(s) + K.overhead / BASE_CASES);
    const k = st.skus[s.id];
    const cp = copackFor(st, s, w);
    const cpVar = varCost(s, K.resinPrice * st.resin.index, K.scrap) + K.copackPremium;
    copackCost += cp * cpVar;
    k.pipe = good + cp;
    k.pipeVar = k.pipe > 0 ? (good * uVar + cp * cpVar) / k.pipe : uVar;
    k.pipeStd = k.pipe > 0 ? (good * uStd + cp * cpVar) / k.pipe : uStd;
    res.skus[s.id] = { made: good, copack: cp, scrap: sc, planned: plan[s.id] };
  });
  st.resin.onHand = Math.max(0, st.resin.onHand - resinUsed);
  ['cup', 'foam'].forEach(g => { const G = res.groups[g]; const gs = SKUS.filter(s => s.grp === g); const tp = gs.reduce((a, s) => a + plan[s.id], 0); const ratio = tp > 0 ? gs.reduce((a, s) => a + plan[s.id] * factor[s.id], 0) / tp : 1; G.usedHours *= ratio; G.util = G.capHours > 0 ? G.usedHours / G.capHours : 0; });

  /* demand and shipping */
  let ordered = 0, filled = 0, shipped = 0, revenue = 0, cogsStd = 0, cogsVar = 0, fines = 0, otifCases = 0, lostCases = 0, lostMargin = 0, pallShip = 0;
  const lastPal = st.history.length ? st.history[st.history.length - 1].pallets / scn.warehouse : 0.6;
  const cong = Math.max(0, Math.min(1.5, (lastPal - 0.85) / 0.15));
  const dockCap = K.dockCap * (st.dc.shift ? 1.25 : 1);
  const otBase = carrier ? (st.dc.premium ? K.carrierOT : carrier.ot) : K.carrierOT;
  const rows = SKUS.map(s => {
    const k = st.skus[s.id];
    const d = sample ? planFc(st._demand || st, s, w) * sample[s.id][w] : expected ? planFc(st._demand || st, s, w) : trueDemand(st, s, w);
    return { s, k, d, R: d * s.retail, F: d * (1 - s.retail) + k.backlog };
  });
  const totShip = rows.reduce((a, r) => a + Math.min(r.R + r.F, r.k.onHand), 0);
  const lateFrac = totShip > dockCap ? (totShip - dockCap) / totShip : 0;
  const onTime = otBase * (1 - lateFrac) * (1 - 0.03 * Math.min(1, cong));
  rows.forEach(({ s, k, d, R, F }) => {
    const ord = R + F;
    const shp = Math.min(ord, k.onHand);
    let sR, sF;
    if (st.allocPri === 'retail') { sR = Math.min(R, shp); sF = shp - sR; }
    else if (st.allocPri === 'fs') { sF = Math.min(F, shp); sR = shp - sF; }
    else { sR = ord > 0 ? shp * R / ord : 0; sF = shp - sR; }
    const fR = R > 0 ? sR / R : 1, fF = F > 0 ? sF / F : 1, fill = ord > 0 ? shp / ord : 1;
    const promo = scn.lifts.find(l => l.sku === s.id && l.weeks.includes(w));
    const list = s.price * (1 + st.prices[s.fam]);
    const rev = sR * list * (1 - (promo ? promo.net : 0)) + sF * list;
    k.onHand -= shp;
    const newBack = (F - sF) * 0.5;
    const lost = ord - shp - newBack;
    const otifR = Math.pow(fR, 1.6) * onTime, otifF = Math.pow(fF, 1.6) * onTime;
    const fine = R * (1 - otifR) * k.avgStd * K.finePct;
    k.backlog = newBack;
    const newShare = ord > 0 ? d / ord : 1;
    ordered += d; filled += shp * newShare; shipped += shp; revenue += rev; cogsStd += shp * k.avgStd; cogsVar += shp * k.avgVar; fines += fine; otifCases += (R * otifR + F * otifF) * newShare;
    lostCases += lost; lostMargin += lost * (list - k.avgVar);
    pallShip += Math.ceil(shp / s.perPallet);
    res.skus[s.id] = Object.assign(res.skus[s.id], { demand: d, ordered: ord, shipped: shp, short: ord - shp, lost, fill, fillR: fR, fillF: fF, otif: ord > 0 ? (R * otifR + F * otifF) / ord : 1, fine, rev, plan: planFc(st, s, w), stat: statFc(st, s, w), backlog: newBack, price: list });
    if (!expected) {
      const event = scn.lifts.some(l => l.sku === s.id && (l.weeks.includes(w) || (l.dip && l.dip.week === w) || (l.cannib && l.cannib.sku === s.id && l.weeks.includes(w)))) || st.mods.trueLift.some(l => l.sku === s.id && l.weeks.includes(w)) || (st.bullwhip[s.id] && st.bullwhip[s.id].week === w);
      const sf = statFc(st, s, w);
      if (!event && sf > 0) k.lvl = Math.max(0.7, Math.min(1.4, (k.lvl || 1) * (0.85 + 0.15 * d / sf)));
      if (fill < 0.9 && s.retail >= 0.4) st.bullwhip[s.id] = { week: w + 1, mult: 1.12, then: true };
      else if (st.bullwhip[s.id] && st.bullwhip[s.id].then && st.bullwhip[s.id].week === w) st.bullwhip[s.id] = { week: w + 1, mult: 0.93 };
      [['F', fF, 0.92, 1 - s.retail, 'distributor'], ['R', fR, 0.90, s.retail, 'retail']].forEach(([c, f, lim, share, who]) => {
        const key = s.id + c;
        if (share >= 0.3 && f < lim) st.lowStreak[key] = (st.lowStreak[key] || 0) + 1; else st.lowStreak[key] = 0;
        if (st.lowStreak[key] >= 2 && !st.shareLost[key] && st.shareLost[s.id + 'wk'] !== w) {
          st.shareLost[key] = w; st.shareLost[s.id + 'wk'] = w; const m = 1 - 0.07 * share; k.baseMult *= m; k.baseHist.push({ from: w + 1, mult: m });
          res.shareLoss = (res.shareLoss || []).concat({ id: s.id, who });
        }
      });
    }
  });
  /* shortage cause: production made last week is what ships this week */
  const prev = st.history[st.history.length - 1];
  SKUS.forEach(s => {
    const x = res.skus[s.id];
    if (x.fill >= 0.97) return;
    if (x.demand > x.plan * 1.1) x.cause = 'forecast';
    else if (prev && prev.resinLimited) x.cause = 'resin';
    else if (prev && prev.groups[s.grp].brk > 0 && (prev.groups[s.grp].constrained[0] || prev.groups[s.grp].constrained[2])) x.cause = 'breakdown';
    else if (prev && (prev.groups[s.grp].constrained[0] || prev.groups[s.grp].constrained[2])) x.cause = 'capacity';
    else x.cause = 'stock';
  });

  /* promotion compliance chargeback */
  const pp = scn.promoPenalty;
  if (pp && pp.weeks.includes(w) && res.skus[pp.sku].fillR * onTime < pp.minFill) { fines += pp.charge; res.promoMiss = pp; }

  /* this week's production arrives at the DC */
  SKUS.forEach(s => {
    const k = st.skus[s.id];
    if (k.pipe > 0) { k.avgStd = (k.onHand * k.avgStd + k.pipe * k.pipeStd) / (k.onHand + k.pipe); k.avgVar = (k.onHand * k.avgVar + k.pipe * k.pipeVar) / (k.onHand + k.pipe); }
    k.onHand += k.pipe || 0; k.pipe = 0;
  });

  /* warehouse */
  const pallets = SKUS.reduce((a, s) => a + Math.ceil(st.skus[s.id].onHand / s.perPallet), 0);
  const cap = scn.warehouse;
  const over = Math.max(0, pallets - cap);
  const booked = st.overflowBooked;
  const spotPal = Math.max(0, over - booked);
  const prevSpot = Math.max(0, st.overflowPrev - booked);
  const storage = booked * K.overflowBooked + spotPal * K.overflowSpot + Math.max(0, spotPal - prevSpot) * K.overflowHandling * 2 + Math.max(0, Math.min(over, booked) - Math.min(st.overflowPrev, booked)) * K.overflowHandling;
  st.overflowPrev = over;
  const handling = shipped * 0.40 * cong;
  const invValueStd = SKUS.reduce((a, s) => a + st.skus[s.id].onHand * st.skus[s.id].avgStd, 0);
  const invValueVar = SKUS.reduce((a, s) => a + st.skus[s.id].onHand * st.skus[s.id].avgVar, 0);
  const holding = (invValueVar + (sourcing ? st.resin.onHand * st.resin.avgCost : 0)) * K.holdRate;
  const railStored = Math.max(0, st.resin.onHand - K.silo);
  const railFee = Math.ceil(railStored / K.railcar) * K.railcarWeek;

  /* period costs */
  const labor = res.groups.cup.labor + res.groups.foam.labor;
  const training = st._trainingDue || 0; st._trainingDue = 0;
  const maint = (st.pmNow.cup ? K.pmCost : 0) + (st.pmNow.foam ? K.pmCost : 0) + (st._maintDue || 0);
  st._maintDue = 0;
  const dcCost = st.dc.shift ? K.dcShift : 0;
  const variance = labor + K.overhead + training + maint - absorbed;
  const freight = pallShip * K.freightPallet * (carrier ? carrier.freight : 1) + (st.dc.premium ? shipped * K.premiumCase : 0);

  /* cash: customers pay in about 30 days, contract resin and railcars are paid net 30, spot resin and co-packing are paid now */
  st.ar.push(revenue - fines); const cashIn = st.ar.shift();
  st.ap.push(sourcing ? contractCost + railCost : 0); const apPaid = st.ap.shift();
  const cashOut = apPaid + spotCost + varSpend + copackCost + labor + K.overhead + training + maint + dcCost + freight + storage + handling + railFee;
  st.cash += cashIn - cashOut;

  /* reported (absorption) gross profit and scored operating profit (variable costing, after carrying cost) */
  const gp = revenue - fines - cogsStd - variance - freight - storage - handling - railFee - dcCost;
  const profit = revenue - fines - cogsVar - labor - K.overhead - training - maint - dcCost - freight - storage - handling - railFee - holding;
  const invCases = SKUS.reduce((a, s) => a + st.skus[s.id].onHand, 0);
  const fwd = SKUS.reduce((a, s) => a + planFc(st, s, w + 1) + planFc(st, s, w + 2), 0) / 14;
  Object.assign(res, {
    ordered, shipped, revenue, cogs: cogsStd + variance, cogsStd, cogsVar, variance, fines, freight, storage, handling, holding, railFee, labor, training, maint, dcCost, copackCost,
    receiptsLb, resinUsed, resinOnHand: st.resin.onHand, resinIndex: st.resin.index, resinAlloc: st.resin.alloc, resinAvg: st.resin.avgCost, spotCost, contractCost,
    fill: ordered ? filled / ordered : 1, filled, otif: ordered ? otifCases / ordered : 1, otifCases, onTime, lateFrac, cong, lostCases, lostMargin, gp, gm: revenue ? gp / revenue : 0, profit,
    cpc: shipped ? (cogsVar + labor + K.overhead + training + maint + dcCost + freight + storage + handling + railFee + holding) / shipped : 0,
    invCases, invValue: invValueStd, invDays: fwd ? invCases / fwd : 0, pallets, warehouse: cap, overflow: over, cash: st.cash, cashIn, cashOut, dockCap
  });
  return res;
}
function copackFor(st, s, w) { return st.rel && st.rel.copackOn && st.rel.copackFrom != null && w >= st.rel.copackFrom && s.id === 'C16' ? K.copackCases : 0; }
function justified(st, fam) {
  if (!st.flags.shock) return 0;
  const s = SKUS.find(x => x.fam === fam);
  const idx = Math.max(st.resin.index, 1);
  return s.lb / (1 - K.scrap) * K.resinPrice * (idx - 1) / s.price;
}
function marginPerLb(st, s) { return (s.price * (1 + st.prices[s.fam]) - st.skus[s.id].avgVar) / s.lb; }

/* ---------- Events ---------- */
function pushEvents(st) {
  const scn = scnOf(st);
  st.news = [];
  scn.events.filter(e => e.week === st.week && (e.storm == null || e.storm === st.storm)).forEach(e => {
    st.news.push({ title: e.title, body: e.body });
    const fx = e.fx || {};
    if (fx.trueLift) st.mods.trueLift.push(fx.trueLift);
    if (fx.carrier) st.mods.carrier.push(fx.carrier);
    if (fx.resin) st.mods.resin = fx.resin;
    if (fx.shock) st.flags.shock = true;
  });
}

/* ---------- Actions ---------- */
const LEVER_OF = { ss: 'inventory', prebuild: 'inventory', overflow: 'inventory', cycle: 'inventory', fc: 'forecast', collab: 'forecast', weekend: 'labor', pm: 'labor', dcshift: 'labor', premium: 'labor', rebuild: 'labor', spares: 'labor', copack: 'labor', price: 'price', allocate: 'inventory', spot: 'sourcing', railcars: 'sourcing', lock: 'sourcing', altgrade: 'sourcing', resinpri: 'sourcing' };
function leverAvailable(st, lever) { return scnOf(st).levers.includes(lever); }
const isInt = x => Number.isInteger(x);

function validate(st, a, ignoreActions) {
  if (!a || typeof a !== 'object') return 'Unknown action.';
  if (st.done) return 'The scenario is over.';
  if (!ignoreActions && st.actionsLeft <= 0) return 'No actions left this week. End the week to continue.';
  const L = LEVER_OF[a.type];
  if (!L) return 'Unknown action.';
  if (!leverAvailable(st, L)) return 'That lever is not available in this scenario.';
  if (['rebuild', 'spares', 'copack'].includes(a.type) && !st.rel) return 'That option only exists when a line has a reliability problem.';
  const w = st.week;
  if (['fc', 'collab', 'ss', 'prebuild'].includes(a.type) && !sku(a.sku)) return 'Pick an item.';
  if (['weekend', 'pm', 'cycle'].includes(a.type) && !GROUPS[a.group]) return 'Pick cup lines or the foam line.';
  switch (a.type) {
    case 'fc': if (!isInt(a.from) || !isInt(a.to) || !(a.from >= w && a.to >= a.from && a.to <= st.weeks)) return 'Pick weeks from this week to the end of the scenario.'; if (!fin(a.pct) || a.pct < -0.5 || a.pct > 2.5) return 'Adjustment must be between −50% and +250%.'; break;
    case 'collab': if (st.intel[a.sku] && st.intel[a.sku].week === w) return 'You already asked about this item this week.'; break;
    case 'ss': if (!fin(a.weeks) || a.weeks < 0 || a.weeks > 4) return 'Safety stock must be 0 to 4 weeks.'; break;
    case 'prebuild': if (!fin(a.qty) || a.qty < 0 || a.qty > 40000 || !isInt(a.until) || !(a.until > w && a.until <= st.weeks + 1)) return 'Pre-build must be 0–40,000 cases and end in a later week.'; break;
    case 'overflow': if (!isInt(a.pallets) || a.pallets < 0 || a.pallets > 1000) return 'Book 0 to 1,000 pallets.'; break;
    case 'cycle': if (![1, 2].includes(a.every)) return 'Run every item every week (1) or every other week (2).'; if (st.cycle[a.group] === a.every) return 'That is already the run cycle.'; break;
    case 'weekend': if (!MODES[a.mode]) return 'Unknown shift option.'; if (a.mode === st.labor[a.group].mode && !st.labor[a.group].pendingTemps) return 'That is already the schedule.'; break;
    case 'pm': if (st.pmNow[a.group]) return 'Maintenance is already scheduled this week.'; break;
    case 'dcshift': case 'premium': if (typeof a.on !== 'boolean') return 'Choose on or off.'; if (st.dc[a.type === 'dcshift' ? 'shift' : 'premium'] === a.on) return 'That is already set.'; break;
    case 'rebuild': if (st.rel.rebuildWeek != null) return 'The line 2 rebuild is already scheduled.'; if (w >= st.weeks) return 'Too late to rebuild in this scenario.'; break;
    case 'spares': if (st.rel.spares) return 'Spare parts are already on site.'; break;
    case 'copack': if (typeof a.on !== 'boolean') return 'Choose on or off.'; if (st.rel.copackOn === a.on) return 'That is already set.'; if (!a.on && st.rel.copackMin && w < st.rel.copackMin) return 'The co-pack contract runs at least 3 weeks of deliveries, until week ' + st.rel.copackMin + '.'; break;
    case 'price': {
      if (!FAMS[a.fam]) return 'Pick a product family.';
      if (!fin(a.pct) || a.pct < -0.05 || a.pct > 0.10) return 'Price change must be between −5% and +10%.';
      const lock = scnOf(st).priceLock; const eff = w + noticeWeeks(st);
      if (lock && lock.fam === a.fam && eff <= lock.until) return lock.why;
      if (eff > st.weeks) return 'With ' + noticeWeeks(st) + ' weeks notice it would start after the scenario ends.';
      break;
    }
    case 'allocate': if (!['prorata', 'retail', 'fs'].includes(a.to)) return 'Unknown allocation rule.'; if (st.allocPri === a.to) return 'That is already the rule.'; break;
    case 'resinpri': if (!['prorata', 'margin', 'party'].includes(a.to)) return 'Unknown resin priority.'; if (st.resin.pri === a.to) return 'That is already the rule.'; break;
    case 'spot': if (!fin(a.lb) || a.lb <= 0 || a.lb > K.spotMax) return 'Spot buys are limited to 120,000 lb a week.'; if (st.resin.spot.some(o => o.arrive === w + 1)) return 'You already placed a spot order this week.'; break;
    case 'railcars': if (!isInt(a.n) || a.n < 1 || a.n > 4) return 'Order 1 to 4 railcars.'; break;
    case 'lock': if (st.resin.lock) return 'You already locked a contract price.'; break;
    case 'altgrade': if (st.resin.altFrom != null) return 'The alternate grade is already being qualified.'; break;
  }
  return null;
}
function noticeWeeks(st) { return st.flags.shock ? 2 : K.noticeWeeks; }

function apply(st, a, record, ignoreActions) {
  const err = validate(st, a, ignoreActions);
  if (err) return err;
  if (record !== false) st.undo.push(JSON.stringify(Object.assign({}, st, { undo: [] })));
  const w = st.week;
  switch (a.type) {
    case 'fc': for (let x = a.from; x <= a.to; x++) st.skus[a.sku].fcAdj[x] = a.pct; break;
    case 'collab': st.intel[a.sku] = { week: w, note: customerRead(st, a.sku) }; if (record !== false) st.undo = []; break;
    case 'ss': st.skus[a.sku].ss = Math.round(a.weeks * 10) / 10; break;
    case 'prebuild': st.skus[a.sku].prebuild = a.qty > 0 ? { qty: a.qty, until: a.until } : null; break;
    case 'overflow': st.overflowNext = { pallets: a.pallets, week: w + 1 }; break;
    case 'cycle': st.cycle[a.group] = a.every; break;
    case 'weekend': {
      const L = st.labor[a.group];
      if (a.mode === 'temps' && L.mode !== 'temps') { L.pendingTemps = w + 1; }
      else { L.mode = a.mode; L.pendingTemps = null; }
      break;
    }
    case 'pm': st.pmNow[a.group] = true; st.pmUntil[a.group] = w + 3; break;
    case 'dcshift': st.dc.shift = a.on; break;
    case 'premium': st.dc.premium = a.on; break;
    case 'rebuild': st.rel.rebuildWeek = w + 1; st.rel.fixedFrom = w + 2; st._maintDueAt = w + 1; break;
    case 'spares': st.rel.spares = true; st._maintDue = (st._maintDue || 0) + K.sparesCost; break;
    case 'copack': st.rel.copackOn = a.on; if (a.on) { st.rel.copackFrom = w + 2; st.rel.copackMin = w + 5; } else { st.rel.copackFrom = null; st.rel.copackMin = null; } break;
    case 'price': st.priceQueue.push({ fam: a.fam, pct: a.pct, eff: w + noticeWeeks(st) }); break;
    case 'allocate': st.allocPri = a.to; break;
    case 'resinpri': st.resin.pri = a.to; break;
    case 'spot': st.resin.spot.push({ lb: a.lb, price: K.resinPrice * resinIndexAt(st, w + 1) * K.spotPremium, arrive: w + 1 }); break;
    case 'railcars': st.resin.rail.push({ lb: a.n * K.railcar, price: K.resinPrice * resinIndexAt(st, w) * 1.02, arrive: w + 1 }); break;
    case 'lock': st.resin.lock = { price: K.resinPrice * resinIndexAt(st, w) * 1.02, from: w, until: Math.min(st.weeks, w + 5) }; break;
    case 'altgrade': st.resin.altFrom = w + 2; break;
  }
  if (st.actionsLeft > 0) st.actionsLeft--;
  st.log.push({ week: w, a, text: describe(st, a) });
  return null;
}
function resinIndexAt(st, w) { const rx = st.mods.resin; if (rx && rx.index[w]) return rx.index[w]; return st.resin.index || 1; }

/* what the customer tells you: a range, never the exact truth */
function customerRead(st, id) {
  const scn = scnOf(st), s = sku(id), w = st.week;
  const R = st.rand.intelR[SKUS.indexOf(s)];
  const notes = [];
  scn.lifts.forEach((l, i) => {
    if (l.sku !== id || l.weeks[l.weeks.length - 1] < w) return;
    const P = st.rand.promo[i];
    const mid = (l.truth * (1 + P.e) - 1) * 100 + (R - 0.5) * 16;
    notes.push('Store orders and POS point to about +' + r0(mid - 15) + '% to +' + r0(mid + 15) + '% in week' + (l.weeks.length > 1 ? 's ' + l.weeks.join(' & ') : ' ' + l.weeks[0]) + (l.sales ? ', not the +' + r0((l.sales - 1) * 100) + '% Sales quoted' : '') + '.' + (l.dip ? ' Expect a dip the week after as shoppers stocked up early.' : ''));
  });
  (scn.shifts || []).forEach(x => { if (x.sku === id && x.from <= w + 3) notes.push(x.intel); });
  st.mods.trueLift.forEach(l => { if (l.sku === id && l.weeks[l.weeks.length - 1] >= w) notes.push('They confirm about +' + r0((l.mult - 1) * 100 - 8) + '% to +' + r0((l.mult - 1) * 100 + 8) + '% in weeks ' + l.weeks.join(', ') + '.'); });
  scn.events.forEach(e => { if (e.fx && e.fx.trueLift && e.fx.trueLift.sku === id && e.week > w && e.week <= w + 2) notes.push('They hint that orders will pick up soon; no numbers yet.'); });
  return notes.length ? notes.join(' ') : 'The customer sees nothing unusual coming for this item over the next few weeks.';
}

function undo(st) {
  if (!st.undo.length) return null;
  const prev = JSON.parse(st.undo.pop());
  prev.undo = st.undo;
  return prev;
}

const pctS = p => (p >= 0 ? '+' : '') + r0(p * 100) + '%';
function describe(st, a) {
  const n = a.sku ? sku(a.sku).short : '';
  switch (a.type) {
    case 'fc': return n + ' forecast ' + pctS(a.pct) + ' for week' + (a.from === a.to ? ' ' + a.from : 's ' + a.from + '–' + a.to);
    case 'collab': return 'Asked the customer for a demand read on ' + n;
    case 'ss': return n + ' safety stock set to ' + a.weeks + ' wk';
    case 'prebuild': return a.qty ? 'Pre-build ' + a.qty.toLocaleString('en-US') + ' cases of ' + n + ' before week ' + a.until : 'Cancelled ' + n + ' pre-build';
    case 'overflow': return 'Booked ' + a.pallets + ' overflow pallet slots from next week';
    case 'cycle': return GROUPS[a.group].name + ': run each item every ' + (a.every === 1 ? 'week' : 'other week');
    case 'weekend': return GROUPS[a.group].name + ': ' + MODES[a.mode].toLowerCase() + (a.mode === 'temps' ? ' from next week' : '');
    case 'pm': return 'Preventive maintenance on the ' + GROUPS[a.group].name.toLowerCase();
    case 'dcshift': return a.on ? 'Added a DC weekend shipping shift' : 'Dropped the DC weekend shift';
    case 'premium': return a.on ? 'Bought premium carrier coverage' : 'Dropped premium carrier coverage';
    case 'rebuild': return 'Scheduled the line 2 rebuild for next week';
    case 'spares': return 'Stocked critical spare parts for line 2';
    case 'copack': return a.on ? 'Signed a co-packer for 16 oz cups' : 'Stopped co-packing';
    case 'price': return FAMS[a.fam] + ' price ' + pctS(a.pct) + ' from week ' + (st.week + noticeWeeks(st));
    case 'allocate': return 'When short, ship ' + ({ prorata: 'every customer pro-rata', retail: 'retail first', fs: 'foodservice first' })[a.to];
    case 'resinpri': return 'Scarce resin goes ' + ({ prorata: 'pro-rata', margin: 'to the best margin per pound first', party: 'to party cups first' })[a.to];
    case 'spot': return 'Spot resin buy, ' + a.lb.toLocaleString('en-US') + ' lb';
    case 'railcars': return 'Bought ' + a.n + ' extra railcar' + (a.n > 1 ? 's' : '') + ' of resin';
    case 'lock': return 'Locked resin contract price for 6 weeks';
    case 'altgrade': return 'Started qualifying an alternate resin grade';
  }
  return a.type;
}

/* ---------- Advance a week ---------- */
function startOfWeek(st) {
  ['cup', 'foam'].forEach(g => {
    const L = st.labor[g];
    if (L.pendingTemps === st.week) { L.mode = 'temps'; L.tempsFrom = st.week; L.pendingTemps = null; st._trainingDue = (st._trainingDue || 0) + GROUPS[g].crew * GROUPS[g].lines * K.tempTrain; }
    L.streak = (L.mode === 'sat' || L.mode === 'satsun') ? L.streak + 1 : 0;
  });
  if (st._maintDueAt === st.week) { st._maintDue = (st._maintDue || 0) + K.rebuildCost; st._maintDueAt = null; }
}
function endOfWeek(st, res) {
  st.resin.ordered = Math.max(0, res.resinUsed + 0.8 * weeklyResinUse() - st.resin.onHand);
  st.pmNow = { cup: false, foam: false };
}
function endWeek(st) {
  if (st.done) return null;
  startOfWeek(st);
  const res = simulateWeek(st);
  endOfWeek(st, res);
  res.coach = coach(st, res);
  res.actions = st.log.filter(l => l.week === st.week).map(l => l.text);
  st.history.push(res);
  st.week++;
  st.actionsLeft = K.actions;
  st.undo = [];
  if (st.week > st.weeks) { st.done = true; st.news = []; st.endCheck = endCheck(st); }
  else pushEvents(st);
  return res;
}
/* terminal check: stock left must cover most of next week's plan, or the shortfall counts against fill */
function endCheck(st) {
  let short = 0, need = 0;
  SKUS.forEach(s => { const n = 0.9 * planFc(st, s, st.week); need += n; short += Math.max(0, n - st.skus[s.id].onHand); });
  /* a line still failing at the end keeps failing: charge half the margin of the next 4 weeks' expected lost output */
  let relCost = 0, relHours = 0;
  const rel = scnOf(st).reliability;
  if (rel && !(st.rel.fixedFrom && st.week >= st.rel.fixedFrom)) {
    for (let w = st.week; w < st.week + 4; w++) relHours += breakdownOdds(st, rel.group, w) * (rel.min + rel.max) / 2 * (1 + 0.04 * (w - 1)) * (st.rel.spares ? 0.7 : 1);
    const gs = SKUS.filter(s => s.grp === rel.group), vol = gs.reduce((a, s) => a + s.base, 0);
    const margin = gs.reduce((a, s) => a + s.base * (s.price - st.skus[s.id].avgVar), 0) / vol;
    relCost = r0(relHours * GROUPS[rel.group].oee * avgRate(rel.group) * margin * 0.5);
  }
  return { short, need, relCost, relHours: r0(relHours) };
}

/* ---------- Projection ---------- */
function runOut(s, opts) {
  while (!s.done) {
    startOfWeek(s);
    const r = simulateWeek(s, opts);
    endOfWeek(s, r);
    s.history.push(r); s.week++;
    if (s.week > s.weeks) { s.done = true; s.endCheck = endCheck(s); }
  }
  return totals(s.history, s.endCheck);
}
function project(st, action, demandFrom, opts) {
  const s = clone(st);
  s.undo = [];
  if (demandFrom) s._demand = clone(demandFrom);
  if (action) { const e = apply(s, action, false, true); if (e) return { error: e }; }
  return runOut(s, opts || { expected: true });
}
function samples(st, n) {
  const R = rng(st.seed * 31 + st.week * 101 + 7), out = [];
  for (let i = 0; i < n; i++) { const m = {}; SKUS.forEach(s => { m[s.id] = arNoise(R, s.cv, st.weeks + 5); }); out.push(m); }
  return out;
}
function compare(st, action, bands) {
  const withA = clone(st); withA.undo = [];
  const e = apply(withA, action, false, true);
  if (e) return { error: e };
  const isFc = action.type === 'fc';
  const out = { base: project(st, null, isFc ? withA : null), with: project(withA) };
  if (bands) {
    const S = samples(st, bands), P = (arr, q) => arr.slice().sort((a, b) => a - b)[Math.max(0, Math.min(arr.length - 1, Math.round(q * (arr.length - 1))))];
    const A = S.map(sm => project(st, null, isFc ? withA : null, { sample: sm })), B = S.map(sm => project(withA, null, null, { sample: sm }));
    out.band = {};
    ['fill', 'profit'].forEach(m => { out.band[m] = { base: [P(A.map(x => x[m]), 0.1), P(A.map(x => x[m]), 0.9)], with: [P(B.map(x => x[m]), 0.1), P(B.map(x => x[m]), 0.9)] }; });
  }
  if (action.type === 'prebuild' && action.qty > 0) {
    const s2 = clone(withA); s2.undo = [];
    let short = 0;
    while (!s2.done && s2.week < action.until) { startOfWeek(s2); const r = simulateWeek(s2, { expected: true }); endOfWeek(s2, r); s2.history.push(r); s2.week++; if (r.preShort && r.preShort[action.sku]) short = r.preShort[action.sku]; }
    out.note = short > 0 ? 'Expected case: about ' + short.toLocaleString('en-US') + ' of the ' + action.qty.toLocaleString('en-US') + ' cases will not be built by week ' + action.until + ' with the line hours you have; what does get built comes out of other items\' safety stock top-ups. Add weekend shifts or start earlier.' : 'Expected case: the full pre-build fits in your line hours.';
  }
  return out;
}

/* ---------- Totals and score ---------- */
function totals(H, end) {
  if (!H.length) return null;
  const sum = k => H.reduce((a, h) => a + (h[k] || 0), 0);
  const rev = sum('revenue'), shipped = sum('shipped');
  const endShort = end ? end.short : 0;
  const ordered = sum('ordered') + endShort;
  const costs = sum('cogsVar') + sum('labor') + H.length * K.overhead + sum('training') + sum('maint') + sum('dcCost') + sum('freight') + sum('storage') + sum('handling') + sum('railFee') + sum('holding');
  return {
    weeks: H.length, fill: ordered ? sum('filled') / ordered : 1, otif: ordered ? sum('otifCases') / ordered : 1,
    invDays: H.reduce((a, h) => a + h.invDays, 0) / H.length, gm: rev ? sum('gp') / rev : 0, gp: sum('gp'), profit: sum('profit') - (end && end.relCost || 0), relCost: end && end.relCost || 0, cpc: shipped ? costs / shipped : 0,
    cash: H[H.length - 1].cash, revenue: rev, fines: sum('fines'), lostCases: sum('lostCases'), lostMargin: sum('lostMargin'),
    storage: sum('storage') + sum('handling'), labor: sum('labor'), freight: sum('freight'), shipped, ordered, endShort
  };
}

function score(st) {
  const t = totals(st.history, st.endCheck);
  const T = targetsOf(st);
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
  const span = Math.max(150000, Math.abs(T.profit) * 0.6);
  const parts = {
    fill: P(20, t.fill * 100, T.fill, T.fill - 10, Math.min(100, T.fill + 1.4), t.fill * 100 >= T.fill),
    otif: P(15, t.otif * 100, T.otif, T.otif - 12, Math.min(100, T.otif + 2.5), t.otif * 100 >= T.otif),
    profit: P(25, t.profit, T.profit, T.profit - span, T.profit + span * 0.4, t.profit >= T.profit),
    cpc: P(15, t.cpc, T.cpc, T.cpc * 1.12, T.cpc * 0.96, t.cpc <= T.cpc),
    invDays: P(15, t.invDays, T.invDays, T.invDays + 10, T.invDays - 4, t.invDays <= T.invDays),
    cash: P(10, t.cash, T.cash, T.cash - 800000, T.cash + 250000, t.cash >= T.cash)
  };
  const gap = T.fill - t.fill * 100;
  if (gap > 2) { const f = Math.max(0, 1 - (gap - 2) / 4); ['invDays', 'cash'].forEach(k => { parts[k].s = Math.min(parts[k].s, 70 * f); parts[k].hit = false; parts[k].gated = true; }); }
  let total = 0; Object.values(parts).forEach(p => { total += p.w * p.s; });
  const stars = (parts.fill.hit && parts.otif.hit ? 1 : 0) + (parts.profit.hit && parts.cpc.hit ? 1 : 0) + (parts.invDays.hit && parts.cash.hit ? 1 : 0);
  return { total: r0(total), stars, parts, t, T };
}

/* ---------- Coach ---------- */
const money = x => { const a = Math.abs(x), s = x < 0 ? '−' : ''; return s + '$' + (a >= 1e6 ? (a / 1e6).toFixed(3) + 'M' : a >= 1e4 ? r0(a / 1000) + 'k' : r0(a).toLocaleString('en-US')); };
function coach(st, res) {
  const tips = [];
  const scn = scnOf(st), T = targetsOf(st);
  const sourcing = scn.levers.includes('sourcing'), laborL = scn.levers.includes('labor');
  SKUS.forEach(s => {
    const x = res.skus[s.id];
    if (x.fill < 0.97 && x.short > 50) {
      const why = { resin: 'resin ran short last week, so not enough was made', breakdown: 'a breakdown last week cut what the ' + (s.grp === 'cup' ? 'cup lines' : 'foam line') + ' could make, and what you make one week ships the next', capacity: 'the ' + (s.grp === 'cup' ? 'cup lines' : 'foam line') + ' ran out of hours last week, and what you make one week ships the next', forecast: 'demand came in at ' + r0(x.demand).toLocaleString('en-US') + ' cases against a plan of ' + r0(x.plan).toLocaleString('en-US'), stock: 'safety stock was too thin to absorb a normal swing' }[x.cause] || 'stock ran short';
      tips.push({ w: x.short * (x.price - st.skus[s.id].avgVar) + x.fine, text: s.short + ' shipped ' + r0(x.fill * 100) + '%: ' + why + '. ' + r0(x.short).toLocaleString('en-US') + ' cases short' + (x.lost > 1 ? ', about ' + money(x.lost * (x.price - st.skus[s.id].avgVar)) + ' of margin lost' : '') + '.' });
    }
  });
  if (res.promoMiss) tips.push({ w: 2e7, text: 'You shipped under ' + r0(res.promoMiss.minFill * 100) + '% of feature orders, so the retailer charged back ' + money(res.promoMiss.charge) + ' of ad funding this week.' });
  if (res.shareLoss) res.shareLoss.forEach(x => tips.push({ w: 1e7, text: (x.who === 'retail' ? 'The retail buyer cut shelf facings on ' : 'Your distributor moved part of its ') + sku(x.id).short + (x.who === 'retail' ? '' : ' business to a competitor') + ' after two weeks of short shipments. That demand is gone for good.' }));
  if (res.priceBacklash) res.priceBacklash.forEach(x => tips.push({ w: 1.5e7, text: x.stale ? 'Resin has eased but your ' + FAMS[x.fam].toLowerCase() + ' price has not: it sits about ' + r0(x.excess * 100) + ' points above what resin justifies, and buyers are moving volume to competitors. Bring the surcharge down.' : 'Buyers pushed back on the ' + FAMS[x.fam].toLowerCase() + ' increase: about ' + r0(x.excess * 100) + ' points of it had no cost behind it, so some retailers gave shelf space to competitors. Demand is permanently lower.' }));
  if (res.preShort) Object.entries(res.preShort).forEach(([id, q]) => tips.push({ w: 25000 + q, text: 'Your ' + sku(id).short + ' pre-build fell ' + q.toLocaleString('en-US') + ' cases behind this week: the lines were full. Add weekend hours or the build will not be there when you need it.' }));
  ['cup', 'foam'].forEach(g => {
    const G = res.groups[g];
    const rel = scn.reliability && scn.reliability.group === g;
    if (['sat', 'satsun', 'temps'].includes(G.mode) && G.util < 0.85) tips.push({ w: 40000 * (1 - G.util), text: GROUPS[g].name + ' used only ' + r0(G.util * 100) + '% of available hours: you paid for weekend shifts you did not need this week.' });
    else if (G.util < 0.6 && G.mode !== 'short' && laborL) tips.push({ w: 30000 * (1 - G.util), text: GROUPS[g].name + ' ran at ' + r0(G.util * 100) + '% while the full crew was paid. A 4-day week would cut labor; idle hours show up as manufacturing variance.' });
    else if (G.util < 0.6) tips.push({ w: 20000 * (1 - G.util), text: GROUPS[g].name + ' ran at ' + r0(G.util * 100) + '%. Unabsorbed labor and overhead hit profit as manufacturing variance.' });
    if (G.fatigue > 0) tips.push({ w: 30000, text: 'Crews on the ' + GROUPS[g].name.toLowerCase() + ' have worked ' + st.labor[g].streak + ' weeks of overtime in a row. Efficiency is down ' + r0(G.fatigue * 100) + ' points, scrap is rising, and breakdown odds are up.' });
    if (G.rebuild) tips.push({ w: 60000, text: 'Line 2 was down ' + G.rebuild + ' hours for its rebuild. Stops should fall back to normal from next week.' });
    if (G.brk > 0) tips.push({ w: G.brk * (rel ? 3000 : 1500), text: (rel ? 'Line 2 stopped again: ' : 'A breakdown on the ' + GROUPS[g].name.toLowerCase() + ' cost ') + G.brk + ' hours' + (rel ? ' lost' : '') + '.' + (rel && !(st.rel.fixedFrom && st.week >= st.rel.fixedFrom) ? ' Next week\'s odds of a stop: ' + r0(breakdownOdds(st, g, st.week + 1) * 100) + '%.' : laborL ? ' Preventive maintenance lowers the odds for four weeks.' : '') });
  });
  if (res.copackCost > 0 && res.week === (st.rel && st.rel.copackFrom)) tips.push({ w: 20000, text: 'Co-packed 16 oz cups started arriving: ' + K.copackCases.toLocaleString('en-US') + ' cases a week at about $' + K.copackPremium.toFixed(2) + ' a case more than making them.' });
  if (res.storage > 2000) tips.push({ w: res.storage, text: 'The DC is over its ' + res.warehouse + ' pallet slots by ' + r0(res.overflow) + '. Outside storage and shuttles cost ' + money(res.storage) + ' this week' + (st.overflowBooked ? '' : '; pre-booked space is cheaper than spot overflow') + '.' });
  if (res.cong > 0.2) tips.push({ w: res.handling + 5000, text: 'The DC is past 85% of its slots: double handling cost ' + money(res.handling) + ' and slowed shipping.' });
  if (res.lateFrac > 0.01) tips.push({ w: 40000 * res.lateFrac, text: 'You tried to ship more than the docks can load (' + r0(res.dockCap).toLocaleString('en-US') + ' cases a week), so ' + r0(res.lateFrac * 100) + '% went out late.' });
  if (res.invDays > T.invDays + 6) tips.push({ w: (res.invDays - T.invDays) * 2500, text: 'You are holding ' + res.invDays.toFixed(1) + ' days of inventory against a ' + T.invDays + '-day target. It ties up cash and costs about 25% a year to carry.' });
  if (res.resinLimited) tips.push({ w: 2e6, text: 'Resin ran out mid-week and output was cut' + (st.resin.pri !== 'prorata' ? ' by your priority rule' : ' across every item') + '.' + (sourcing ? ' Spot buys and railcars arrive next week.' : '') });
  if (res.fines > 800 && !res.promoMiss) tips.push({ w: res.fines, text: 'Retailer OTIF fines were ' + money(res.fines) + ' (3% of cost on late or short cases). The bigger cost is the lost sales behind them.' });
  if (!tips.length) tips.push({ w: 0, text: res.fill >= 0.98 ? 'Clean week: ' + (res.fill * 100).toFixed(1) + '% fill with ' + res.invDays.toFixed(1) + ' days of inventory. Check forecast accuracy on the Items tab before you relax.' : 'Steady week. Check your forward cover on the items with the biggest swings.' });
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
      let cap;
      if (past) cap = past.groups[g].capCases;
      else { const L = st.labor[g]; const save = [L.mode, L.tempsFrom]; if (L.pendingTemps && w >= L.pendingTemps) { L.mode = 'temps'; L.tempsFrom = L.pendingTemps; } cap = groupCapacity(st, g, w, true).H * avgRate(g); L.mode = save[0]; L.tempsFrom = save[1]; }
      rows.push({ w, plan, cap, shipped: past ? gs.reduce((a, s) => a + past.skus[s.id].shipped, 0) : null, demand: past ? gs.reduce((a, s) => a + past.skus[s.id].demand, 0) : null });
    }
    out[g] = rows;
  });
  return out;
}

function accuracy(st, id) {
  const H = st.history; if (!H.length) return null;
  let ad = 0, d = 0, b = 0, sq = 0, ads = 0, bs = 0;
  H.forEach(h => { const x = h.skus[id], sf = x.stat != null ? x.stat : x.plan; ad += Math.abs(x.demand - x.plan); ads += Math.abs(x.demand - sf); d += x.demand; b += x.plan - x.demand; bs += sf - x.demand; sq += ((x.demand - x.plan) / Math.max(1, x.plan)) ** 2; });
  const sigma = Math.sqrt(sq / H.length);
  /* demand risk over the 2 weeks between deciding and shipping (errors run in streaks), plus supply risk from an unreliable line */
  const s = sku(id), sup = supplySigma(st, s);
  const ss = H.length >= 3 ? Math.round(Math.min(3, Math.max(0.2, 1.65 * Math.sqrt(2.9 * sigma * sigma + sup * sup))) * 10) / 10 : null;
  return { wmape: d ? ad / d : 0, bias: d ? b / d : 0, statWmape: d ? ads / d : 0, statBias: d ? bs / d : 0, weeks: H.length, suggestSS: ss, supply: sup > 0.01 };
}
/* weekly output swing from breakdowns on an item's lines, as a share of that group's planned volume */
function supplySigma(st, s) {
  const scn = scnOf(st), rel = scn.reliability;
  if (!rel || rel.group !== s.grp || (st.rel.fixedFrom && st.week >= st.rel.fixedFrom)) return 0;
  const w = st.week, p = breakdownOdds(st, s.grp, w), hrs = (rel.min + rel.max) / 2 * (1 + 0.04 * (w - 1)) * (st.rel.spares ? 0.7 : 1);
  const vol = SKUS.filter(x => x.grp === s.grp).reduce((a, x) => a + planFc(st, x, w), 0);
  return vol ? Math.sqrt(p * (1 - p)) * hrs * GROUPS[s.grp].oee * avgRate(s.grp) / vol : 0;
}

function skuView(st) {
  return SKUS.map(s => {
    const k = st.skus[s.id], w = st.week;
    const fc = planFc(st, s, w);
    const last = st.history.length ? st.history[st.history.length - 1].skus[s.id] : null;
    const price = s.price * (1 + effPrice(st, s.fam, w));
    return { id: s.id, name: s.name, short: s.short, grp: s.grp, onHand: k.onHand, cover: fc ? k.onHand / fc : 0, ss: k.ss, fc, stat: statFc(st, s, w), adj: k.fcAdj, prebuild: k.prebuild, backlog: k.backlog, lastFill: last ? last.fill : null, intel: st.intel[s.id] || null, price, margin: price - k.avgVar, marginLb: (price - k.avgVar) / s.lb, acc: accuracy(st, s.id) };
  });
}

function alerts(st) {
  const a = [];
  skuView(st).forEach(v => { if (v.cover < 0.6) a.push(v.short + ': only ' + v.cover.toFixed(1) + ' weeks of cover'); if (v.acc && v.acc.weeks >= 3 && Math.abs(v.acc.bias) > 0.08) a.push(v.short + ': forecast ' + (v.acc.bias > 0 ? 'over' : 'under') + ' by ' + r0(Math.abs(v.acc.bias) * 100) + '% so far'); });
  const last = st.history[st.history.length - 1];
  if (last && last.pallets > last.warehouse * 0.85) a.push('DC at ' + r0(last.pallets / last.warehouse * 100) + '% of pallet slots');
  if (leverAvailable(st, 'sourcing')) { const wk = st.resin.onHand / weeklyResinUse(); if (wk < 0.8) a.push('Resin: ' + wk.toFixed(1) + ' weeks on hand'); }
  ['cup', 'foam'].forEach(g => { if (st.labor[g].streak >= 2) a.push(GROUPS[g].name + ': ' + st.labor[g].streak + ' straight weeks of overtime'); });
  if (st.rel && !(st.rel.fixedFrom && st.week >= st.rel.fixedFrom)) a.push('Line 2: ' + r0(breakdownOdds(st, 'cup', st.week) * 100) + '% chance of a stop this week');
  return a;
}

const FR = { SKUS, GROUPS, K, FAMS, MODES, SCENARIOS, newGame, apply, validate, undo, endWeek, project, compare, totals, score, outlook, skuView, alerts, accuracy, planFc, statFc, money, describe, weeklyResinUse, scnOf, targetsOf, noticeWeeks, clone, sku, marginPerLb, justified, breakdownOdds };
if (typeof module !== 'undefined' && module.exports) module.exports = FR; else root.FR = FR;
})(typeof window !== 'undefined' ? window : globalThis);
