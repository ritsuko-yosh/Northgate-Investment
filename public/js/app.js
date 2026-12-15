// NorthGate workspace. Every number and record comes from the server, already limited to the signed-in user's scope.
// Motion: view transitions between pages, staggered entrances, count-ups and growing bars. All of it is skipped
// automatically when the system asks for reduced motion.
const view = document.getElementById('view');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NO_DATA = 'I do not have that data.';
const money = (n) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const fmtDate = (d) => (d ? new Date(d.length <= 10 ? d + 'T12:00:00' : d.replace(' ', 'T')).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const fmtShort = (d) => (d ? new Date(d.length <= 10 ? d + 'T12:00:00' : d.replace(' ', 'T')).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—');
const fmtTime = (d) => (d ? new Date(d.replace(' ', 'T')).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
let ME = null, N8N = 'demo', ENGINE = 'local', CURRENT_CLIENT = null, lastRoute = '';

// ---------------- platform and motion ----------------
const RM = matchMedia('(prefers-reduced-motion: reduce)');
let REDUCED = RM.matches;
const setMotion = () => { REDUCED = RM.matches; document.documentElement.classList.toggle('motion', !REDUCED); };
setMotion(); RM.addEventListener?.('change', setMotion);
const MAC = /mac|iphone|ipad|ipod/i.test(navigator.userAgentData?.platform || navigator.platform || navigator.userAgent);
const TOUCH = matchMedia('(hover: none), (pointer: coarse)').matches || navigator.maxTouchPoints > 1 && !matchMedia('(pointer: fine)').matches;
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

function animateIn(root = view) {
  root.querySelectorAll('[data-rise]').forEach((el, i) => { el.style.animationDelay = Math.min(i * 55, 660) + 'ms'; });
  root.querySelectorAll('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count), fmt = el.dataset.fmt === 'money' ? money : (n) => Math.round(n).toLocaleString('en-US');
    if (REDUCED || !end) { el.textContent = fmt(end); return; }
    const t0 = performance.now(), dur = 900;
    const tick = (t) => { const p = Math.min(1, (t - t0) / dur); el.textContent = fmt(end * (1 - Math.pow(1 - p, 3))); if (p < 1) requestAnimationFrame(tick); };
    el.textContent = fmt(0); requestAnimationFrame(tick);
  });
  root.querySelectorAll('.abc i').forEach((i) => { i.style.width = i.dataset.v + '%'; if (!REDUCED) i.style.transform = 'scaleX(0)'; });
  root.querySelectorAll('.ring .arc').forEach((a) => { if (REDUCED) a.style.strokeDashoffset = a.dataset.to; });
  root.querySelectorAll('.tl [data-x]').forEach((p) => { p.style.left = p.dataset.x + '%'; });
  frame().then(() => {
    root.querySelectorAll('[data-w]').forEach((el) => (el.style.width = Math.max(0, Math.min(100, Number(el.dataset.w))) + '%'));
    root.querySelectorAll('.abc i').forEach((i) => { i.style.transform = 'scaleX(1)'; });
    root.querySelectorAll('.ring .arc').forEach((a) => { a.style.strokeDashoffset = a.dataset.to; });
    root.querySelectorAll('.tl .win').forEach((w) => { w.style.transform = `scaleX(${w.dataset.s})`; });
  });
}

// Swap the page content inside a view transition when the browser has one (Chrome, Edge, Safari 18+).
function paint(html, after) {
  const swap = () => { view.innerHTML = html; view.querySelector('[data-dismiss]')?.addEventListener('click', (e) => e.target.closest('.disclosure').remove()); after?.(); animateIn(); };
  if (!REDUCED && document.startViewTransition && view.dataset.ready) document.startViewTransition(swap);
  else { swap(); if (!REDUCED) { view.classList.remove('view-in'); void view.offsetWidth; view.classList.add('view-in'); } }
  view.dataset.ready = '1';
}

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'content-type': 'application/json', 'x-requested-with': 'northgate', ...(opts.headers || {}) } });
  if (r.status === 401) { location.replace('/signin/?next=' + encodeURIComponent(location.pathname + location.hash)); throw new Error('signed out'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong.'), { problems: j.problems, status: r.status });
  return j;
}
const post = (url, body = {}) => api(url, { method: 'POST', body: JSON.stringify(body) });

function toast(msg) {
  const t = document.getElementById('toast');
  t.hidden = true; void t.offsetWidth;
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 5000);
}

const LABEL = {
  pending_approval: 'Draft waiting', approved_pending_send: 'Approved, undo open', sent_test_inbox: 'Sent to test inbox', sent_simulated: 'Sent (simulated)',
  recorded_in_n8n: 'Approved and recorded in n8n (no email sent)', rejected: 'Rejected', escalated: 'Escalated', call_task: 'Call task', call_logged: 'Call logged', refused_by_recheck: 'Refused by re-check',
  said_will_transfer: 'Said they will transfer', transfer_case_open: 'Transfer case open', viewed_transfer_pages: 'Viewed transfer pages', no_transfer_signal: 'No transfer signal',
};
const lab = (k) => LABEL[k] || (k ? k.replace(/_/g, ' ') : '—');

const ICON = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c2 .7 3.1 2.4 3.5 5.2"/>',
  cases: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 12h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const canAsk = () => ['manager', 'auditor'].includes(ME?.role);

