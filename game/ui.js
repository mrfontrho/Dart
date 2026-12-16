/* Fill Rate UI, v2. Renders screens from game state; all game logic lives in engine.js. */
{
const FR = window.FR;
const $ = s => document.querySelector(s);
const app = $('#app');
const n0 = x => Math.round(x).toLocaleString('en-US');
const pc = (x, d = 1) => (x * 100).toFixed(d) + '%';
const M = FR.money;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sgn = p => (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(Math.round(p * 100)) + '%';

const LEVERS = {
  forecast: { n: 'Forecast', i: 'F', d: 'Override the statistical forecast or ask the customer for a read' },
  inventory: { n: 'Inventory & allocation', i: 'I', d: 'Safety stock, pre-builds, run cycles, overflow and who ships first when short' },
  labor: { n: 'Labor & logistics', i: 'L', d: 'Shifts, maintenance, DC shifts and carriers' },
  price: { n: 'Price', i: 'P', d: 'Price changes and surcharges, with notice to customers' },
  sourcing: { n: 'Resin sourcing', i: 'R', d: 'Spot buys, railcars, price locks, alternate grades and priority' }
};
/* key, label, format, direction (1 = higher is better) */
const KPIS = [
  ['fill', 'Fill rate', x => pc(x.fill), 1],
  ['otif', 'OTIF', x => pc(x.otif), 1],
  ['invDays', 'Inv. days', x => x.invDays.toFixed(1), -1],
  ['cpc', 'Cost/case', x => '$' + x.cpc.toFixed(2), -1],
  ['profit', 'Op. profit', x => M(x.profit), 1],
  ['cash', 'Cash', x => M(x.cash), 1]
];
const DFMT = { fill: v => (v * 100).toFixed(1) + ' pts', otif: v => (v * 100).toFixed(1) + ' pts', invDays: v => v.toFixed(1) + ' d', cpc: v => '$' + v.toFixed(2), profit: v => M(v), cash: v => M(v) };

/* ---------- persistent progress and saved game (this browser only) ---------- */
const KEY = 'fillrate.v2';
const store = {
  get() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY));
      if (v) return v;
      const old = JSON.parse(localStorage.getItem('fillrate.v1'));
      return { best: (old && old.best) || {}, xp: (old && old.xp) || 0, save: null };
    } catch (e) { return { best: {}, xp: 0, save: null }; }
  },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage full or unavailable */ } }
};
function saveGame() { const P = store.get(); P.save = S.st && !S.st.done ? S.st : null; store.set(P); }

/* ---------- UI state ---------- */
let S = { screen: 'home', st: null, tab: 'tower', lever: null, form: {}, result: null, pendingSeed: null, pendingScn: null, toast: null, confirmEnd: false };
const hot = window.claude && window.claude.hot;
if (hot) hot.snapshot(() => ({ screen: S.screen, st: S.st, tab: S.tab, lever: S.lever, form: S.form, result: S.result, pendingSeed: S.pendingSeed, pendingScn: S.pendingScn }));

function go(patch) { if (patch.screen && patch.screen !== S.screen) S.toast = null; Object.assign(S, patch); render(); }
/* toasts sit at the top and are removed on their own, without re-rendering the screen */
function toast(t) {
  S.toast = t; clearTimeout(toast.h);
  const old = $('.toast'); if (old) old.remove();
  app.insertAdjacentHTML('beforeend', `<div class="toast" role="status">${esc(t)}</div>`);
  toast.h = setTimeout(() => { S.toast = null; const el = $('.toast'); if (el) el.remove(); }, 3200);
}

/* ---------- small renderers ---------- */
const top = (title, sub, pill) => `<div class="top"><div><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div>${pill || ''}</div>`;
const stars = k => `<span class="stars" role="img" aria-label="${k} of 3 stars">${[0, 1, 2].map(i => `<span class="${i < k ? '' : 'off'}">★</span>`).join('')}</span>`;
function level(xp) { const L = [['Analyst', 0], ['Planner', 1500], ['Supply manager', 6000], ['Director', 14000], ['VP supply chain', 26000]]; let i = 0; while (i + 1 < L.length && xp >= L[i + 1][1]) i++; return { name: L[i][0], n: i + 1 }; }
function deltaTag(cur, prev, dir, fmt) {
  if (prev == null) return '';
  const d = cur - prev; if (Math.abs(d) < 1e-9) return '<span class="mute t">–</span>';
  const good = d * dir > 0;
  return `<span class="t ${good ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}</span>`;
}
function hitOf(k, v, T) { const dir = KPIS.find(x => x[0] === k)[3]; return dir > 0 ? (k === 'fill' || k === 'otif' ? v * 100 >= T[k] : v >= T[k]) : v <= T[k]; }
function kpiGrid(x, prev) {
  return `<div class="kp">${KPIS.map(([k, label, show, dir]) => `<div><small>${label}</small><strong>${show(x)}</strong>${prev !== undefined ? deltaTag(x[k], prev && prev[k], dir, DFMT[k]) : ''}</div>`).join('')}</div>`;
}
const chip = (on, attrs, label) => `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" ${attrs}>${label}</button>`;

