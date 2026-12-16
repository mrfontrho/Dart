#!/usr/bin/env node
/* Command-line harness for Fill Rate. State is kept in a JSON file.
   Usage: node cli.js <command> [arg] [--file state.json]
   Commands: scenarios | new <s1|s2|s3|s4> [seed] | status | levers | act '<json>' | preview ['<json>'] | undo | end | score | history */
const fs = require('fs');
const FR = require('./engine.js');
const args = process.argv.slice(2);
const fi = args.indexOf('--file');
const file = fi >= 0 ? args.splice(fi, 2)[1] : 'state.json';
const [cmd, arg, arg2] = args;
const load = () => JSON.parse(fs.readFileSync(file, 'utf8'));
const save = st => fs.writeFileSync(file, JSON.stringify(st));
const pct = x => (x * 100).toFixed(1) + '%';
const n = x => Math.round(x).toLocaleString('en-US');
const M = FR.money;

function kpiLine(t, T) {
  return `Fill ${pct(t.fill)} (target ${T.fill}%) | OTIF ${pct(t.otif)} (${T.otif}%) | Inv days ${t.invDays.toFixed(1)} (≤${T.invDays}) | Op profit ${M(t.profit)} (≥${M(T.profit)} for scenario) | Std gross profit ${M(t.gp)} | Cost/case $${t.cpc.toFixed(2)} (≤$${T.cpc}) | Cash ${M(t.cash)} (≥${M(T.cash)})`;
}
function status(st) {
  const scn = FR.scnOf(st);
  const out = [];
  out.push(`== ${scn.name} | week ${Math.min(st.week, st.weeks)} of ${st.weeks}${st.done ? ' (finished)' : ''} | actions left: ${st.actionsLeft} | levers: ${scn.levers.join(', ')}`);
  if (st.week === 1 && !st.history.length) { out.push('BRIEF: ' + scn.story); out.push('HINT: ' + scn.hint); }
  st.news.forEach(x => out.push(`NEWS: ${x.title} — ${x.body}`));
  const last = st.history[st.history.length - 1];
  if (last) out.push('LAST WEEK: ' + kpiLine(last, FR.targetsOf(st)));
  const tot = FR.totals(st.history); if (tot) out.push('SCENARIO TO DATE: ' + kpiLine(tot, FR.targetsOf(st)));
  out.push('ITEMS (cases): id | on hand | cover wks | safety stock wks | plan fc this wk (stat fc) | backlog | last fill | forecast adj by week | prebuild | price/case | forecast accuracy');
  FR.skuView(st).forEach(v => {
    const adj = Object.entries(v.adj).filter(([, a]) => a).map(([w, a]) => `w${w}:${a >= 0 ? '+' : ''}${Math.round(a * 100)}%`).join(' ');
    out.push(`  ${v.id} ${v.short} | ${n(v.onHand)} | ${v.cover.toFixed(2)} | ${v.ss} | ${n(v.fc)} (${n(v.stat)}) | ${n(v.backlog)} | ${v.lastFill == null ? '-' : pct(v.lastFill)} | ${adj || '-'} | ${v.prebuild ? n(v.prebuild.qty) + ' until w' + v.prebuild.until : '-'} | $${v.price.toFixed(2)} | ${v.acc ? 'WMAPE ' + pct(v.acc.wmape) + ' (stat ' + pct(v.acc.statWmape) + ') bias ' + pct(v.acc.bias) + (v.acc.suggestSS != null ? ' suggest ss ' + v.acc.suggestSS : '') : '-'}${v.intel ? ' | INTEL: ' + v.intel.note : ''}`);
  });
  const ol = FR.outlook(st);
  ['cup', 'foam'].forEach(g => out.push(`OUTLOOK ${FR.GROUPS[g].name} (plan fc / capacity, cases/wk): ` + ol[g].map(r => `w${r.w} ${n(r.plan)}/${n(r.cap)}${r.shipped != null ? ' shipped ' + n(r.shipped) : ''}`).join(' | ')));
  out.push(`LABOR: cup=${st.labor.cup.mode}${st.labor.cup.pendingTemps ? ' (temps start w' + st.labor.cup.pendingTemps + ')' : ''} OT streak ${st.labor.cup.streak} | foam=${st.labor.foam.mode}${st.labor.foam.pendingTemps ? ' (temps start w' + st.labor.foam.pendingTemps + ')' : ''} OT streak ${st.labor.foam.streak} | run cycle cup ${st.cycle.cup}wk foam ${st.cycle.foam}wk | DC shift ${st.dc.shift ? 'on' : 'off'} premium carrier ${st.dc.premium ? 'on' : 'off'} | short-ship rule ${st.allocPri}`);
  out.push(`BREAKDOWN ODDS this week: cup ${Math.round(FR.breakdownOdds(st, 'cup', st.week) * 100)}% foam ${Math.round(FR.breakdownOdds(st, 'foam', st.week) * 100)}%` + (st.rel ? ` | LINE 2: rebuild ${st.rel.rebuildWeek != null ? 'w' + st.rel.rebuildWeek : 'not scheduled'}, spares ${st.rel.spares ? 'yes' : 'no'}, co-pack ${st.rel.copackOn ? 'on from w' + st.rel.copackFrom : 'off'}` : ''));
  if (last) out.push(`DC: ${n(last.pallets)} of ${last.warehouse} pallet slots, overflow booked ${st.overflowBooked}`);
  if (scn.levers.includes('sourcing')) out.push(`RESIN: on hand ${n(st.resin.onHand)} lb (${(st.resin.onHand / FR.weeklyResinUse()).toFixed(2)} wks), index ${st.resin.index.toFixed(2)}, avg cost $${st.resin.avgCost.toFixed(3)}/lb, alloc ${Math.round(st.resin.alloc * 100)}%, priority ${st.resin.pri}${st.resin.lock ? ', price locked $' + st.resin.lock.price.toFixed(3) + ' to w' + st.resin.lock.until : ''}${st.resin.altFrom ? ', alt grade from w' + st.resin.altFrom : ''}`);
  const al = FR.alerts(st); if (al.length) out.push('ALERTS: ' + al.join(' | '));
  if (last) out.push('COACH: ' + last.coach.join(' / '));
  return out.join('\n');
}
const LEVERS = `Actions (each uses 1 of 3 weekly actions). JSON forms:
 forecast:  {"type":"fc","sku":"C16","from":5,"to":6,"pct":1.5}   (override plan forecast by pct, -0.5..2.5)
            {"type":"collab","sku":"C16"}                          (ask customer for a demand read)
 inventory: {"type":"ss","sku":"C18","weeks":1.5}                  (safety stock in weeks of forward cover, 0..4)
            {"type":"prebuild","sku":"C16","qty":10000,"until":5}  (build extra cases above target before week 'until'; qty 0 cancels)
            {"type":"overflow","pallets":300}                       (pre-book outside storage from next week: $7/pallet/wk vs $12 spot + handling)
            {"type":"cycle","group":"cup","every":2}               (run each item every 1 or 2 weeks: fewer changeovers, more cycle stock)
            {"type":"allocate","to":"retail"}                      (who ships first when short: prorata|retail|fs)
 labor:     {"type":"weekend","group":"cup","mode":"sat"}          (mode none|short|sat|satsun|temps; temps start next week)
            {"type":"pm","group":"cup"}                            ($4k, 8h/line now, lower breakdown odds 4 weeks)
            {"type":"dcshift","on":true} {"type":"premium","on":true}  (DC weekend shift +25% dock capacity; premium carriers)
            {"type":"rebuild"} {"type":"spares"} {"type":"copack","on":true}  (line 2 scenario only; a line still failing at the end is charged against profit)
 price:     {"type":"price","fam":"party","pct":0.05}              (fam party|clear|foam, -0.05..0.10, 3 weeks notice; 2 during a resin shock)
 sourcing:  {"type":"spot","lb":100000} {"type":"railcars","n":2} {"type":"lock"} {"type":"altgrade"} {"type":"resinpri","to":"margin"} (prorata|margin|party)
SKUs: ${FR.SKUS.map(s => s.id + '=' + s.name).join(', ')}`;