// ---------------- shell ----------------
async function boot() {
  const me = await api('/api/me');
  ME = me.user; N8N = me.n8n.mode; ENGINE = me.assistant?.engine || 'local';
  const links = {
    manager: [['#home', 'Overview', 'home'], ['#clients', 'Clients', 'users'], ['#cases', 'Cases', 'cases'], ['#history', 'Action history', 'clock']],
    auditor: [['#home', 'Overview', 'home'], ['#clients', 'Clients', 'users'], ['#cases', 'Cases', 'cases'], ['#history', 'Audit log', 'clock']],
    advisor: [['#cases', 'Referrals', 'cases'], ['#history', 'My actions', 'clock']],
    admin: [['#admin', 'Users and integrations', 'gear'], ['#history', 'Admin log', 'clock']],
  }[ME.role];
  document.getElementById('nav').innerHTML = links.map(([h, t, i]) => `<a href="${h}">${svg(i)}<span>${esc(t)}</span></a>`).join('');
  const short = { Overview: 'Overview', Clients: 'Clients', Cases: 'Cases', 'Action history': 'History', 'Audit log': 'Audit', Referrals: 'Referrals', 'My actions': 'History', 'Users and integrations': 'Admin', 'Admin log': 'Log' };
  const tabItems = links.map(([h, t, i]) => `<a href="${h}">${svg(i)}<span>${esc(short[t] || t)}</span></a>`);
  if (canAsk()) tabItems.splice(2, 0, `<button type="button" class="ask" data-open-chat><img src="/assets/art/ai-assistant.webp" alt="" width="24" height="24"><span>Ask</span></button>`);
  const tabs = document.getElementById('tabs');
  tabs.innerHTML = tabItems.join('');
  tabs.style.gridTemplateColumns = `repeat(${tabItems.length}, 1fr)`;
  const role = { manager: `Relationship manager · ${ME.rm_id}`, auditor: 'Auditor · read-only', advisor: 'Licensed advisor', admin: 'Admin' }[ME.role];
  document.getElementById('me').innerHTML = `${ME.photo ? `<img src="${esc(ME.photo)}" alt="">` : `<span class="avatar">${esc(ME.name[0])}</span>`}
    <div><b>${esc(ME.name)}</b><small>${esc(role)}</small></div><button type="button" id="signout">Sign out</button>`;
  document.getElementById('signout').addEventListener('click', async () => { await post('/api/auth/signout'); sessionStorage.removeItem('ng_chat'); location.replace('/signin/'); });
  if (!sessionStorage.getItem('ng_disclosed')) { sessionStorage.setItem('ng_disclosed', '1'); window._disclose = me.disclosure; }
  if (canAsk()) initChat(me.disclosure);
  window.addEventListener('hashchange', route);
  route();
}

function disclosure() {
  if (!window._disclose) return '';
  const d = window._disclose; window._disclose = null;
  return `<div class="disclosure" data-rise><span>${esc(d)}</span><button type="button" data-dismiss>Got it</button></div>`;
}

async function route() {
  const h = location.hash || (ME.role === 'admin' ? '#admin' : ME.role === 'advisor' ? '#cases' : '#home');
  const base = h.split('?')[0];
  if (base !== lastRoute) { window.scrollTo({ top: 0 }); lastRoute = base; }
  const mark = (a) => a.setAttribute('aria-current', h.startsWith(a.getAttribute('href')) || (h.startsWith('#client/') && a.getAttribute('href') === '#clients') ? 'page' : 'false');
  document.querySelectorAll('#nav a, #tabs a').forEach(mark);
  CURRENT_CLIENT = null;
  try {
    if (h === '#home') await home();
    else if (h.startsWith('#clients')) await clients(new URLSearchParams(h.split('?')[1] || ''));
    else if (h.startsWith('#client/')) await client(h.split('/')[1]);
    else if (h === '#cases') await cases();
    else if (h === '#history') await history();
    else if (h === '#admin') await admin();
    else paint('<p class="empty">Page not found.</p>');
  } catch (e) {
    if (e.message !== 'signed out') paint(`<div class="notice stop">${esc(e.message)}</div>`);
  }
  if (window.innerWidth <= 860) closeChat(false);
  renderChips();
}

const n8nPill = () => (N8N === 'live' ? '<span class="pill live">n8n connected</span>' : '<span class="pill warn" title="Set the N8N_* variables on the server to connect">n8n demo mode · delivery simulated</span>');
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const abc = (c) => `<span class="abc" role="img" aria-label="Intent ${c.A}, Behavior ${c.B}, Relationship ${c.C}"><i data-v="${c.A}"></i><i data-v="${c.B}"></i><i data-v="${c.C}"></i></span>`;

