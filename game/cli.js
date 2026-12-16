#!/usr/bin/env node
/* Command-line harness for Fill Rate. State is kept in a JSON file.
   Usage: node cli.js <command> [arg] [--file state.json]
   Commands: scenarios | new <s1|s2|s3> [seed] | status | levers | act '<json>' | preview ['<json>'] | undo | end | score | history */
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
  return `Fill ${pct(t.fill)} (target ${T.fill}%) | OTIF ${pct(t.otif)} (${T.otif}%) | Inv days ${t.invDays.toFixed(1)} (≤${T.invDays}) | Gross profit ${M(t.gp)} (≥${M(T.gp)} for scenario) GM ${pct(t.gm)} | Cost/case $${t.cpc.toFixed(2)} (≤$${T.cpc}) | Cash ${M(t.cash)} (≥${M(T.cash)})`;
}
function status(st) {
  const scn = FR.scnOf(st);
  const out = [];
  out.push(`== ${scn.name} | week ${Math.min(st.week, st.weeks)} of ${st.weeks}${st.done ? ' (finished)' : ''} | actions left: ${st.actionsLeft} | levers: ${scn.levers.join(', ')}`);
  if (st.week === 1 && !st.history.length) { out.push('BRIEF: ' + scn.story); out.push('HINT: ' + scn.hint); }
  st.news.forEach(x => out.push(`NEWS: ${x.title} — ${x.body}`));
  const last = st.history[st.history.length - 1];
  if (last) out.push('LAST WEEK: ' + kpiLine(last, scn.targets));
  const tot = FR.totals(st.history); if (tot) out.push('SCENARIO TO DATE: ' + kpiLine(tot, scn.targets));
  out.push('ITEMS (cases): id | on hand | cover wks | safety stock wks | plan fc this wk (stat fc) | backlog | last fill | forecast adj by week | prebuild | price/case');
  FR.skuView(st).forEach(v => {
    const adj = Object.entries(v.adj).filter(([, a]) => a).map(([w, a]) => `w${w}:${a >= 0 ? '+' : ''}${Math.round(a * 100)}%`).join(' ');
    out.push(`  ${v.id} ${v.short} | ${n(v.onHand)} | ${v.cover.toFixed(2)} | ${v.ss} | ${n(v.fc)} (${n(v.stat)}) | ${n(v.backlog)} | ${v.lastFill == null ? '-' : pct(v.lastFill)} | ${adj || '-'} | ${v.prebuild ? n(v.prebuild.qty) + ' until w' + v.prebuild.until : '-'} | $${v.price.toFixed(2)}${v.intel ? ' | INTEL: ' + v.intel.note : ''}`);
  });
  const ol = FR.outlook(st);
  ['cup', 'foam'].forEach(g => out.push(`OUTLOOK ${FR.GROUPS[g].name} (plan fc / capacity, cases/wk): ` + ol[g].map(r => `w${r.w} ${n(r.plan)}/${n(r.cap)}${r.shipped != null ? ' shipped ' + n(r.shipped) : ''}`).join(' | ')));
  out.push(`LABOR: cup=${st.labor.cup.mode}${st.labor.cup.pendingTemps ? ' (temps start w' + st.labor.cup.pendingTemps + ')' : ''} OT streak ${st.labor.cup.streak} | foam=${st.labor.foam.mode}${st.labor.foam.pendingTemps ? ' (temps start w' + st.labor.foam.pendingTemps + ')' : ''} OT streak ${st.labor.foam.streak}`);
  if (last) out.push(`DC: ${n(last.pallets)} of ${last.warehouse} pallet slots, overflow booked ${st.overflowBooked}`);
  if (scn.levers.includes('sourcing')) out.push(`RESIN: on hand ${n(st.resin.onHand)} lb (${(st.resin.onHand / FR.weeklyResinUse()).toFixed(2)} wks), index ${st.resin.index.toFixed(2)}, avg cost $${st.resin.avgCost.toFixed(3)}/lb, alloc ${Math.round(st.resin.alloc * 100)}%${st.resin.lock ? ', price locked $' + st.resin.lock.price.toFixed(3) + ' to w' + st.resin.lock.until : ''}${st.resin.altFrom ? ', alt grade from w' + st.resin.altFrom : ''}`);
  const al = FR.alerts(st); if (al.length) out.push('ALERTS: ' + al.join(' | '));
  if (last) out.push('COACH: ' + last.coach.join(' / '));
  return out.join('\n');
}
const LEVERS = `Actions (each uses 1 of 3 weekly actions). JSON forms:
 forecast:  {"type":"fc","sku":"C16","from":5,"to":6,"pct":1.5}   (override plan forecast by pct, -0.5..2.5)
            {"type":"collab","sku":"C16"}                          (ask customer for a demand read)
 inventory: {"type":"ss","sku":"C18","weeks":1.5}                  (safety stock in weeks of forward cover, 0..4)
            {"type":"prebuild","sku":"C16","qty":10000,"until":5}  (build extra cases above target before week 'until'; qty 0 cancels)
            {"type":"overflow","pallets":300}                       (pre-book outside storage: $7/pallet/wk vs $12 spot + handling)
 labor:     {"type":"weekend","group":"cup","mode":"sat"}          (mode none|sat|satsun|temps; group cup|foam; temps start next week)
 price:     {"type":"price","fam":"party","pct":0.05}              (fam party|clear|foam, -0.10..0.12, effective in 2 weeks)
 sourcing:  {"type":"spot","lb":100000} {"type":"railcars","n":2} {"type":"lock"} {"type":"altgrade"}
SKUs: ${FR.SKUS.map(s => s.id + '=' + s.name).join(', ')}`;