let st;
switch (cmd) {
  case 'scenarios': FR.SCENARIOS.forEach(s => console.log(`${s.id}: ${s.name} (${s.weeks} weeks, levers: ${s.levers.join(', ')})`)); break;
  case 'new': st = FR.newGame(arg || 's1', +(arg2 || 1)); save(st); console.log(status(st)); break;
  case 'status': console.log(status(load())); break;
  case 'levers': case 'help': console.log(LEVERS); break;
  case 'act': { st = load(); const e = FR.apply(st, JSON.parse(arg)); if (e) { console.log('REFUSED: ' + e); break; } save(st); console.log('OK: ' + st.log[st.log.length - 1].text + ` (${st.actionsLeft} actions left)`); break; }
  case 'preview': { st = load(); let base = FR.project(st), p = base, c = null; if (arg) { c = FR.compare(st, JSON.parse(arg), 20); if (c.error) { console.log('REFUSED: ' + c.error); break; } base = c.base; p = c.with; } const T = FR.targetsOf(st); console.log('PROJECTED to end of scenario (demand = your plan forecast — for a forecast change, both lines use the new forecast — no further changes)\nnow:  ' + kpiLine(base, T) + (arg ? '\nwith: ' + kpiLine(p, T) : '') + (c && c.band ? `\nP10-P90 fill: now ${pct(c.band.fill.base[0])}-${pct(c.band.fill.base[1])}, with ${pct(c.band.fill.with[0])}-${pct(c.band.fill.with[1])} | profit: now ${M(c.band.profit.base[0])} to ${M(c.band.profit.base[1])}, with ${M(c.band.profit.with[0])} to ${M(c.band.profit.with[1])}` : '') + (c && c.note ? '\nNOTE: ' + c.note : '')); break; }
  case 'undo': { st = load(); const u = FR.undo(st); if (!u) { console.log('Nothing to undo'); break; } save(u); console.log('Undone.'); break; }
  case 'end': {
    st = load(); const r = FR.endWeek(st); save(st);
    if (!r) { console.log('Scenario already finished.'); break; }
    const T = FR.targetsOf(st);
    console.log(`== WEEK ${r.week} RESULTS\n` + kpiLine(r, T));
    console.log(`Revenue ${M(r.revenue)} | materials ${M(r.cogsVar)} | maint ${M(r.maint)} | DC ${M(r.dcCost + r.handling)} | carrying ${M(r.holding)} | freight ${M(r.freight)} | storage ${M(r.storage)} | fines ${M(r.fines)} | labor ${M(r.labor)} | lost cases ${n(Math.max(0, r.lostCases))}`);
    console.log('Per item: ' + FR.SKUS.map(s => { const x = r.skus[s.id]; return `${s.id} dem ${n(x.demand)} plan ${n(x.plan)} ship ${n(x.shipped)} fill ${pct(x.fill)}`; }).join(' | '));
    console.log(`Lines: cup util ${pct(r.groups.cup.util)} (${r.groups.cup.mode}${r.groups.cup.brk ? ', breakdown ' + r.groups.cup.brk + 'h' : ''}${r.groups.cup.rebuild ? ', rebuild ' + r.groups.cup.rebuild + 'h' : ''}) | foam util ${pct(r.groups.foam.util)} (${r.groups.foam.mode}${r.groups.foam.brk ? ', breakdown ' + r.groups.foam.brk + 'h' : ''})${r.lateFrac > 0.01 ? ' | ' + pct(r.lateFrac) + ' late at docks' : ''}${r.resinLimited ? ' | RESIN LIMITED' : ''}`);
    console.log('COACH: ' + r.coach.join(' / '));
    if (st.done) { const s = FR.score(st); console.log(`\n== SCENARIO COMPLETE: score ${s.total} / 10000, stars ${s.stars}/3${s.t.relCost ? ' | line 2 still failing: ' + M(s.t.relCost) + ' charged to profit' : ''}${s.parts.cash.gated ? ' | fill >2 pts under target: inventory and cash credit capped' : ''}${st.storm != null ? (st.storm ? ' (storm hit)' : ' (storm missed)') : ''}\n` + kpiLine(s.t, s.T)); }
    else console.log('\n' + status(st));
    break;
  }
  case 'score': { st = load(); const s = FR.score(st); console.log(s ? JSON.stringify({ total: s.total, stars: s.stars, parts: Object.fromEntries(Object.entries(s.parts).map(([k, v]) => [k, { value: +v.v.toFixed(2), target: v.t, points: Math.round(v.s), hit: v.hit }])) }, null, 1) : 'No weeks played'); break; }
  case 'history': { st = load(); st.history.forEach(r => console.log(`w${r.week}: fill ${pct(r.fill)} otif ${pct(r.otif)} op profit ${M(r.profit)} inv ${r.invDays.toFixed(1)}d cash ${M(r.cash)} | ${r.actions.join('; ')}`)); break; }
  default: console.log('Commands: scenarios | new <s1|s2|s3|s4> [seed] | status | levers | act \'<json>\' | preview [\'<json>\'] | undo | end | score | history   (add --file path to keep separate games)');
}