function outlookSvg(rows, label) {
  const W = 320, H = 146, max = Math.max(...rows.map(r => Math.max(r.plan, r.cap, r.demand || 0))) * 1.12 || 1;
  const bw = W / rows.length;
  const y = v => 116 - v / max * 92;
  const k = v => (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k';
  let g = '';
  rows.forEach((r, i) => {
    const x = i * bw + bw * 0.18, w = bw * 0.64;
    const isPast = r.shipped != null, now = S.st && r.w === S.st.week;
    const v = isPast ? r.demand : r.plan;
    g += `<rect x="${x}" y="${y(v)}" width="${w}" height="${116 - y(v)}" rx="3" fill="${isPast ? '#e9e1d8' : now ? '#d92b2b' : '#f2a3a3'}"/>`;
    if (isPast) g += `<rect x="${x}" y="${y(r.shipped)}" width="${w}" height="${116 - y(r.shipped)}" rx="3" fill="#1c1917" opacity=".75"/>`;
    g += `<line x1="${i * bw + 2}" x2="${(i + 1) * bw - 2}" y1="${y(r.cap)}" y2="${y(r.cap)}" stroke="#2457e6" stroke-width="2.5"/>`;
    g += `<text x="${i * bw + bw / 2}" y="${Math.min(y(v), y(r.cap)) - 4}" font-size="10" text-anchor="middle" fill="#1c1917">${k(v)}</text>`;
    g += `<text x="${i * bw + bw / 2}" y="134" font-size="13" text-anchor="middle" fill="${now ? '#d92b2b' : '#6b625b'}" font-weight="${now ? 700 : 400}">W${r.w}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${label}">${g}</svg>`;
}

/* ---------- screens ---------- */
function home() {
  const P = store.get(), L = level(P.xp);
  const sv = P.save && P.save.v === 2 && !P.save.done ? P.save : null;
  const resume = sv ? `<button class="lk" data-a="resume" style="border:2px solid var(--red)"><span class="ic">▶</span><span style="flex:1"><b>Resume: ${esc(FR.scnOf(sv).name)}</b><span>Week ${sv.week} of ${sv.weeks} · code ${sv.scn.toUpperCase()}-${sv.seed}</span></span></button>` : '';
  const cards = FR.SCENARIOS.map((s, i) => {
    const b = P.best[s.id];
    return `<button class="lk" data-a="brief" data-s="${s.id}"><span class="ic">${i + 1}</span><span style="flex:1"><b>${s.name}</b><span>${s.tier} · ${s.weeks} weeks · ${s.levers.length} lever menus</span>${b ? `<br><span style="color:#b98a00;font-size:16px" aria-label="best ${b.stars} of 3 stars">${'★'.repeat(b.stars)}<span style="color:#d8cec4">${'★'.repeat(3 - b.stars)}</span></span> <span>best ${n0(b.score)}</span>` : i === 0 ? '<br><span style="color:var(--red);font-weight:700">Start here</span>' : ''}</span></button>`;
  }).join('');
  const locked = [['The foam ban', 'a later update'], ['SKU sprawl', 'a later update']].map(([n, p]) => `<div class="lk" style="opacity:.6"><span class="ic k">·</span><span><b>${n}</b><span>Coming in ${p}</span></span></div>`).join('');
  return top('Fill Rate', 'Arrow &amp; Duet Cup Co. · supply chain sim', `<span class="pill r">Lv ${L.n} · ${L.name}</span>`) + `<div class="main" id="main">
    <div class="cd dark"><h3>You run planning for a cup plant</h3><p class="mute">Two cup thermoform lines, one foam line, one DC, five items. Each week you get 3 actions. Keep customers served without burning cash or margin.</p></div>
    ${resume}
    <div class="sec">Scenarios</div>${cards}${locked}
    <div class="cd"><h3>Have a challenge code?</h3><p class="mute">A friend's code gives you the exact same demand and surprises.</p>
      <form id="cform" style="display:flex;gap:8px"><input id="code" type="text" placeholder="S2-48213" aria-label="Challenge code" autocomplete="off"><button class="btn k" style="width:auto;padding:0 18px">Play</button></form></div>
    <details class="cd"><summary>How scoring works</summary><p class="mute" style="margin-top:6px">Six measures are scored against the scenario's targets: fill rate 20%, OTIF 15%, operating profit 25%, cost per case 15%, inventory days 15%, ending cash 10%. Hitting a target earns 70 of 100 points for that measure; beating it earns more. One star each for service (fill and OTIF), finance (profit and cost per case) and working capital (inventory days and cash).</p><p class="mute">Profit is scored on variable costing after a 25%-a-year carrying charge on inventory, so building stock you do not need never looks like profit. Running out is not lean either: if fill ends more than 2 points under target, inventory and cash earn little credit. The P&amp;L also shows the standard-cost gross profit your finance team would report.</p><p class="mute">Customers pay about 4 weeks after you ship, and contract resin is paid about 4 weeks after it arrives; spot resin and co-packing are paid at once.</p></details>
    <p class="mute" style="font-size:13px;text-align:center">Arrow &amp; Duet is a fictional company. Numbers are realistic placeholders.</p>
  </div>`;
}

function targetRows(T) {
  const row = (l, w, v, c) => `<div class="mrow"><span>${l}</span><div class="meter"><i style="width:${w}%;background:${c}"></i></div><b>${v}</b></div>`;
  return `${row('Fill rate', T.fill, '≥' + T.fill + '%', 'var(--red)')}${row('OTIF', T.otif, '≥' + T.otif + '%', 'var(--red)')}
    ${row('Op. profit', 70, '≥' + M(T.profit), 'var(--blue)')}${row('Cost/case', 60, '≤$' + T.cpc.toFixed(2), 'var(--blue)')}
    ${row('Inv. days', T.invDays * 3, '≤' + T.invDays, 'var(--ink)')}${row('Ending cash', 70, '≥' + M(T.cash), 'var(--ink)')}`;
}
function brief() {
  const scn = FR.SCENARIOS.find(s => s.id === S.pendingScn);
  return top(scn.name, `Starts week of ${scn.startLabel} · ${scn.weeks} weeks`, `<span class="pill l">Seed ${S.pendingSeed}</span>`) + `<div class="main" id="main">
    ${plantArt(scn)}
    <div class="cd"><h3>The situation</h3><p>${scn.story}</p></div>
    <div class="cd"><h3>Targets for the whole scenario${scn.targetsMiss ? ' (if the storm hits)' : ''}</h3>${targetRows(scn.targets)}
      ${scn.targetsMiss ? `<p class="mute" style="font-size:13px">If the storm misses, targets tighten to ${scn.targetsMiss.fill}% fill and ${M(scn.targetsMiss.profit)} profit, since resin gets cheaper.</p>` : ''}</div>
    <div class="cd"><h3>Planner's note</h3><p class="mute">${scn.hint}</p><div>${scn.levers.map(l => `<span class="tag cn">${LEVERS[l].n}</span>`).join('')}</div></div>
    <button class="btn" data-a="start">Start week 1</button>
    <button class="btn g" data-a="home">Back</button>
  </div>`;
}
function plantArt(scn) {
  const truck = `<rect x="186" y="70" width="80" height="28" rx="3" fill="#fff"/><rect x="186" y="70" width="20" height="28" fill="#d92b2b"/><circle cx="198" cy="100" r="6" fill="#1c1917"/><circle cx="252" cy="100" r="6" fill="#1c1917"/><path d="M220 76 l5 16 h10 l5 -16z" fill="#d92b2b"/>`;
  const extra = scn.id === 's3' ? `<path d="M232 14 a18 18 0 1 1 -1 0" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 6"/><circle cx="232" cy="32" r="5" fill="#fff"/>`
    : scn.id === 's2' ? `<g fill="#fff"><circle cx="220" cy="24" r="2.5"/><circle cx="232" cy="16" r="2.5"/><circle cx="244" cy="26" r="2.5"/><circle cx="232" cy="30" r="2"/></g><g stroke="#fff" stroke-width="2"><path d="M232 16 v-8 M220 24 l-6 -4 M244 26 l6 -3"/></g>`
    : scn.id === 's4' ? `<g transform="translate(232 30)" fill="#1c1917"><circle r="14"/><g stroke="#1c1917" stroke-width="6">${[0, 45, 90, 135].map(a => `<line x1="0" y1="-18" x2="0" y2="18" transform="rotate(${a})"/>`).join('')}</g><circle r="6" fill="#ffd9cf"/></g><path d="M246 12 l-6 10 h6 l-6 10" stroke="#d92b2b" stroke-width="3" fill="none"/>`
    : `<circle cx="236" cy="28" r="14" fill="#fff3c4"/>`;
  return `<svg viewBox="0 0 300 112" width="100%" role="img" aria-label="Plant and truck"><rect width="300" height="112" rx="16" fill="${scn.id === 's3' ? '#7d8796' : '#ffd9cf'}"/>${extra}<rect x="18" y="46" width="152" height="52" fill="#e9e1d8"/><path d="M18 46 l25 -16 v16 l25 -16 v16 l25 -16 v16 l25 -16 v16 l25 -16 v16" fill="#d3c8bc"/><rect x="130" y="18" width="12" height="30" fill="#b9aca0"/><rect x="30" y="62" width="34" height="36" fill="#a81d1d"/><rect x="74" y="62" width="34" height="36" fill="${scn.id === 's4' ? '#6b625b' : '#a81d1d'}"/><rect x="118" y="62" width="34" height="36" fill="#a81d1d"/><text x="26" y="40" font-size="13" font-weight="700" fill="#1c1917">Arrow &amp; Duet · Plant 2</text>${truck}</svg>`;
}

function game() {
  const st = S.st, scn = FR.scnOf(st);
  const head = top(scn.name, `Week ${st.week} of ${st.weeks}`, `<span class="pill ${st.actionsLeft ? '' : 'r'}">${st.actionsLeft} action${st.actionsLeft === 1 ? '' : 's'} left</span>`);
  let body = '';
  if (S.tab === 'tower') body = tower();
  if (S.tab === 'levers') body = S.lever ? leverScreen() : leverList();
  if (S.tab === 'items') body = items();
  if (S.tab === 'pl') body = pl();
  const tb = (k, l) => `<button class="tab ${S.tab === k ? 'on' : ''}" aria-pressed="${S.tab === k}" data-a="tab" data-t="${k}">${l}</button>`;
  const endLabel = S.confirmEnd ? `End with ${st.actionsLeft} unused?` : `End week ${st.week}`;
  return head + `<div class="main" id="main">${body}</div><nav class="tabs">${tb('tower', 'Tower')}${tb('levers', 'Levers')}${tb('items', 'Items')}${tb('pl', 'P&amp;L')}<button class="tab end ${S.confirmEnd ? 'warn' : ''}" data-a="end">${endLabel}</button></nav>`;
}

function relCard(st) {
  if (!st.rel) return '';
  const r = st.rel, fixed = r.fixedFrom && st.week >= r.fixedFrom;
  const odds = Math.round(FR.breakdownOdds(st, 'cup', st.week) * 100);
  const bits = [];
  if (r.rebuildWeek != null) bits.push(fixed ? 'Rebuilt in week ' + r.rebuildWeek + ': stops back to normal' : 'Rebuild scheduled for week ' + r.rebuildWeek);
  if (r.spares) bits.push('Spare parts on site: stops run half as long');
  if (r.copackOn) bits.push('Co-packer on: ' + n0(FR.K.copackCases) + ' cases a week of 16 oz' + (r.copackFrom > st.week ? ' from week ' + r.copackFrom : ''));
  const stops = st.history.filter(h => h.groups.cup.brk > 0).length;
  return `<div class="cd ${fixed ? '' : 'dark'}"><h3 ${fixed ? '' : 'style="color:#fff"'}>Line 2 reliability</h3>
    <p><b style="font-size:22px">${odds}%</b> chance of a stop this week${fixed ? '' : '. Each stop costs ' + (r.spares ? '13–34' : '18–48') + '+ hours and the odds rise every week until the root cause is fixed'}.</p>
    <p class="mute">${stops} stop${stops === 1 ? '' : 's'} so far this scenario.${bits.length ? ' ' + bits.join(' · ') + '.' : ''}</p></div>`;
}
function resinCard(st) {
  if (!FR.scnOf(st).levers.includes('sourcing')) return '';
  const r = st.resin, wk = r.onHand / FR.weeklyResinUse();
  return `<div class="cd"><h3>Resin</h3><p>${n0(r.onHand)} lb on hand · <b>${wk.toFixed(1)} weeks</b> · price index ${r.index.toFixed(2)} · allocation ${Math.round(r.alloc * 100)}% of contract</p></div>`;
}

function tower() {
  const st = S.st, H = st.history, T = FR.targetsOf(st);
  const last = H[H.length - 1], prev = H[H.length - 2];
  const tot = FR.totals(H);
  const ol = FR.outlook(st);
  const news = st.news.map(x => `<div class="cd news"><small>This week</small><h3 style="color:#fff;margin:4px 0">${x.title}</h3>${x.body}</div>`).join('');
  const al = FR.alerts(st);
  const acts = st.log.filter(l => l.week === st.week);
  const gapCup = ol.cup.filter(r => r.w >= st.week && r.plan > r.cap).map(r => 'W' + r.w);
  const tick = ok => ok ? '<span class="up">✓</span>' : '<span class="dn">✗</span>';
  const toDate = tot && H.length > 1 ? `<div class="cd"><h3>Scenario to date</h3><table><tr><th></th><th>Now</th><th>Target</th><th></th></tr>${[
    ['Fill rate', pc(tot.fill), T.fill + '%', hitOf('fill', tot.fill, T)], ['OTIF', pc(tot.otif), T.otif + '%', hitOf('otif', tot.otif, T)],
    ['Op. profit', M(tot.profit), M(T.profit * H.length / st.weeks) + ' pace', tot.profit >= T.profit * H.length / st.weeks],
    ['Cost/case', '$' + tot.cpc.toFixed(2), '≤$' + T.cpc.toFixed(2), tot.cpc <= T.cpc], ['Inv. days', tot.invDays.toFixed(1), '≤' + T.invDays, tot.invDays <= T.invDays]
  ].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td><td>${tick(r[3])}</td></tr>`).join('')}</table></div>` : '';
  return `${news}
    ${last ? `<div class="sec">Last week</div>${kpiGrid(last, prev || null)}` : `<div class="cd"><h3>Week 1</h3><p class="mute">No results yet. Check the outlook and items, use up to 3 actions, then end the week.</p></div>`}
    ${toDate}
    ${relCard(st)}${resinCard(st)}
    <div class="cd"><h3>Cup lines · plan vs capacity (cases)</h3>${outlookSvg(ol.cup, 'Cup lines plan versus capacity by week')}
      <p class="mute" style="font-size:13px"><span style="color:#d92b2b">■</span> your plan <span style="color:#2457e6">━</span> capacity with current shifts${st.rel ? ' and expected stops' : ''} <span style="color:#1c1917">■</span> shipped · past weeks show demand in grey.</p>
      ${st.week === st.weeks ? '<p><b>Last week of the scenario:</b> what the lines make now ships after it ends. Only stock on hand, allocation and logistics matter for this week\'s customers.</p>' : gapCup.length ? `<p><b>Plan exceeds capacity in ${gapCup.join(', ')}.</b> Production made this week ships next week.</p>` : '<p class="mute">Production made this week ships next week.</p>'}</div>
    <div class="cd"><h3>Foam line · plan vs capacity (cases)</h3>${outlookSvg(ol.foam, 'Foam line plan versus capacity by week')}</div>
    ${al.length ? `<div class="cd dark"><h3 style="color:#fff">${al.length} alert${al.length > 1 ? 's' : ''}</h3>${al.map(a => `<div>• ${a}</div>`).join('')}</div>` : ''}
    ${last ? `<div class="coach"><div class="av">M</div><div><b>Coach Maya on last week</b><ul>${last.coach.map(c => `<li>${c}</li>`).join('')}</ul></div></div>` : ''}
    <div class="cd"><h3>This week's decisions</h3>${acts.length ? acts.map(a => `<div class="log"><span>${a.text}</span></div>`).join('') + (st.undo.length ? `<button class="link" data-a="undo">Undo last</button>` : '<p class="mute" style="font-size:13px">A customer conversation cannot be undone.</p>') : '<p class="mute">None yet. Open Levers to act.</p>'}</div>`;
}

function leverList() {
  const scn = FR.scnOf(S.st);
  return `<div class="sec">Lever menus · each change uses 1 action</div>` + Object.keys(LEVERS).map(k => {
    const on = scn.levers.includes(k);
    return `<button class="lk" ${on ? `data-a="lever" data-l="${k}"` : 'disabled'} style="${on ? '' : 'opacity:.5'}"><span class="ic ${on ? '' : 'k'}">${LEVERS[k].i}</span><span><b>${LEVERS[k].n}</b><span>${on ? LEVERS[k].d : 'Not available in this scenario'}</span></span></button>`;
  }).join('');
}

/* ---- lever forms ---- */
function skuChips(sel, grp) { return `<div class="chips">${FR.SKUS.filter(s => !grp || s.grp === grp).map(s => chip(sel === s.id, `data-a="f" data-k="sku" data-v="${s.id}"`, s.short)).join('')}</div>`; }
function weekChips(key, sel, from, to) { let h = ''; for (let w = from; w <= to; w++) h += chip(sel === w, `data-a="f" data-k="${key}" data-v="${w}" data-num="1"`, 'W' + w); return `<div class="chips">${h}</div>`; }
function optChips(key, sel, list, fmt) { return `<div class="chips">${list.map(v => chip(sel === v, `data-a="f" data-k="${key}" data-v="${v}" ${typeof v === 'number' ? 'data-num="1"' : ''}`, fmt ? fmt(v) : v)).join('')}</div>`; }
function groupChips(F) { return `<div class="chips">${chip(F.group === 'cup', 'data-a="f" data-k="group" data-v="cup"', 'Cup lines (2)')}${chip(F.group === 'foam', 'data-a="f" data-k="group" data-v="foam"', 'Foam line')}</div>`; }
const opt = (F, key, k, t, c, p, tags) => `<button class="opt ${F[key] === k ? 'on' : ''}" aria-pressed="${F[key] === k}" data-a="f" data-k="${key}" data-v="${k}"><span class="row"><span>${t}</span><span>${c}</span></span><p>${p}</p>${tags || ''}</button>`;
const linesFull = g => { const h = S.st.history[S.st.history.length - 1]; return !!(h && h.groups[g].constrained[2]); };
const avgRate = g => { const gs = FR.SKUS.filter(s => s.grp === g); return gs.reduce((a, s) => a + s.base, 0) / gs.reduce((a, s) => a + s.base / s.rate, 0); };

function leverScreen() {
  const st = S.st, F = S.form, L = S.lever, w = st.week, scn = FR.scnOf(st);
  let form = '', action = null;
  const sub = (k, v) => chip(F.sub === k, `data-a="f" data-k="sub" data-v="${k}"`, v);
  if (L === 'forecast') {
    F.sub = F.sub || 'fc'; F.sku = F.sku || 'C16';
    form += `<div class="chips">${sub('fc', 'Override forecast')}${sub('collab', 'Ask the customer')}</div>`;
    const s = FR.sku(F.sku), k = st.skus[F.sku], acc = FR.accuracy(st, F.sku);
    form += `<div class="cd"><h3>Item</h3>${skuChips(F.sku)}</div>`;
    const bars = []; for (let x = w; x <= st.weeks; x++) bars.push({ w: x, stat: FR.statFc(st, s, x), plan: FR.planFc(st, s, x) });
    const mx = Math.max(...bars.map(b => Math.max(b.stat, b.plan))) || 1;
    form += `<div class="cd"><h3>${s.name}: forecast by week</h3>${bars.map(b => `<div class="mrow"><span>W${b.w}${k.fcAdj[b.w] ? ' · ' + sgn(k.fcAdj[b.w]) : ''}</span><div class="meter" style="height:14px"><i style="width:${b.plan / mx * 100}%"></i><em style="left:${b.stat / mx * 100}%"></em></div><b>${n0(b.plan)}</b></div>`).join('')}
      <p class="mute" style="font-size:13px">Bar: your plan. Black tick: statistical forecast. Weekly swing on this item is about ±${Math.round(s.cv * 100)}%.${acc ? ` So far your plan has missed by ${pc(acc.wmape, 0)} on average (WMAPE) with a ${acc.bias >= 0 ? 'high' : 'low'} bias of ${pc(Math.abs(acc.bias), 0)}.` : ''}</p>
      ${st.intel[F.sku] ? `<p><b>Customer read (week ${st.intel[F.sku].week}):</b> ${st.intel[F.sku].note}</p>` : ''}</div>`;
    if (F.sub === 'fc') {
      F.from = F.from && F.from >= w ? F.from : w; F.to = F.to && F.to >= F.from ? F.to : F.from; F.pct = F.pct == null ? 0 : F.pct;
      form += `<div class="cd"><h3>From week</h3>${weekChips('from', F.from, w, st.weeks)}<h3 style="margin-top:10px">To week</h3>${weekChips('to', F.to, F.from, st.weeks)}
        <h3 style="margin-top:10px">Adjust plan vs statistical forecast</h3><div class="rangew"><input id="pct" type="range" min="-50" max="250" step="5" value="${Math.round(F.pct * 100)}" aria-label="Forecast adjustment percent"><span class="big">${sgn(F.pct)}</span></div></div>`;
      action = { type: 'fc', sku: F.sku, from: F.from, to: F.to, pct: F.pct };
    } else {
      form += `<div class="cd"><p>Spend an action to get the customer's own read from point-of-sale and store orders. You get a range, usually closer to the truth than the sales team's number, but not exact. You can't undo a conversation.</p></div>`;
      action = { type: 'collab', sku: F.sku };
    }
  }
  if (L === 'inventory') {
    F.sub = F.sub || 'ss'; F.sku = F.sku || 'C16';
    form += `<div class="chips">${sub('ss', 'Safety stock')}${sub('pre', 'Pre-build')}${sub('cyc', 'Run cycle')}${sub('ovf', 'Overflow space')}${sub('alloc', 'Allocation')}</div>`;
    if (F.sub === 'ss' || F.sub === 'pre') form += `<div class="cd"><h3>Item</h3>${skuChips(F.sku)}</div>`;
    const s = FR.sku(F.sku), k = st.skus[F.sku];
    if (F.sub === 'ss') {
      const acc = FR.accuracy(st, F.sku);
      F.weeks = F.weeks == null ? k.ss : F.weeks;
      form += `<div class="cd"><h3>${s.name}</h3><p class="mute">Now ${k.ss} weeks of the statistical forecast. Weekly swing ±${Math.round(s.cv * 100)}%.${acc && acc.suggestSS != null ? ` Your forecast error${acc.supply ? ' and line 2\'s stops' : ''} so far suggest about <b>${acc.suggestSS} wk</b> for ~98% fill.` : ' A suggestion appears after 3 weeks of actuals.'} What you make this week ships next week.${linesFull(s.grp) ? ' <b>The ' + (s.grp === 'cup' ? 'cup lines' : 'foam line') + ' had no spare hours last week, so more safety stock will not get built without more capacity.</b>' : ''}</p>
        <div class="rangew"><input id="ssw" type="range" min="0" max="4" step="0.1" value="${F.weeks}" aria-label="Safety stock weeks"><span class="big">${(+F.weeks).toFixed(1)} wk</span></div></div>`;
      action = { type: 'ss', sku: F.sku, weeks: +(+F.weeks).toFixed(1) };
    } else if (F.sub === 'pre') {
      F.qty = F.qty == null ? 6000 : F.qty; F.until = F.until && F.until > w ? F.until : Math.min(st.weeks, w + 3);
      form += `<div class="cd"><h3>Extra cases of ${s.short} to build</h3>${optChips('qty', F.qty, [0, 3000, 6000, 9000, 12000, 15000, 20000], v => v ? n0(v) : 'Cancel')}
        <h3 style="margin-top:10px">Hold it until week</h3>${weekChips('until', F.until, w + 1, st.weeks)}<p class="mute" style="font-size:13px;margin-top:6px">Built ahead of demand in spare capacity, firm ahead of safety stock, then released from that week. About ${n0(F.qty / s.perPallet)} pallets. ${k.prebuild ? 'Current: ' + n0(k.prebuild.qty) + ' until W' + k.prebuild.until + '.' : ''}</p></div>`;
      action = { type: 'prebuild', sku: F.sku, qty: F.qty, until: F.until };
    } else if (F.sub === 'cyc') {
      F.group = F.group || 'cup'; const cur = st.cycle[F.group]; F.every = F.every || (cur === 1 ? 2 : 1);
      const co = FR.SKUS.filter(x => x.grp === F.group).reduce((a, x) => a + x.co, 0);
      form += groupChips(F) + `<p class="mute" style="margin:0">Now: each item runs every ${cur === 1 ? 'week' : 'other week'}.</p>` +
        opt(F, 'every', 1, 'Run every item every week', co + ' h changeovers', 'Small, frequent runs. Less cycle stock, more hours lost to changeovers.') +
        opt(F, 'every', 2, 'Run each item every other week', Math.round(co / 2) + ' h changeovers', 'Longer runs free about ' + Math.round(co / 2) + ' line hours a week, but you hold about half a week more stock of every item.');
      action = { type: 'cycle', group: F.group, every: +F.every };
    } else if (F.sub === 'alloc') {
      F.to = F.to || (st.allocPri === 'prorata' ? 'retail' : 'prorata');
      form += `<div class="cd"><p class="mute">When an item is short, who gets it first? Retail fines late and short cases and cuts shelf space after two bad weeks; distributors move business to competitors.</p></div>` +
        opt(F, 'to', 'prorata', 'Pro-rata', st.allocPri === 'prorata' ? 'current' : '', 'Every customer gets the same share of what you have.') +
        opt(F, 'to', 'retail', 'Retail first', st.allocPri === 'retail' ? 'current' : '', 'Protects OTIF fines and shelf space. Distributors absorb the shortage.') +
        opt(F, 'to', 'fs', 'Foodservice first', st.allocPri === 'fs' ? 'current' : '', 'Protects distributor relationships. Retail fines rise.');
      action = { type: 'allocate', to: F.to };
    } else {
      F.pallets = F.pallets == null ? st.overflowBooked : F.pallets;
      const last = st.history[st.history.length - 1];
      form += `<div class="cd"><h3>Pre-book outside storage</h3><p class="mute">DC has ${scn.warehouse} pallet slots${last ? ', ' + n0(last.pallets) + ' used last week' : ''}. Above 85% full, double handling slows shipping. Booked space starts next week and costs $7 per pallet a week whether used or not. Unbooked overflow costs $12 plus $18 to shuttle in and out.</p>${optChips('pallets', F.pallets, [0, 100, 200, 300, 500], v => v + ' pallets')}</div>`;
      action = { type: 'overflow', pallets: F.pallets };
    }
  }
  if (L === 'labor') {
    F.sub = F.sub || 'shift';
    form += `<div class="chips">${sub('shift', 'Shifts')}${sub('maint', 'Maintenance')}${sub('dc', 'DC & freight')}</div>`;
    if (F.sub === 'shift') {
      F.group = F.group || 'cup'; const G = FR.GROUPS[F.group], cur = st.labor[F.group];
      F.mode = F.mode || cur.mode;
      const sat = 24 * G.lines * G.labor * 1.5, sun = 24 * G.lines * G.labor * 2, tmp = 48 * G.lines * G.crew * FR.K.tempRate, save = 24 * G.lines * G.labor * 0.85;
      const capH = h => n0(h * G.oee * avgRate(F.group));
      const opts = [
        ['none', 'Standard 24/5', '$0', 'Lines run 24 hours a day, Monday to Friday.', ''],
        ['short', '4-day week', '−' + M(save) + '/wk', 'Drop a day when there is not enough to make. Crews take partial pay for the idle day.', `<span class="tag cb">−${capH(24 * G.lines)} cases/wk</span>`],
        ['sat', 'Saturday overtime', M(sat) + '/wk', 'Your crews, paid 1.5×. Starts this week. After 2 straight weeks, fatigue cuts efficiency, raises scrap and breakdown odds.', `<span class="tag cg">+${capH(24 * G.lines)} cases/wk</span>`],
        ['satsun', 'Saturday + Sunday overtime', M(sat + sun) + '/wk', 'Sunday is paid 2×. Same fatigue risk.', `<span class="tag cg">+${capH(48 * G.lines)} cases/wk</span>`],
        ['temps', 'Temp weekend crew', M(tmp) + '/wk', 'Agency crew at $36/h plus $900 a head training. Starts next week at 55% productivity, 90% by week 3. No fatigue.', `<span class="tag cg">up to +${capH(48 * G.lines * 0.9)} cases/wk</span>`]
      ];
      form += groupChips(F) + `<p class="mute" style="margin:0">Now: ${FR.MODES[cur.mode]}${cur.pendingTemps ? ' (temps start W' + cur.pendingTemps + ')' : ''}${cur.streak ? ' · ' + cur.streak + ' straight weeks of overtime' : ''}</p>` +
        opts.map(o => opt(F, 'mode', o[0], o[1], o[2], o[3], o[4])).join('');
      action = { type: 'weekend', group: F.group, mode: F.mode };
    } else if (F.sub === 'maint') {
      F.group = F.group || 'cup';
      const rel = st.rel, odds = g => Math.round(FR.breakdownOdds(st, g, w) * 100);
      F.m = F.m || 'pm';
      form += `<div class="cd"><p class="mute">Breakdown odds this week: cup lines ${odds('cup')}%, foam line ${odds('foam')}%.</p></div>`;
      form += opt(F, 'm', 'pm', 'Preventive maintenance', '$' + n0(FR.K.pmCost) + ' + 8 h/line', rel ? 'Takes 8 hours a line this week. Cuts line 2\'s stop odds by 40% for four weeks; it does not fix the worn press.' : 'Takes 8 hours a line this week. Cuts breakdown odds to about 2% for four weeks.');
      if (F.m === 'pm') form += groupChips(F);
      if (rel) {
        form += opt(F, 'm', 'rebuild', 'Rebuild line 2', '$38,000 + 48 h', 'Line 2 down 48 hours next week (no other stops that week). Fixes the root cause: stops fall to normal from the week after. A line still failing at the end of the scenario is charged against profit.' + (rel.rebuildWeek != null ? ' <b>Already scheduled.</b>' : ''), '<span class="tag cg">Root cause</span><span class="tag cb">Lost hours now</span>');
        form += opt(F, 'm', 'spares', 'Stock critical spares', '$9,000', 'Cam followers and clamp kits on site. Each line 2 stop runs about 30% shorter until the press is fixed.' + (rel.spares ? ' <b>Already on site.</b>' : ''), '<span class="tag cg">Shorter stops</span>');
        form += opt(F, 'm', 'copack', rel.copackOn ? 'Stop co-packing' : 'Sign a co-packer', '+$' + FR.K.copackPremium.toFixed(2) + '/case', n0(FR.K.copackCases) + ' cases a week of 16 oz cups from an outside plant, starting in 2 weeks, at least 3 weeks of deliveries. Paid on delivery.', '<span class="tag cg">Capacity</span><span class="tag cb">Margin</span>');
      }
      action = F.m === 'pm' ? { type: 'pm', group: F.group } : F.m === 'copack' ? { type: 'copack', on: !rel.copackOn } : { type: F.m };
    } else {
      F.d = F.d || 'dcshift';
      const last = st.history[st.history.length - 1];
      form += `<div class="cd"><p class="mute">The docks can load about ${n0(FR.K.dockCap)} cases a week${st.dc.shift ? ' (more with your weekend shift)' : ''}${last ? '; you shipped ' + n0(last.shipped) + ' last week' : ''}. Anything over that ships late.</p></div>`;
      form += opt(F, 'd', 'dcshift', st.dc.shift ? 'Drop the DC weekend shift' : 'Add a DC weekend shift', M(FR.K.dcShift) + '/wk', 'Adds about 25% dock capacity for loading trucks.');
      form += opt(F, 'd', 'premium', st.dc.premium ? 'Drop premium carriers' : 'Buy premium carrier coverage', '$' + FR.K.premiumCase.toFixed(2) + '/case', 'Dedicated capacity at a higher rate: trucks show up on time even when the market is tight.');
      action = { type: F.d, on: !(F.d === 'dcshift' ? st.dc.shift : st.dc.premium) };
    }
  }
  if (L === 'price') {
    {
      F.fam = F.fam || 'party'; F.pct = F.pct == null ? 0.03 : F.pct;
      const s0 = FR.SKUS.find(s => s.fam === F.fam), el = s0.el * (st.flags.shock ? 0.4 : 1), nw = FR.noticeWeeks(st), just = FR.justified(st, F.fam);
      form += `<div class="cd"><h3>Product family</h3><div class="chips">${Object.entries(FR.FAMS).map(([k, v]) => chip(F.fam === k, `data-a="f" data-k="fam" data-v="${k}"`, v)).join('')}</div>
        <p class="mute">Current change: ${sgn(st.prices[F.fam])}. Customers need ${nw} weeks notice${st.flags.shock ? ' (shortened during the resin shock)' : ''}, so it applies from week ${w + nw}.${scn.priceLock && scn.priceLock.fam === F.fam ? ' ' + scn.priceLock.why : ''}</p></div>
        <div class="cd"><h3>Price change</h3>${optChips('pct', F.pct, [-0.05, -0.03, 0, 0.03, 0.05, 0.08, 0.1], sgn)}
        <p class="mute" style="margin-top:6px">Volume moves about ${Math.abs(el * 5).toFixed(1)}% for every 5% of price${st.flags.shock ? ' (muted because competitors face the same resin costs)' : ''}. ${just > 0 ? 'Resin adds about <b>' + pc(just, 0) + '</b> to this family\'s cost now; buyers accept that much, and punish anything above it.' : 'Buyers push back on increases with no cost behind them and move shelf space to competitors.'}</p></div>`;
      action = { type: 'price', fam: F.fam, pct: F.pct };
    }
  }
  if (L === 'sourcing') {
    F.src = F.src || 'spot'; F.lb = F.lb || 80000; F.n = F.n || 1;
    const r = st.resin;
    form += `<div class="cd dark"><h3 style="color:#fff">Resin position</h3><p class="mute">${n0(r.onHand)} lb on hand (${(r.onHand / FR.weeklyResinUse()).toFixed(1)} weeks) · price index ${r.index.toFixed(2)} · allocation ${Math.round(r.alloc * 100)}% of contract · scarce resin goes ${({ prorata: 'pro-rata', margin: 'to best margin per lb', party: 'to party cups' })[r.pri]}${r.lock ? ' · price locked to W' + r.lock.until : ''}${r.altFrom ? ' · alternate grade from W' + r.altFrom : ''}</p></div>`;
    form += opt(F, 'src', 'spot', 'Spot market buy', 'index +18%', 'Arrives next week, paid on delivery. Up to 120,000 lb.', '<span class="tag cg">Volume</span><span class="tag cb">Premium price</span>');
    if (F.src === 'spot') form += optChips('lb', F.lb, [40000, 80000, 120000], v => n0(v / 1000) + 'k lb');
    form += opt(F, 'src', 'railcars', 'Extra railcars at today\'s price', '190k lb each', 'Arrive next week, paid net 30. Silos hold 450k lb; extra sits in railcars at $1,050 per car a week.', '<span class="tag cg">Volume + price</span><span class="tag cb">Cash</span>');
    if (F.src === 'railcars') form += optChips('n', F.n, [1, 2, 3, 4], v => v + ' car' + (v > 1 ? 's' : ''));
    form += opt(F, 'src', 'lock', 'Lock contract price for 6 weeks', 'index +2%', 'Fixes the price of contract volume. Does not add volume.', '<span class="tag cg">Cost certainty</span>');
    form += opt(F, 'src', 'altgrade', 'Qualify an alternate resin grade', 'trial', 'Ready in 2 weeks. Adds about 12% of contract volume from a second supplier; cup scrap +1.5 points.', '<span class="tag cg">Volume</span><span class="tag cb">Scrap</span>');
    form += opt(F, 'src', 'resinpri', 'Set resin priority', 'rule', 'When resin runs short, decide which items get it.');
    if (F.src === 'resinpri') {
      F.pri = F.pri || (r.pri === 'prorata' ? 'margin' : 'prorata');
      const ml = FR.SKUS.map(s => s.short + ' $' + FR.marginPerLb(st, s).toFixed(2)).join(' · ');
      form += optChips('pri', F.pri, ['prorata', 'margin', 'party'], v => ({ prorata: 'Pro-rata', margin: 'Best margin/lb', party: 'Party cups first' })[v]) + `<p class="mute" style="font-size:13px">Margin per lb of resin: ${ml}</p>`;
    }
    action = F.src === 'spot' ? { type: 'spot', lb: F.lb } : F.src === 'railcars' ? { type: 'railcars', n: F.n } : F.src === 'resinpri' ? { type: 'resinpri', to: F.pri } : { type: F.src };
  }
  S._action = action;
  const err = action ? FR.validate(st, action) : null;
  return `<button class="link" data-a="back" style="align-self:flex-start;padding-left:0">← All levers</button><h2 style="font-size:22px">${LEVERS[L].n}</h2>${form}<div id="pv">${previewCard(action, err)}</div>
    <button class="btn" data-a="lock" ${err ? 'disabled' : ''}>${err ? esc(err) : 'Lock in · uses 1 action'}</button>`;
}

/* projection: quick expected-case first, then P10–P90 bands filled in after a moment */
function previewCard(action, err, bands) {
  if (!action || (err && !/No actions/.test(err))) return '';
  const st = S.st;
  let c;
  try { c = FR.compare(st, action, bands || 0); } catch (e) { return ''; }
  if (c.error) return '';
  const base = c.base, p = c.with;
  const row = ([k, label, show, dir]) => {
    const d = p[k] - base[k];
    const tag = Math.abs(d) < (k === 'profit' || k === 'cash' ? 500 : k === 'cpc' ? 0.005 : 0.0005) ? '<span class="mute t">no change</span>' : `<span class="t ${d * dir > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${DFMT[k](Math.abs(d))}</span>`;
    return `<div><small>${label}</small><strong>${show(p)}</strong>${tag}</div>`;
  };
  const band = c.band ? `<p style="font-size:13px;margin-top:6px">Likely range (8 in 10 outcomes): fill ${pc(c.band.fill.with[0])}–${pc(c.band.fill.with[1])}, profit ${M(c.band.profit.with[0])} to ${M(c.band.profit.with[1])}. Without it: fill ${pc(c.band.fill.base[0])}–${pc(c.band.fill.base[1])}.</p>` : '<p class="mute" style="font-size:13px;margin-top:6px" data-bands="1">Working out the likely range…</p>';
  return `<div class="cd dark"><h3 style="color:#fff">Projected end of scenario if you lock this in</h3><div class="kp">${KPIS.map(row).join('')}</div>
    ${c.note ? `<p style="margin-top:6px"><b>${esc(c.note)}</b></p>` : ''}${band}
    <p class="mute" style="font-size:13px">${action.type === 'fc' ? 'Both sides assume demand follows this new forecast, so you see what planning for it buys you.' : 'Expected case: demand follows your plan, no further changes, average breakdowns.'}</p></div>`;
}
let bandT;
function scheduleBands() {
  clearTimeout(bandT);
  if (!$('[data-bands]')) return;
  bandT = setTimeout(() => {
    const pv = $('#pv'); if (!pv || !S._action) return;
    const err = FR.validate(S.st, S._action);
    pv.innerHTML = previewCard(S._action, err, 16);
  }, 350);
}

function items() {
  const v = FR.skuView(S.st);
  return `<div class="sec">Items · cases</div>` + v.map(x => {
    const s = FR.sku(x.id), a = x.acc;
    const fva = a ? a.statWmape - a.wmape : 0;
    const accLine = a ? `<p style="font-size:13px;margin-top:6px">Your plan's error (WMAPE): <b>${pc(a.wmape, 0)}</b> vs statistical ${pc(a.statWmape, 0)} · ${Math.abs(fva) < 0.005 ? 'no overrides yet' : `<span class="${fva > 0 ? 'up' : 'dn'}">${fva > 0 ? '✓ your overrides helped' : '✗ your overrides hurt'} ${pc(Math.abs(fva), 0)}</span>`} · bias <span class="${Math.abs(a.bias) > 0.08 ? 'dn' : ''}">${a.bias >= 0 ? 'over' : 'under'} ${pc(Math.abs(a.bias), 0)}</span>${a.suggestSS != null ? ' · suggested safety stock ' + a.suggestSS + ' wk' : ''}</p>` : '<p class="mute" style="font-size:13px;margin-top:6px">Forecast accuracy appears after week 1.</p>';
    return `<div class="cd"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${x.name}</h3><span class="tag ${x.cover < 0.8 || x.cover > 2.5 ? 'cb' : 'cg'}">${x.cover < 0.8 ? '✗ ' : x.cover > 2.5 ? '! ' : '✓ '}${x.cover.toFixed(1)} wk cover</span></div>
      <table><tr><th>On hand</th><th>Plan this wk</th><th>Safety stock</th><th>Last fill</th></tr><tr><td>${n0(x.onHand)}</td><td>${n0(x.fc)}${Math.abs(x.fc - x.stat) > 1 ? `<br><span class="mute">stat ${n0(x.stat)}</span>` : ''}</td><td>${x.ss} wk</td><td>${x.lastFill == null ? '–' : pc(x.lastFill)}</td></tr></table>
      ${accLine}
      <p class="mute" style="font-size:13px">${s.grp === 'cup' ? 'Cup lines' : 'Foam line'} · $${x.price.toFixed(2)}/case · margin $${x.margin.toFixed(2)} ($${x.marginLb.toFixed(2)}/lb resin) · swing ±${Math.round(s.cv * 100)}% · ${Math.round(s.retail * 100)}% retail${x.backlog > 1 ? ' · backorder ' + n0(x.backlog) : ''}${x.prebuild ? ' · pre-build ' + n0(x.prebuild.qty) + ' until W' + x.prebuild.until : ''}</p>${x.intel ? `<p style="font-size:13px"><b>Customer read:</b> ${x.intel.note}</p>` : ''}</div>`;
  }).join('');
}

function plRows(src, weeks) {
  const g = k => src.reduce((a, h) => a + (h[k] || 0), 0);
  return [
    ['Revenue', g('revenue')], ['Fines & chargebacks', -g('fines')], ['Materials & energy (incl. co-pack)', -g('cogsVar')], ['Plant labor', -g('labor')], ['Plant overhead', -weeks * FR.K.overhead],
    ['Maintenance & training', -g('maint') - g('training')], ['Freight', -g('freight')], ['DC shift, storage & handling', -g('dcCost') - g('storage') - g('handling') - g('railFee')], ['Inventory carrying cost', -g('holding')]
  ];
}
function pl() {
  const st = S.st, H = st.history; const t = FR.totals(H);
  if (!t) return '<div class="cd"><h3>P&amp;L</h3><p class="mute">Appears after your first week.</p></div>';
  const last = H[H.length - 1];
  const rows = plRows(H, H.length);
  return `<div class="cd"><h3>Scenario to date · ${H.length} week${H.length > 1 ? 's' : ''}</h3><table>${rows.map(r => `<tr><td>${r[0]}</td><td>${M(r[1])}</td></tr>`).join('')}
      <tr><td><b>Operating profit (scored)</b></td><td><b>${M(t.profit)}</b></td></tr></table>
      <p class="mute" style="font-size:13px;margin-top:6px">Finance's standard-cost gross profit: ${M(t.gp)} (${pc(t.gm)} margin). It parks labor and overhead in inventory, so building stock flatters it; the scored profit does not. Lost sales: ${n0(t.lostCases)} cases, about ${M(t.lostMargin)} of margin.</p></div>
   <div class="cd"><h3>Last week's money</h3>${bridge(last)}</div>
   <div class="cd"><h3>Cash</h3><p>${M(last.cash)} now, from ${M(FR.K.startCash)} at the start. Last week ${M(last.cashIn)} came in from customers and ${M(last.cashOut)} went out.</p><p class="mute" style="font-size:13px">Inventory is worth ${M(last.invValue)} at standard${st.resin.onHand ? ', plus ' + M(st.resin.onHand * st.resin.avgCost) + ' of resin' : ''}. Customers pay about 4 weeks after you ship, so a strong week shows up in cash a month later.</p></div>`;
}
function bridge(r) {
  const items = plRows([r], 1);
  const mx = Math.max(...items.map(i => Math.abs(i[1]))) || 1;
  return items.filter(i => Math.abs(i[1]) >= 1).map(([l, v]) => `<div class="mrow"><span>${l.replace(' (incl. co-pack)', '').replace('DC shift, storage & handling', 'DC & storage').replace('Inventory carrying cost', 'Carrying cost').replace('Maintenance & training', 'Maint. & training').replace('Fines & chargebacks', 'Fines')}</span><div class="meter"><i style="width:${Math.min(100, Math.abs(v) / mx * 100)}%;background:${v > 0 ? 'var(--good)' : 'var(--bad)'}"></i></div><b>${M(v)}</b></div>`).join('') + `<div class="mrow"><span><b>Op. profit</b></span><div></div><b>${M(r.profit)}</b></div>`;
}

function results() {
  const r = S.result, st = S.st, scn = FR.scnOf(st);
  const prev = st.history[r.week - 2] || null;
  const grp = (g, n) => { const G = r.groups[g]; const bits = [pc(G.util, 0) + ' utilized']; if (G.brk) bits.push(G.brk + 'h breakdown'); if (G.rebuild) bits.push(G.rebuild + 'h rebuild'); if (G.pm) bits.push(G.pm + 'h maintenance'); return n + ' ' + bits.join(', '); };
  return top('Week ' + r.week + ' results', scn.name, `<span class="pill l">${pc(r.fill)} fill</span>`) + `<div class="main" id="main">
    ${kpiGrid(r, prev)}
    <div class="cd"><h3>What happened</h3><table><tr><th>Item</th><th>Demand</th><th>Plan</th><th>Shipped</th><th>Fill</th></tr>${FR.SKUS.map(s => { const x = r.skus[s.id]; return `<tr><td>${s.short}</td><td>${n0(x.demand)}</td><td>${n0(x.plan)}</td><td>${n0(x.shipped)}</td><td class="${x.fill < 0.97 ? 'dn' : ''}">${x.fill < 0.97 ? '✗ ' : ''}${pc(x.fill, 0)}</td></tr>`; }).join('')}</table>
    <p class="mute" style="font-size:13px;margin-top:6px">${grp('cup', 'Cup lines')} · ${grp('foam', 'foam line')} · DC ${n0(r.pallets)} of ${r.warehouse} pallets${r.lateFrac > 0.01 ? ' · ' + pc(r.lateFrac, 0) + ' shipped late at the docks' : ''}${r.resinLimited ? ' · <b>resin ran out</b>' : ''}</p></div>
    <div class="cd"><h3>Where the money went</h3>${bridge(r)}</div>
    <div class="coach"><div class="av">M</div><div><b>Coach Maya</b><ul>${r.coach.map(c => `<li>${c}</li>`).join('')}</ul></div></div>
    ${r.actions.length ? `<div class="cd"><h3>Your decisions</h3>${r.actions.map(a => `<div>• ${a}</div>`).join('')}</div>` : ''}
    ${!st.done && st.news.length ? `<div class="cd news"><small>Heads up for week ${st.week}</small><h3 style="color:#fff;margin-top:4px">${st.news[0].title}</h3></div>` : ''}
    <button class="btn" data-a="next">${st.done ? 'See final score' : 'Go to week ' + st.week}</button>
  </div>`;
}

function badges(st, sc) {
  const t = sc.t, T = sc.T, b = [];
  if (t.fines < 1) b.push(['Zero fines', 'No OTIF fines or chargebacks']);
  if (t.fill >= 0.99) b.push(['Full truck', '99%+ fill rate']);
  if (t.invDays <= T.invDays - 2) b.push(['Lean machine', 'Inventory well under target']);
  if (t.cash >= T.cash + 150000) b.push(['Cash king', 'Beat the cash target by $150k+']);
  if (st.scn === 's2' && t.fill >= 0.95) b.push(['Surge survivor', 'Held 95% through the feature']);
  if (st.scn === 's3' && t.profit >= T.profit) b.push(['Resin wrangler', 'Protected profit through the storm risk']);
  if (st.scn === 's4' && st.rel && st.rel.rebuildWeek != null && st.rel.rebuildWeek <= 3) b.push(['Root cause', 'Fixed line 2 early instead of living with it']);
  return b;
}
function lesson(st, sc) {
  const H = st.history, t = sc.t, T = sc.T;
  if (t.fill * 100 < T.fill) {
    const worst = H.slice().sort((a, b) => a.fill - b.fill)[0];
    return `Your worst week was week ${worst.week} at ${pc(worst.fill)} fill. ${worst.coach[0]}`;
  }
  if (t.invDays > T.invDays) return 'Service was fine, but you carried more inventory than needed. Safety stock should follow each item\'s forecast error, not a blanket number.';
  if (t.profit < T.profit) return 'You served customers, but the way you bought capacity, materials or price ate the profit. Compare what each fix cost with the margin it protected.';
  return 'Balanced run. Next time, try spending fewer actions on items that were already healthy.';
}
function score() {
  const st = S.st, sc = FR.score(st), scn = FR.scnOf(st), T = sc.T;
  const code = st.scn.toUpperCase() + '-' + st.seed;
  const row = (l, p, f) => `<div class="mrow"><span>${l}</span><div class="meter"><i style="width:${Math.round(p.s)}%;background:${p.hit ? 'var(--good)' : 'var(--bad)'}"></i></div><b class="${p.hit ? 'up' : 'dn'}">${p.hit ? '✓' : '✗'} ${f(p.v)}</b></div>`;
  const gapNote = [];
  if (sc.parts.cash.gated) gapNote.push('Fill finished more than 2 points under target, so inventory and cash earned little credit: running out is not lean.');
  if (sc.t.relCost > 0) gapNote.push('Line 2 was still failing at the end. About ' + n0(st.endCheck.relHours) + ' hours of stops expected over the next 4 weeks cost ' + M(sc.t.relCost) + ' of profit.');
  if (!sc.parts.profit.hit) gapNote.push('Profit missed by ' + M(T.profit - sc.parts.profit.v) + '.');
  const bd = badges(st, sc);
  return top('Scenario complete', scn.name, `<span class="pill r">${code}</span>`) + `<div class="main" id="main">
    <div class="cd" style="text-align:center">${stars(sc.stars)}<h2 style="font-size:40px;margin:4px 0">${n0(sc.total)}</h2><span class="mute">out of 10,000</span></div>
    ${st.storm != null ? `<div class="cd"><p>${st.storm ? 'The storm hit this time: resin got scarce and expensive.' : 'The storm missed this time: resin got cheaper, and targets were tightened to match.'} The same code always gives the same weather; a new seed may not.</p></div>` : ''}
    <div class="cd"><h3>Against targets</h3>
      ${row('Fill ' + T.fill + '%', sc.parts.fill, v => v.toFixed(1) + '%')}${row('OTIF ' + T.otif + '%', sc.parts.otif, v => v.toFixed(1) + '%')}
      ${row('Profit ' + M(T.profit), sc.parts.profit, v => M(v))}${row('Cost ≤$' + T.cpc, sc.parts.cpc, v => '$' + v.toFixed(2))}
      ${row('Inv ≤' + T.invDays + ' d', sc.parts.invDays, v => v.toFixed(1))}${row('Cash ' + M(T.cash), sc.parts.cash, v => M(v))}
      <p class="mute" style="font-size:13px">Bar length is points earned for that measure. ${gapNote.join(' ')}${st.endCheck && st.endCheck.short > 1 ? ` You ended ${n0(st.endCheck.short)} cases short of next week's needs; that counted against fill.` : ''}</p></div>
    ${bd.length ? `<div class="cd"><h3>Badges</h3>${bd.map(b => `<span class="tag cg">${b[0]}</span>`).join('')}<p class="mute" style="font-size:13px;margin-top:4px">${bd.map(b => b[1]).join(' · ')}</p></div>` : ''}
    <div class="coach"><div class="av">M</div><div><b>The lesson</b><br>${lesson(st, sc)}</div></div>
    <div class="cd"><h3>Challenge a friend</h3><p class="mute">Send this code. They get the same demand, breakdowns and surprises.</p><div style="display:flex;gap:8px;align-items:center"><span class="big" style="text-align:left;flex:1">${code}</span><button class="btn k" style="width:auto;padding:0 18px" data-a="copy" data-c="${code}">Copy</button></div></div>
    <button class="btn" data-a="replay">Replay with the same demand</button>
    <button class="btn k" data-a="newseed">Play with new demand</button>
    <button class="btn g" data-a="home">Home</button>
  </div>`;
}

/* ---------- render & events ---------- */
function render() {
  const scrollY = $('#main') ? $('#main').scrollTop : 0;
  let html = '';
  if (S.screen === 'home') html = home();
  else if (S.screen === 'brief') html = brief();
  else if (S.screen === 'game') html = game();
  else if (S.screen === 'results') html = results();
  else if (S.screen === 'score') html = score();
  const key = S.screen + S.tab + S.lever;
  app.classList.toggle('anim', S._lastScreen !== key);
  const changed = S._lastScreen !== key; S._lastScreen = key;
  app.innerHTML = html + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : '');
  const m = $('#main'); if (m) m.scrollTop = changed ? 0 : scrollY;
  scheduleBands();
  const hashFor = S.st && S.screen !== 'home' ? 'challenge-' + S.st.scn + '-' + S.st.seed : S.screen === 'brief' ? 'challenge-' + S.pendingScn + '-' + S.pendingSeed : '';
  try { if (('#' + hashFor) !== location.hash && (hashFor || location.hash)) history.replaceState(null, '', hashFor ? '#' + hashFor : location.pathname + location.search); } catch (e) { /* sandboxed */ }
}

function startGame(scn, seed) { S.st = FR.newGame(scn, seed); saveGame(); go({ screen: 'game', tab: 'tower', lever: null, form: {}, result: null, confirmEnd: false }); }
function newSeed() { return 10000 + Math.floor(Math.random() * 89999); }

app.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a !== 'end' && S.confirmEnd) { S.confirmEnd = false; const eb = $('.tab.end'); if (eb && a !== 'tab') { eb.classList.remove('warn'); eb.textContent = 'End week ' + S.st.week; } }
  if (a === 'brief') go({ screen: 'brief', pendingScn: b.dataset.s, pendingSeed: newSeed(), st: null });
  if (a === 'resume') { const sv = store.get().save; if (sv) { S.st = sv; go({ screen: 'game', tab: 'tower', lever: null, form: {} }); } }
  if (a === 'home') go({ screen: 'home', st: null, result: null });
  if (a === 'start') {
    const sv = store.get().save;
    const same = sv && !sv.done && sv.scn === S.pendingScn && sv.seed === S.pendingSeed;
    if (sv && !sv.done && !same && !S.confirmNew) { S.confirmNew = true; b.textContent = 'Replace your saved game? Tap again'; return; }
    S.confirmNew = false;
    if (same) { S.st = sv; go({ screen: 'game', tab: 'tower', lever: null, form: {} }); }
    else startGame(S.pendingScn, S.pendingSeed);
  }
  if (a === 'tab') go({ tab: b.dataset.t });
  if (a === 'lever') go({ lever: b.dataset.l, form: {} });
  if (a === 'back') go({ lever: null, form: {} });
  if (a === 'f') {
    const k = b.dataset.k; let v = b.dataset.v; if (b.dataset.num) v = +v;
    const F = Object.assign({}, S.form, { [k]: v });
    if (k === 'sku' && S.lever === 'inventory') F.weeks = null;
    if (k === 'group') { F.mode = null; F.every = null; }
    if (k === 'sub') { F.to = null; F.m = null; F.d = null; }
    go({ form: F });
  }
  if (a === 'lock') {
    const err = FR.apply(S.st, S._action);
    if (err) toast(err);
    else { const t = S.st.log[S.st.log.length - 1].text; saveGame(); go({ form: {}, lever: null, tab: 'tower' }); toast('Locked in: ' + t); }
  }
  if (a === 'undo') { const u = FR.undo(S.st); if (u) { S.st = u; saveGame(); go({}); toast('Undone'); } }
  if (a === 'end') {
    if (S.st.actionsLeft > 0 && !S.confirmEnd) { S.confirmEnd = true; b.classList.add('warn'); b.textContent = `End with ${S.st.actionsLeft} unused?`; return; }
    S.confirmEnd = false;
    const r = FR.endWeek(S.st); saveGame();
    go({ screen: 'results', result: r, lever: null, form: {} });
  }
  if (a === 'next') {
    if (S.st.done) {
      const sc = FR.score(S.st), P = store.get(), prev = P.best[S.st.scn];
      if (!S.st._scored) {
        if (!prev || sc.total > prev.score) P.best[S.st.scn] = { score: sc.total, stars: Math.max(sc.stars, prev ? prev.stars : 0) };
        else if (sc.stars > prev.stars) prev.stars = sc.stars;
        P.xp += Math.round(sc.total / 10) + sc.stars * 150; P.save = null; S.st._scored = true; store.set(P);
      }
      go({ screen: 'score' });
    } else go({ screen: 'game', tab: 'tower' });
  }
  if (a === 'replay') startGame(S.st.scn, S.st.seed);
  if (a === 'newseed') go({ screen: 'brief', pendingScn: S.st.scn, pendingSeed: newSeed(), st: null });
  if (a === 'copy') { const c = b.dataset.c; const msg = 'Fill Rate challenge ' + c + ': can you beat my score? ' + location.href.split('#')[0] + '#challenge-' + c.toLowerCase(); Promise.resolve().then(() => navigator.clipboard.writeText(msg)).then(() => toast('Copied your challenge link'), () => toast('Copy blocked. Your code is ' + c)); }
});
/* sliders update only their label and the preview, so focus and scroll stay put */
app.addEventListener('input', e => {
  if (e.target.id === 'pct') { S.form.pct = +e.target.value / 100; e.target.nextElementSibling.textContent = sgn(S.form.pct); S._action = Object.assign({}, S._action, { pct: S.form.pct }); schedulePreview(); }
  if (e.target.id === 'ssw') { S.form.weeks = +e.target.value; e.target.nextElementSibling.textContent = (+e.target.value).toFixed(1) + ' wk'; S._action = Object.assign({}, S._action, { weeks: +(+e.target.value).toFixed(1) }); schedulePreview(); }
});
let pvT;
function schedulePreview() {
  clearTimeout(pvT);
  pvT = setTimeout(() => {
    const err = FR.validate(S.st, S._action);
    const pv = $('#pv'); if (pv) pv.innerHTML = previewCard(S._action, err);
    const lb = $('[data-a="lock"]'); if (lb) { lb.disabled = !!err; lb.textContent = err || 'Lock in · uses 1 action'; }
    scheduleBands();
  }, 160);
}
app.addEventListener('submit', e => {
  e.preventDefault();
  const m = /^\s*(S[1-4])\s*-\s*(\d{1,9})\s*$/i.exec($('#code').value || '');
  if (!m) { toast('Codes look like S2-48213'); return; }
  go({ screen: 'brief', pendingScn: m[1].toLowerCase(), pendingSeed: +m[2], st: null });
});

function boot(d) {
  d = d || {};
  if (d.screen) { Object.assign(S, d); }
  else {
    const m = /^#challenge-(s[1-4])-(\d{1,9})$/i.exec(location.hash);
    const sv = store.get().save;
    if (m && sv && sv.v === 2 && !sv.done && sv.scn === m[1].toLowerCase() && sv.seed === +m[2]) Object.assign(S, { screen: 'game', st: sv, tab: 'tower' });
    else if (m) Object.assign(S, { screen: 'brief', pendingScn: m[1].toLowerCase(), pendingSeed: +m[2] });
  }
  if (S.st && S.st.v !== 2) S.st = null;
  if ((S.screen === 'game' || S.screen === 'results' || S.screen === 'score') && !S.st) S.screen = 'home';
  render();
}
hot && hot.ready ? hot.ready(boot) : boot(hot && hot.data);
window.__S = () => S;
}