// ---------------- overview ----------------
async function home() {
  const o = await api('/api/overview');
  const max = Math.max(...o.buckets.map((b) => b.count), 1);
  const ro = ME.role === 'auditor';
  const first = ME.name.split(' ')[0];
  const span = 90, win = o.priority_window_days;
  const kpi = (href, n, text, art) => `<a class="panel kpi" href="${href}" data-rise><b data-count="${n}">${n}</b><img src="/assets/art/${art}.webp" alt="" width="76" height="76" loading="lazy"><span>${text}</span></a>`;
  const prow = (c) => `<a class="prow" href="#client/${esc(c.client_id)}" data-ch="${esc(c.channel)}" data-held="${c.rule_conflict ? 1 : 0}">
      <span class="who"><b>${esc(c.name)}</b><span>${esc(c.client_id)} · ${esc(c.channel)}${c.language === 'es' ? ' · Spanish' : ''}</span></span>
      <span class="pts">${c.score}</span>${abc(c)}
      <span class="meta"><span class="pill ${c.rule_conflict ? 'warn' : ''}">${esc(c.rule_conflict ? 'Held for review' : lab(c.outreach_status))}</span></span></a>`;
  const pins = o.deadlines.map((d) => `<a class="pin ${d.days_to_next_key_date <= win ? '' : 'later'}" href="#client/${esc(d.client_id)}" data-x="${(d.days_to_next_key_date / span) * 100}" aria-label="${esc(d.name)}, ${esc(d.next_key_date_type || 'key date')} on ${fmtShort(d.next_key_date)}"><span class="tip">${esc(d.name)} · ${fmtShort(d.next_key_date)}</span></a>`).join('');
  const html = `${disclosure()}
  <section class="hero" data-rise>
    <div class="copy">
      <h1>${ro ? 'Overview, all demo books' : `${greet()}, ${esc(first)}`}</h1>
      <p class="sub">Ranked ${fmtDate(o.as_of)} · <b>${o.book_size.toLocaleString()}</b> clients in ${ro ? 'the four demo books' : 'your book'} · <b>${o.today.length}</b> above the cut-off${o.review.drafts ? ` · <b>${o.review.drafts}</b> draft${o.review.drafts === 1 ? '' : 's'} waiting for you` : ''}</p>
      <div class="status3">${n8nPill()}${ro ? '<span class="pill dark">Read-only</span>' : ''}</div>
      ${canAsk() ? `<form class="askbar" id="askbar"><label class="sr" for="askq">Ask NorthGate</label><input id="askq" autocomplete="off" placeholder="Ask: who should I call first today?"><button class="btn btn-dark" type="submit"><span>Ask</span>${TOUCH ? '' : `<kbd>${MAC ? '⌘K' : 'Ctrl K'}</kbd>`}</button></form>` : ''}
    </div>
    <img class="art" src="/assets/art/review-desk.webp" alt="" width="360" height="240">
  </section>

  <div class="grid g4">
    ${kpi('#clients?list=today&channel=email', o.review.drafts, 'Email drafts waiting for you', 'outreach')}
    ${kpi('#clients?list=today&channel=phone', o.review.calls, 'Call tasks with a script', 'phone-task')}
    ${kpi('#clients?list=today&conflict=1', o.review.conflicts, 'Drafts held: offer wording to confirm', 'approval')}
    ${kpi('#cases', o.review.cases, 'Escalations and human-review cases', 'escalation')}
  </div>

  <div class="grid g-main" data-mt="16">
    <section class="panel" data-rise><h2>Priority list <small>${o.today.length} clients above 59 points · sorted by points</small></h2>
      ${o.today.length ? `<div class="seg" role="group" aria-label="Filter the priority list">
        <button type="button" aria-pressed="true" data-f="all">All ${o.today.length}</button>
        <button type="button" aria-pressed="false" data-f="email">Email</button>
        <button type="button" aria-pressed="false" data-f="phone">Phone</button>
        <button type="button" aria-pressed="false" data-f="held">Held</button></div>
      <div class="plist" id="plist">${o.today.map(prow).join('')}</div>
      <div class="abc-key"><span>Intent (of 40)</span><span>Behavior (of 40)</span><span>Relationship (of 20)</span></div>` : '<p class="empty">No clients above the cut-off this month.</p>'}
    </section>
    <div class="grid">
      <section class="panel" data-rise><h2>Key dates <small>next 90 days · lime marks the ${win}-day priority window</small></h2>
        ${o.deadlines.length ? `<div class="tl"><span class="axis"></span><span class="win" data-s="${win / span}"></span>${pins}
          <span class="tick start" data-x="0">Today</span><span class="tick" data-x="${(30 / span) * 100}">30 d</span><span class="tick" data-x="${(win / span) * 100}">${win} d</span><span class="tick end" data-x="100">90 d</span></div>
          ${o.deadlines.slice(0, 6).map((d) => `<a class="deadline" href="#client/${esc(d.client_id)}"><b>${fmtShort(d.next_key_date)}</b><span>${esc(d.name)} <span class="muted">· ${esc(d.next_key_date_type || 'key date')}</span></span>${d.days_to_next_key_date <= win ? '<span class="pill warn">In window</span>' : '<span class="pill">Later</span>'}</a>`).join('')}` : `<p class="muted">${NO_DATA}</p>`}
        <p class="muted" data-mt="8">The ${win} days is the team's own priority window, not a legal deadline.</p>
      </section>
      <section class="panel" data-rise><h2>Risk distribution <small>points out of 100 · whole book</small></h2>
        <div class="bars">${o.buckets.map((b, i) => `<div class="bar-row ${i >= 3 ? 'hot' : ''}"><span>${esc(b.range)}</span><span class="track"><span class="fill" data-w="${(b.count / max) * 100}"></span></span><output data-count="${b.count}">${b.count}</output></div>`).join('')}</div>
        <p class="muted" data-mt="10">Cut-off for the priority list: 59 points. Points, not probabilities.</p>
      </section>
      <section class="panel" data-rise><h2>Exposure <small>context only · never used to rank</small></h2>
        <div class="grid g2"><div class="kpi small"><b data-count="${Math.round(o.exposure_today)}" data-fmt="money">${money(o.exposure_today)}</b><span>Transferable value, priority list</span></div><div class="kpi small"><b data-count="${Math.round(o.exposure_book)}" data-fmt="money">${money(o.exposure_book)}</b><span>Transferable value, whole book</span></div></div>
      </section>
    </div>
  </div>
  <section class="panel" data-mt="16" data-rise><h2>Clients by queue <small>where Step 0 and the safety screen routed them</small></h2>
    <div class="status3">${Object.entries(o.queues).sort((a, b) => b[1] - a[1]).map(([q, n]) => `<a class="pill" href="#clients?queue=${encodeURIComponent(q)}">${esc(q)} · ${n}</a>`).join('')}</div>
  </section>`;
  paint(html, () => {
    view.querySelector('#askbar')?.addEventListener('submit', (e) => { e.preventDefault(); const q = view.querySelector('#askq').value.trim(); openChat(q || null); view.querySelector('#askq').value = ''; });
    view.querySelector('.seg')?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-f]'); if (!b) return;
      view.querySelectorAll('.seg button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      const f = b.dataset.f;
      view.querySelectorAll('#plist .prow').forEach((r) => { r.hidden = !(f === 'all' || (f === 'held' ? r.dataset.held === '1' : r.dataset.ch === f)); });
    });
  });
}

