/* Fill Rate UI. Renders screens from game state; all game logic lives in engine.js. */
{
const FR = window.FR;
const $ = s => document.querySelector(s);
const app = $('#app');
const n0 = x => Math.round(x).toLocaleString('en-US');
const pc = (x, d = 1) => (x * 100).toFixed(d) + '%';
const M = FR.money;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LEVERS = {
  forecast: { n: 'Forecast', i: 'F', d: 'Override the statistical forecast or ask the customer for a read' },
  inventory: { n: 'Inventory', i: 'I', d: 'Safety stock, pre-builds and overflow storage' },
  labor: { n: 'Labor & capacity', i: 'L', d: 'Weekend overtime or a temp weekend crew' },
  price: { n: 'Price', i: 'P', d: 'Price changes and surcharges, with 2 weeks notice' },
  sourcing: { n: 'Resin sourcing', i: 'R', d: 'Spot buys, railcars, price locks and alternate grades' }
};
const KPIS = [
  ['fill', 'Fill rate', x => pc(x.fill), 1, 'fill', v => v * 100],
  ['otif', 'OTIF', x => pc(x.otif), 1, 'otif', v => v * 100],
  ['invDays', 'Inv. days', x => x.invDays.toFixed(1), -1, 'invDays', v => v],
  ['cpc', 'Cost/case', x => '$' + x.cpc.toFixed(2), -1, 'cpc', v => v],
  ['gp', 'Gross profit', x => M(x.gp), 1, 'gp', v => v],
  ['cash', 'Cash', x => M(x.cash), 1, 'cash', v => v]
];

/* ---------- persistent progress (this browser only) ---------- */
const store = {
  get() { try { return JSON.parse(localStorage.getItem('fillrate.v1')) || { best: {}, xp: 0 }; } catch (e) { return { best: {}, xp: 0 }; } },
  set(v) { try { localStorage.setItem('fillrate.v1', JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
};

/* ---------- UI state ---------- */
let S = { screen: 'home', st: null, tab: 'tower', lever: null, form: {}, result: null, pendingSeed: null, pendingScn: null, toast: null };
const hot = window.claude && window.claude.hot;
if (hot) hot.snapshot(() => ({ screen: S.screen, st: S.st, tab: S.tab, lever: S.lever, form: S.form, result: S.result, pendingSeed: S.pendingSeed, pendingScn: S.pendingScn }));

function go(patch) { Object.assign(S, patch); render(); }
function toast(t) { S.toast = t; render(); clearTimeout(toast.h); toast.h = setTimeout(() => { S.toast = null; render(); }, 2600); }

/* ---------- small renderers ---------- */
const top = (title, sub, pill) => `<div class="top"><div><h1>${title}</h1>${sub ? `<small>${sub}</small>` : ''}</div>${pill || ''}</div>`;
const stars = k => `<span class="stars" aria-label="${k} of 3 stars">${[0, 1, 2].map(i => `<span class="${i < k ? '' : 'off'}">★</span>`).join('')}</span>`;
function level(xp) { const L = [['Analyst', 0], ['Planner', 1500], ['Supply manager', 6000], ['Director', 14000], ['VP supply chain', 26000]]; let i = 0; while (i + 1 < L.length && xp >= L[i + 1][1]) i++; return { name: L[i][0], n: i + 1 }; }
function deltaTag(cur, prev, dir, fmt) {
  if (prev == null) return '';
  const d = cur - prev; if (Math.abs(d) < 1e-9) return '<span class="mute t">–</span>';
  const good = d * dir > 0;
  return `<span class="t ${good ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${fmt(Math.abs(d))}</span>`;
}
function kpiGrid(x, prev, T) {
  const f = {
    fill: v => (v * 100).toFixed(1), otif: v => (v * 100).toFixed(1), invDays: v => v.toFixed(1), cpc: v => v.toFixed(2), gp: v => M(v), cash: v => M(v)
  };
  return `<div class="kp">${KPIS.map(([k, label, show, dir]) => {
    const hit = T ? (dir > 0 ? (k === 'fill' || k === 'otif' ? x[k] * 100 >= T[k] : x[k] >= T[k]) : x[k] <= T[k]) : null;
    return `<div><small>${label}</small><strong>${show(x)}</strong>${prev !== undefined ? deltaTag(x[k], prev && prev[k], dir, f[k]) : ''}${T && k !== 'gp' && k !== 'cash' ? `<span class="t ${hit ? 'up' : 'dn'}" style="display:block">${hit ? 'on target' : 'target ' + (k === 'fill' || k === 'otif' ? T[k] + '%' : k === 'cpc' ? '$' + T[k] : '≤' + T[k])}</span>` : ''}</div>`;
  }).join('')}</div>`;
}

function outlookSvg(rows, label) {
  const W = 320, H = 132, max = Math.max(...rows.map(r => Math.max(r.plan, r.cap, r.demand || 0))) * 1.08 || 1;
  const bw = W / rows.length;
  const y = v => 102 - v / max * 86;
  let g = '';
  rows.forEach((r, i) => {
    const x = i * bw + bw * 0.18, w = bw * 0.64;
    const isPast = r.shipped != null, now = S.st && r.w === S.st.week;
    const v = isPast ? r.demand : r.plan;
    g += `<rect x="${x}" y="${y(v)}" width="${w}" height="${102 - y(v)}" rx="3" fill="${isPast ? '#e9e1d8' : now ? '#d92b2b' : '#f2a3a3'}"/>`;
    if (isPast) g += `<rect x="${x}" y="${y(r.shipped)}" width="${w}" height="${102 - y(r.shipped)}" rx="3" fill="#1c1917" opacity=".75"/>`;
    g += `<line x1="${i * bw + 2}" x2="${(i + 1) * bw - 2}" y1="${y(r.cap)}" y2="${y(r.cap)}" stroke="#2457e6" stroke-width="2.5"/>`;
    g += `<text x="${i * bw + bw / 2}" y="120" font-size="13" text-anchor="middle" fill="${now ? '#d92b2b' : '#6b625b'}" font-weight="${now ? 700 : 400}">W${r.w}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${label}">${g}</svg>`;
}

/* ---------- screens ---------- */
function home() {
  const P = store.get(), L = level(P.xp);
  const cards = FR.SCENARIOS.map((s, i) => {
    const b = P.best[s.id];
    return `<button class="lk" data-a="brief" data-s="${s.id}"><span class="ic">${i + 1}</span><span style="flex:1"><b>${s.name}</b><span>${s.tier} · ${s.weeks} weeks · ${s.levers.length} lever menus</span>${b ? `<br><span style="color:#f2b705;font-size:16px">${'★'.repeat(b.stars)}<span style="color:#d8cec4">${'★'.repeat(3 - b.stars)}</span></span> <span>best ${n0(b.score)}</span>` : i === 0 ? '<br><span style="color:var(--red);font-weight:700">Start here</span>' : ''}</span></button>`;
  }).join('');
  const locked = [['Line 3 goes down', 'Phase 2'], ['The foam ban', 'Phase 2'], ['SKU sprawl', 'Phase 2']].map(([n, p]) => `<div class="lk" style="opacity:.6"><span class="ic k">·</span><span><b>${n}</b><span>Coming in ${p}</span></span></div>`).join('');
  return top('Fill Rate', 'Arrow &amp; Duet Cup Co. · supply chain sim', `<span class="pill r">Lv ${L.n} · ${L.name}</span>`) + `<div class="main">
    <div class="cd dark"><h3>You run planning for a cup plant</h3><p class="mute">Two cup thermoform lines, one foam line, one DC, five items. Each week you get 3 actions. Keep customers served without burning cash or margin.</p></div>
    <div class="sec">Scenarios</div>${cards}${locked}
    <div class="cd"><h3>Have a challenge code?</h3><p class="mute">A friend's code gives you the exact same demand and surprises.</p>
      <form id="cform" style="display:flex;gap:8px"><input id="code" type="text" placeholder="S2-48213" aria-label="Challenge code" autocomplete="off"><button class="btn k" style="width:auto;padding:0 18px">Play</button></form></div>
    <details class="cd"><summary>How scoring works</summary><p class="mute" style="margin-top:6px">Six measures are scored against the scenario's targets: fill rate 20%, OTIF 15%, gross profit 25%, cost per case 15%, inventory days 15%, ending cash 10%. Hitting a target earns 70 of 100 points for that measure; beating it earns more. One star each for service (fill and OTIF), finance (gross profit and cost per case) and working capital (inventory days and cash).</p></details>
    <p class="mute" style="font-size:13px;text-align:center">Arrow &amp; Duet is a fictional company. Numbers are realistic placeholders.</p>
  </div>`;
}

function brief() {
  const scn = FR.SCENARIOS.find(s => s.id === S.pendingScn);
  const T = scn.targets;
  const row = (l, w, v, c) => `<div class="mrow"><span>${l}</span><div class="meter"><i style="width:${w}%;background:${c}"></i></div><b>${v}</b></div>`;
  return top(scn.name, `Starts week of ${scn.startLabel} · ${scn.weeks} weeks`, `<span class="pill l">Seed ${S.pendingSeed}</span>`) + `<div class="main">
    ${plantArt(scn)}
    <div class="cd"><h3>The situation</h3><p>${scn.story}</p></div>
    <div class="cd"><h3>Targets for the whole scenario</h3>
      ${row('Fill rate', T.fill, '≥' + T.fill + '%', 'var(--red)')}${row('OTIF', T.otif, '≥' + T.otif + '%', 'var(--red)')}
      ${row('Gross profit', 70, '≥' + M(T.gp), 'var(--blue)')}${row('Cost/case', 60, '≤$' + T.cpc.toFixed(2), 'var(--blue)')}
      ${row('Inv. days', T.invDays * 3, '≤' + T.invDays, 'var(--ink)')}${row('Ending cash', 70, '≥' + M(T.cash), 'var(--ink)')}</div>
    <div class="cd"><h3>Planner's note</h3><p class="mute">${scn.hint}</p><div>${scn.levers.map(l => `<span class="tag cn">${LEVERS[l].n}</span>`).join('')}</div></div>
    <button class="btn" data-a="start">Start week 1</button>
    <button class="btn g" data-a="home">Back</button>
  </div>`;
}
function plantArt(scn) {
  const truck = `<rect x="186" y="70" width="80" height="28" rx="3" fill="#fff"/><rect x="186" y="70" width="20" height="28" fill="#d92b2b"/><circle cx="198" cy="100" r="6" fill="#1c1917"/><circle cx="252" cy="100" r="6" fill="#1c1917"/><path d="M220 76 l5 16 h10 l5 -16z" fill="#d92b2b"/>`;
  const extra = scn.id === 's3' ? `<path d="M232 14 a18 18 0 1 1 -1 0" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 6"/><circle cx="232" cy="32" r="5" fill="#fff"/>` : scn.id === 's2' ? `<g fill="#fff"><circle cx="220" cy="24" r="2.5"/><circle cx="232" cy="16" r="2.5"/><circle cx="244" cy="26" r="2.5"/><circle cx="232" cy="30" r="2"/></g><g stroke="#fff" stroke-width="2"><path d="M232 16 v-8 M220 24 l-6 -4 M244 26 l6 -3"/></g>` : `<circle cx="236" cy="28" r="14" fill="#fff3c4"/>`;
  return `<svg viewBox="0 0 300 112" width="100%" role="img" aria-label="Plant and truck"><rect width="300" height="112" rx="16" fill="${scn.id === 's3' ? '#7d8796' : '#ffd9cf'}"/>${extra}<rect x="18" y="46" width="152" height="52" fill="#e9e1d8"/><path d="M18 46 l25 -16 v16 l25 -16 v16 l25 -16 v16 l25 -16 v16 l25 -16 v16" fill="#d3c8bc"/><rect x="130" y="18" width="12" height="30" fill="#b9aca0"/><rect x="30" y="62" width="34" height="36" fill="#a81d1d"/><rect x="74" y="62" width="34" height="36" fill="#a81d1d"/><rect x="118" y="62" width="34" height="36" fill="#a81d1d"/><text x="26" y="40" font-size="13" font-weight="700" fill="#1c1917">Arrow &amp; Duet · Plant 2</text>${truck}</svg>`;
}

function game() {
  const st = S.st, scn = FR.scnOf(st);
  const head = top(scn.name, `Week ${st.week} of ${st.weeks}${scn.startLabel ? '' : ''}`, `<span class="pill ${st.actionsLeft ? '' : 'r'}">${st.actionsLeft} action${st.actionsLeft === 1 ? '' : 's'} left</span>`);
  let body = '';
  if (S.tab === 'tower') body = tower();
  if (S.tab === 'levers') body = S.lever ? leverScreen() : leverList();
  if (S.tab === 'items') body = items();
  if (S.tab === 'pl') body = pl();
  const tb = (k, l) => `<button class="tab ${S.tab === k ? 'on' : ''}" data-a="tab" data-t="${k}">${l}</button>`;
  return head + `<div class="main" id="main">${body}</div><nav class="tabs">${tb('tower', 'Tower')}${tb('levers', 'Levers')}${tb('items', 'Items')}${tb('pl', 'P&amp;L')}<button class="tab end" data-a="end">End week ${st.week}</button></nav>`;
}

function tower() {
  const st = S.st, scn = FR.scnOf(st), H = st.history;
  const last = H[H.length - 1], prev = H[H.length - 2];
  const tot = FR.totals(H);
  const ol = FR.outlook(st);
  const news = st.news.map(x => `<div class="cd news"><small>This week</small><h3 style="color:#fff;margin:4px 0">${x.title}</h3>${x.body}</div>`).join('');
  const al = FR.alerts(st);
  const acts = st.log.filter(l => l.week === st.week);
  const gapCup = ol.cup.filter(r => r.w >= st.week && r.plan > r.cap).map(r => 'W' + r.w);
  return `${news}
    ${last ? `<div class="sec">Last week</div>${kpiGrid(last, prev || null)}` : `<div class="cd"><h3>Week 1</h3><p class="mute">No results yet. Check the outlook and items, use up to 3 actions, then end the week.</p></div>`}
    ${tot && H.length > 1 ? `<div class="cd"><h3>Scenario to date</h3><table><tr><th></th><th>Now</th><th>Target</th></tr>${[['Fill rate', pc(tot.fill), scn.targets.fill + '%'], ['OTIF', pc(tot.otif), scn.targets.otif + '%'], ['Gross profit', M(tot.gp), M(scn.targets.gp) + ' total'], ['Inv. days', tot.invDays.toFixed(1), '≤' + scn.targets.invDays]].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</table></div>` : ''}
    <div class="cd"><h3>Cup lines · plan vs capacity</h3>${outlookSvg(ol.cup, 'Cup lines plan versus capacity by week')}
      <p class="mute" style="font-size:13px"><span style="color:#d92b2b">■</span> your plan forecast <span style="color:#2457e6">━</span> capacity with current shifts <span style="color:#1c1917">■</span> shipped · past weeks show demand in grey.</p>
      ${gapCup.length ? `<p><b>Plan exceeds capacity in ${gapCup.join(', ')}.</b> Production made this week ships next week.</p>` : '<p class="mute">Production made this week ships next week.</p>'}</div>
    <div class="cd"><h3>Foam line · plan vs capacity</h3>${outlookSvg(ol.foam, 'Foam line plan versus capacity by week')}</div>
    ${al.length ? `<div class="cd dark"><h3 style="color:#fff">${al.length} alert${al.length > 1 ? 's' : ''}</h3>${al.map(a => `<div>• ${a}</div>`).join('')}</div>` : ''}
    ${last ? `<div class="coach"><div class="av">M</div><div><b>Coach Maya on last week</b><ul>${last.coach.map(c => `<li>${c}</li>`).join('')}</ul></div></div>` : ''}
    <div class="cd"><h3>This week's decisions</h3>${acts.length ? acts.map(a => `<div class="log"><span>${a.text}</span></div>`).join('') + `<button class="link" data-a="undo">Undo last</button>` : '<p class="mute">None yet. Open Levers to act.</p>'}</div>`;
}

function leverList() {
  const scn = FR.scnOf(S.st);
  return `<div class="sec">Lever menus · each change uses 1 action</div>` + Object.keys(LEVERS).map(k => {
    const on = scn.levers.includes(k);
    return `<button class="lk" ${on ? `data-a="lever" data-l="${k}"` : 'disabled'} style="${on ? '' : 'opacity:.5'}"><span class="ic ${on ? '' : 'k'}">${LEVERS[k].i}</span><span><b>${LEVERS[k].n}</b><span>${on ? LEVERS[k].d : 'Not available in this scenario'}</span></span></button>`;
  }).join('');
}

/* ---- lever forms ---- */
function skuChips(sel, grp) { return `<div class="chips">${FR.SKUS.filter(s => !grp || s.grp === grp).map(s => `<button class="chip ${sel === s.id ? 'on' : ''}" data-a="f" data-k="sku" data-v="${s.id}">${s.short}</button>`).join('')}</div>`; }
function weekChips(key, sel, from, to) { let h = ''; for (let w = from; w <= to; w++) h += `<button class="chip ${sel === w ? 'on' : ''}" data-a="f" data-k="${key}" data-v="${w}" data-num="1">W${w}</button>`; return `<div class="chips">${h}</div>`; }
function optChips(key, sel, list, fmt) { return `<div class="chips">${list.map(v => `<button class="chip ${sel === v ? 'on' : ''}" data-a="f" data-k="${key}" data-v="${v}" ${typeof v === 'number' ? 'data-num="1"' : ''}>${fmt ? fmt(v) : v}</button>`).join('')}</div>`; }

function leverScreen() {
  const st = S.st, F = S.form, L = S.lever, w = st.week;
  let form = '', action = null;
  const sub = (k, v) => `<button class="chip ${F.sub === k ? 'on' : ''}" data-a="f" data-k="sub" data-v="${k}">${v}</button>`;
  if (L === 'forecast') {
    F.sub = F.sub || 'fc'; F.sku = F.sku || 'C16';
    form += `<div class="chips">${sub('fc', 'Override forecast')}${sub('collab', 'Ask the customer')}</div>`;
    const s = FR.sku(F.sku), k = st.skus[F.sku];
    form += `<div class="cd"><h3>Item</h3>${skuChips(F.sku)}</div>`;
    const bars = []; for (let x = w; x <= st.weeks; x++) bars.push({ w: x, stat: FR.statFc(st, s, x), plan: FR.planFc(st, s, x) });
    const mx = Math.max(...bars.map(b => Math.max(b.stat, b.plan))) || 1;
    form += `<div class="cd"><h3>${s.name}: forecast by week</h3>${bars.map(b => `<div class="mrow"><span>W${b.w}${k.fcAdj[b.w] ? ' · ' + (k.fcAdj[b.w] > 0 ? '+' : '') + Math.round(k.fcAdj[b.w] * 100) + '%' : ''}</span><div class="meter" style="height:14px"><i style="width:${b.plan / mx * 100}%"></i><em style="left:${b.stat / mx * 100}%"></em></div><b>${n0(b.plan)}</b></div>`).join('')}<p class="mute" style="font-size:13px">Bar: your plan. Black tick: statistical forecast. Weekly swing on this item is about ±${Math.round(s.cv * 100)}%.</p>${st.intel[F.sku] ? `<p><b>Customer read:</b> ${st.intel[F.sku].note}</p>` : ''}</div>`;
    if (F.sub === 'fc') {
      F.from = F.from && F.from >= w ? F.from : w; F.to = F.to && F.to >= F.from ? F.to : F.from; F.pct = F.pct == null ? 0 : F.pct;
      form += `<div class="cd"><h3>From week</h3>${weekChips('from', F.from, w, st.weeks)}<h3 style="margin-top:10px">To week</h3>${weekChips('to', F.to, F.from, st.weeks)}
        <h3 style="margin-top:10px">Adjust plan vs statistical forecast</h3><div class="rangew"><input id="pct" type="range" min="-50" max="250" step="5" value="${Math.round(F.pct * 100)}" aria-label="Forecast adjustment percent"><span class="big">${F.pct > 0 ? '+' : ''}${Math.round(F.pct * 100)}%</span></div></div>`;
      action = { type: 'fc', sku: F.sku, from: F.from, to: F.to, pct: F.pct };
    } else {
      form += `<div class="cd"><p>Spend an action to get the customer's own read from point-of-sale and store orders. It is usually closer to the truth than the sales team's number, but not perfect.</p></div>`;
      action = { type: 'collab', sku: F.sku };
    }
  }
  if (L === 'inventory') {
    F.sub = F.sub || 'ss'; F.sku = F.sku || 'C16';
    form += `<div class="chips">${sub('ss', 'Safety stock')}${sub('pre', 'Pre-build')}${sub('ovf', 'Overflow space')}</div>`;
    if (F.sub !== 'ovf') form += `<div class="cd"><h3>Item</h3>${skuChips(F.sku)}</div>`;
    const s = FR.sku(F.sku), k = st.skus[F.sku];
    if (F.sub === 'ss') {
      F.weeks = F.weeks == null ? k.ss : F.weeks;
      form += `<div class="cd"><h3>${s.name}</h3><p class="mute">Now ${k.ss} weeks of next week's forecast. Weekly swing ±${Math.round(s.cv * 100)}%. Replenishment takes a week: what you make this week ships next week.</p>
        <div class="rangew"><input id="ssw" type="range" min="0" max="4" step="0.1" value="${F.weeks}" aria-label="Safety stock weeks"><span class="big">${(+F.weeks).toFixed(1)} wk</span></div></div>`;
      action = { type: 'ss', sku: F.sku, weeks: +(+F.weeks).toFixed(1) };
    } else if (F.sub === 'pre') {
      F.qty = F.qty == null ? 6000 : F.qty; F.until = F.until && F.until > w ? F.until : Math.min(st.weeks, w + 3);
      form += `<div class="cd"><h3>Extra cases of ${s.short} to build</h3>${optChips('qty', F.qty, [0, 3000, 6000, 9000, 12000, 15000], v => v ? n0(v) : 'Cancel')}
        <h3 style="margin-top:10px">Hold it until week</h3>${weekChips('until', F.until, w + 1, st.weeks)}<p class="mute" style="font-size:13px;margin-top:6px">Built on top of safety stock in spare capacity, then released from that week. About ${n0(F.qty / s.perPallet)} pallets. ${k.prebuild ? 'Current: ' + n0(k.prebuild.qty) + ' until W' + k.prebuild.until + '.' : ''}</p></div>`;
      action = { type: 'prebuild', sku: F.sku, qty: F.qty, until: F.until };
    } else {
      F.pallets = F.pallets == null ? st.overflowBooked : F.pallets;
      const last = st.history[st.history.length - 1];
      form += `<div class="cd"><h3>Pre-book outside storage</h3><p class="mute">DC has ${FR.scnOf(st).warehouse} pallet slots${last ? ', ' + n0(last.pallets) + ' used last week' : ''}. Booked space costs $7 per pallet a week whether used or not. Unbooked overflow costs $12 plus $18 to shuttle in and out.</p>${optChips('pallets', F.pallets, [0, 100, 200, 300, 500], v => v + ' pallets')}</div>`;
      action = { type: 'overflow', pallets: F.pallets };
    }
  }
  if (L === 'labor') {
    F.group = F.group || 'cup'; const G = FR.GROUPS[F.group], cur = st.labor[F.group];
    F.mode = F.mode || cur.mode;
    const sat = 24 * G.lines * G.labor * 1.5, sun = 24 * G.lines * G.labor * 2, tmp = 48 * G.lines * G.crew * FR.K.tempRate;
    const capH = h => n0(h * G.oee * (F.group === 'cup' ? 59 : 59));
    const opts = [
      ['none', 'No weekend shifts', '$0', 'Lines run 24 hours a day, Monday to Friday.', []],
      ['sat', 'Saturday overtime', M(sat) + '/wk', 'Your crews, paid 1.5×. Starts this week. After 3 straight weeks, fatigue cuts efficiency and raises scrap.', ['+' + capH(24 * G.lines) + ' cases/wk']],
      ['satsun', 'Saturday + Sunday overtime', M(sat + sun) + '/wk', 'Sunday is paid 2×. Same fatigue risk.', ['+' + capH(48 * G.lines) + ' cases/wk']],
      ['temps', 'Temp weekend crew', M(tmp) + '/wk', 'Agency crew at $36/h with $900/head training. Starts next week at 55% productivity, 90% by week 3. Higher scrap, no fatigue.', ['up to +' + capH(48 * G.lines * 0.9) + ' cases/wk']]
    ];
    form += `<div class="chips"><button class="chip ${F.group === 'cup' ? 'on' : ''}" data-a="f" data-k="group" data-v="cup">Cup lines (2)</button><button class="chip ${F.group === 'foam' ? 'on' : ''}" data-a="f" data-k="group" data-v="foam">Foam line</button></div>
      <p class="mute" style="margin:0">Now: ${opts.find(o => o[0] === cur.mode)[1]}${cur.pendingTemps ? ' (temps start W' + cur.pendingTemps + ')' : ''}${cur.streak ? ' · ' + cur.streak + ' straight weeks of overtime' : ''}</p>` +
      opts.map(o => `<button class="opt ${F.mode === o[0] ? 'on' : ''}" data-a="f" data-k="mode" data-v="${o[0]}"><span class="row"><span>${o[1]}</span><span>${o[2]}</span></span><p>${o[3]}</p>${o[4].map(t => `<span class="tag cg">${t}</span>`).join('')}</button>`).join('');
    action = { type: 'weekend', group: F.group, mode: F.mode };
  }
  if (L === 'price') {
    F.fam = F.fam || 'party'; F.pct = F.pct == null ? 0.03 : F.pct;
    const el = FR.SKUS.find(s => s.fam === F.fam).el * (FR.scnOf(st).elMult || 1);
    form += `<div class="cd"><h3>Product family</h3><div class="chips">${Object.entries(FR.FAMS).map(([k, v]) => `<button class="chip ${F.fam === k ? 'on' : ''}" data-a="f" data-k="fam" data-v="${k}">${v}</button>`).join('')}</div>
      <p class="mute">Current change: ${(st.prices[F.fam] * 100).toFixed(0)}%. Customers need 2 weeks notice, so it applies from week ${w + 2}.</p></div>
      <div class="cd"><h3>Price change</h3>${optChips('pct', F.pct, [-0.05, -0.03, 0, 0.03, 0.05, 0.08, 0.1], v => (v > 0 ? '+' : '') + Math.round(v * 100) + '%')}
      <p class="mute" style="margin-top:6px">At today's market, volume moves about ${Math.abs(el * 5).toFixed(1)}% for every 5% of price${FR.scnOf(st).elMult ? ' (muted because competitors face the same resin costs)' : ''}.</p></div>`;
    action = { type: 'price', fam: F.fam, pct: F.pct };
  }
  if (L === 'sourcing') {
    F.src = F.src || 'spot'; F.lb = F.lb || 80000; F.n = F.n || 1;
    const r = st.resin;
    form += `<div class="cd dark"><h3 style="color:#fff">Resin position</h3><p class="mute">${n0(r.onHand)} lb on hand (${(r.onHand / FR.weeklyResinUse()).toFixed(1)} weeks) · price index ${r.index.toFixed(2)} · allocation ${Math.round(r.alloc * 100)}% of contract${r.lock ? ' · price locked to W' + r.lock.until : ''}${r.altFrom ? ' · alternate grade from W' + r.altFrom : ''}</p></div>`;
    const o = (k, t, c, p, tags) => `<button class="opt ${F.src === k ? 'on' : ''}" data-a="f" data-k="src" data-v="${k}"><span class="row"><span>${t}</span><span>${c}</span></span><p>${p}</p>${tags}</button>`;
    form += o('spot', 'Spot market buy', 'index +18%', 'Arrives next week. Up to 120,000 lb.', '<span class="tag cg">Volume</span><span class="tag cb">Premium price</span>');
    if (F.src === 'spot') form += optChips('lb', F.lb, [40000, 80000, 120000], v => n0(v / 1000) + 'k lb');
    form += o('railcars', 'Extra railcars at today\'s price', '190k lb each', 'Arrive next week. Silos hold 450k lb; extra sits in railcars at $1,050 per car a week.', '<span class="tag cg">Volume + price</span><span class="tag cb">Cash now</span>');
    if (F.src === 'railcars') form += optChips('n', F.n, [1, 2, 3], v => v + ' car' + (v > 1 ? 's' : ''));
    form += o('lock', 'Lock contract price for 6 weeks', 'index +3%', 'Fixes the price of contract volume. Does not add volume.', '<span class="tag cg">Cost certainty</span>');
    form += o('altgrade', 'Qualify an alternate resin grade', 'trial', 'Ready in 2 weeks. Adds about 12% of contract volume from a second supplier; cup scrap +1.5 points.', '<span class="tag cg">Volume</span><span class="tag cb">Scrap</span>');
    action = F.src === 'spot' ? { type: 'spot', lb: F.lb } : F.src === 'railcars' ? { type: 'railcars', n: F.n } : { type: F.src };
  }
  S._action = action;
  const err = action ? FR.validate(st, action) : null;
  return `<button class="link" data-a="back" style="align-self:flex-start;padding-left:0">← All levers</button><h2 style="font-size:22px">${LEVERS[L].n}</h2>${form}<div id="pv">${previewCard(action, err)}</div>
    <button class="btn" data-a="lock" ${err ? 'disabled' : ''}>${err ? esc(err) : 'Lock in · uses 1 action'}</button>`;
}

function previewCard(action, err) {
  if (!action || (err && !/No actions/.test(err))) return '';
  const st = S.st, T = FR.scnOf(st).targets;
  const c = FR.compare(st, action);
  if (c.error) return '';
  const base = c.base, p = c.with;
  const row = ([k, label, show, dir]) => {
    const d = p[k] - base[k];
    const f = { fill: v => (v * 100).toFixed(1) + ' pts', otif: v => (v * 100).toFixed(1) + ' pts', invDays: v => v.toFixed(1) + ' d', cpc: v => '$' + v.toFixed(2), gp: v => M(v), cash: v => M(v) }[k];
    const tag = Math.abs(d) < (k === 'gp' || k === 'cash' ? 500 : k === 'cpc' ? 0.005 : 0.0005) ? '<span class="mute t">no change</span>' : `<span class="t ${d * dir > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${f(Math.abs(d))}</span>`;
    return `<div><small>${label}</small><strong>${show(p)}</strong>${tag}</div>`;
  };
  return `<div class="cd dark"><h3 style="color:#fff">Projected end of scenario if you lock this in</h3><div class="kp">${KPIS.map(row).join('')}</div><p class="mute" style="font-size:13px;margin-top:6px">${action.type === 'fc' ? 'Both sides assume demand follows this new forecast, so you see what planning for it buys you.' : 'Assumes demand follows your plan forecast and no further changes. Real demand will differ.'}</p></div>`;
}

function items() {
  const v = FR.skuView(S.st);
  return `<div class="sec">Items · cases</div>` + v.map(x => {
    const s = FR.sku(x.id);
    return `<div class="cd"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${x.name}</h3><span class="tag ${x.cover < 0.8 ? 'cb' : x.cover > 2.5 ? 'cb' : 'cg'}">${x.cover.toFixed(1)} wk cover</span></div>
      <table><tr><th>On hand</th><th>Plan this wk</th><th>Safety stock</th><th>Last fill</th></tr><tr><td>${n0(x.onHand)}</td><td>${n0(x.fc)}${Math.abs(x.fc - x.stat) > 1 ? `<br><span class="mute">stat ${n0(x.stat)}</span>` : ''}</td><td>${x.ss} wk</td><td>${x.lastFill == null ? '–' : pc(x.lastFill)}</td></tr></table>
      <p class="mute" style="font-size:13px;margin-top:6px">${s.grp === 'cup' ? 'Cup lines' : 'Foam line'} · $${x.price.toFixed(2)}/case · swing ±${Math.round(s.cv * 100)}% · ${Math.round(s.retail * 100)}% retail${x.backlog > 1 ? ' · backorder ' + n0(x.backlog) : ''}${x.prebuild ? ' · pre-build ' + n0(x.prebuild.qty) + ' until W' + x.prebuild.until : ''}</p>${x.intel ? `<p style="font-size:13px"><b>Customer read:</b> ${x.intel.note}</p>` : ''}</div>`;
  }).join('');
}

function pl() {
  const H = S.st.history; const t = FR.totals(H);
  if (!t) return '<div class="cd"><h3>P&amp;L</h3><p class="mute">Appears after your first week.</p></div>';
  const sum = k => H.reduce((a, h) => a + h[k], 0);
  const last = H[H.length - 1];
  const rows = [['Revenue', sum('revenue')], ['Fines & chargebacks', -sum('fines')], ['Cost of goods sold', -sum('cogs')], ['  of which mfg variance', -sum('variance')], ['Freight', -sum('freight')], ['Outside storage', -sum('storage') - sum('railFee')], ['Gross profit', t.gp]];
  return `<div class="cd"><h3>Scenario to date · ${H.length} week${H.length > 1 ? 's' : ''}</h3><table>${rows.map(r => `<tr><td>${r[0]}</td><td style="${r[0] === 'Gross profit' ? 'font-weight:700' : ''}">${M(r[1])}</td></tr>`).join('')}<tr><td>Gross margin</td><td>${pc(t.gm)}</td></tr><tr><td>Lost sales</td><td>${n0(t.lostCases)} cases</td></tr></table></div>
   <div class="cd"><h3>Last week's money</h3>${bridge(last)}</div>
   <div class="cd"><h3>Cash</h3><p>${M(last.cash)} now, from ${M(FR.K.startCash)} at the start. Inventory is worth ${M(last.invValue)}${S.st.resin.onHand ? ' plus ' + M(S.st.resin.onHand * S.st.resin.avgCost) + ' of resin' : ''}.</p><p class="mute" style="font-size:13px">Labor and overhead are absorbed into inventory at standard. Building stock defers those costs; cutting production leaves them as variance this week.</p></div>`;
}
function bridge(r) {
  const items = [['Revenue', r.revenue, 1], ['Resin & materials', r.cogsStd, -1], ['Mfg variance', r.variance, -1], ['Freight', r.freight, -1], ['Storage', r.storage + r.railFee, -1], ['Fines', r.fines, -1]];
  const mx = Math.max(...items.map(i => Math.abs(i[1]))) || 1;
  return items.map(([l, v, s]) => `<div class="mrow"><span>${l === 'Resin & materials' ? 'Cost of goods' : l}</span><div class="meter"><i style="width:${Math.min(100, Math.abs(v) / mx * 100)}%;background:${s > 0 ? 'var(--good)' : 'var(--bad)'}"></i></div><b>${s > 0 ? '' : '−'}${M(Math.abs(v))}</b></div>`).join('') + `<div class="mrow"><span><b>Gross profit</b></span><div></div><b>${M(r.gp)}</b></div>`;
}

function results() {
  const r = S.result, st = S.st, scn = FR.scnOf(st);
  const prev = st.history[r.week - 2] || null;
  return top('Week ' + r.week + ' results', scn.name, `<span class="pill l">${pc(r.fill)} fill</span>`) + `<div class="main">
    ${kpiGrid(r, prev)}
    <div class="cd"><h3>What happened</h3><table><tr><th>Item</th><th>Demand</th><th>Made</th><th>Shipped</th><th>Fill</th></tr>${FR.SKUS.map(s => { const x = r.skus[s.id]; return `<tr><td>${s.short}</td><td>${n0(x.demand)}</td><td>${n0(x.made)}</td><td>${n0(x.shipped)}</td><td class="${x.fill < 0.97 ? 'dn' : ''}">${pc(x.fill, 0)}</td></tr>`; }).join('')}</table>
    <p class="mute" style="font-size:13px;margin-top:6px">Cup lines ${pc(r.groups.cup.util, 0)} utilized${r.groups.cup.brk ? ', ' + r.groups.cup.brk + 'h breakdown' : ''} · foam line ${pc(r.groups.foam.util, 0)}${r.groups.foam.brk ? ', ' + r.groups.foam.brk + 'h breakdown' : ''} · DC ${n0(r.pallets)} of ${r.warehouse} pallets${r.resinLimited ? ' · <b>resin ran out</b>' : ''}</p></div>
    <div class="cd"><h3>Where the money went</h3>${bridge(r)}</div>
    <div class="coach"><div class="av">M</div><div><b>Coach Maya</b><ul>${r.coach.map(c => `<li>${c}</li>`).join('')}</ul></div></div>
    ${r.actions.length ? `<div class="cd"><h3>Your decisions</h3>${r.actions.map(a => `<div>• ${a}</div>`).join('')}</div>` : ''}
    ${!st.done && st.news.length ? `<div class="cd news"><small>Heads up for week ${st.week}</small><h3 style="color:#fff;margin-top:4px">${st.news[0].title}</h3></div>` : ''}
    <button class="btn" data-a="next">${st.done ? 'See final score' : 'Go to week ' + st.week}</button>
  </div>`;
}

function badges(st, sc) {
  const t = sc.t, T = FR.scnOf(st).targets, b = [];
  if (t.fines < 1) b.push(['Zero fines', 'No OTIF fines or chargebacks']);
  if (t.fill >= 0.99) b.push(['Full truck', '99%+ fill rate']);
  if (t.invDays <= T.invDays - 2) b.push(['Lean machine', 'Inventory well under target']);
  if (t.cash >= T.cash + 150000) b.push(['Cash king', 'Beat the cash target by $150k+']);
  if (st.scn === 's2' && t.fill >= 0.95) b.push(['Surge survivor', 'Held 95% through the feature']);
  if (st.scn === 's3' && t.gp >= T.gp) b.push(['Resin wrangler', 'Protected profit through the shock']);
  return b;
}
function lesson(st) {
  const H = st.history; const t = FR.totals(H); const T = FR.scnOf(st).targets;
  if (t.fill * 100 < T.fill) {
    const worst = H.slice().sort((a, b) => a.fill - b.fill)[0];
    return `Your worst week was week ${worst.week} at ${pc(worst.fill)} fill. ${worst.coach[0]}`;
  }
  if (t.invDays > T.invDays) return 'Service was fine, but you carried more inventory than needed. Safety stock should follow each item\'s volatility, not a blanket number.';
  if (t.gp < T.gp) return 'You served customers, but the way you bought capacity or materials ate the profit. Compare what each fix cost with the margin it protected.';
  return 'Balanced run. Next time, try spending fewer actions on items that were already healthy.';
}
function score() {
  const st = S.st, sc = FR.score(st), scn = FR.scnOf(st);
  const code = st.scn.toUpperCase() + '-' + st.seed;
  const row = (l, p, f) => `<div class="mrow"><span>${l}</span><div class="meter"><i style="width:${Math.round(p.s)}%;background:${p.hit ? 'var(--good)' : 'var(--bad)'}"></i></div><b class="${p.hit ? 'up' : 'dn'}">${f(p.v)}</b></div>`;
  const bd = badges(st, sc);
  return top('Scenario complete', scn.name, `<span class="pill r">${code}</span>`) + `<div class="main">
    <div class="cd" style="text-align:center">${stars(sc.stars)}<h2 style="font-size:40px;margin:4px 0">${n0(sc.total)}</h2><span class="mute">out of 10,000</span></div>
    <div class="cd"><h3>Against targets</h3>
      ${row('Fill ' + scn.targets.fill + '%', sc.parts.fill, v => v.toFixed(1) + '%')}${row('OTIF ' + scn.targets.otif + '%', sc.parts.otif, v => v.toFixed(1) + '%')}
      ${row('Profit ' + M(scn.targets.gp), sc.parts.gp, v => M(v))}${row('Cost ≤$' + scn.targets.cpc, sc.parts.cpc, v => '$' + v.toFixed(2))}
      ${row('Inv ≤' + scn.targets.invDays + ' d', sc.parts.invDays, v => v.toFixed(1))}${row('Cash ' + M(scn.targets.cash), sc.parts.cash, v => M(v))}
      <p class="mute" style="font-size:13px">Bar length is points earned for that measure.</p></div>
    ${bd.length ? `<div class="cd"><h3>Badges</h3>${bd.map(b => `<span class="tag cg">${b[0]}</span>`).join('')}<p class="mute" style="font-size:13px;margin-top:4px">${bd.map(b => b[1]).join(' · ')}</p></div>` : ''}
    <div class="coach"><div class="av">M</div><div><b>The lesson</b><br>${lesson(st)}</div></div>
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
  app.classList.toggle('anim', S._lastScreen !== S.screen + S.tab + S.lever); S._lastScreen = S.screen + S.tab + S.lever;
  app.innerHTML = html + (S.toast ? `<div class="toast" role="status">${esc(S.toast)}</div>` : '');
  const m = $('#main'); if (m && S.keepScroll) m.scrollTop = scrollY; S.keepScroll = false;
  const hashFor = S.st && S.screen !== 'home' ? 'challenge-' + S.st.scn + '-' + S.st.seed : S.screen === 'brief' ? 'challenge-' + S.pendingScn + '-' + S.pendingSeed : '';
  try { if (('#' + hashFor) !== location.hash && (hashFor || location.hash)) history.replaceState(null, '', hashFor ? '#' + hashFor : location.pathname + location.search); } catch (e) { /* sandboxed */ }
}

function startGame(scn, seed) { S.st = FR.newGame(scn, seed); go({ screen: 'game', tab: 'tower', lever: null, form: {}, result: null }); }
function newSeed() { return 10000 + Math.floor(Math.random() * 89999); }

app.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === 'brief') go({ screen: 'brief', pendingScn: b.dataset.s, pendingSeed: newSeed(), st: null });
  if (a === 'home') go({ screen: 'home', st: null, result: null });
  if (a === 'start') startGame(S.pendingScn, S.pendingSeed);
  if (a === 'tab') go({ tab: b.dataset.t, lever: b.dataset.t === 'levers' ? S.lever : S.lever });
  if (a === 'lever') go({ lever: b.dataset.l, form: {} });
  if (a === 'back') go({ lever: null, form: {} });
  if (a === 'f') {
    const k = b.dataset.k; let v = b.dataset.v; if (b.dataset.num) v = +v;
    const F = Object.assign({}, S.form, { [k]: v });
    if (k === 'sku' && S.lever === 'inventory') F.weeks = null;
    if (k === 'group') F.mode = null;
    S.keepScroll = true; go({ form: F });
  }
  if (a === 'lock') {
    const err = FR.apply(S.st, S._action);
    if (err) toast(err); else { const t = S.st.log[S.st.log.length - 1].text; S.form = {}; S.lever = null; S.tab = 'tower'; toast('Locked in: ' + t); }
  }
  if (a === 'undo') { const u = FR.undo(S.st); if (u) { S.st = u; toast('Undone'); } }
  if (a === 'end') { const r = FR.endWeek(S.st); go({ screen: 'results', result: r, lever: null, form: {} }); const m = $('#main'); if (m) m.scrollTop = 0; }
  if (a === 'next') {
    if (S.st.done) {
      const sc = FR.score(S.st), P = store.get(), prev = P.best[S.st.scn];
      if (!prev || sc.total > prev.score) P.best[S.st.scn] = { score: sc.total, stars: Math.max(sc.stars, prev ? prev.stars : 0) };
      else if (sc.stars > prev.stars) prev.stars = sc.stars;
      P.xp += Math.round(sc.total / 10) + sc.stars * 150; store.set(P);
      go({ screen: 'score' });
    } else go({ screen: 'game', tab: 'tower' });
    const m = $('#main'); if (m) m.scrollTop = 0;
  }
  if (a === 'replay') startGame(S.st.scn, S.st.seed);
  if (a === 'newseed') go({ screen: 'brief', pendingScn: S.st.scn, pendingSeed: newSeed(), st: null });
  if (a === 'copy') { const c = b.dataset.c; const msg = 'Fill Rate challenge ' + c + ': can you beat my score?'; Promise.resolve().then(() => navigator.clipboard.writeText(msg)).then(() => toast('Copied: ' + msg), () => toast('Copy blocked. Your code is ' + c)); }
});
app.addEventListener('input', e => {
  if (e.target.id === 'pct') { S.form.pct = +e.target.value / 100; e.target.nextElementSibling.textContent = (S.form.pct > 0 ? '+' : '') + Math.round(S.form.pct * 100) + '%'; schedulePreview(); }
  if (e.target.id === 'ssw') { S.form.weeks = +e.target.value; e.target.nextElementSibling.textContent = (+e.target.value).toFixed(1) + ' wk'; schedulePreview(); }
});
let pvT;
function schedulePreview() { clearTimeout(pvT); pvT = setTimeout(() => { S.keepScroll = true; render(); }, 180); }
app.addEventListener('submit', e => {
  e.preventDefault();
  const m = /^\s*(S[123])\s*-\s*(\d{1,9})\s*$/i.exec($('#code').value || '');
  if (!m) { toast('Codes look like S2-48213'); return; }
  go({ screen: 'brief', pendingScn: m[1].toLowerCase(), pendingSeed: +m[2], st: null });
});

function boot(d) {
  d = d || {};
  if (d.screen) { Object.assign(S, d); }
  else {
    const m = /^#challenge-(s[123])-(\d{1,9})$/.exec(location.hash);
    if (m) Object.assign(S, { screen: 'brief', pendingScn: m[1], pendingSeed: +m[2] });
  }
  if ((S.screen === 'game' || S.screen === 'results' || S.screen === 'score') && !S.st) S.screen = 'home';
  render();
}
hot && hot.ready ? hot.ready(boot) : boot(hot && hot.data);
window.__S = () => S;
}