let st;
switch (cmd) {
  case 'scenarios': FR.SCENARIOS.forEach(s => console.log(`${s.id}: ${s.name} (${s.weeks} weeks, levers: ${s.levers.join(', ')})`)); break;
  case 'new': st = FR.newGame(arg || 's1', +(arg2 || 1)); save(st); console.log(status(st)); break;
  case 'status': console.log(status(load())); break;
  case 'levers': case 'help': console.log(LEVERS); break;
  case 'act': { st = load(); const e = FR.apply(st, JSON.parse(arg)); if (e) { console.log('REFUSED: ' + e); break; } save(st); console.log('OK: ' + st.log[st.log.length - 1].text + ` (${st.actionsLeft} actions left)`); break; }
  case 'preview': { st = load(); let base = FR.project(st), p = base; if (arg) { const c = FR.compare(st, JSON.parse(arg)); if (c.error) { console.log('REFUSED: ' + c.error); break; } base = c.base; p = c.with; } const T = FR.scnOf(st).targets; console.log('PROJECTED to end of scenario (demand = your plan forecast — for a forecast change, both lines use the new forecast — no further changes)\nnow:  ' + kpiLine(base, T) + (arg ? '\nwith: ' + kpiLine(p, T) : '')); break; }
  case 'undo': { st = load(); const u = FR.undo(st); if (!u) { console.log('Nothing to undo'); break; } save(u); console.log('Undone.'); break; }
  case 'end': {
    st = load(); const r = FR.endWeek(st); save(st);
    if (!r) { console.log('Scenario already finished.'); break; }
    const T = FR.scnOf(st).targets;
    console.log(`== WEEK ${r.week} RESULTS\n` + kpiLine(r, T));
    console.log(`Revenue ${M(r.revenue)} | COGS ${M(r.cogs)} (mfg variance ${M(r.variance)}) | freight ${M(r.freight)} | storage ${M(r.storage)} | fines ${M(r.fines)} | labor ${M(r.labor)} | lost cases ${n(r.lostCases)}`);
    console.log('Per item: ' + FR.SKUS.map(s => { const x = r.skus[s.id]; return `${s.id} dem ${n(x.demand)} made ${n(x.made)} ship ${n(x.shipped)} fill ${pct(x.fill)}`; }).join(' | '));
    console.log(`Lines: cup util ${pct(r.groups.cup.util)} (${r.groups.cup.mode}${r.groups.cup.brk ? ', breakdown ' + r.groups.cup.brk + 'h' : ''}) | foam util ${pct(r.groups.foam.util)} (${r.groups.foam.mode}${r.groups.foam.brk ? ', breakdown ' + r.groups.foam.brk + 'h' : ''})${r.resinLimited ? ' | RESIN LIMITED' : ''}`);
    console.log('COACH: ' + r.coach.join(' / '));
    if (st.done) { const s = FR.score(st); console.log(`\n== SCENARIO COMPLETE: score ${s.total} / 10000, stars ${s.stars}/3\n` + kpiLine(s.t, T)); }
    else console.log('\n' + status(st));
    break;
  }
  case 'score': { st = load(); const s = FR.score(st); console.log(s ? JSON.stringify({ total: s.total, stars: s.stars, parts: Object.fromEntries(Object.entries(s.parts).map(([k, v]) => [k, { value: +v.v.toFixed(2), target: v.t, points: Math.round(v.s), hit: v.hit }])) }, null, 1) : 'No weeks played'); break; }
  case 'history': { st = load(); st.history.forEach(r => console.log(`w${r.week}: fill ${pct(r.fill)} otif ${pct(r.otif)} gm ${pct(r.gm)} inv ${r.invDays.toFixed(1)}d cash ${M(r.cash)} | ${r.actions.join('; ')}`)); break; }
  default: console.log('Commands: scenarios | new <s1|s2|s3> [seed] | status | levers | act \'<json>\' | preview [\'<json>\'] | undo | end | score | history   (add --file path to keep separate games)');
}