// ---------------- clients ----------------
async function clients(params) {
  const { rows } = await api('/api/clients');
  const html = `<div class="topline" data-rise><div><h1>Clients</h1><p>${rows.length.toLocaleString()} in ${ME.role === 'auditor' ? 'the demo books' : 'your book'}. Search by name or client ID${TOUCH ? '' : ' (press /)'}.</p></div>${n8nPill()}</div>
  <form class="filters" id="f" data-rise>
    <div class="field"><label for="q">Search</label><input id="q" type="search" value="${esc(params.get('q') || '')}" placeholder="Name or C1…" autocomplete="off"></div>
    <div class="field"><label for="list">List</label><select id="list"><option value="">Whole book</option><option value="today">Priority list only</option></select></div>
    <div class="field"><label for="queue">Queue</label><select id="queue"><option value="">Any queue</option>${[...new Set(rows.map((r) => r.queue))].sort().map((q) => `<option>${esc(q)}</option>`).join('')}</select></div>
    <div class="field"><label for="channel">Channel</label><select id="channel"><option value="">Any</option><option value="email">Email</option><option value="phone">Phone</option></select></div>
    <div class="field"><label for="emp">Employment</label><select id="emp"><option value="">Any</option><option value="active">Active (verified field)</option><option value="departing" disabled>Departing (no verified field yet)</option><option value="former" disabled>Former (no verified field yet)</option></select></div>
    <div class="field"><label for="conflict">Held</label><select id="conflict"><option value="">Any</option><option value="1">Offer wording to confirm</option></select></div>
  </form>
  <div class="panel" data-rise><div class="table-wrap"><table><thead><tr><th>Client</th><th class="num">Points</th><th class="hide-sm">Queue</th><th class="hide-sm">Employment</th><th class="hide-sm">Transfer</th><th>Outreach</th><th class="hide-sm">Next key date</th></tr></thead><tbody id="rows"></tbody></table></div><p class="muted" id="count" data-mt="10"></p></div>`;
  paint(html, () => {
    const f = view.querySelector('#f');
    for (const k of ['list', 'queue', 'channel', 'conflict']) if (params.get(k)) f.querySelector('#' + k).value = params.get(k);
    const draw = () => {
      const q = f.q.value.trim().toLowerCase(), list = f.list.value, queue = f.queue.value, ch = f.channel.value, emp = f.emp.value, cf = f.conflict.value;
      const out = rows.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.client_id.toLowerCase().includes(q)) && (!list || r.on_today_list) && (!queue || r.queue === queue) && (!ch || r.channel === ch) && (!emp || r.employment_status === emp) && (!cf || r.rule_conflict));
      view.querySelector('#rows').innerHTML = out.slice(0, 300).map((r) => `<tr class="rowlink" data-go="#client/${esc(r.client_id)}"><td><a href="#client/${esc(r.client_id)}"><b>${esc(r.name)}</b></a><br><span class="muted">${esc(r.client_id)}</span></td><td class="num"><b>${r.score}</b></td><td class="hide-sm">${esc(r.queue)}</td><td class="hide-sm">${r.employment_status ? 'Active' : '<span class="muted">Not recorded</span>'}</td><td class="hide-sm">${r.transfer_status ? esc(lab(r.transfer_status)) : '<span class="muted">—</span>'}</td><td>${r.outreach_status ? `<span class="pill ${r.rule_conflict ? 'warn' : ''}">${esc(r.rule_conflict ? 'Held for review' : lab(r.outreach_status))}</span>` : '<span class="muted">Not on list</span>'}</td><td class="hide-sm">${fmtDate(r.next_key_date)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No clients match.</td></tr>';
      view.querySelector('#count').textContent = `${out.length.toLocaleString()} shown${out.length > 300 ? ' (first 300)' : ''}. Employment status appears only where a synthetic field verifies it; transfer intent never implies departure.`;
    };
    view.querySelector('#rows').addEventListener('click', (e) => { const tr = e.target.closest('[data-go]'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.go; });
    f.addEventListener('input', draw); f.addEventListener('submit', (e) => e.preventDefault());
    draw();
  });
}

// ---------------- client page ----------------
let undoTimer = null;
function ring(d) {
  const r = 56, C = 2 * Math.PI * r;
  const seg = [[d.A, 'a1'], [d.B, 'a2'], [d.C, 'a3']];
  let start = 0;
  const arcs = seg.map(([v, k]) => { const len = (v / 100) * C, s = start; start += len; return `<circle class="arc ${k}" cx="70" cy="70" r="${r}" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${len.toFixed(2)}" data-to="${(-s).toFixed(2)}"/>`; }).join('');
  return `<div class="ring-wrap"><svg viewBox="0 0 140 140" aria-hidden="true"><circle class="bg" cx="70" cy="70" r="${r}"/>${arcs}</svg><b data-count="${d.score}">${d.score}</b></div>`;
}

async function client(id) {
  clearInterval(undoTimer);
  const c = await api('/api/clients/' + encodeURIComponent(id));
  CURRENT_CLIENT = { id: c.client_id, name: c.name };
  const d = c.detail;
  const askBtn = canAsk() ? `<button class="btn btn-dark" type="button" data-ask-client>Ask about ${esc(c.name.split(' ')[0])}</button>` : '';
  const head = `<div class="topline" data-rise><div><h1>${esc(c.name)}</h1><p>${esc(c.client_id)} · ${esc(c.queue)}${d ? ` · Rank ${d.rank} · prefers ${esc(d.preferred_channel)}, ${d.preferred_language === 'es' ? 'Spanish' : 'English'}, ${esc(d.best_contact_time || '')}` : ''}</p></div>
    <div class="status3"><span class="pill" title="Employment status">Employment: ${c.employment_status ? 'Active' : 'not recorded'}</span><span class="pill" title="Transfer status">Transfer: ${esc(lab(c.transfer_status) || '—')}</span><span class="pill" title="Outreach status">Outreach: ${esc(c.outreach_status ? lab(c.outreach_status) : 'not on list')}</span>${askBtn}</div></div>`;
  const wireAsk = () => view.querySelector('[data-ask-client]')?.addEventListener('click', () => openChat(`Why is ${c.name} (${c.client_id}) on the list, and what did they say most recently?`));
  if (!d) {
    paint(`${head}<div class="panel" data-rise><h2>Not on this month's priority list</h2><p>Points: <b>${c.score}</b>. Queue reason: ${esc(c.queue_reason)}.</p><p class="muted" data-mt="8">Details for this client: ${NO_DATA}</p><p data-mt="10"><a href="#clients">Back to clients</a></p></div>`, wireAsk);
    return;
  }
  const evidenceFor = (field) => (d.evidence || []).filter((e) => e.field === field);
  const part = (name, v, max) => `<div class="bar-row"><span>${name}</span><span class="track"><span class="fill" data-w="${(v / max) * 100}"></span></span><output>${v}/${max}</output></div>`;
  const reasons = (d.reasons || []).map((r) => {
    const ev = evidenceFor(r.field);
    return `<details class="reason"><summary><span>${esc(r.label)}</span><b>+${r.points}</b></summary><div class="cite">${ev.length ? ev.map((e) => `<q>${esc(e.quote)}</q>${esc(e.channel)}, ${fmtTime(e.ts)} · message <b>${esc(e.id)}</b> · field <b>${esc(r.field)}</b>`).join('<br>') : `Field <b>${esc(r.field)}</b>. Source record: ${NO_DATA}`}</div></details>`;
  }).join('');
  const thread = (d.messages || []).map((m) => `<div class="m ${m.dir === 'inbound' ? 'in' : 'out'}" id="msg-${esc(m.id)}"><small>${esc(m.who)} · ${esc(m.channel)} · ${fmtTime(m.ts)} · ${esc(m.id)}</small>${esc(m.body)}</div>`).join('');
  const ro = ME.role !== 'manager';
  const html = `${head}
  <div class="grid g-detail">
    <div class="grid">
      <section class="panel" data-rise><h2>Why this client is on the list <small>calculated in Python</small></h2>
        <div class="ring">${ring(d)}<div><p class="muted">${d.A} + ${d.B} + ${d.C} points</p><div class="bars" data-my="10">${part('Intent', d.A, 40)}${part('Behavior', d.B, 40)}${part('Relation.', d.C, 20)}</div></div></div>
        ${reasons}
        <p class="muted" data-mt="10">Balances are never scored. Each quote matches its message word for word.</p>
      </section>
      <section class="panel" data-rise><h2>Holdings and products</h2>
        <p>Products with us: <b>${esc(d.has_products === 'none' ? 'none' : d.has_products)}</b></p>
        <p>Transferable value: <b>${money(c.value)}</b> <span class="muted">(context only)</span></p>
        <p class="muted">Lot-level holdings: ${NO_DATA}</p>
        ${d.conversation_ideas ? `<p data-mt="8">Notes for you: ${esc(d.conversation_ideas)}</p>` : ''}
      </section>
      <section class="panel" data-rise><h2>Communication history <small>${(d.messages || []).length} messages</small></h2><div class="thread">${thread || `<p class="muted">${NO_DATA}</p>`}</div></section>
    </div>
    <div class="grid">
      <section class="panel" id="draft-panel" data-rise>${draftPanel(c, ro)}</section>
      <section class="panel" data-rise><h2>Action history for this client</h2>${d.history.length ? `<ul class="log">${d.history.slice().reverse().map((h) => `<li><span class="muted">${fmtTime(h.ts)}</span><span>${esc(h.by)} · ${esc(lab(h.action))}</span></li>`).join('')}</ul>` : '<p class="muted">No actions yet.</p>'}</section>
    </div>
  </div>`;
  paint(html, () => { wireDraft(c); wireAsk(); });
}

function draftPanel(c, ro) {
  const d = c.detail;
  if (d.locked) return `<h2>Outreach locked</h2><div class="notice stop">This case is handled by a licensed advisor or a person. There is no AI draft and no product offer.</div>`;
  const phone = c.channel === 'phone';
  const flags = [
    d.second_check === 'PASS' ? '<span class="pill live">Second check: pass</span>' : '<span class="pill stop">Second check: fail · blocked</span>',
    d.product_offers_disabled ? '<span class="pill">Other product offers off: client decided to transfer</span>' : '',
    n8nPill(),
  ].join('');
  const conflict = d.needs_confirmation && !d.reviewed_conflict
    ? `<div class="notice">Held for review: ${esc(d.needs_confirmation)} <div data-mt="8">${ro ? '' : '<button class="btn" type="button" data-act="confirm-wording">Mark wording reviewed</button>'}</div></div>` : '';
  const status = d.approval_status;
  const done = ['sent_test_inbox', 'sent_simulated', 'recorded_in_n8n', 'rejected', 'escalated', 'call_logged'].includes(status);
  let actions = '';
  if (ro) actions = '<p class="muted" data-mt="10">Read-only. Only the assigned manager can approve, edit or reject.</p>';
  else if (done) actions = `<div class="notice ok" data-mt="10">${esc(lab(status))}.${status === 'sent_simulated' ? ' n8n is in demo mode, so nothing left the server.' : ''}</div>`;
  else if (status === 'approved_pending_send') actions = `<div class="undo" id="undo" data-mt="10"><div class="row"><span id="undo-left">Sending…</span><button class="btn" type="button" data-act="undo">Undo</button></div><span class="track"><span class="fill" id="undo-bar"></span></span></div>`;
  else if (phone) actions = `<div class="decide"><div class="row"><button class="btn btn-primary" type="button" data-act="log-call">Log call done</button><button class="btn btn-stop" type="button" data-act="escalate">Escalate</button></div><p class="muted">Phone clients get a call script, never an email.</p></div>`;
  else actions = `<div class="decide"><label class="tick"><input type="checkbox" id="read"> I have read this reply</label>
      <div class="row"><button class="btn btn-primary" type="button" data-act="approve" disabled>Approve and send</button><button class="btn" type="button" data-act="edit">Edit</button><button class="btn" type="button" data-act="reject">Reject</button><button class="btn btn-stop" type="button" data-act="escalate">Escalate</button></div>
      <p class="muted">After approval there is an 8-second undo. ${N8N === 'live' ? 'n8n re-checks the text and records the decision; it has no email node.' : 'Delivery is simulated until n8n is connected.'}</p></div>`;
  return `<h2>${phone ? 'Call script' : 'Draft reply'} <small>${phone ? 'phone' : 'email'} · ${d.preferred_language === 'es' ? 'Spanish' : 'English'}</small></h2>
    <div class="status3" data-mb="12">${flags}</div>${conflict}
    ${phone ? '' : `<p data-my="10"><b>${esc(d.subject)}</b></p>`}
    <div class="draft-text" tabindex="0">${esc(d.draft)}</div>${actions}`;
}

function wireDraft(c) {
  const id = c.client_id, panel = view.querySelector('#draft-panel');
  const read = panel.querySelector('#read'), approveBtn = panel.querySelector('[data-act="approve"]');
  read?.addEventListener('change', () => (approveBtn.disabled = !read.checked));
  if (c.detail.approval_status === 'approved_pending_send' && c.detail.undo_until) startUndo(id, c.detail.undo_until);
  panel.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    try {
      if (act === 'approve') { const r = await post(`/api/drafts/${id}/approve`, { read_confirmed: read.checked }); toast(r.message); return client(id); }
      if (act === 'undo') { const r = await post(`/api/drafts/${id}/undo`); toast(r.message); return client(id); }
      if (act === 'log-call') { const note = await ask('Log call done', 'A short note about the call (optional).', false); if (note === null) return; const r = await post(`/api/drafts/${id}/log-call`, { note }); toast(r.message); return client(id); }
      if (act === 'reject') { const reason = await ask('Reject this draft', 'Why are you rejecting it? This goes to the audit history.', true); if (reason === null) return; const r = await post(`/api/drafts/${id}/reject`, { reason }); toast(r.message); return client(id); }
      if (act === 'escalate') { const reason = await ask('Escalate to a licensed advisor', 'What should the advisor know?', false); if (reason === null) return; const r = await post(`/api/drafts/${id}/escalate`, { reason }); toast(r.message); return client(id); }
      if (act === 'confirm-wording') { const note = await ask('Mark offer wording reviewed', 'Who confirmed the wording, and when? Example: Confirmed by product and compliance, Dec 14.', true); if (note === null) return; const r = await post(`/api/drafts/${id}/confirm-wording`, { note }); toast(r.message); return client(id); }
      if (act === 'edit') return editDraft(c);
    } catch (err) {
      toast(err.message + (err.problems ? ' ' + err.problems.join(' ') : ''));
    }
  });
}

function startUndo(id, until) {
  const total = 8000, bar = view.querySelector('#undo-bar'), left = view.querySelector('#undo-left');
  clearInterval(undoTimer);
  undoTimer = setInterval(() => {
    const ms = until - Date.now();
    if (!bar || !document.body.contains(bar)) return clearInterval(undoTimer);
    bar.style.transform = `scaleX(${Math.max(0, ms / total)})`;
    left.textContent = ms > 0 ? `Sending in ${Math.ceil(ms / 1000)} s` : 'Sending…';
    if (ms < -3500) { clearInterval(undoTimer); client(id); }
  }, 100);
}

function ask(title, prompt, required) {
  const dlg = document.getElementById('dlg');
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><div class="field"><label for="ask-t">${esc(prompt)}</label><textarea id="ask-t" ${required ? 'required' : ''}></textarea></div><div class="row"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn btn-primary" value="ok">Confirm</button></div></form>`;
  const ta = dlg.querySelector('textarea');
  dlg.showModal(); ta.focus();
  return new Promise((res) => dlg.addEventListener('close', () => res(dlg.returnValue === 'ok' ? ta.value.trim() : null), { once: true }));
}

function editDraft(c) {
  const dlg = document.getElementById('dlg');
  dlg.innerHTML = `<form method="dialog" id="ed"><h2>Edit draft</h2><div class="err" id="ed-err"></div><div class="field"><label for="ed-t">The server re-checks your edit: disclaimer, numbers, advice wording, emoji.</label><textarea id="ed-t">${esc(c.detail.draft)}</textarea></div><div class="row"><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn btn-primary" id="ed-save" type="button">Save and re-check</button></div></form>`;
  dlg.showModal();
  dlg.querySelector('#ed-save').addEventListener('click', async () => {
    try {
      const r = await post(`/api/drafts/${c.client_id}/edit`, { body: dlg.querySelector('#ed-t').value });
      dlg.close(); toast(r.message); client(c.client_id);
    } catch (err) {
      dlg.querySelector('#ed-err').innerHTML = `${esc(err.message)}${err.problems ? `<ul>${err.problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}`;
    }
  });
}

// ---------------- cases, history, admin ----------------
async function cases() {
  const { cases } = await api('/api/cases');
  const reasons = [...new Set(cases.map((k) => k.reason))].sort();
  const html = `${disclosure()}<div class="topline" data-rise><div><h1>${ME.role === 'advisor' ? 'Referrals' : 'Cases'}</h1><p>Locked from outreach. No AI draft, no product offer. Handled by a licensed advisor or a person.</p></div>
    <img class="art" src="/assets/art/advisor.webp" alt="" width="96" height="96"></div>
    <div class="filters" data-rise><div class="field"><label for="rf">Reason</label><select id="rf"><option value="">All reasons (${cases.length})</option>${reasons.map((r) => `<option value="${esc(r)}">${esc(r.replace(/_/g, ' '))}</option>`).join('')}</select></div></div>
    <div class="panel" data-rise>${cases.length ? `<div class="table-wrap"><table><thead><tr><th>Client</th><th>Reason</th><th>Client's words</th><th class="hide-sm">Date</th>${ME.role === 'advisor' ? '<th>Referred by</th>' : ''}</tr></thead><tbody id="cr"></tbody></table></div>` : '<div class="empty"><img src="/assets/art/escalation.webp" alt="" width="140" height="140">No cases are open.</div>'}</div>`;
  paint(html, () => {
    if (!cases.length) return;
    const draw = () => {
      const f = view.querySelector('#rf').value;
      view.querySelector('#cr').innerHTML = cases.filter((k) => !f || k.reason === f).map((k) => `<tr><td><b>${esc(k.client_id)}</b></td><td><span class="pill warn">${esc(k.reason.replace(/_/g, ' '))}</span></td><td>${k.quote ? `<q>${esc(k.quote)}</q><br><span class="muted">${esc(k.message_id || '')}</span>` : `<span class="muted">${NO_DATA}</span>`}</td><td class="hide-sm">${fmtDate(k.ts)}</td>${ME.role === 'advisor' ? `<td>${esc(k.rm_name)}</td>` : ''}</tr>`).join('') || '<tr><td colspan="5" class="empty">No cases.</td></tr>';
    };
    view.querySelector('#rf').addEventListener('change', draw);
    draw();
  });
}

async function history() {
  const { entries } = await api('/api/audit');
  paint(`<div class="topline" data-rise><div><h1>${ME.role === 'auditor' ? 'Audit log' : 'Action history'}</h1><p>Every sign-in, question, approval, edit, rejection, escalation and undo, newest first.</p></div><img class="art" src="/assets/art/audit-history.webp" alt="" width="96" height="96"></div>
  <div class="panel" data-rise>${entries.length ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Client</th><th class="hide-sm">Detail</th></tr></thead><tbody>${entries.map((e) => `<tr><td>${fmtTime(e.ts)}</td><td>${esc(e.actor)}<br><span class="muted">${esc(e.role)}</span></td><td>${esc(e.action)}</td><td>${e.client_id ? `<a href="#client/${esc(e.client_id)}">${esc(e.client_id)}</a>` : '—'}</td><td class="hide-sm">${esc(e.detail)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><img src="/assets/art/audit-history.webp" alt="" width="140" height="140">Nothing yet.</div>'}</div>`);
}

async function admin() {
  const a = await api('/api/admin/integrations');
  const yes = (b) => (b ? '<span class="pill live">Set</span>' : '<span class="pill warn">Missing</span>');
  const html = `<div class="topline" data-rise><div><h1>Users and integrations</h1><p>Admins manage access and connections. Admins do not see client data.</p></div><div class="admin-art"><img src="/assets/art/key-vault.webp" alt="" width="96" height="96"><img src="/assets/art/ai-routing.webp" alt="" width="96" height="96"></div></div>
  <div class="grid g2">
    <section class="panel" data-rise><h2>n8n <small>${a.n8n.mode === 'live' ? 'connected' : 'demo mode'}</small></h2>
      <table><tbody>
        <tr><td>Base URL</td><td>${yes(a.n8n.base_url_set)}</td></tr><tr><td>API key</td><td>${yes(a.n8n.api_key_set)}</td></tr>
        <tr><td>Worklist table</td><td>${yes(a.n8n.worklist_table_set)}</td></tr><tr><td>Audit Log table</td><td>${yes(a.n8n.audit_table_set)}</td></tr>
        <tr><td>Dashboard Decision webhook</td><td>${yes(a.n8n.decision_webhook_set)}</td></tr><tr><td>Webhook key</td><td>${yes(a.n8n.webhook_signing)}</td></tr>
      </tbody></table>
      <p class="muted" data-my="10">Values live in server environment variables and are never shown here. The monthly run stays inside n8n; this site only sends signed-in decisions.</p>
      <button class="btn btn-primary" type="button" id="test">Test connection</button> <span id="test-out" class="muted"></span>
    </section>
    <section class="panel" data-rise><h2>Assistant models <small>server-side keys, kept separate</small></h2>
      <table class="compare"><thead><tr><th></th><th>Claude</th><th>OpenAI</th></tr></thead><tbody>
        <tr><td>Role here</td><td>Manager assistant</td><td>Comparison only, not called</td></tr>
        <tr><td>Model</td><td>${esc(a.claude?.model || '—')}</td><td>—</td></tr>
        <tr><td>Key on server</td><td>${yes(a.claude?.key_set)}</td><td>${yes(a.openai?.key_set)}</td></tr>
        <tr><td>Sees</td><td colspan="2">Only a data block the server scopes to the signed-in user. Client messages are marked untrusted.</td></tr>
        <tr><td>Can act</td><td colspan="2">No. It cannot send, approve, edit or escalate.</td></tr>
        <tr><td>Without a key</td><td colspan="2">A local responder answers from the same scoped data.</td></tr>
      </tbody></table>
    </section>
    <section class="panel" data-rise><h2>Users <small>demo directory</small></h2>
      <table><thead><tr><th>Name</th><th>Role</th><th>Book</th></tr></thead><tbody>${a.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.role)}</td><td>${esc(u.rm_id || '—')}</td></tr>`).join('')}</tbody></table>
      <p class="muted" data-mt="10">Session: ends after ${a.session.idle_minutes} minutes idle, ${a.session.max_hours} hours in all. In production, users and MFA come from the firm's identity provider.</p>
    </section>
  </div>`;
  paint(html, () => view.querySelector('#test').addEventListener('click', async () => {
    const out = view.querySelector('#test-out'); out.textContent = 'Testing…';
    try { const r = await post('/api/admin/integrations/n8n/test'); out.textContent = r.ok ? `Connected in ${r.latency_ms} ms.` : r.message; }
    catch (e) { out.textContent = e.message; }
  }));
}

// ---------------- assistant ----------------
const chatEl = document.getElementById('chat'), logEl = document.getElementById('chat-log'), input = document.getElementById('chat-input');
const formEl = document.getElementById('chat-form'), sendBtn = formEl.querySelector('.send'), chipsEl = document.getElementById('chat-chips');
let HIST = [], BUSY = false, opener = null, DISCLOSE = '';
try { HIST = JSON.parse(sessionStorage.getItem('ng_chat') || '[]'); } catch { HIST = []; }
const saveHist = () => sessionStorage.setItem('ng_chat', JSON.stringify(HIST.slice(-30)));

function initChat(disclosureText) {
  DISCLOSE = disclosureText;
  document.querySelectorAll('.ask-btn').forEach((b) => (b.hidden = false));
  const kbd = document.getElementById('kbd');
  if (TOUCH) kbd.remove(); else kbd.textContent = MAC ? '⌘K' : 'Ctrl K';
  document.getElementById('chat-engine').textContent = ENGINE === 'claude' ? 'Claude Opus 5.5 · answers only from your book' : 'Local responder (no API key) · answers only from your book';
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-chat]')) { opener = e.target.closest('[data-open-chat]'); openChat(); }
    else if (e.target.closest('[data-close-chat]')) closeChat();
    else if (e.target.closest('#chat-log a[href^="#client/"]') && window.innerWidth <= 860) closeChat(false);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); document.body.classList.contains('chat-open') ? closeChat() : openChat(); }
    else if (e.key === 'Escape' && document.body.classList.contains('chat-open') && !document.getElementById('dlg').open) closeChat();
  });
  input.addEventListener('input', () => { sendBtn.disabled = !input.value.trim() || BUSY; input.style.height = 'auto'; input.style.height = Math.min(140, input.scrollHeight) + 'px'; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); formEl.requestSubmit(); } });
  formEl.addEventListener('submit', (e) => { e.preventDefault(); const q = input.value.trim(); if (q && !BUSY) { input.value = ''; input.dispatchEvent(new Event('input')); sendQ(q); } });
  chipsEl.addEventListener('click', (e) => { const b = e.target.closest('button[data-q]'); if (b && !BUSY) sendQ(b.dataset.q); });
  document.getElementById('chat-clear').addEventListener('click', () => { HIST = []; saveHist(); renderLog(); renderChips(); input.focus(); });
  renderLog();
}

function openChat(question) {
  if (!canAsk()) return;
  document.body.classList.add('chat-open');
  chatEl.setAttribute('aria-hidden', 'false');
  renderChips();
  if (question) sendQ(question);
  else if (!TOUCH) setTimeout(() => input.focus(), 60);
  logEl.scrollTop = logEl.scrollHeight;
}
function closeChat(refocus = true) {
  if (!document.body.classList.contains('chat-open')) return;
  document.body.classList.remove('chat-open');
  chatEl.setAttribute('aria-hidden', 'true');
  if (refocus) (opener || view).focus?.();
}

function fmtAnswer(text, cites = []) {
  const ok = new Set(cites);
  return esc(text).replace(/\bC\d{6}\b/g, (id) => (ok.has(id) ? `<a href="#client/${id}">${id}</a>` : id)).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
}
function bubble(cls, html, by) {
  const b = document.createElement('div');
  b.className = 'bubble ' + cls;
  b.innerHTML = html + (by ? `<span class="by">${esc(by)}</span>` : '');
  logEl.appendChild(b);
  logEl.scrollTop = logEl.scrollHeight;
  return b;
}
const byline = (m) => (m.engine === 'claude' ? 'Claude · from your book' : 'Local responder · from your book');

function renderLog() {
  logEl.innerHTML = '';
  bubble('sys', esc(DISCLOSE));
  if (!HIST.length) {
    const who = ME.role === 'auditor' ? 'the demo books (read-only)' : 'your book';
    bubble('ai', `Hi ${esc(ME.name.split(' ')[0])}. I answer questions about ${who} only, with client IDs you can open. I cannot send, approve or change anything; you do that on the client page.`);
  }
  for (const m of HIST) m.role === 'user' ? bubble('me', esc(m.text)) : bubble(m.warn ? 'warn' : 'ai', fmtAnswer(m.text, m.cites), m.warn ? '' : byline(m));
}

function renderChips() {
  if (!canAsk()) return;
  const c = CURRENT_CLIENT;
  const first = c ? c.name.split(' ')[0] : '';
  const qs = c
    ? [`Why is ${c.name} (${c.id}) on the list?`, `What did ${first} say most recently?`, `Is a key date coming up for ${first}?`]
    : ['Who should I start with today?', 'Which key dates fall in the 60-day window?', 'Which drafts are held, and why?', 'How many cases are locked for an advisor?'];
  chipsEl.innerHTML = HIST.length > 6 ? '' : qs.map((q) => `<button type="button" data-q="${esc(q)}">${esc(q.replace(/ \(C\d{6}\)/, ''))}</button>`).join('');
}

async function reveal(el, html) {
  if (REDUCED) { el.innerHTML = html; return; }
  // Reveal word by word; tags stay whole so links are never cut.
  const parts = html.split(/(<[^>]+>|\s+)/).filter(Boolean);
  const step = Math.max(1, Math.ceil(parts.length / 70));
  for (let i = 0; i <= parts.length; i += step) {
    el.innerHTML = parts.slice(0, i).join('');
    logEl.scrollTop = logEl.scrollHeight;
    await new Promise((r) => setTimeout(r, 16));
  }
  el.innerHTML = html;
}

async function sendQ(q) {
  BUSY = true; sendBtn.disabled = true; chipsEl.innerHTML = '';
  const history = HIST.filter((m) => !m.warn).slice(-8).map((m) => ({ role: m.role, text: m.text }));
  HIST.push({ role: 'user', text: q }); saveHist();
  bubble('me', esc(q));
  const wait = bubble('ai', '<span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span>');
  try {
    const r = await post('/api/assistant', { message: q, history, page_client: CURRENT_CLIENT?.id || null });
    const m = { role: 'assistant', text: r.answer, cites: r.cites || [], engine: r.engine };
    HIST.push(m); saveHist();
    const html = fmtAnswer(m.text, m.cites);
    wait.innerHTML = '';
    const body = document.createElement('span'); wait.appendChild(body);
    await reveal(body, html);
    wait.insertAdjacentHTML('beforeend', `<span class="by">${esc(byline(m))}${r.notice ? ' · ' + esc(r.notice) : ''}</span>`);
  } catch (e) {
    wait.remove();
    if (e.message !== 'signed out') { const m = { role: 'assistant', text: e.message, warn: true }; HIST.push(m); saveHist(); bubble('warn', esc(e.message)); }
  } finally {
    BUSY = false; sendBtn.disabled = !input.value.trim(); renderChips();
    logEl.scrollTop = logEl.scrollHeight;
  }
}

// "/" jumps to search on the clients page (desktop keyboards).
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
    const q = view.querySelector('#q'); if (q) { e.preventDefault(); q.focus(); }
  }
});

boot().catch((e) => { if (e.message !== 'signed out') view.innerHTML = `<div class="notice stop">${esc(e.message)}</div>`; });
