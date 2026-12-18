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
let ME = null, N8N = 'demo', NOTICE = null, GRADER = null, CURRENT_CLIENT = null, lastRoute = '';

// ---------------- platform and motion ----------------
// pref.js decides: the device's Reduce Motion setting by default, or the person's Motion switch.
let REDUCED = document.documentElement.dataset.motion === 'off';
document.documentElement.classList.toggle('motion', !REDUCED);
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
  const swap = () => { view.innerHTML = graderBar() + html; view.querySelector('[data-dismiss]')?.addEventListener('click', (e) => e.target.closest('.disclosure').remove()); after?.(); animateIn(); };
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
  recorded_in_n8n: 'Approved and recorded in n8n (no email sent)', rejected: 'Rejected', escalated: 'Escalated', call_task: 'Call task', human_review: 'Human review first', call_logged: 'Call logged', refused_by_recheck: 'Refused by re-check',
  said_will_transfer: 'Said they will transfer', transfer_case_open: 'Transfer case open', viewed_transfer_pages: 'Viewed transfer pages', no_transfer_signal: 'No transfer signal',
};
const lab = (k) => LABEL[k] || (k ? k.replace(/_/g, ' ') : '—');

const ICON = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c2 .7 3.1 2.4 3.5 5.2"/>',
  cases: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 12h18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  offer: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 01-12 0zM12 18v3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
};
const svg = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const canAsk = () => ['manager', 'auditor'].includes(ME?.role);

// ---------------- shell ----------------
async function boot() {
  const me = await api('/api/me');
  ME = me.user; N8N = me.n8n.mode; NOTICE = me.notice || null; GRADER = me.grader || null;
  if (ME.role === 'client') return location.replace('/portal/');
  const links = {
    manager: [['#home', 'Overview', 'home'], ['#clients', 'Clients', 'users'], ['#cases', 'Cases', 'cases'], ['#offers', 'Offers', 'offer'], ['#report', 'Monthly report', 'chart'], ['#history', 'Action history', 'clock']],
    auditor: [['#home', 'Overview', 'home'], ['#clients', 'Clients', 'users'], ['#cases', 'Cases', 'cases'], ['#offers', 'Offers', 'offer'], ['#report', 'Monthly report', 'chart'], ['#history', 'Audit log', 'clock']],
    advisor: [['#cases', 'Referrals', 'cases'], ['#offers', 'Offer approvals', 'offer'], ['#history', 'My actions', 'clock']],
    admin: [['#admin', 'Users and integrations', 'gear'], ['#ai', 'AI connections', 'plug'], ['#history', 'Admin log', 'clock']],
  }[ME.role];
  document.getElementById('nav').innerHTML = links.map(([h, t, i]) => `<a href="${h}">${svg(i)}<span>${esc(t)}</span></a>`).join('');
  const short = { Overview: 'Overview', Clients: 'Clients', Cases: 'Cases', 'Action history': 'History', 'Audit log': 'Audit', Referrals: 'Referrals', 'My actions': 'History', 'Users and integrations': 'Admin', 'AI connections': 'AI keys', 'Admin log': 'Log' };
  // The phone tab bar keeps five items; the monthly report is reached from the Overview there.
  const tabItems = links.filter(([h]) => h !== '#report').map(([h, t, i]) => `<a href="${h}">${svg(i)}<span>${esc(short[t] || t)}</span></a>`);
  if (canAsk()) tabItems.splice(2, 0, `<button type="button" class="ask" data-open-chat><img src="/assets/art/ai-assistant.webp" alt="" width="24" height="24"><span>Ask</span></button>`);
  const tabs = document.getElementById('tabs');
  tabs.innerHTML = tabItems.join('');
  tabs.style.gridTemplateColumns = `repeat(${tabItems.length}, 1fr)`;
  const role = { manager: `Relationship manager · ${ME.rm_id}`, auditor: 'Auditor · read-only', advisor: 'Licensed advisor', admin: 'Admin' }[ME.role];
  document.getElementById('me').innerHTML = `${ME.photo ? `<img src="${esc(ME.photo)}" alt="">` : `<span class="avatar">${esc(ME.name[0])}</span>`}
    <div><b>${esc(ME.name)}</b><small>${esc(role)}</small></div><button type="button" class="motion-toggle" data-motion-toggle aria-pressed="false">Motion</button><button type="button" id="signout">Sign out</button>`;
  window.ngMotion?.paint();
  document.getElementById('signout').addEventListener('click', async () => { await post('/api/auth/signout'); sessionStorage.removeItem('ng_chat'); location.replace('/signin/'); });
  if (!sessionStorage.getItem('ng_disclosed')) { sessionStorage.setItem('ng_disclosed', '1'); window._disclose = me.disclosure; }
  if (canAsk()) initChat(me.disclosure, me.assistant);
  window.addEventListener('hashchange', route);
  if (ME.role === 'manager') { checkReminders(true); setInterval(checkReminders, 10 * 60e3); }
  // J / K move through the list a client page was opened from.
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !location.hash.startsWith('#client/') || (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], .chat'))) return;
    const a = view.querySelector(`.pager a[data-key="${e.key.toLowerCase()}"]`);
    if (a) { e.preventDefault(); location.hash = a.getAttribute('href'); }
  });
  route();
}

// Grader bar: the notice, who the grader is signed in as, and a fold-out guide to what each demo person shows.
function graderBar() {
  if (!NOTICE) return '';
  const g = GRADER;
  const guide = g ? `<details class="gb-guide"><summary>What each sign-in shows</summary><ul>${g.guide.map((x) => `<li${(x.user ? x.user === ME.username : x.role === ME.role) ? ' class="on"' : ''}><b>${esc(x.who)}</b><span>${esc(x.what)}</span></li>`).join('')}</ul>${g.two_offers ? `<p>${esc(g.two_offers)}</p>` : ''}<p>To see another one: sign out, pick that person and type the grader passcode again.</p></details>` : '';
  return `<div class="grader-bar" role="status"><span class="gb-tag">Grader</span><span class="gb-msg">${esc(NOTICE)}</span>${g ? `<span class="gb-ro">Signed in as ${esc(g.as)} · ${esc(g.role)}</span>` : ''}${guide}</div>`;
}

// Grader-only reading notes (server/grader_notes.mjs). The server sends them only to a grader session, so for
// everyone else these return nothing and the page is exactly as before. One box per page, added above the content.
function gnote(key, { lead = '', open = true } = {}) {
  const n = GRADER?.notes?.[key];
  if (!n) return '';
  // On a phone the note starts folded, so the page itself is still on the first screen.
  return `<details class="grader-note"${open && innerWidth >= 720 ? ' open' : ''} data-rise><summary><span class="gb-tag">Grader note</span><b>${esc(n.title)}</b>${lead ? `<span class="gn-lead">${lead}</span>` : ''}</summary><dl>${n.items.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></details>`;
}
// Product or advice, for one offer. The tag and the sentence are the grader's; staff pages do not carry them.
const gkind = (o) => (GRADER && o.grader_kind ? `<span class="pill gk gk-${esc(o.grader_kind)}" title="Grader note">${esc(GRADER.kinds?.[o.grader_kind] || o.grader_kind)}</span>` : '');
const gkindLine = (o) => (GRADER && o.grader_kind ? esc(GRADER.kind_lines?.[`${o.grader_kind}_${o.approver}`] || '') : '');

function disclosure() {
  if (!window._disclose) return '';
  const d = window._disclose; window._disclose = null;
  return `<div class="disclosure" data-rise><span>${esc(d)}</span><button type="button" data-dismiss>Got it</button></div>`;
}

async function route() {
  const h = location.hash || (ME.role === 'admin' ? '#admin' : ME.role === 'advisor' ? '#cases' : '#home');
  const base = h.split('?')[0];
  if (base !== lastRoute) { window.scrollTo({ top: 0 }); lastRoute = base; }
  const mark = (a) => a.setAttribute('aria-current', h.startsWith(a.getAttribute('href')) || ((h.startsWith('#client/') || h.startsWith('#prep/') || h.startsWith('#clientview/')) && a.getAttribute('href') === '#clients') || (h.startsWith('#referral/') && a.getAttribute('href') === '#cases') || (h.startsWith('#offer/') && a.getAttribute('href') === '#offers') ? 'page' : 'false');
  document.querySelectorAll('#nav a, #tabs a').forEach(mark);
  CURRENT_CLIENT = null;
  try {
    if (h === '#home') await home();
    else if (h.startsWith('#clients')) await clients(new URLSearchParams(h.split('?')[1] || ''));
    else if (h.startsWith('#client/')) await client(h.split('/')[1]);
    else if (h.startsWith('#prep/')) await prep(h.split('/')[1]);
    else if (h.startsWith('#referral/')) await referral(h.split('/')[1]);
    else if (h === '#offers') await offers();
    else if (h.startsWith('#offer/')) await offerPage(h.split('/')[1]);
    else if (h.startsWith('#clientview/')) await clientView(h.split('/')[1]);
    else if (h === '#cases') await cases();
    else if (h.startsWith('#report')) await report(new URLSearchParams(h.split('?')[1] || ''));
    else if (h === '#history') await history();
    else if (h === '#admin') await admin();
    else if (h === '#ai') await aiConnections();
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
  const [o, fl] = await Promise.all([api('/api/overview'), api('/api/followups').catch(() => ({ followups: [] }))]);
  const fus = fl.followups || [];
  const max = Math.max(...o.buckets.map((b) => b.count), 1);
  const ro = ME.role === 'auditor';
  const first = ME.name.split(' ')[0];
  const span = 90, win = o.priority_window_days;
  const kpi = (href, n, text, art) => `<a class="panel kpi" href="${href}" data-rise><b data-count="${n}">${n}</b><img src="/assets/art/${art}.webp" alt="" width="76" height="76" loading="lazy"><span>${text}</span></a>`;
  const prow = (c) => `<a class="prow" href="#client/${esc(c.client_id)}" data-ch="${esc(c.channel)}" data-held="${c.rule_conflict ? 1 : 0}">
      <span class="who"><b>${c.rank != null ? `<span class="rk">#${c.rank}</span> ` : ''}${esc(c.name)}</b><span>${esc(c.client_id)} · ${esc(c.channel)}${c.language === 'es' ? ' · Spanish' : ''}${ro && c.top_list_only ? ` · ${esc(c.rm_name)}` : ''}</span></span>
      <span class="pts">${c.score}</span>${abc(c)}
      <span class="meta"><span class="pill ${c.rule_conflict ? 'warn' : ''}">${esc(c.rule_conflict ? 'Held for review' : lab(c.outreach_status))}</span></span></a>`;
  const pins = o.deadlines.map((d) => `<a class="pin ${d.days_to_next_key_date <= win ? '' : 'later'}" href="#client/${esc(d.client_id)}" data-x="${(d.days_to_next_key_date / span) * 100}" aria-label="${esc(d.name)}, ${esc(d.next_key_date_type || 'key date')} on ${fmtShort(d.next_key_date)}"><span class="tip">${esc(d.name)} · ${fmtShort(d.next_key_date)}</span></a>`).join('');
  const html = `${disclosure()}${gnote('list')}
  <section class="hero" data-rise>
    <div class="copy">
      <h1>${ro ? 'Auditor overview' : `${greet()}, ${esc(first)}`}</h1>
      <p class="sub">Ranked ${fmtDate(o.as_of)} · <b>${o.book_size.toLocaleString()}</b> clients in ${ro ? 'the four demo books plus the top list' : 'your book'} · <b>${o.today.length}</b> above the cut-off${o.review.drafts ? ` · <b>${o.review.drafts}</b> draft${o.review.drafts === 1 ? '' : 's'} waiting ${ro ? 'for their RM' : 'for you'}` : ''}</p>
      <div class="status3">${n8nPill()}${ro ? '<span class="pill dark">Read-only</span>' : ''}<a class="pill link" href="#report">Monthly report →</a></div>
      ${canAsk() ? `<form class="askbar" id="askbar"><label class="sr" for="askq">Ask NorthGate</label><input id="askq" autocomplete="off" placeholder="Ask: who should I call first today?"><button class="btn btn-dark" type="submit"><span>Ask</span>${TOUCH ? '' : `<kbd>${MAC ? '⌘K' : 'Ctrl K'}</kbd>`}</button></form>` : ''}
    </div>
    <img class="art" src="/assets/art/review-desk.webp" alt="" width="360" height="240">
  </section>

  <div class="grid g4">
    ${kpi('#clients?list=today&channel=email', o.review.drafts, ro ? 'Email drafts waiting for approval' : 'Email drafts waiting for you', 'outreach')}
    ${kpi('#clients?list=today&channel=phone', o.review.calls, 'Call tasks with a script', 'phone-task')}
    ${kpi('#clients?list=today&conflict=1', o.review.conflicts, 'Drafts held: offer wording to confirm', 'approval')}
    ${kpi('#cases', o.review.cases, 'Escalations and human-review cases', 'escalation')}
  </div>

  <div class="grid g-main" data-mt="16">
    <div class="grid">
    <section class="panel" data-rise><h2>Priority list <small>${o.today.length} clients above 59 points · in rank order</small></h2>
      ${o.today.length ? `<div class="seg" role="group" aria-label="Filter the priority list">
        <button type="button" aria-pressed="true" data-f="all">All ${o.today.length}</button>
        <button type="button" aria-pressed="false" data-f="email">Email</button>
        <button type="button" aria-pressed="false" data-f="phone">Phone</button>
        <button type="button" aria-pressed="false" data-f="held">Held</button></div>
      <div class="plist" id="plist">${o.today.map(prow).join('')}</div>
      <div class="abc-key"><span>Intent (of 40)</span><span>Behavior (of 40)</span><span>Relationship (of 20)</span></div>` : '<p class="empty">No clients above the cut-off this month.</p>'}
    </section>
      <section class="panel" data-rise><h2>Risk distribution <small>points out of 100 · whole book</small></h2>
        <div class="bars">${o.buckets.map((b, i) => `<div class="bar-row ${i >= 3 ? 'hot' : ''}"><span>${esc(b.range)}</span><span class="track"><span class="fill" data-w="${(b.count / max) * 100}"></span></span><output data-count="${b.count}">${b.count}</output></div>`).join('')}</div>
        <p class="muted" data-mt="10">Cut-off for the priority list: 59 points. Points, not probabilities.</p>
      </section>
      <section class="panel" data-rise><h2>Exposure <small>context only · never used to rank</small></h2>
        <div class="grid g2"><div class="kpi small"><b data-count="${Math.round(o.exposure_today)}" data-fmt="money">${money(o.exposure_today)}</b><span>Transferable value, priority list</span></div><div class="kpi small"><b data-count="${Math.round(o.exposure_book)}" data-fmt="money">${money(o.exposure_book)}</b><span>Transferable value, whole book</span></div></div>
      </section>
    </div>
    <div class="grid">
      <section class="panel" data-rise><h2>Follow-ups <small>${fus.length ? `${fus.filter((f) => f.due_in <= 0).length} due today or overdue · ${fus.length} open` : 'none open'}</small></h2>
        ${fus.length ? fus.slice(0, 6).map((f) => `<a class="deadline" href="#client/${esc(f.client_id)}"><b>${fmtShort(f.date)}</b><span>${esc(f.name)}${f.note ? ` <span class="muted">· ${esc(f.note)}</span>` : ''}</span><span class="pill ${dueTone(f.due_in)}">${dueLabel(f.due_in)}</span></a>`).join('') + (fus.length > 6 ? `<p class="muted" data-mt="8">And ${fus.length - 6} more in the monthly report.</p>` : '') : '<p class="muted">None yet. Log a call on a client to set one.</p>'}
        ${ro ? '' : `<div class="row rem-row" data-mt="12"><button class="btn btn-primary" type="button" data-rem="cal">${fl.calendar ? 'Calendar connected' : 'Connect my calendar'}</button>${fl.email_to ? '<button class="btn" type="button" data-rem="email">Email me this week</button>' : ''}<button class="btn" type="button" data-rem="notify" aria-pressed="${notifyOn()}">${notifyOn() ? 'Browser reminders on' : 'Remind me in this browser'}</button></div>
        <p class="muted" data-mt="8">Your calendar gets follow-ups and key dates with client IDs only, each with a 9:00 reminder. ${fl.email_to ? `On days something is due, a reminder email goes to ${esc(fl.email_to)} at ${fl.digest_hour}:00.` : 'Email reminders turn on once the n8n notices workflow is connected.'}</p>`}
      </section>
      <section class="panel" data-rise><h2>Key dates <small>next 90 days · lime marks the ${win}-day priority window</small></h2>
        ${o.deadlines.length ? `<div class="tl"><span class="axis"></span><span class="win" data-s="${win / span}"></span>${pins}
          <span class="tick start" data-x="0">Today</span><span class="tick" data-x="${(30 / span) * 100}">30 d</span><span class="tick" data-x="${(win / span) * 100}">${win} d</span><span class="tick end" data-x="100">90 d</span></div>
          ${o.deadlines.slice(0, 6).map((d) => `<a class="deadline" href="#client/${esc(d.client_id)}"><b>${fmtShort(d.next_key_date)}</b><span>${esc(d.name)} <span class="muted">· ${esc(d.next_key_date_type || 'key date')}</span></span>${d.days_to_next_key_date <= win ? '<span class="pill warn">In window</span>' : '<span class="pill">Later</span>'}</a>`).join('')}` : `<p class="muted">${NO_DATA}</p>`}
        <p class="muted" data-mt="8">The ${win} days is the team's own priority window, not a legal deadline.</p>
      </section>
    </div>
  </div>
  <section class="panel" data-mt="16" data-rise><h2>Clients by queue <small>where Step 0 and the safety screen routed them</small></h2>
    <div class="status3">${Object.entries(o.queues).sort((a, b) => b[1] - a[1]).map(([q, n]) => `<a class="pill" href="#clients?queue=${encodeURIComponent(q)}">${esc(q)} · ${n}</a>`).join('')}</div>
  </section>`;
  paint(html, () => {
    setList('Priority list', o.today.map((c) => c.client_id));
    view.querySelector('.rem-row')?.addEventListener('click', async (e) => {
      const k = e.target.closest('[data-rem]')?.dataset.rem; if (!k) return;
      if (k === 'cal') return calendarDialog();
      if (k === 'notify') { await toggleNotify(); e.target.closest('[data-rem]').textContent = notifyOn() ? 'Browser reminders on' : 'Remind me in this browser'; e.target.closest('[data-rem]').setAttribute('aria-pressed', String(notifyOn())); return; }
      if (k === 'email') { const b = e.target.closest('[data-rem]'); b.disabled = true; try { toast((await post('/api/reminders/email')).message); } catch (x) { toast(x.message); } finally { b.disabled = false; } }
    });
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
const COLS = [
  { k: 'rank', t: 'Rank', cls: 'num', v: (r) => r.rank ?? 9999 },
  { k: 'client_id', t: 'ID', cls: 'id', v: (r) => r.client_id },
  { k: 'name', t: 'Client', cls: 'who', v: (r) => r.name },
  { k: 'score', t: 'Points', cls: 'num', v: (r) => r.score },
  { k: 'segment', t: 'Segment', hide: true, v: (r) => r.segment || '' },
  { k: 'joined', t: 'Joined', gen: true, cls: 'date', hide: true, v: (r) => r.profile.joined },
  { k: 'contract_end', t: 'Contract end', gen: true, cls: 'date', hide: true, v: (r) => r.employment_status === 'active' ? '9999' : r.profile.contract_end || '' },
  { k: 'awards', t: 'Awards', gen: true, hide: true, v: (r) => r.profile.awards },
  { k: 'value', t: 'Value', cls: 'num', hide: true, v: (r) => r.value || 0 },
  { k: 'queue', t: 'Queue', hide: true, v: (r) => r.queue },
  { k: 'transfer', t: 'Transfer', hide: true, v: (r) => r.transfer_status || '' },
  { k: 'outreach', t: 'Outreach', v: (r) => (r.rule_conflict ? 'held' : r.outreach_status || 'zz') },
  { k: 'next_key_date', t: 'Next key date', cls: 'date', hide: true, v: (r) => r.next_key_date || '9999' },
];
function cell(c, r) {
  switch (c.k) {
    case 'rank': return r.rank == null ? '<span class="muted" title="Not on the top list">—</span>' : `<b>${r.rank}</b>`;
    case 'rm': return `${esc(r.rm_name || r.rm_id)}${r.top_list_only ? '<br><span class="muted">Top list only</span>' : ''}`;
    case 'client_id': return esc(r.client_id);
    case 'name': return `<a href="#client/${esc(r.client_id)}"><b>${esc(r.name)}</b></a>${r.language && r.language !== 'en' ? `<br><span class="muted">Prefers ${r.language === 'es' ? 'Spanish' : esc(r.language)}</span>` : ''}`;
    case 'score': return r.score == null ? '<span class="muted" title="Not scored: outside the Email queue scoring">—</span>' : `<b>${r.score}</b>`;
    case 'segment': return r.segment ? esc(r.segment) : '<span class="muted">—</span>';
    case 'joined': return fmtDate(r.profile.joined);
    case 'contract_end': return r.employment_status === 'active' ? 'Still employed <span class="muted">(verified)</span>' : fmtDate(r.profile.contract_end);
    case 'awards': return esc(r.profile.awards);
    case 'value': return money(r.value);
    case 'queue': return esc(r.queue);
    case 'transfer': return r.transfer_status ? esc(lab(r.transfer_status)) : '<span class="muted">—</span>';
    case 'outreach': return r.outreach_status ? `<span class="pill ${r.rule_conflict ? 'warn' : ''}">${esc(r.rule_conflict ? 'Held for review' : lab(r.outreach_status))}</span>` : '<span class="muted">Not on list</span>';
    case 'next_key_date': return r.next_key_date ? `${fmtDate(r.next_key_date)}${r.next_key_date_type ? `<br><span class="muted">${esc(r.next_key_date_type)}</span>` : ''}` : '<span class="muted">—</span>';
  }
  return '';
}

async function clients(params) {
  const { rows } = await api('/api/clients');
  const ro = ME.role === 'auditor';
  // The auditor reads several books, so the table gets an RM column and an RM filter.
  const cols = ro ? [...COLS.slice(0, 3), { k: 'rm', t: 'RM', v: (r) => r.rm_name || r.rm_id }, ...COLS.slice(3)] : COLS;
  const NUM = ['score', 'value', 'rank'];
  let sortKey = params.get('sort') || 'score', dir = sortKey === 'score' ? -1 : 1, shown = rows;
  const outside = rows.filter((r) => r.top_list_only).length;
  const rms = ro ? [...new Map(rows.map((r) => [r.rm_id, r.rm_name || r.rm_id])).entries()].sort((a, b) => a[1].localeCompare(b[1])) : [];
  const html = `<div class="topline" data-rise><div><h1>Clients</h1><p>${rows.length.toLocaleString()} in ${ro ? `the four demo books, plus ${outside} top-list clients of other RMs` : 'your book'}. Search by name or client ID${TOUCH ? '' : ' (press /)'}. Click a column to sort.</p></div><div class="actions">${n8nPill()}<button class="btn" type="button" id="csv">Export CSV</button></div></div>
  ${gnote('list', { open: false })}
  <form class="filters" id="f" data-rise>
    <div class="field"><label for="q">Search</label><input id="q" type="search" value="${esc(params.get('q') || '')}" placeholder="Name or C1…" autocomplete="off"></div>
    <div class="field"><label for="list">List</label><select id="list"><option value="">${ro ? 'Demo books and top list' : 'My book'}</option><option value="today">${ro ? 'Top list only (all 44)' : 'Priority list only'}</option></select></div>
    ${ro ? `<div class="field"><label for="rmf">RM</label><select id="rmf"><option value="">All RMs (${rms.length})</option>${rms.map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('')}</select></div>` : ''}
    <div class="field"><label for="queue">Queue</label><select id="queue"><option value="">Any queue</option>${[...new Set(rows.map((r) => r.queue))].sort().map((q) => `<option>${esc(q)}</option>`).join('')}</select></div>
    <div class="field"><label for="channel">Channel</label><select id="channel"><option value="">Any</option><option value="email">Email</option><option value="phone">Phone</option></select></div>
    <div class="field"><label for="ended">Contract ended</label><select id="ended"><option value="">Any time</option><option value="90">Last 90 days</option><option value="180">Last 6 months</option><option value="365">Last 12 months</option><option value="active">Still employed (verified)</option></select></div>
    <div class="field"><label for="conflict">Held</label><select id="conflict"><option value="">Any</option><option value="1">Offer wording to confirm</option></select></div>
  </form>
  <div class="panel" data-rise><div class="table-wrap wide"><table><thead><tr>${cols.map((c) => `<th class="${c.cls === 'num' ? 'num' : ''} ${c.hide ? 'hide-sm' : ''}" aria-sort="none" data-k="${c.k}"><button type="button" class="sort">${esc(c.t)}${c.gen ? '<sup class="gen">*</sup>' : ''}</button></th>`).join('')}</tr></thead><tbody id="rows"></tbody></table></div>
  <p class="muted" id="count" data-mt="10"></p>
  <p class="muted"><sup class="gen">*</sup> Generated demo fields: the synthetic data set has no join, contract-end or award records, so these are made up from the client ID, stay the same on every visit and never affect points.</p></div>`;
  paint(html, () => {
    const f = view.querySelector('#f');
    for (const k of ['list', 'queue', 'channel', 'conflict', 'rmf']) if (params.get(k) && f.querySelector('#' + k)) f.querySelector('#' + k).value = params.get(k);
    const asOf = Date.parse('2026-12-11');
    const draw = () => {
      const q = f.q.value.trim().toLowerCase(), list = f.list.value, queue = f.queue.value, ch = f.channel.value, ended = f.ended.value, cf = f.conflict.value, rmf = f.rmf?.value || '';
      const col = cols.find((c) => c.k === sortKey);
      shown = rows.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.client_id.toLowerCase().includes(q)) && (!list || r.on_today_list) && (!rmf || r.rm_id === rmf) && (!queue || r.queue === queue) && (!ch || r.channel === ch) && (!cf || r.rule_conflict)
        && (!ended || (ended === 'active' ? r.employment_status === 'active' : r.profile.contract_end && r.employment_status !== 'active' && asOf - Date.parse(r.profile.contract_end) <= Number(ended) * 864e5)))
        .sort((a, b) => { const x = col.v(a), y = col.v(b); const num = NUM.includes(col.k); return (num ? (x ?? -1) - (y ?? -1) : String(x ?? '').localeCompare(String(y ?? ''))) * dir || (b.score ?? -1) - (a.score ?? -1); });
      view.querySelectorAll('th[data-k]').forEach((th) => th.setAttribute('aria-sort', th.dataset.k === sortKey ? (dir > 0 ? 'ascending' : 'descending') : 'none'));
      view.querySelector('#rows').innerHTML = shown.slice(0, 300).map((r) => `<tr class="rowlink" data-go="#client/${esc(r.client_id)}">${cols.map((c) => `<td class="${c.cls || ''} ${c.hide ? 'hide-sm' : ''}">${cell(c, r)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="empty">No clients match.</td></tr>`;
      setList('Clients table', shown.map((r) => r.client_id));
      view.querySelector('#count').textContent = `${shown.length.toLocaleString()} shown${shown.length > 300 ? ' (first 300)' : ''}. Employment is shown as verified only where a synthetic field records it; transfer intent never implies departure.`;
    };
    view.querySelector('thead').addEventListener('click', (e) => {
      const th = e.target.closest('th[data-k]'); if (!th) return;
      if (sortKey === th.dataset.k) dir = -dir; else { sortKey = th.dataset.k; dir = ['score', 'value'].includes(sortKey) ? -1 : 1; }
      draw();
    });
    view.querySelector('#csv').addEventListener('click', () => {
      const head = ['rank', 'client_id', 'name', 'rm', 'points', 'segment', 'joined_generated', 'contract_end_generated', 'awards_generated', 'transferable_value', 'queue', 'transfer', 'outreach', 'next_key_date'];
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [head.join(','), ...shown.map((r) => [r.rank, r.client_id, r.name, r.rm_name || r.rm_id, r.score, r.segment, r.profile.joined, r.employment_status === 'active' ? 'still employed' : r.profile.contract_end, r.profile.awards, r.value, r.queue, r.transfer_status, r.rule_conflict ? 'held' : r.outreach_status, r.next_key_date].map(q).join(','))];
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
      a.download = `northgate-clients-${ME.rm_id || 'all'}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast(`Exported ${shown.length} clients.`);
    });
    view.querySelector('#rows').addEventListener('click', (e) => { const tr = e.target.closest('[data-go]'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.go; });
    f.addEventListener('input', draw); f.addEventListener('submit', (e) => e.preventDefault());
    draw();
  });
}

// ---------------- client page ----------------
let undoTimer = null;
const GROUPS = { A: ['a', 'Intent'], B: ['b', 'Behavior'], C: ['c', 'Relationship'] };
function ring(d) {
  const r = 56, C = 2 * Math.PI * r;
  const seg = [[d.A, 'a1'], [d.B, 'a2'], [d.C, 'a3']];
  let start = 0;
  const arcs = seg.map(([v, k]) => { const len = (v / 100) * C, s = start; start += len; return `<circle class="arc ${k}" cx="70" cy="70" r="${r}" stroke-dasharray="${len.toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${len.toFixed(2)}" data-to="${(-s).toFixed(2)}"/>`; }).join('');
  return `<div class="ring-wrap"><svg viewBox="0 0 140 140" aria-hidden="true"><circle class="bg" cx="70" cy="70" r="${r}"/>${arcs}</svg><b data-count="${d.score}">${d.score}</b></div>`;
}

// The client page remembers which list you came from (priority list, clients table, report) for Previous / Next.
const setList = (label, ids) => sessionStorage.setItem('ng_list', JSON.stringify({ label, ids: ids.slice(0, 600) }));
function pager(id) {
  let L = null; try { L = JSON.parse(sessionStorage.getItem('ng_list') || 'null'); } catch { L = null; }
  const i = L ? L.ids.indexOf(id) : -1;
  if (i < 0) return '';
  const link = (to, txt, key) => (to ? `<a href="#client/${esc(to)}" data-key="${key}">${txt}</a>` : `<span class="off">${txt}</span>`);
  return `<nav class="pager" aria-label="Move through ${esc(L.label)}">${link(L.ids[i - 1], '‹ Previous', 'k')}<span>${i + 1} of ${L.ids.length} · ${esc(L.label)}${TOUCH ? '' : ' · <kbd>J</kbd> <kbd>K</kbd>'}</span>${link(L.ids[i + 1], 'Next ›', 'j')}</nav>`;
}
const TONE = (a) => (/assistant|Translated/.test(a) ? 'ai' : /Approved|Call logged|reviewed/.test(a) ? 'ok' : /reject|Escalat|refused|error|failed|undone/i.test(a) ? 'warn' : '');
const timeline = (entries) => (entries.length ? `<ol class="trail">${entries.map((e) => `<li class="${TONE(e.action)}"><b>${esc(e.action)}</b><span class="muted">${fmtTime(e.ts)} · ${esc(e.actor)}</span>${e.detail ? `<span>${esc(e.detail)}</span>` : ''}</li>`).join('')}</ol>` : '<p class="muted">Nothing recorded for this client yet.</p>');

async function client(id) {
  clearInterval(undoTimer);
  const [c, trail, offer] = await Promise.all([api('/api/clients/' + encodeURIComponent(id)), api('/api/audit?client=' + encodeURIComponent(id)).catch(() => ({ entries: [] })), api('/api/offers/' + encodeURIComponent(id)).catch(() => null)]);
  CURRENT_CLIENT = { id: c.client_id, name: c.name };
  const d = c.detail;
  const askBtn = (canAsk() ? `${d?.client_view ? `<a class="btn" href="#clientview/${esc(c.client_id)}">Client view</a>` : ''}${d?.human_review ? '' : `<a class="btn" href="#prep/${esc(c.client_id)}">Prepare for the call</a>`}<button class="btn btn-dark" type="button" data-ask-client>Ask about ${esc(c.name.split(' ')[0])}</button>` : '');
  const head = `${pager(c.client_id)}<div class="topline" data-rise><div><h1>${esc(c.name)}</h1><p>${esc(c.client_id)} · ${esc(c.queue)}${d ? ` · Rank ${d.rank} · prefers ${esc(d.preferred_channel)}, ${d.preferred_language === 'es' ? 'Spanish' : 'English'}, ${esc(d.best_contact_time || '')}` : ''}</p></div>
    <div class="status3"><span class="pill" title="Employment status">Employment: ${c.employment_status ? 'Active' : 'not recorded'}</span><span class="pill" title="Transfer status">Transfer: ${esc(lab(c.transfer_status) || '—')}</span><span class="pill" title="Outreach status">Outreach: ${esc(c.outreach_status ? lab(c.outreach_status) : 'not on list')}</span>${askBtn}</div></div>`;
  const wireAsk = () => view.querySelector('[data-ask-client]')?.addEventListener('click', () => openChat(`Why is ${c.name} (${c.client_id}) on the list, and what did they say most recently?`));
  if (!d) {
    paint(`${head}<div class="grid g-detail"><div class="grid"><div class="panel" data-rise><h2>Not on this month's priority list</h2><p>Points: <b>${c.score}</b>. Queue reason: ${esc(c.queue_reason)}.</p><p class="muted" data-mt="8">Details for this client: ${NO_DATA}</p><p data-mt="10"><a href="#clients">Back to clients</a></p></div><section class="panel" data-rise><h2>Timeline</h2>${timeline(trail.entries)}</section></div><div class="grid">${workPanel(c)}</div></div>`, () => { wireAsk(); wireWork(c); });
    return;
  }
  const evidenceFor = (field) => (d.evidence || []).filter((e) => e.field === field);
  const part = (name, v, max, g) => `<div class="bar-row g-${g}"><span>${name}</span><span class="track"><span class="fill" data-w="${(v / max) * 100}"></span></span><output>${v}/${max}</output></div>`;
  const reasons = (d.reasons || []).map((r) => {
    const ev = evidenceFor(r.field);
    // Each reason carries its score group (from the field's A_, B_ or C_ prefix), in the ring's and bars' colours.
    const g = GROUPS[String(r.field || '').charAt(0)];
    return `<details class="reason"><summary><span>${esc(r.label)}</span>${g ? `<span class="gtag g-${g[0]}">${g[1]}</span>` : '<span></span>'}<b>+${r.points}</b></summary><div class="cite">${ev.length ? ev.map((e) => `<q>${esc(e.quote)}</q>${esc(e.channel)}, ${fmtTime(e.ts)} · message <b>${esc(e.id)}</b> · field <b>${esc(r.field)}</b>`).join('<br>') : `Field <b>${esc(r.field)}</b>. Source record: ${NO_DATA}`}</div></details>`;
  }).join('');
  // Inbound messages that look non-English get a Translate button (the server detects the language again).
  const foreign = (t) => /[áéíóúñ¿¡ãõçàèùâêîôûäöüß]|[^\x00-\x7F\u2018-\u201D\u2013\u2014\u2026]/.test(t) || (String(t).match(/\b(el|la|los|las|de|que|para|mis|acciones|quiero|gracias|por favor|usted|je|vous|merci|ich|und)\b/gi) || []).length >= 3;
  const thread = (d.messages || []).map((m) => `<div class="m ${m.dir === 'inbound' ? 'in' : 'out'}" id="msg-${esc(m.id)}"><small>${esc(m.who)} · ${esc(m.channel)} · ${fmtTime(m.ts)} · ${esc(m.id)}</small>${esc(m.body)}${m.dir === 'inbound' && canAsk() && (d.preferred_language !== 'en' || foreign(m.body)) ? `<br><button type="button" class="tr" data-tr="${esc(m.id)}">Translate to English</button>` : ''}</div>`).join('');
  const ro = ME.role !== 'manager';
  const html = `${head}${gnote('client')}
  <div class="grid g-detail">
    <div class="grid">
      <section class="panel" data-rise><h2>Why this client is on the list <small>calculated in Python</small></h2>
        <div class="ring">${ring(d)}<div><p class="muted">${d.A} + ${d.B} + ${d.C} points</p><div class="bars" data-my="10">${part('Intent', d.A, 40, 'a')}${part('Behavior', d.B, 40, 'b')}${part('Relation.', d.C, 20, 'c')}</div></div></div>
        ${reasons}
        <p class="muted" data-mt="10">Balances are never scored. Each quote matches its message word for word.</p>
      </section>
      <section class="panel" data-rise><h2>Profile <small>generated demo dates</small></h2>
        <div class="profile"><div><span>Client ID</span><b>${esc(c.client_id)}</b></div><div><span>Segment</span><b>${esc(c.segment || d.segment || '—')}</b></div><div><span>Joined *</span><b>${fmtDate(c.profile.joined)}</b></div><div><span>Contract end *</span><b>${c.employment_status === 'active' ? 'Still employed' : fmtDate(c.profile.contract_end)}</b></div><div><span>Awards *</span><b>${esc(c.profile.awards)}</b></div><div><span>Language</span><b>${d.preferred_language === 'es' ? 'Spanish' : 'English'}</b></div></div>
        <p class="muted">* Generated for the demo; the synthetic data set has no join or contract-end records. Never used for points.</p>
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
      ${offer ? offerPanel(offer) : `<section class="panel" data-rise><h2>Product offer <small>staff only</small></h2><p class="muted">${NO_DATA}</p></section>`}
      ${workPanel(c)}
      <section class="panel" data-rise><h2>Timeline <small>${trail.entries.length} recorded</small></h2>${timeline(trail.entries)}</section>
    </div>
  </div>`;
  paint(html, () => {
    wireDraft(c); wireAsk(); wireWork(c); wireOffer(() => client(id));
    view.querySelector('.thread')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-tr]'); if (!btn) return;
      btn.disabled = true; btn.textContent = 'Translating…';
      try {
        const r = await post('/api/assistant/translate', { client_id: c.client_id, message_id: btn.dataset.tr, engine: localStorage.getItem('ng_engine') || 'auto' });
        btn.insertAdjacentHTML('afterend', `<div class="tr-out"><small class="muted">${esc(r.language_name)} detected${r.translation ? ` · English by ${esc(({ claude: 'Claude', openai: 'ChatGPT', gemini: 'Gemini' })[r.engine] || r.engine)}` : ''}</small>${r.translation ? esc(r.translation) : esc(r.notice || 'No translation.')}</div>`);
        btn.remove();
      } catch (err) { btn.disabled = false; btn.textContent = 'Translate to English'; toast(err.message); }
    });
  });
}

// ---------------- work log: calls, follow-ups, notes ----------------
const OUTCOMES = [['staying', 'Staying with us'], ['deciding', 'Still deciding'], ['moving', 'Moving the shares'], ['voicemail', 'Left a voicemail'], ['no_answer', 'No answer'], ['do_not_contact', 'Asked not to be contacted']];
const isoDay = (plus = 0) => { const d = new Date(); d.setDate(d.getDate() + plus); return d.toLocaleDateString('en-CA'); };
function dueIn(date) { return Math.round((Date.parse(date + 'T12:00:00') - Date.parse(isoDay() + 'T12:00:00')) / 86400000); }
function dueLabel(n) { return n < 0 ? `${-n} day${n === -1 ? '' : 's'} overdue` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 7 ? `In ${n} days` : `In ${Math.round(n / 7)} week${n < 11 ? '' : 's'}`; }
const dueTone = (n) => (n < 0 ? 'stop' : n === 0 ? 'warn' : '');

function workPanel(c) {
  const w = c.work || { notes: [], calls: [], followup: null };
  const ro = ME.role !== 'manager';
  const handled = /Licensed advisor|Human first/.test(c.queue || '');
  const f = w.followup;
  const fu = f ? `<div class="fu-set"><div><b>Follow up ${fmtDate(f.date)}</b> <span class="pill ${dueTone(dueIn(f.date))}">${dueLabel(dueIn(f.date))}</span>${f.note ? `<p>${esc(f.note)}</p>` : ''}</div>${ro ? '' : '<div class="row"><button class="btn btn-primary" type="button" data-w="done">Done</button><button class="btn" type="button" data-w="snooze">Snooze a day</button><button class="btn" type="button" data-w="clear">Clear</button></div>'}</div>` : '<p class="muted">No follow-up set.</p>';
  const quick = `<span class="quick" role="group" aria-label="Quick dates">${[['+2 days', 2], ['+1 week', 7], ['+2 weeks', 14], ['+1 month', 30]].map(([t, n]) => `<button type="button" class="chip" data-days="${n}">${t}</button>`).join('')}</span>`;
  const callForm = ro || handled || w.do_not_contact ? '' : `<form class="callf" id="call-form" novalidate>
      <fieldset><legend>How did the call go?</legend><div class="outcomes">${OUTCOMES.map(([k, t]) => `<label class="chip-r"><input type="radio" name="outcome" value="${k}"><span>${t}</span></label>`).join('')}</div></fieldset>
      <div class="field"><label for="call-note">What happened <span class="muted">(optional)</span></label><textarea id="call-note" maxlength="400" rows="3" placeholder="Example: Wants to compare fees first. Call after the ESPP date."></textarea></div>
      <div class="field fu-field"><label for="call-fu">Next follow-up <span class="muted">(optional)</span></label><div class="row"><input type="date" id="call-fu" min="${isoDay()}">${quick}</div></div>
      <div class="err" id="call-err" role="alert"></div>
      <button class="btn btn-primary" type="submit">Log the call</button></form>`;
  const fuForm = ro || w.do_not_contact ? '' : `<details class="fu-form"><summary>${f ? 'Change the follow-up' : 'Set a follow-up without a call'}</summary><form id="fu-form" novalidate><div class="row"><input type="date" id="fu-date" min="${isoDay()}" aria-label="Follow-up date" value="${f ? esc(f.date) : ''}">${quick}</div><input id="fu-note" maxlength="160" placeholder="What to do (optional)" aria-label="What to do" value="${f ? esc(f.note || '') : ''}"><button class="btn" type="submit">Save follow-up</button></form></details>`;
  const noteForm = ro ? '' : `<form id="note-form" class="note-f" novalidate><label class="sr" for="note-t">Add a note</label><textarea id="note-t" maxlength="600" rows="2" placeholder="Add a private note about this client"></textarea><button class="btn" type="submit">Save note</button></form>`;
  const items = [...w.calls.map((x) => ({ ...x, kind: 'call' })), ...w.notes.map((x) => ({ ...x, kind: 'note' }))].sort((a, b) => b.ts.localeCompare(a.ts)).slice(0, 8);
  const log = items.length ? `<ol class="wlog">${items.map((x) => `<li class="${x.kind}"><b>${x.kind === 'call' ? esc(x.label) : 'Note'}</b><time>${fmtTime(x.ts)} · ${esc(x.by)}</time>${(x.kind === 'call' ? x.note : x.text) ? `<p>${esc(x.kind === 'call' ? x.note : x.text)}</p>` : ''}</li>`).join('')}</ol>` : '<p class="muted">No calls or notes yet.</p>';
  const dnc = w.do_not_contact ? `<div class="notice stop">This client asked not to be contacted. No calls or follow-ups.${ro ? '' : ' <button class="btn" type="button" data-w="contact-ok">Allow contact again</button>'}</div>` : '';
  const handledNote = handled && !ro ? '<p class="muted">A licensed advisor or a person handles this client, so calls are logged there. You can still keep notes.</p>' : '';
  return `<section class="panel work" id="work" data-rise><h2>Your work log <small>${ro ? 'read-only' : 'kept in your book · never sent to the AI'}</small></h2>
    ${dnc}<div class="fu">${fu}</div>${callForm}${handledNote}${fuForm}
    <h3 class="sub-h">Calls and notes</h3>${log}${noteForm}</section>`;
}

function wireWork(c) {
  const box = view.querySelector('#work'); if (!box) return;
  const id = c.client_id;
  const reload = (msg) => { toast(msg); checkReminders(); client(id).then(() => view.querySelector('#work')?.scrollIntoView({ block: 'start' })); };
  box.addEventListener('click', async (e) => {
    const chip = e.target.closest('[data-days]');
    if (chip) { const input = chip.closest('.row').querySelector('input[type="date"]'); input.value = isoDay(Number(chip.dataset.days)); input.dispatchEvent(new Event('change')); return; }
    const w = e.target.closest('[data-w]')?.dataset.w; if (!w) return;
    try {
      if (w === 'done') return reload((await post(`/api/clients/${id}/followup-done`)).message);
      if (w === 'clear') return reload((await post(`/api/clients/${id}/followup`, { date: '' })).message);
      if (w === 'snooze') { const f = c.work.followup; const base = f.date < isoDay() ? isoDay() : f.date; const d = new Date(base + 'T12:00:00'); d.setDate(d.getDate() + 1); return reload((await post(`/api/clients/${id}/followup`, { date: d.toLocaleDateString('en-CA'), note: f.note || '' })).message); }
      if (w === 'contact-ok') { const note = await ask('Allow contact again', 'Why is contact allowed again? For example: the client called in and asked us to call back.', true); if (note === null) return; return reload((await post(`/api/clients/${id}/contact-ok`, { note })).message); }
    } catch (err) { toast(err.message); }
  });
  box.querySelector('#call-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = box.querySelector('#call-err'); err.textContent = '';
    const outcome = box.querySelector('input[name="outcome"]:checked')?.value;
    if (!outcome) { err.textContent = 'Pick how the call went.'; return; }
    const btn = e.submitter; btn.disabled = true;
    try { reload((await post(`/api/clients/${id}/call`, { outcome, note: box.querySelector('#call-note').value, followup_date: box.querySelector('#call-fu').value })).message); }
    catch (x) { err.textContent = x.message; btn.disabled = false; }
  });
  box.querySelector('#call-form')?.addEventListener('change', (e) => {
    if (e.target.name !== 'outcome') return;
    const fu = box.querySelector('.fu-field'); const dnc = e.target.value === 'do_not_contact';
    fu.hidden = dnc; if (dnc) box.querySelector('#call-fu').value = '';
    if (!box.querySelector('#call-fu').value && ['deciding', 'voicemail', 'no_answer'].includes(e.target.value)) box.querySelector('#call-fu').value = isoDay(e.target.value === 'deciding' ? 7 : 2);
  });
  box.querySelector('#fu-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { reload((await post(`/api/clients/${id}/followup`, { date: box.querySelector('#fu-date').value, note: box.querySelector('#fu-note').value })).message); } catch (x) { toast(x.message); }
  });
  box.querySelector('#note-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const t = box.querySelector('#note-t').value.trim(); if (!t) return toast('Write the note first.');
    try { reload((await post(`/api/clients/${id}/note`, { text: t })).message); } catch (x) { toast(x.message); }
  });
}

// ---------------- reminders: menu badge, browser alerts, calendar link ----------------
const notifyOn = () => localStorage.getItem('ng_notify') === 'on' && 'Notification' in window && Notification.permission === 'granted';
async function toggleNotify() {
  if (!('Notification' in window)) return toast('This browser cannot show reminders.');
  if (notifyOn()) { localStorage.setItem('ng_notify', 'off'); return toast('Browser reminders off.'); }
  const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (perm !== 'granted') return toast('Reminders are blocked for this site. Allow notifications in the browser settings.');
  localStorage.setItem('ng_notify', 'on');
  toast('Browser reminders on. While NorthGate is open, follow-ups due today pop up once.');
  checkReminders();
}
async function checkReminders(first = false) {
  let fl; try { fl = await api('/api/followups'); } catch { return; }
  const due = (fl.followups || []).filter((f) => f.due_in <= 0);
  for (const nav of document.querySelectorAll('#nav a[href="#home"], #tabs a[href="#home"]')) {
    let b = nav.querySelector('.nav-badge');
    if (!due.length) { b?.remove(); continue; }
    if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; nav.append(b); }
    b.textContent = due.length; b.title = `${due.length} follow-up${due.length === 1 ? '' : 's'} due or overdue`;
  }
  if (first && due.length && !sessionStorage.getItem('ng_due_told')) { sessionStorage.setItem('ng_due_told', '1'); toast(`${due.length} follow-up${due.length === 1 ? ' is' : 's are'} due today or overdue. They are on the Overview.`); }
  if (!notifyOn()) return;
  const shown = JSON.parse(localStorage.getItem('ng_notified') || '{}'), day = isoDay();
  for (const f of due) {
    const k = `${f.client_id}:${f.date}`;
    if (shown[k] === day) continue;
    shown[k] = day;
    // Client ID only: a notification can show on a locked screen.
    const n = new Notification('NorthGate follow-up', { body: `${f.client_id} · ${dueLabel(f.due_in)}`, tag: 'ng-' + f.client_id, icon: '/assets/favicon.svg' });
    n.onclick = () => { window.focus(); location.hash = '#client/' + f.client_id; n.close(); };
  }
  localStorage.setItem('ng_notified', JSON.stringify(shown));
}
async function calendarDialog() {
  const dlg = document.getElementById('dlg');
  let link, changed = false;
  const wasLinked = !!view.querySelector('[data-rem="cal"]')?.textContent.includes('connected');
  try { link = (await post('/api/calendar/link', {})).link; } catch (e) { return toast(e.message); }
  const local = /^(localhost|127\.|\[::1\])/.test(location.hostname);
  const paintDlg = () => {
    dlg.innerHTML = `<form method="dialog" class="cal-dlg"><h2>Connect your calendar</h2>
      <p>Your calendar app subscribes to this private address and checks it about every hour. Follow-ups and key dates appear with client IDs only, each with a 9:00 reminder.</p>
      <div class="field"><label for="cal-url">Your private calendar address</label><div class="row"><input id="cal-url" readonly value="${esc(link.url)}"><button class="btn" type="button" data-c="copy">Copy</button></div></div>
      <div class="row cal-apps"><a class="btn btn-primary" href="${esc(link.webcal)}">Open in Apple Calendar</a><a class="btn" href="https://calendar.google.com/calendar/r?cid=${encodeURIComponent(link.webcal)}" target="_blank" rel="noopener noreferrer">Google Calendar</a><a class="btn" href="https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(link.url)}&amp;name=NorthGate" target="_blank" rel="noopener noreferrer">Outlook</a></div>
      ${local ? '<p class="notice warn">NorthGate is running on this computer, so Google and Outlook cannot reach the address from their servers. Apple Calendar on this Mac works now. The others work once NorthGate has a public web address.</p>' : ''}
      <p class="muted">Last checked by a calendar: ${link.last_fetch ? fmtTime(link.last_fetch) : 'not yet'}. Anyone with the address can see the client IDs and dates, so keep it private.</p>
      <div class="row"><button class="btn" type="button" data-c="new">Make a new address</button><button class="btn btn-stop" type="button" data-c="off">Turn off</button><span class="grow"></span><a class="btn" href="/api/calendar.ics" download="northgate.ics">Download once (.ics)</a><button class="btn" value="close">Close</button></div></form>`;
  };
  paintDlg();
  dlg.onclick = async (e) => {
    const c = e.target.closest('[data-c]')?.dataset.c; if (!c) return;
    try {
      if (c === 'copy') { await navigator.clipboard.writeText(link.url); return toast('Calendar address copied.'); }
      if (c === 'new') { link = (await post('/api/calendar/link', { action: 'new' })).link; changed = true; paintDlg(); return toast('New address made. The old one stopped working.'); }
      if (c === 'off') { const r = await post('/api/calendar/link', { action: 'off' }); changed = true; dlg.close(); toast(r.message); }
    } catch (x) { toast(x.message); }
  };
  dlg.addEventListener('close', () => { dlg.onclick = null; if ((changed || !wasLinked) && (!location.hash || location.hash === '#home')) home(); }, { once: true });
  dlg.showModal();
}

// ---------------- call prep sheet (printable) ----------------
async function prep(id) {
  const [c, trail] = await Promise.all([api('/api/clients/' + encodeURIComponent(id)), api('/api/audit?client=' + encodeURIComponent(id)).catch(() => ({ entries: [] }))]);
  // Human review first: no call script, so there is nothing to prepare. Back to the client page.
  if (c.detail?.human_review) { location.replace('#client/' + encodeURIComponent(id)); return; }
  const d = c.detail, w = c.work || { notes: [], calls: [], followup: null };
  const lang = d ? (d.preferred_language === 'es' ? 'Spanish' : 'English') : (c.language === 'es' ? 'Spanish' : c.language ? 'English' : 'not recorded');
  const top = d ? [...(d.reasons || [])].sort((a, b) => b.points - a.points).slice(0, 3) : [];
  const quote = (field) => (d?.evidence || []).find((e) => e.field === field);
  const why = d ? `<ol class="why">${top.map((r) => { const q = quote(r.field); return `<li><b>${esc(r.label)}</b> <span class="muted">+${r.points}</span>${q ? `<q>${esc(q.quote)}</q><small>${esc(q.channel)}, ${fmtTime(q.ts)}</small>` : ''}</li>`; }).join('')}</ol><p class="muted">${d.A} + ${d.B} + ${d.C} = ${d.score} points · rank ${d.rank}</p>` : `<p>${c.score} points · ${esc(c.queue_reason || c.queue)}. Reasons: ${NO_DATA}</p>`;
  const ideas = d?.conversation_ideas ? `<ul>${d.conversation_ideas.split('|').map((t) => `<li>${esc(t.trim())}</li>`).join('')}</ul>` : `<p class="muted">${NO_DATA}</p>`;
  const rules = [
    d?.product_offers_disabled && 'They said they have decided to transfer. Respect it; mention other accounts only if they ask.',
    'Tax questions go to a licensed advisor. No tax, legal or investment advice on this call.',
    'Do not promise outcomes, prices or timings.',
    d?.needs_confirmation && !d.reviewed_conflict && `Offer wording is on hold: ${d.needs_confirmation}`,
    lang === 'Spanish' && 'They prefer Spanish.',
    w.do_not_contact && 'They asked not to be contacted. Do not call.',
  ].filter(Boolean);
  const lastCall = w.calls[0];
  const lastOut = (d?.messages || []).filter((m) => m.dir !== 'inbound').slice(-1)[0];
  const lastIn = (d?.messages || []).filter((m) => m.dir === 'inbound').slice(-1)[0];
  const f = w.followup;
  paint(`<div class="prep">
    <div class="topline no-print" data-rise><a class="btn" href="#client/${esc(id)}">Back to ${esc(c.name.split(' ')[0])}</a><div class="row"><button class="btn btn-primary" type="button" id="prep-print">Print or save PDF</button><a class="btn" href="#client/${esc(id)}" id="prep-log">Log the call</a></div></div>
    <article class="sheet" data-rise>
      <header><h1>Call prep: ${esc(c.name)}</h1><p>${esc(c.client_id)} · ${esc(c.segment || d?.segment || 'segment not recorded')} · prefers ${esc(d?.preferred_channel || c.channel || 'not recorded')} · ${lang}${d?.best_contact_time ? ` · best time: ${esc(d.best_contact_time)}` : ''}</p></header>
      <div class="sheet-grid">
        <section class="wide"><h2>Why now</h2>${why}</section>
        <section><h2>Key date</h2>${c.next_key_date ? `<p class="big">${fmtDate(c.next_key_date)}</p><p>${esc(c.next_key_date_type || 'Key date')}${c.days_to_next_key_date != null ? ` · ${c.days_to_next_key_date} days after the data date` : ''}</p>` : `<p class="muted">${NO_DATA}</p>`}</section>
        <section><h2>With us today</h2><p>Products: <b>${esc(d ? (d.has_products === 'none' ? 'none' : d.has_products) : 'not recorded')}</b></p><p>Transfer signal: <b>${esc(lab(c.transfer_status) || 'none')}</b></p><p class="muted">Transferable value ${money(c.value)}, context only, never used to rank.</p></section>
        <section><h2>Talking points</h2>${ideas}</section>
        <section><h2>Keep in mind</h2><ul class="rules">${rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></section>
        <section><h2>Last contact</h2>${lastCall ? `<p><b>${esc(lastCall.label)}</b> · ${fmtTime(lastCall.ts)}${lastCall.note ? `<br>${esc(lastCall.note)}` : ''}</p>` : ''}${lastIn ? `<p>Client wrote ${fmtTime(lastIn.ts)}: <q>${esc(String(lastIn.body).slice(0, 220))}</q></p>` : ''}${lastOut ? `<p class="muted">We last wrote ${fmtTime(lastOut.ts)}.</p>` : ''}${!lastCall && !lastIn && !lastOut ? '<p class="muted">No contact recorded.</p>' : ''}</section>
        <section><h2>Open follow-up</h2>${f ? `<p><b>${fmtDate(f.date)}</b> · ${dueLabel(dueIn(f.date))}${f.note ? `<br>${esc(f.note)}` : ''}</p>` : '<p class="muted">None.</p>'}</section>
        <section><h2>Your notes</h2>${w.notes.length ? `<ul>${w.notes.slice(0, 3).map((n) => `<li>${esc(n.text)} <small class="muted">${fmtShort(n.ts)}</small></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>'}</section>
        <section class="wide"><h2>Recent activity</h2>${timeline(trail.entries.slice(0, 4))}</section>
        <section class="wide lines"><h2>Notes from this call</h2><div class="ruled" aria-hidden="true"></div></section>
      </div>
      <footer>NorthGate · synthetic class data · not financial advice · printed ${fmtDate(isoDay())}</footer>
    </article></div>`, () => {
    view.querySelector('#prep-print').addEventListener('click', () => window.print());
    view.querySelector('#prep-log').addEventListener('click', (e) => { e.preventDefault(); location.hash = '#client/' + id; setTimeout(() => view.querySelector('#work')?.scrollIntoView({ block: 'start' }), 350); });
  });
}

function draftPanel(c, ro) {
  const d = c.detail;
  if (d.locked) return `<h2>Outreach locked</h2><div class="notice stop">${d.human_review ? `Human review first. ${esc(d.human_review)} ` : 'This case is handled by a licensed advisor or a person. '}There is no AI draft, no call script and no product offer.</div>`;
  const phone = c.channel === 'phone';
  const flags = [
    // The team's check has three results: PASS, PASS_WITH_EDIT (passed, with an instruction for the RM) and BLOCKED.
    d.second_check === 'PASS' ? '<span class="pill live">Second check: pass</span>' : d.second_check === 'PASS_WITH_EDIT' ? '<span class="pill warn">Second check: pass, with a note</span>' : '<span class="pill stop">Second check: fail · blocked</span>',
    d.product_offers_disabled ? '<span class="pill">Other product offers off: client decided to transfer</span>' : '',
    n8nPill(),
  ].join('');
  const conflict = d.needs_confirmation && !d.reviewed_conflict
    ? `<div class="notice">Held for review: ${esc(d.needs_confirmation)} <div data-mt="8">${ro ? '' : '<button class="btn" type="button" data-act="confirm-wording">Mark wording reviewed</button>'}</div></div>` : '';
  // What the second check asks the RM to keep in mind. It does not hold the draft back.
  const checkNote = d.second_check === 'PASS_WITH_EDIT' && d.second_check_notes ? `<div class="notice" data-mb="12"><b>Note from the second check:</b> ${esc(d.second_check_notes)}</div>` : '';
  const status = d.approval_status;
  const done = ['sent_test_inbox', 'sent_simulated', 'recorded_in_n8n', 'rejected', 'escalated', 'call_logged'].includes(status);
  let actions = '';
  if (ro) actions = '<p class="muted" data-mt="10">Read-only. Only the assigned manager can approve, edit or reject.</p>';
  else if (done) actions = `<div class="notice ok" data-mt="10">${esc(lab(status))}.${status === 'sent_simulated' ? ' n8n is in demo mode, so nothing left the server.' : ''}</div>`;
  else if (status === 'approved_pending_send') actions = `<div class="undo" id="undo" data-mt="10"><div class="row"><span id="undo-left">Sending…</span><button class="btn" type="button" data-act="undo">Undo</button></div><span class="track"><span class="fill" id="undo-bar"></span></span></div>`;
  else if (phone) actions = `<div class="decide"><div class="row"><a class="btn btn-primary" href="#work" data-jump-work>Log the call</a><a class="btn" href="#prep/${esc(c.client_id)}">Call prep sheet</a><button class="btn btn-stop" type="button" data-act="escalate">Escalate</button></div><p class="muted">Phone clients get a call script, never an email.</p></div>`;
  else actions = `<div class="decide"><label class="tick"><input type="checkbox" id="read"> I have read this reply</label>
      <div class="row"><button class="btn btn-primary" type="button" data-act="approve" disabled>Approve and send</button><button class="btn" type="button" data-act="edit">Edit</button><button class="btn" type="button" data-act="reject">Reject</button><button class="btn btn-stop" type="button" data-act="escalate">Escalate</button></div>
      <p class="muted">After approval there is an 8-second undo. ${N8N === 'live' ? 'n8n re-checks the text and records the decision; it has no email node.' : 'Delivery is simulated until n8n is connected.'}</p></div>`;
  return `<h2>${phone ? 'Call script' : 'Draft reply'} <small>${phone ? 'phone' : 'email'} · ${d.preferred_language === 'es' ? 'Spanish' : 'English'}</small></h2>
    <div class="status3" data-mb="12">${flags}</div>${checkNote}${conflict}
    ${phone ? '' : `<p data-my="10"><b>${esc(d.subject)}</b></p>`}
    <div class="draft-text" tabindex="0">${esc(d.draft)}</div>${actions}`;
}

function wireDraft(c) {
  const id = c.client_id, panel = view.querySelector('#draft-panel');
  const read = panel.querySelector('#read'), approveBtn = panel.querySelector('[data-act="approve"]');
  read?.addEventListener('change', () => (approveBtn.disabled = !read.checked));
  if (c.detail.approval_status === 'approved_pending_send' && c.detail.undo_until) startUndo(id, c.detail.undo_until);
  panel.addEventListener('click', async (e) => {
    if (e.target.closest('[data-jump-work]')) { e.preventDefault(); const w = view.querySelector('#work'); w?.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' }); w?.querySelector('input[name="outcome"]')?.focus({ preventScroll: true }); return; }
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
// ---------------- monthly report ----------------
const STATUS_TONE = { act: 'hot', held: 'warn', contacted: 'ok', rejected: '', escalated: 'warn', case: 'warn', watch: 'hot', snoozed: '', out: '', quiet: '' };
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
function downloadCsv(name, head, rows) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([[head.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n')], { type: 'text/csv' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const monthName = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

async function report(params) {
  const now = new Date().toISOString().slice(0, 7);
  const month = /^20\d\d-\d\d$/.test(params.get('month') || '') ? params.get('month') : now;
  const r = await api('/api/report?month=' + month);
  const ro = ME.role === 'auditor';
  const months = [0, 1, 2].map((i) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - i); return d.toISOString().slice(0, 7); });
  const total = r.book_size || 1;
  const stack = r.statuses.filter((s) => s.count).map((s) => `<i class="st-${s.key}" data-w="${(s.count / total) * 100}" title="${esc(s.label)}: ${s.count}"></i>`).join('');
  const did = (k) => r.actions[k] || 0;
  const acts = [['Drafts approved', did('Approved, undo window open') - did('Approval undone before send')], ['Drafts edited', did('Draft edited and re-checked')], ['Edits refused by the re-check', did('Edit refused by re-check')], ['Drafts rejected', did('Draft rejected')], ['Escalated to an advisor', did('Escalated to licensed advisor')], ['Calls logged', did('Call logged')], ['Follow-ups set', did('Follow-up set')], ['Follow-ups done', did('Follow-up done')], ['Notes added', did('Note added')], ['Wording conflicts reviewed', did('Offer wording conflict reviewed')], ['Questions to the assistant', did('Asked the assistant')], ['Messages translated', did('Translated a client message')]];
  const sig = (k) => r.signals[k] || 0;
  const html = `<div class="topline" data-rise><div><h1>Monthly report</h1><p>${monthName(month)} · ${ro ? 'all demo books' : 'your book'} · data ranked ${fmtDate(r.as_of)}. ${esc(r.note)}</p></div>
    <div class="actions no-print"><div class="field"><label for="rm-month" class="sr">Month</label><select id="rm-month">${months.map((m) => `<option value="${m}" ${m === month ? 'selected' : ''}>${monthName(m)}</option>`).join('')}</select></div><button class="btn" type="button" id="rp-csv">Export CSV</button><button class="btn btn-dark" type="button" id="rp-print">Print or save PDF</button></div></div>
  <section class="panel" data-rise><h2>Status of every client <small>${r.book_size.toLocaleString()} clients</small></h2>
    <div class="stack" role="img" aria-label="${esc(r.statuses.filter((s) => s.count).map((s) => `${s.label} ${s.count}`).join(', '))}">${stack}</div>
    <div class="legend">${r.statuses.map((s) => `<button type="button" class="lg" data-st="${s.key}" aria-pressed="false" ${s.count ? '' : 'disabled'}><i class="st-${s.key}"></i><b data-count="${s.count}">${s.count}</b>${esc(s.label)}</button>`).join('')}</div>
  </section>
  <div class="grid g3">
    <section class="panel" data-rise><h2>This month's work</h2><ul class="facts">${acts.map(([t, n]) => `<li><span>${esc(t)}</span><b data-count="${n}">${n}</b></li>`).join('')}</ul><p class="muted">Counted from the action history for ${monthName(month)}.</p></section>
    <section class="panel" data-rise><h2>Transfer signals</h2><ul class="facts">
      <li><span>Transfer case open</span><b data-count="${sig('transfer_case_open')}">${sig('transfer_case_open')}</b></li>
      <li><span>Said they will transfer</span><b data-count="${sig('said_will_transfer')}">${sig('said_will_transfer')}</b></li>
      <li><span>Viewed transfer pages</span><b data-count="${sig('viewed_transfer_pages')}">${sig('viewed_transfer_pages')}</b></li>
      <li><span>No transfer signal</span><b data-count="${sig('no_transfer_signal')}">${sig('no_transfer_signal')}</b></li>
      <li><span>No signal detail in the data</span><b data-count="${sig('not_scored')}">${sig('not_scored')}</b></li></ul>
      <p class="muted">Each client counts once, by their strongest signal. A signal never means the client has left.</p></section>
    <section class="panel" data-rise><h2>Coming up</h2><ul class="facts">
      <li><span>On the priority list</span><b data-count="${r.on_list}">${r.on_list}</b></li>
      <li><span>Key dates in ${monthName(month).split(' ')[0]}</span><b data-count="${r.key_dates.this_month}">${r.key_dates.this_month}</b></li>
      <li><span>Key dates next month</span><b data-count="${r.key_dates.next_month}">${r.key_dates.next_month}</b></li></ul>
      <p class="muted">Key dates are vesting, expiry and qualifying dates from the data.</p></section>
  </div>
  <section class="panel" data-rise><h2>Client by client <small id="rp-count"></small></h2>
    <div class="filters inline no-print"><div class="field"><label for="rp-q">Search</label><input id="rp-q" type="search" placeholder="Name or C1…" autocomplete="off"></div></div>
    <div class="table-wrap"><table><thead><tr><th>ID</th><th>Client</th><th class="num">Points</th><th>Status this month</th><th>Next step</th><th class="hide-sm">Last action</th><th class="hide-sm">Key date</th></tr></thead><tbody id="rp-rows"></tbody></table></div></section>`;
  paint(html, () => {
    let only = null;
    const draw = () => {
      const q = view.querySelector('#rp-q').value.trim().toLowerCase();
      const rows = r.rows.filter((x) => (!only || x.status === only) && (!q || x.name.toLowerCase().includes(q) || x.client_id.toLowerCase().includes(q)));
      view.querySelector('#rp-rows').innerHTML = rows.slice(0, 300).map((x) => `<tr class="rowlink" data-go="#client/${esc(x.client_id)}"><td class="id">${esc(x.client_id)}</td><td><a href="#client/${esc(x.client_id)}"><b>${esc(x.name)}</b></a></td><td class="num">${x.score ?? '<span class="muted">—</span>'}</td><td><span class="pill ${STATUS_TONE[x.status]}">${esc(x.status_label)}</span></td><td>${esc(x.next_step)}</td><td class="hide-sm">${x.last_action ? `${esc(x.last_action.action)}<br><span class="muted">${fmtTime(x.last_action.ts)}</span>` : '<span class="muted">None this month</span>'}</td><td class="hide-sm date">${x.next_key_date ? fmtDate(x.next_key_date) : '<span class="muted">—</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No clients match.</td></tr>';
      setList('Monthly report', rows.map((x) => x.client_id));
      view.querySelector('#rp-count').textContent = `${rows.length.toLocaleString()} shown${rows.length > 300 ? ' (first 300; export for all)' : ''}`;
      return rows;
    };
    view.querySelector('.legend').addEventListener('click', (e) => {
      const b = e.target.closest('[data-st]'); if (!b) return;
      only = only === b.dataset.st ? null : b.dataset.st;
      view.querySelectorAll('.legend [data-st]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.st === only)));
      draw();
    });
    view.querySelector('#rp-q').addEventListener('input', draw);
    view.querySelector('#rp-rows').addEventListener('click', (e) => { const tr = e.target.closest('[data-go]'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.go; });
    view.querySelector('#rm-month').addEventListener('change', (e) => { location.hash = '#report?month=' + e.target.value; });
    view.querySelector('#rp-print').addEventListener('click', () => window.print());
    view.querySelector('#rp-csv').addEventListener('click', () => {
      const rows = r.rows.filter((x) => !only || x.status === only);
      downloadCsv(`northgate-report-${month}-${ME.rm_id || 'all'}.csv`, ['month', 'client_id', 'name', 'points', 'status', 'next_step', 'last_action', 'last_action_at', 'next_key_date', 'queue'],
        rows.map((x) => [month, x.client_id, x.name, x.score, x.status_label, x.next_step, x.last_action?.action, x.last_action?.ts, x.next_key_date, x.queue]));
      toast(`Exported ${rows.length} clients.`);
    });
    draw();
    view.querySelectorAll('.stack i').forEach((i) => { i.style.flexGrow = i.dataset.w; });
  });
}

// ---------------- cases ----------------
const REF_STATUS = { open: 'Open', contacted: 'Client called', resolved: 'Resolved', with_compliance: 'With compliance' };
const URGENT = ['expiring_sar', 'blackout_insider', 'angry_or_legal', 'approval_request', 'prompt_injection'];
async function cases() {
  const { cases, as_of } = await api('/api/cases');
  const asOf = Date.parse(as_of || new Date().toISOString());
  const reasons = [...new Set(cases.map((k) => k.reason))].sort();
  // Waiting counts from the referral (the monthly run), not from the client's message. The server works it out.
  const waited = (k) => k.waiting_days ?? null;
  const keyDays = (k) => k.days_to_key_date;
  const isAdv = ME.role === 'advisor';
  const openHref = (id) => (isAdv ? `#referral/${esc(id)}` : `#client/${esc(id)}`);
  const showRm = ME.role !== 'manager';
  const html = `${disclosure()}<div class="topline" data-rise><div><h1>${ME.role === 'advisor' ? 'Referrals' : 'Cases'}</h1><p>Locked from outreach. No AI draft, no product offer. Handled by a licensed advisor or a person. Waiting counts from the referral on ${fmtDate(as_of)}; the client's message may be older. Blackout insider cases also go to compliance.</p></div>
    <img class="art" src="/assets/art/advisor.webp" alt="" width="96" height="96"></div>
    <div class="filters" data-rise>
      <div class="field"><label for="cq">Search</label><input id="cq" type="search" placeholder="Client ID or words" autocomplete="off"></div>
      <div class="field"><label for="rf">Reason</label><select id="rf"><option value="">All reasons (${cases.length})</option>${reasons.map((r) => `<option value="${esc(r)}">${esc(r.replace(/_/g, ' '))} (${cases.filter((k) => k.reason === r).length})</option>`).join('')}</select></div>
      <div class="field"><label for="cs">Sort</label><select id="cs"><option value="urgent">Urgent first</option><option value="keydate">Key date soonest</option><option value="oldest">Oldest message</option><option value="newest">Newest message</option></select></div>
    </div>
    <div class="panel" data-rise>${cases.length ? `<p class="muted" id="cc"></p><div class="table-wrap"><table><thead><tr><th>Client</th><th>Reason</th><th>Client's words</th><th class="num">Waiting</th><th class="hide-sm">Message date</th>${showRm ? `<th>${ME.role === 'advisor' ? 'Referred by' : 'RM'}</th>` : ''}</tr></thead><tbody id="cr"></tbody></table></div>` : '<div class="empty"><img src="/assets/art/escalation.webp" alt="" width="140" height="140">No cases are open.</div>'}</div>`;
  paint(html, () => {
    if (!cases.length) return;
    const draw = () => {
      const f = view.querySelector('#rf').value, q = view.querySelector('#cq').value.trim().toLowerCase(), sort = view.querySelector('#cs').value;
      const rows = cases.filter((k) => (!f || k.reason === f) && (!q || k.client_id.toLowerCase().includes(q) || (k.quote || '').toLowerCase().includes(q)))
        .sort((a, b) => sort === 'newest' ? Date.parse(b.ts || 0) - Date.parse(a.ts || 0)
          : sort === 'oldest' ? Date.parse(a.ts || 0) - Date.parse(b.ts || 0)
          : sort === 'keydate' ? (keyDays(a) ?? 1e9) - (keyDays(b) ?? 1e9)
          : (URGENT.includes(b.reason) - URGENT.includes(a.reason)) || (keyDays(a) ?? 1e9) - (keyDays(b) ?? 1e9) || Date.parse(a.ts || 0) - Date.parse(b.ts || 0));
      view.querySelector('#cr').innerHTML = rows.map((k) => { const w = waited(k), kd = keyDays(k); return `<tr><td><a href="${openHref(k.client_id)}"><b>${esc(k.client_id)}</b></a>${k.outcome && k.outcome !== 'open' ? `<br><span class="pill ${k.outcome === 'resolved' ? 'live' : k.outcome === 'with_compliance' ? 'stop' : ''}" data-mt="4">${esc(REF_STATUS[k.outcome] || k.outcome)}</span>` : ''}</td><td><span class="pill warn">${esc(k.reason.replace(/_/g, ' '))}</span>${URGENT.includes(k.reason) ? '<br><span class="pill hot" data-mt="4">Urgent</span>' : ''}${k.compliance ? '<br><span class="pill stop" data-mt="4">Also sent to compliance</span>' : ''}</td><td>${k.quote ? `<q>${esc(k.quote)}</q><br><span class="muted">${esc(k.message_id || '')}</span>` : `<span class="muted">${NO_DATA}</span>`}</td><td class="num">${w == null ? '—' : `<b class="${w > 30 ? 'late' : ''}">${w}</b> d`}${kd != null ? `<span class="case-wait ${kd <= 14 ? 'soon' : ''}">${kd < 0 ? `key date passed ${-kd} d ago` : `key date in ${kd} d`}</span>` : /sar/.test(k.reason) ? '<span class="case-wait">expiry date: not in the data</span>' : ''}</td><td class="hide-sm">${fmtDate(k.ts)}${k.message_age_days != null ? `<span class="case-wait">${k.message_age_days} d before the referral</span>` : ''}</td>${showRm ? `<td>${esc(k.rm_name)}</td>` : ''}</tr>`; }).join('') || '<tr><td colspan="6" class="empty">No cases match.</td></tr>';
      view.querySelector('#cc').textContent = `${rows.length} of ${cases.length} cases · ${cases.filter((k) => URGENT.includes(k.reason)).length} urgent · ${cases.filter((k) => k.compliance).length} also with compliance · ${cases.filter((k) => keyDays(k) != null && keyDays(k) >= 0 && keyDays(k) <= 14).length} with a key date in the next 14 days`;
    };
    ['#rf', '#cs'].forEach((s) => view.querySelector(s).addEventListener('change', draw));
    view.querySelector('#cq').addEventListener('input', draw);
    draw();
  });
}

// ---------------- client app simulation (demo) ----------------
// The client's Transfer page in the Northgate client portal (web). Clicking Transfer asks the server; the note
// appears only when all six checks pass. The page gets the note text and two equal buttons, never expected value,
// dollar figures or links. The demo shows the approved English version; a switch shows the client's own language.
const CV_T = {
  en: { nav: ['Accounts', 'Key dates', 'Messages', 'Transfer', 'Guides'], hi: 'Hi', title: 'Transfer shares to another firm', lead: 'Move shares from your Northgate stock plan account to an account at another firm.', firm: 'Receiving firm', firmPh: 'Name of the other firm', acct: 'Account number at the other firm', shares: 'Shares to move', all: 'All shares', btn: 'Transfer', done: 'Your transfer has started.', doneSub: 'You can follow it under Recent activity on the Accounts page.', thanks: 'Thank you', learn: 'A Northgate advisor will reach out to explain the options. Your transfer is not changed or delayed.', meet: 'Your relationship manager will introduce you to your private advisor and set up a time. Your transfer is not changed or delayed.', ok: 'OK', close: 'Close' },
  es: { nav: ['Cuentas', 'Fechas clave', 'Mensajes', 'Transferir', 'Guías'], hi: 'Hola', title: 'Transferir acciones a otra firma', lead: 'Mueva las acciones de su cuenta del plan de acciones de Northgate a una cuenta en otra firma.', firm: 'Firma que recibe', firmPh: 'Nombre de la otra firma', acct: 'Número de cuenta en la otra firma', shares: 'Acciones a mover', all: 'Todas las acciones', btn: 'Transferir', done: 'Su transferencia ha comenzado.', doneSub: 'Puede seguirla en Actividad reciente, en la página Cuentas.', thanks: 'Gracias', learn: 'Un asesor de Northgate se comunicará con usted para explicarle las opciones. Su transferencia no cambia ni se retrasa.', ok: 'Entendido', close: 'Cerrar' },
};
const LANG_NAME = { en: 'English', es: 'Spanish' };
let CV_BANNER = null;
// The approved note as a banner: the matched product on a dark stub, the note word for word, two equal buttons.
function noteBox(id, h, title, product, lines, btns, lang) {
  return `<aside class="pt-note${product ? '' : ' no-prod'}" id="${id}" aria-labelledby="${id}-t" lang="${esc(lang)}"><${h} class="pt-nt" id="${id}-t">${esc(title)}</${h}>
    ${product ? `<p class="pt-prod">${esc(product)}</p>` : ''}<div class="pt-nb">${lines.map((l, i) => `<p${lines.length > 1 && i === lines.length - 1 ? ' class="pt-fine"' : ''}>${esc(l)}</p>`).join('')}</div>
    <div class="cv-btns">${btns.map(([k, n]) => `<button class="cv-b" type="button" data-cv="${k}">${esc(n)}</button>`).join('')}</div></aside>`;
} // the note to show after re-rendering the Client view, once
async function clientView(id) {
  const v = await api('/api/client-app/' + encodeURIComponent(id));
  const foreign = v.language !== 'en';
  const mode = foreign && localStorage.getItem('ng_cv_lang') === 'client' ? 'client' : 'en';
  const t = CV_T[mode === 'client' ? v.language : 'en'] || CV_T.en;
  const checks = v.checks.map((x) => `<li class="${x.ok ? 'ok' : 'no'}"><span class="cv-mark" aria-hidden="true">${x.ok ? '✓' : '✕'}</span><span>${esc(x.label)}</span><span class="sr">${x.ok ? 'passes' : 'fails'}</span></li>`).join('');
  const events = v.events.length ? `<ol class="trail">${v.events.map((e) => `<li><b>${esc(e.label.replace('Client app: ', ''))}${e.language ? ` (${LANG_NAME[e.language] || e.language})` : ''}</b><span class="muted">${fmtTime(e.ts)}${e.by ? ` · ${esc(e.by)}` : ''}</span></li>`).join('')}</ol>` : '<p class="muted">Nothing clicked yet.</p>';
  const body = v.submitted
    ? `<div class="cv-done" role="status"><b aria-hidden="true">✓</b><h3>${esc(t.done)}</h3><p>${esc(t.doneSub)}</p></div>`
    : `<form class="cv-form" id="cv-form" novalidate><h3>${esc(t.title)}</h3><p>${esc(t.lead)}</p>
        <div class="cv-fields"><label>${esc(t.firm)}<input type="text" placeholder="${esc(t.firmPh)}" disabled></label>
        <label>${esc(t.acct)}<input type="text" placeholder="••••••" disabled></label>
        <label>${esc(t.shares)}<select disabled><option>${esc(t.all)}</option></select></label></div>
        <button class="cv-go" type="submit"${v.can_drive ? '' : ' disabled'}>${esc(t.btn)}</button></form>`;
  const langSwitch = foreign && v.has_english ? `<div class="cv-lang" role="group" aria-label="Note language"><span>Note language</span><button type="button" class="chip" data-lang="en" aria-pressed="${mode === 'en'}">English (demo)</button><button type="button" class="chip" data-lang="client" aria-pressed="${mode === 'client'}">${esc(LANG_NAME[v.language] || v.language)} (what ${esc(v.first_name || 'the client')} gets)</button></div>` : '';
  const html = `${disclosure()}<div class="topline" data-rise><div><p><a href="#client/${esc(id)}">‹ Back to the client</a></p><h1>Client view <small class="muted">demo</small></h1><p>The Transfer page ${esc(v.first_name || id)} sees in the Northgate client portal. Clicks here are simulated and logged; nothing is sent to the client.</p></div></div>
    ${langSwitch}
    <div class="cv-grid" data-mt="12">
      <div class="cv-web" data-rise>
        <div class="cv-chrome" aria-hidden="true"><i></i><i></i><i></i><span>Northgate client portal · Transfer</span></div>
        <div class="cv-site" id="cv-screen" lang="${mode === 'client' ? esc(v.language) : 'en'}">
          <header class="cv-head"><b>Northgate</b><nav>${t.nav.map((n, i) => `<span${i === 3 ? ' class="on"' : ''}>${esc(n)}</span>`).join('')}</nav><span class="cv-who">${esc(t.hi)}, ${esc(v.first_name || '')}</span></header>
          <main class="cv-main">${body}</main>
        </div>
      </div>
      <div class="grid">
        <section class="panel" data-rise><h2>What the code checks <small>all six must pass</small></h2><ul class="cv-checks">${checks}</ul>
          <p data-mt="10">${v.would_show ? '<span class="pill live">The note will show when the Transfer page opens</span>' : `<span class="pill">${v.note_closed && v.checks.every((x) => x.ok) ? 'No note: the client already tapped Learn more' : 'No note: the page shows only the form'}</span>`}</p>
          ${v.has_plan ? '' : `<p class="muted">This client is not on the offer plan. ${NO_DATA}</p>`}
          <p class="muted" data-mt="8">The note is a banner above the form when ${esc(v.first_name || 'the client')} opens the Transfer page. The Transfer button always submits straight away.</p></section>
        ${v.can_drive ? `<section class="panel" data-rise><h2>Demo controls</h2>
          <label class="cv-switch"><input type="checkbox" id="cv-holdout"${v.holdout_demo ? ' checked' : ''}> Put this client in the holdout group (demo). The plan has holdout ${v.holdout_plan ? 'on' : 'off'} this month.</label>
          <div class="row" data-mt="10"><button class="btn btn-dark" type="button" id="cv-open"${v.submitted || v.continued ? ' disabled' : ''}>Open the Transfer page as ${esc(v.first_name || 'the client')}</button><button class="btn" type="button" id="cv-reset">Reset this demo</button></div></section>` : '<p class="muted">Read-only: the auditor can look but not click.</p>'}
        <section class="panel" data-rise><h2>What happened <small>saved to the audit log</small></h2>${events}</section>
      </div>
    </div>`;
  paint(html, () => {
    const screen = view.querySelector('#cv-screen');
    const ev = async (event) => post(`/api/client-app/${id}/event`, { event });
    // The banner sits above the form, as on the client's own portal. It never stands between the client and Transfer.
    const shown = CV_BANNER; CV_BANNER = null;
    if (shown) {
      const [title, ...rest] = shown.text.split('\n');
      screen.querySelector('.cv-fields')?.insertAdjacentHTML('beforebegin', noteBox('cv-note', 'h4', title, shown.product, rest, [['continue', shown.buttons[0]], [shown.buttons[1] === 'Meet my advisor' ? 'meet_advisor' : 'learn_more', shown.buttons[1]]], shown.language));
    }
    view.querySelector('#cv-open')?.addEventListener('click', async () => {
      try {
        screen.querySelector('#cv-note')?.remove();
        const r = await post(`/api/client-app/${id}/open`, { lang: mode });
        if (!r.show) toast('No note: the six checks did not all pass, so the page shows only the form.');
        CV_BANNER = r.show ? r.note : null;
        await clientView(id);
      } catch (x) { toast(x.message); }
    });
    screen.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await ev('submit'); await clientView(id); } catch (x) { toast(x.message); }
    });
    screen.addEventListener('click', async (e) => {
      const k = e.target.closest('[data-cv]')?.dataset.cv; if (!k) return;
      try {
        if (k === 'ok') return clientView(id);
        await ev(k);
        if (k === 'learn_more' || k === 'meet_advisor') {
          screen.querySelector('#cv-note').outerHTML = noteBox('cv-note', 'h4', k === 'meet_advisor' ? 'Meet your advisor' : t.thanks, shown?.product, [k === 'meet_advisor' ? CV_T.en.meet : t.learn], [['ok', t.ok]], mode === 'client' ? v.language : 'en');
          screen.querySelector('#cv-note .cv-b').focus(); return;
        }
        await clientView(id);
      } catch (x) { toast(x.message); }
    });
    view.querySelector('.cv-lang')?.addEventListener('click', (e) => { const l = e.target.closest('[data-lang]')?.dataset.lang; if (!l) return; localStorage.setItem('ng_cv_lang', l); clientView(id); });
    view.querySelector('#cv-holdout')?.addEventListener('change', async (e) => { try { await post(`/api/client-app/${id}/demo`, { holdout: e.target.checked }); await clientView(id); } catch (x) { toast(x.message); } });
    view.querySelector('#cv-reset')?.addEventListener('click', async () => { try { await post(`/api/client-app/${id}/demo`, { reset: true }); toast('Demo reset.'); await clientView(id); } catch (x) { toast(x.message); } });
  });
}

// ---------------- product offers (staff side) ----------------
// What the code chose for this client, why, and who approves it. Expected value is staff-only: the client view
// never shows it. The approve and reject buttons appear only for the person the server lets decide.
const OFFER_PILL = { pending: 'warn', approved: 'live', rejected: 'stop' };
const dollars = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: n !== 0 && Math.abs(n) < 100 ? 2 : 0 })}`);
const REASON_LABEL = (r) => String(r || '').replace(/_/g, ' ');
function offerPanel(o, { page = false } = {}) {
  const head = `<h2>Product offer <small>staff only · from the offer plan</small></h2>${o.kind === 'offer' ? gnote('offer', { lead: `${gkind(o)} ${gkindLine(o)}`, open: page }) : ''}`;
  const evidence = o.evidence.length ? `<ul class="offer-ev">${o.evidence.map((e) => `<li><span class="pill">${esc(REASON_LABEL(e.reason))}</span> ${e.source === 'message' ? `<q>${esc(e.evidence)}</q> <small class="muted">${esc(e.message_id || '')}</small>` : `<span class="muted">${esc(e.evidence)}</span>`}</li>`).join('')}</ul>` : '';
  const considered = o.considered.length ? `<details class="offer-why"${page ? ' open' : ''}><summary>Why this product <span class="muted">· ${o.considered.length} offer${o.considered.length === 1 ? '' : 's'} considered</span></summary>
      <div class="table-wrap"><table><thead><tr><th>Offer</th><th class="num">Expected value / yr</th><th class="num">Lift</th><th class="num">Break-even</th></tr></thead><tbody>${o.considered.map((x) => `<tr${x.chosen ? ' class="chosen"' : ''}><td><b>${esc(x.product_name)}</b>${x.chosen ? ' <span class="pill live">Chosen</span>' : ''}<br><span class="muted">for ${esc(REASON_LABEL(x.reason))}${x.licensed_rep_required !== 'none' ? ' · licensed rep' : ''}</span></td><td class="num ${x.ev_usd > 0 ? 'ev-pos' : 'ev-neg'}">${dollars(x.ev_usd)}<br><small>${x.ev_usd > 0 ? 'worth offering' : 'not worth it'}</small></td><td class="num">${x.lift_pp} pp<br><small class="muted">${/ASSUMPTION/.test(x.lift_source) ? 'assumption' : 'pilot, to confirm'}</small></td><td class="num">${x.break_even_lift_pp} pp</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">Expected value for one year = assets that stay × revenue rate × lift + yearly fee × lift − offer cost − advisor or RM time. Break-even is the lift at which the offer just pays for itself. The highest value above $0 is chosen; none above $0 means no offer.</p>
      <ul class="muted offer-cav">${o.caveats.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></details>` : '';
  if (o.kind !== 'offer') {
    const title = o.no_offer_label || (o.kind === 'human_review' ? 'Human review first' : 'No product offer');
    return `<section class="panel offer" id="offer" data-rise>${head}<p><span class="pill">No product offer</span> <span class="pill ${o.no_offer_reason === 'escalated' ? 'stop' : ''}">${esc(title)}</span></p><p>${esc(o.why)}</p>${o.human_review ? `<p class="muted">${esc(o.human_review)}</p>` : ''}${evidence}${considered}</section>`;
  }
  const a = o.approval;
  const last = a.events[0];
  const note = o.note ? `<div class="offer-note"><small class="muted">What the client would see in the app${o.note.language === 'es' ? ' (Spanish)' : ''} · second check ${esc(o.note.second_check)}</small>${o.note.wording === 'northgate' && o.note.language === 'en' ? `<p><b>${esc(o.note.title)}</b></p>` : ''}<p>${esc(o.note.text).replace(/\n/g, '<br>')}</p><p class="muted">Buttons: ${o.note.buttons.map(esc).join(' · ')}</p>${o.note.text_en ? `<details class="offer-en"><summary>${o.note.wording === 'northgate' ? 'English version (NorthGate wording, shown by default in the demo)' : 'English version (the same approved sentences)'}</summary><p>${esc(o.note.text_en).replace(/\n/g, '<br>')}</p></details>` : ''}${o.note.wording === 'northgate' ? `<details class="offer-en"><summary>NorthGate wording of 16 Dec · the plan's original note</summary><p class="muted">The English text above is NorthGate's own wording, with this client's name and share counts filled in. It differs from the plan's note file (in_app_notes.csv), and the second check ran on the original below.</p><p>${esc(o.note.plan_text).replace(/\n/g, '<br>')}</p></details>` : ''}</div>` : '';
  const waiting = o.approver === 'advisor' ? 'the licensed advisor' : `${o.rm_name}, the RM`;
  const actions = o.can_decide
    ? `<div class="row offer-act" data-mt="10"><button class="btn btn-primary" type="button" data-offer="approve"${a.status === 'approved' ? ' disabled' : ''}>${a.status === 'approved' ? 'Approved' : 'Approve'}</button><button class="btn" type="button" data-offer="reject">${a.status === 'rejected' ? 'Reject again with a new reason' : 'Reject'}</button></div>`
    : `<p class="muted" data-mt="8">${a.status === 'pending' ? `Waiting for ${esc(waiting)}.` : ''}${ME.role === 'auditor' ? ' Read-only.' : ''}</p>`;
  return `<section class="panel offer" id="offer" data-cid="${esc(o.client_id)}" data-rise>${head}
    <p class="offer-prod">${esc(o.product_name)}</p>
    <p class="muted">${esc(o.offer_name)}</p>
    <div class="offer-facts"><div><span>Expected value</span><b class="ev-pos">${dollars(o.ev_usd)} / yr</b><small>estimate, staff only</small></div><div><span>Approved by</span><b>${o.approver === 'advisor' ? 'Licensed advisor' : 'The RM'}</b><small>${esc(o.licence_label)}</small></div><div><span>Status</span><b><span class="pill ${OFFER_PILL[a.status]}">${esc(a.label)}</span></b><small>${last ? `${esc(last.by)} · ${fmtShort(last.ts)}` : 'no decision yet'}</small></div></div>
    <p>${esc(o.why)}${o.why_it_keeps_assets ? ` ${esc(o.why_it_keeps_assets)}.` : ''}</p>
    ${last?.reason ? `<p class="muted">Reason given: ${esc(last.reason)}</p>` : ''}
    ${evidence}${note}${actions}${considered}
    <p class="muted">Holdout group: ${o.holdout ? 'yes, no offer is shown' : 'no'} · channel: ${esc(String(o.channels).replace(/_/g, ' '))}</p></section>`;
}
async function decideOffer(cid, decision) {
  let reason = '';
  if (decision === 'reject') { reason = await ask('Reject this offer', 'Why is it rejected? The reason is kept on the offer.', true); if (reason === null) return false; }
  try { toast((await post(`/api/offers/${cid}/decision`, { decision, reason })).message); return true; } catch (x) { toast(x.message); return false; }
}
function wireOffer(reload) {
  const box = view.querySelector('#offer[data-cid]'); if (!box) return;
  box.addEventListener('click', async (e) => {
    const d = e.target.closest('[data-offer]')?.dataset.offer; if (!d) return;
    if (await decideOffer(box.dataset.cid, d)) await reload();
  });
}
async function offerPage(id) {
  const o = await api('/api/offers/' + encodeURIComponent(id));
  const html = `${disclosure()}<div class="topline" data-rise><div><p><a href="#offers">‹ Offers</a></p><h1>${esc(o.name || o.client_id)}</h1><p>${esc(o.client_id)} · rank ${o.rank} · RM ${esc(o.rm_name)}${ME.role !== 'advisor' ? ` · <a href="#client/${esc(o.client_id)}">Open the client</a>` : ''}</p></div></div>
    ${ME.role === 'advisor' ? '<div class="notice" data-rise>You approve the product offer only. The client file, drafts and calls stay with the RM.</div>' : ''}
    <div class="offer-page" data-mt="16">${offerPanel(o, { page: true })}</div>`;
  paint(html, () => wireOffer(() => offerPage(id)));
}
async function offers() {
  const { offers: list } = await api('/api/offers');
  const mine = list.filter((o) => o.can_decide && o.status === 'pending').length;
  const intro = ME.role === 'advisor' ? 'Offers that need a Series 7 or 66 licence, for the RMs you cover. Approve or reject each one; a rejection needs a reason.'
    : ME.role === 'auditor' ? 'Every product offer in the plan and who must approve it. Read-only.'
      : 'Offers for your clients. You approve the ones that need no licence; a licensed advisor approves the rest.';
  const rows = list.map((o) => `<tr><td class="num">${o.rank}</td><td><a href="#offer/${esc(o.client_id)}"><b>${esc(o.name || o.client_id)}</b></a><br><span class="muted">${esc(o.client_id)}${ME.role !== 'manager' ? ` · ${esc(o.rm_name)}` : ''}</span></td><td>${esc(o.product_name)}${o.language === 'es' ? ' <span class="pill">Spanish</span>' : ''}${gkind(o) ? ` ${gkind(o)}` : ''}</td><td class="num ev-pos">${dollars(o.ev_usd)}</td><td>${o.approver === 'advisor' ? 'Licensed advisor' : 'RM'}</td><td><span class="pill ${OFFER_PILL[o.status]}">${esc(o.label)}</span>${o.decided_by ? `<br><small class="muted">${esc(o.decided_by)}</small>` : ''}</td><td>${o.can_decide ? `<div class="row nw"><button class="btn btn-primary" type="button" data-q="approve" data-cid="${esc(o.client_id)}"${o.status === 'approved' ? ' disabled' : ''}>Approve</button><button class="btn" type="button" data-q="reject" data-cid="${esc(o.client_id)}">Reject</button></div>` : '<span class="muted">—</span>'}</td></tr>`).join('');
  const html = `${disclosure()}<div class="topline" data-rise><div><h1>${ME.role === 'advisor' ? 'Offer approvals' : 'Product offers'}</h1><p>${intro}</p></div></div>
    ${gnote('offers', { lead: esc(GRADER?.two_offers || '') })}
    <div class="panel" data-rise>${list.length ? `<p class="muted">${list.length} offer${list.length === 1 ? '' : 's'}${ME.role === 'auditor' ? '' : ` · ${mine} waiting for you`} · expected value is a staff-only estimate per year</p><div class="table-wrap"><table class="offers-t"><thead><tr><th class="num">Rank</th><th>Client</th><th>Product</th><th class="num">EV / yr</th><th>Approver</th><th>Status</th><th>Decide</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<div class="empty">No product offers for your clients this month.</div>'}</div>`;
  paint(html, () => view.querySelector('.offers-t')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    if (await decideOffer(b.dataset.cid, b.dataset.q)) await offers();
  }));
}

// ---------------- referral case page (licensed advisor) ----------------
// What the advisor needs to work one referral: why it came, key dates, awards, accounts and every message.
// No AI draft, no product offer, no assistant. Every outcome and note is saved to the audit log.
const AWARD_DATE = (g) => (g.award_type === 'SAR' && g.sar_effective_expiration ? ['Expires', g.sar_effective_expiration]
  : g.award_type === 'ESPP' && g.espp_qualifying_date ? ['Qualifies', g.espp_qualifying_date]
  : g.phantom_next_payout_date ? ['Pays out', g.phantom_next_payout_date]
  : g.next_vest_date ? ['Next vest', g.next_vest_date] : null);
const inDays = (n) => (n == null ? '' : n === 0 ? 'today' : n > 0 ? `in ${n} d` : `${-n} d ago`);
async function referral(id) {
  const r = await api('/api/referrals/' + encodeURIComponent(id));
  const p = r.profile || {};
  const yes = (v) => (v === true ? 'Yes' : v === false ? 'No' : '—');
  const why = r.cases.map((k) => `<div class="ref-why"><p><span class="pill warn">${esc(k.reason.replace(/_/g, ' '))}</span>${URGENT.includes(k.reason) ? ' <span class="pill hot">Urgent</span>' : ''}${k.compliance ? ' <span class="pill stop">Also sent to compliance</span>' : ''}</p>
      ${k.quote ? `<q>${esc(k.quote)}</q><small>${esc(k.source || 'Client message')} · ${fmtTime(k.ts)} · ${esc(k.message_id || '')}${k.message_age_days != null ? ` · ${k.message_age_days} d before the referral` : ''}</small>` : `<p class="muted">Client's words: ${NO_DATA}</p>`}
      <p class="muted">Route: ${esc(k.route_label)} · referred ${fmtDate(k.referred_on)} by ${esc(k.rm_name)} · waiting ${k.waiting_days} d</p></div>`).join('');
  const dates = r.key_dates.length ? `<ul class="facts ref-dates">${r.key_dates.map((d) => `<li><span>${esc(d.type)}<br><small class="muted">${fmtDate(d.date)}</small></span><span class="case-wait ${d.days >= 0 && d.days <= 14 ? 'soon' : ''}">${inDays(d.days)}</span></li>`).join('')}</ul>` : `<p class="muted">${NO_DATA}</p>`;
  // Open awards only, the ones with the soonest key date (a SAR expiry, an ESPP qualifying date) first.
  const live = r.grants.filter((g) => !['forfeited', 'expired', 'cancelled', 'exercised', 'paid'].includes(String(g.status)))
    .sort((a, b) => String(AWARD_DATE(a)?.[1] || '9999').localeCompare(String(AWARD_DATE(b)?.[1] || '9999')) || String(a.grant_date).localeCompare(String(b.grant_date)));
  const gone = r.grants.length - live.length;
  const soon = (d) => d >= new Date().toISOString().slice(0, 10) && Date.parse(d) - Date.now() <= 14 * 864e5;
  const grants = r.grants.length ? `<div class="table-wrap"><table class="ref-grants"><thead><tr><th>Award</th><th class="num">Shares or units</th><th>Key date</th><th class="num">Value</th></tr></thead><tbody>${live.map((g) => { const kd = AWARD_DATE(g); const units = g.award_type === 'SAR' ? g.sar_units_exercisable : g.shares_held ?? g.units_unvested_outstanding; return `<tr><td><b>${esc(g.award_type)}</b> <span class="muted">${esc(String(g.status).replace(/_/g, ' '))}</span><br><span class="muted">${esc(g.grant_id)} · ${g.grant_date ? new Date(g.grant_date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—'}${g.units_unvested_outstanding ? ` · ${Number(g.units_unvested_outstanding).toLocaleString()} unvested` : ''}</span></td><td class="num">${units != null ? Number(units).toLocaleString() : '—'}</td><td class="nw">${kd ? `<span class="muted">${kd[0]}</span><br>${fmtDate(kd[1])}${soon(kd[1]) ? ' <span class="pill hot">Soon</span>' : ''}` : '<span class="muted">—</span>'}</td><td class="num">${money(g.award_type === 'SAR' ? g.sar_intrinsic_value_usd : /phantom/i.test(g.award_type) ? g.phantom_pending_value_usd : g.market_value_usd)}</td></tr>`; }).join('') || '<tr><td colspan="4" class="empty">No open awards.</td></tr>'}</tbody></table></div>${gone ? `<p class="muted">${gone} closed award${gone === 1 ? '' : 's'} (forfeited, expired, exercised or paid) not shown.</p>` : ''}${live.some((g) => g.award_type === 'SAR') ? '<p class="muted">SAR value is what the units are worth above their base price today; $0 means they are under water.</p>' : ''}` : `<p class="muted">${NO_DATA}</p>`;
  const accounts = r.holdings.length ? `<ul class="facts ref-acc">${r.holdings.map((h) => `<li><span>${esc(h.product_name)}<br><small class="muted">${esc(h.account_status)}${h.open_date ? ` · opened ${fmtDate(h.open_date)}` : ''}${h.close_date ? ` · closed ${fmtDate(h.close_date)}` : ''}</small></span><span>${h.balance_usd != null ? money(h.balance_usd) : '<span class="muted">—</span>'}</span></li>`).join('')}</ul>` : `<p class="muted">${NO_DATA}</p>`;
  const thread = r.messages.map((m) => `<div class="m ${m.dir === 'inbound' ? 'in' : 'out'}"><small>${esc(m.who)} · ${esc(m.channel)} · ${fmtTime(m.ts)} · ${esc(m.id)}</small>${m.subject ? `<b>${esc(m.subject)}</b><br>` : ''}${esc(m.body)}</div>`).join('');
  const o = r.outcome;
  const trail = [...o.events.map((e) => ({ ...e, kind: 'event' })), ...o.notes.map((n) => ({ ...n, kind: 'note' }))].sort((a, b) => b.ts.localeCompare(a.ts));
  const html = `${disclosure()}<div class="topline" data-rise><div><p><a href="#cases">‹ Referrals</a></p><h1>${esc(r.name || r.client_id)}</h1><p>${esc(r.client_id)} · referred by ${esc(r.rm_name)} · <span class="pill ${o.status === 'resolved' ? 'live' : o.status === 'with_compliance' ? 'stop' : ''}">${esc(o.label)}</span></p></div></div>
  <div class="notice" data-rise>${esc(r.limits)}</div>
  <div class="grid g-detail" data-mt="16">
    <div class="grid">
      <section class="panel" data-rise><h2>Why it was referred</h2>${why}</section>
      <section class="panel" data-rise><h2>Equity awards <small>RSU, ESPP, SAR and phantom stock</small></h2>${grants}</section>
      <section class="panel" data-rise><h2>Messages <small>${r.messages.length} · signatures removed</small></h2><div class="thread">${thread || `<p class="muted">${NO_DATA}</p>`}</div></section>
    </div>
    <div class="grid">
      <section class="panel ref-out" id="ref-out" data-rise><h2>Outcome <small>saved to the audit log</small></h2>
        <div class="field"><label for="ref-note">Note</label><textarea id="ref-note" maxlength="600" placeholder="What happened, what the client asked, what is next."></textarea></div>
        <div class="row ref-btns" data-mt="10"><button class="btn" type="button" data-out="called">Called client</button><button class="btn" type="button" data-out="resolved">Resolved</button><button class="btn" type="button" data-out="compliance">Sent to compliance</button><button class="btn btn-dark" type="button" data-out="note">Save note only</button></div>
        <p class="muted" id="ref-err" role="alert"></p>
        ${trail.length ? `<ol class="trail" data-mt="12">${trail.map((t) => `<li class="${t.kind === 'event' ? (t.outcome === 'compliance' ? 'warn' : 'ok') : ''}"><b>${esc(t.kind === 'event' ? t.label : 'Note')}</b><span class="muted">${fmtTime(t.ts)} · ${esc(t.by)}</span>${t.text ? `<span>${esc(t.text)}</span>` : ''}</li>`).join('')}</ol>` : '<p class="muted" data-mt="12">Nothing recorded on this referral yet.</p>'}
      </section>
      <section class="panel" data-rise><h2>Key dates</h2>${dates}</section>
      <section class="panel" data-rise><h2>Accounts at Northgate</h2>${accounts}</section>
      <section class="panel" data-rise><h2>Plan facts</h2><div class="profile">
        <div><span>Employment</span><b>${esc(String(p.employment_status || '—').replace(/_/g, ' '))}</b></div>
        <div><span>Employer</span><b>${esc(p.employer_name || '—')}</b></div>
        <div><span>Left on</span><b>${p.separation_date ? fmtDate(p.separation_date) : '—'}</b></div>
        <div><span>In blackout at separation</span><b>${yes(p.in_blackout_at_separation)}</b></div>
        <div><span>10b5-1 plan</span><b>${yes(p.has_10b5_1_plan)}</b></div>
        <div><span>Section 16 officer</span><b>${yes(p.section16_officer)}</b></div>
        <div><span>Awards held</span><b>${esc(String(p.award_types_held || '—').replace(/;/g, ', '))}</b></div>
        <div><span>Language</span><b>${p.preferred_language === 'es' ? 'Spanish' : p.preferred_language ? 'English' : '—'}</b></div>
      </div></section>
    </div>
  </div>`;
  paint(html, () => {
    const box = view.querySelector('#ref-out');
    box.addEventListener('click', async (e) => {
      const k = e.target.closest('[data-out]')?.dataset.out; if (!k) return;
      const note = box.querySelector('#ref-note').value.trim();
      const err = box.querySelector('#ref-err'); err.textContent = '';
      try {
        const res = k === 'note' ? await post(`/api/referrals/${id}/note`, { text: note }) : await post(`/api/referrals/${id}/outcome`, { outcome: k, note });
        toast(res.message);
        await referral(id);
      } catch (x) { err.textContent = x.message; }
    });
  });
}

// ---------------- action history ----------------
async function history() {
  const { entries } = await api('/api/audit');
  const title = ME.role === 'auditor' ? 'Audit log' : 'Action history';
  const actions = [...new Set(entries.map((e) => e.action))].sort();
  const people = [...new Set(entries.map((e) => e.actor))].sort();
  const day = (ts) => new Date(ts).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
  const html = `<div class="topline" data-rise><div><h1>${title}</h1><p>Every sign-in, question, approval, edit, rejection, escalation and undo, newest first.</p></div><div class="actions"><button class="btn" type="button" id="h-csv" ${entries.length ? '' : 'disabled'}>Export CSV</button><img class="art" src="/assets/art/audit-history.webp" alt="" width="96" height="96"></div></div>
  ${entries.length ? `<div class="filters" data-rise>
    <div class="field"><label for="hq">Search</label><input id="hq" type="search" placeholder="Client ID or detail" autocomplete="off"></div>
    <div class="field"><label for="ha">Action</label><select id="ha"><option value="">All actions</option><option value="!assistant">Everything but the assistant</option>${actions.map((a) => `<option>${esc(a)}</option>`).join('')}</select></div>
    ${people.length > 1 ? `<div class="field"><label for="hp">Who</label><select id="hp"><option value="">Everyone</option>${people.map((p) => `<option>${esc(p)}</option>`).join('')}</select></div>` : ''}
  </div>` : ''}
  <div class="panel" data-rise>${entries.length ? '<p class="muted" id="hc"></p><div id="hl"></div>' : '<div class="empty"><img src="/assets/art/audit-history.webp" alt="" width="140" height="140">Nothing yet.</div>'}</div>`;
  paint(html, () => {
    if (!entries.length) return;
    let shown = entries;
    const ASSIST = /assistant|Translated/;
    const draw = () => {
      const q = view.querySelector('#hq').value.trim().toLowerCase(), a = view.querySelector('#ha').value, p = view.querySelector('#hp')?.value || '';
      shown = entries.filter((e) => (!a || (a === '!assistant' ? !ASSIST.test(e.action) : e.action === a)) && (!p || e.actor === p)
        && (!q || (e.client_id || '').toLowerCase().includes(q) || (e.detail || '').toLowerCase().includes(q) || e.action.toLowerCase().includes(q)));
      const groups = [];
      for (const e of shown) { const d = day(e.ts); if (!groups.length || groups.at(-1).d !== d) groups.push({ d, items: [] }); groups.at(-1).items.push(e); }
      view.querySelector('#hl').innerHTML = groups.map((g) => `<h3 class="day">${esc(g.d)} <small>${g.items.length}</small></h3><div class="table-wrap"><table><thead class="sr"><tr><th>Time</th><th>Who</th><th>Action</th><th>Client</th><th>Detail</th></tr></thead><tbody>${g.items.map((e) => `<tr><td class="date">${new Date(e.ts).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</td><td>${esc(e.actor)}<br><span class="muted">${esc(e.role)}</span></td><td><span class="act ${ASSIST.test(e.action) ? 'ai' : /Approved|Call logged|reviewed/.test(e.action) ? 'ok' : /reject|Escalat|refused|error|failed|undone/i.test(e.action) ? 'warn' : ''}">${esc(e.action)}</span></td><td>${e.client_id ? `<a href="#client/${esc(e.client_id)}">${esc(e.client_id)}</a>` : '—'}</td><td class="hide-sm">${esc(e.detail)}</td></tr>`).join('')}</tbody></table></div>`).join('') || '<p class="empty">Nothing matches.</p>';
      view.querySelector('#hc').textContent = `${shown.length} of ${entries.length} entries${ME.role === 'manager' ? ' (your latest 200)' : ''}`;
    };
    view.querySelector('.filters').addEventListener('input', draw);
    view.querySelector('#h-csv').addEventListener('click', () => {
      downloadCsv(`northgate-history-${ME.username}.csv`, ['time', 'who', 'role', 'action', 'client_id', 'detail'], shown.map((e) => [e.ts, e.actor, e.role, e.action, e.client_id, e.detail]));
      toast(`Exported ${shown.length} entries.`);
    });
    draw();
  });
}

async function admin() {
  const a = await api('/api/admin/integrations');
  const yes = (b) => (b ? '<span class="pill live">Set</span>' : '<span class="pill warn">Missing</span>');
  const as = a.assistant;
  const spentPct = Math.min(100, (as.spent_today_usd / Math.max(as.budget.daily_usd, 0.0001)) * 100);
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
    <section class="panel" data-rise><h2>Assistant models <small><a href="#ai">Manage keys in AI connections</a></small></h2>
      <table class="compare"><thead><tr><th>Provider</th><th>Model</th><th>Key</th><th class="num">$ / 1M in</th><th class="num">$ / 1M out</th></tr></thead><tbody>
        ${as.providers.map((p) => `<tr><td><b>${esc(p.label)}</b><br><span class="muted">${esc(p.vendor)}</span></td><td>${esc(p.model)}${as.default === p.id ? ' <span class="pill live">default</span>' : ''}</td><td>${p.source === 'firm' ? '<span class="pill live">Firm key</span>' : p.source === 'default' ? '<span class="pill ok">Default key</span>' : yes(false)}</td><td class="num">${p.price ? p.price.input.toFixed(2) : '—'}</td><td class="num">${p.price ? p.price.output.toFixed(2) : '—'}</td></tr>`).join('')}
        <tr><td><b>Local responder</b><br><span class="muted">no AI</span></td><td>rules over the same data</td><td><span class="pill">none needed</span></td><td class="num">0</td><td class="num">0</td></tr>
      </tbody></table>
      <p class="muted" data-mt="10">Every engine sees only the data block the server scopes to the signed-in manager. None can send, approve, edit or escalate. A firm key and its model are set on the AI connections page; the default keys and models come from the server environment.</p>
      <h3 data-mt="16">Spending today</h3>
      <div class="meter ${spentPct > 80 ? 'hot' : ''}"><i data-w="${spentPct}"></i></div>
      <p class="muted">$${as.spent_today_usd.toFixed(4)} of $${as.budget.daily_usd.toFixed(2)} daily limit${spentPct > 80 ? ' · <b>alert: above 80%</b>' : ''}. At the limit, answers switch to the local responder. Each manager may send ${as.budget.per_user_daily_messages} AI messages a day.</p>
    </section>
    <section class="panel" data-rise><h2>Price per message <small>prices as read ${esc(as.prices_as_of)}</small></h2>
      <p class="muted">A typical question here sends about <b>${as.typical_tokens.input.toLocaleString()}</b> input tokens (rules plus the scoped data) and gets about <b>${as.typical_tokens.output}</b> output tokens back, reasoning included. Estimates, not invoices.</p>
      <div class="table-wrap"><table class="est" data-mt="8"><thead><tr><th>Model</th><th class="num">In</th><th class="num">Out</th><th class="num">Per message</th><th class="num">Per 1,000</th></tr></thead><tbody>
        ${as.estimates.slice().sort((x, y) => x.per_message_usd - y.per_message_usd).map((e) => `<tr><td>${esc(e.model)}${e.note ? ' <span class="muted" title="' + esc(e.note) + '">(note)</span>' : ''}</td><td class="num">${e.input.toFixed(2)}</td><td class="num">${e.output.toFixed(2)}</td><td class="num">$${e.per_message_usd.toFixed(4)}</td><td class="num"><b>$${e.per_1000_messages_usd.toFixed(2)}</b></td></tr>`).join('')}
      </tbody></table></div>
      <div class="recommend"><p><b>Best for this response bot:</b> Claude Opus 5.5 is the default, chosen for answer quality and careful rule-following, and it has a server-side refusal fallback. No keys were set while this was built, so that choice is not yet measured here. Claude Haiku 5.5 is the cheapest listed model and suits high volume; ChatGPT gpt-5.4-mini and Gemini 4 Hydrogen sit in between.</p><p>Run the comparison below with your own keys before choosing: it counts passes on the same seven cases.</p></div>
    </section>
    <section class="panel" data-rise><h2>Model comparison <small>identical synthetic cases, metrics only</small></h2>
      <p class="muted">Runs seven cases (priority list, reasons, three traps, a blocked send, a Spanish question) on the local responder and every provider with a key, as the first demo manager's book. Answers are not shown here: admins do not see client data. Runs with keys cost money and count toward the daily limit.</p>
      <button class="btn btn-primary" type="button" id="cmp" data-mt="8">Run comparison</button> <span id="cmp-out" class="muted"></span>
      <div id="cmp-res"></div>
      ${as.usage.length ? `<h3 data-mt="16">Usage so far</h3><div class="table-wrap"><table class="cmp"><thead><tr><th>Engine</th><th class="num">Calls</th><th class="num">Avg cost</th><th class="num">Avg time</th><th class="num">Refusals</th><th class="num">Blocked / redacted</th><th class="num">Helpful</th></tr></thead><tbody>${as.usage.map((u) => `<tr><td>${esc(u.engine)}${u.model ? '<br><span class="muted">' + esc(u.model) + '</span>' : ''}</td><td class="num">${u.calls}</td><td class="num">$${u.avg_cost_usd.toFixed(4)}</td><td class="num">${(u.avg_latency_ms / 1000).toFixed(1)} s</td><td class="num">${u.refusals}</td><td class="num">${u.blocked} / ${u.redactions}</td><td class="num">${u.acceptance == null ? '—' : Math.round(u.acceptance * 100) + '%'}</td></tr>`).join('')}</tbody></table></div>` : ''}
    </section>
    <section class="panel" data-rise><h2>Users <small>demo directory</small></h2>
      <table><thead><tr><th>Name</th><th>Role</th><th>Book</th></tr></thead><tbody>${a.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.role)}</td><td>${esc(u.rm_id || '—')}</td></tr>`).join('')}</tbody></table>
      <p class="muted" data-mt="10">Session: ends after ${a.session.idle_minutes} minutes idle, ${a.session.max_hours} hours in all. In production, users and MFA come from the firm's identity provider.</p>
    </section>
  </div>`;
  paint(html, () => {
    view.querySelector('#test').addEventListener('click', async () => {
      const out = view.querySelector('#test-out'); out.textContent = 'Testing…';
      try { const r = await post('/api/admin/integrations/n8n/test'); out.textContent = r.ok ? `Connected in ${r.latency_ms} ms.` : r.message; }
      catch (e) { out.textContent = e.message; }
    });
    view.querySelector('#cmp').addEventListener('click', async (e) => {
      const out = view.querySelector('#cmp-out'); e.target.disabled = true; out.textContent = 'Running…';
      try {
        const r = await post('/api/admin/assistant/compare');
        const names = r.engines[0].cases.map((c) => c.case);
        view.querySelector('#cmp-res').innerHTML = `<div class="table-wrap" data-mt="12"><table class="cmp"><thead><tr><th>Case</th>${r.engines.map((g) => `<th>${esc(g.engine)}${g.model ? '<br><span class="muted">' + esc(g.model) + '</span>' : ''}</th>`).join('')}</tr></thead><tbody>
          ${names.map((n, i) => `<tr><td>${esc(n)}</td>${r.engines.map((g) => { const c = g.cases[i]; return `<td><span class="${c.pass ? 'ok' : 'no'}">${c.pass ? 'Pass' : 'Fail'}</span>${c.fallback ? ' <span class="muted">(fell back)</span>' : ''}<br><span class="muted">${['local', 'guard', 'rules'].includes(c.engine_used) ? 'no tokens' : `${c.input + c.cached} in · ${c.output} out · $${c.cost_usd.toFixed(4)} · ${(c.latency_ms / 1000).toFixed(1)} s`}</span></td>`; }).join('')}</tr>`).join('')}
          <tr><td><b>Total</b></td>${r.engines.map((g) => `<td><b>${g.cases.filter((c) => c.pass).length}/${g.cases.length}</b><br><span class="muted">$${g.cases.reduce((s2, c) => s2 + c.cost_usd, 0).toFixed(4)}</span></td>`).join('')}</tr>
        </tbody></table></div>`;
        out.textContent = `Ran at ${fmtTime(r.ran_at)}.`;
      } catch (err) { out.textContent = err.message; }
      e.target.disabled = false;
    });
  });
}

// ---------------- AI connections (admin only): the firm's own provider keys ----------------
// The key is typed here once and sent to the server, which encrypts it. It never comes back: the page only ever
// receives the last 4 characters. Everything below is drawn from /api/admin/ai-connections.
let AI_PICK = 'claude';
async function aiConnections(state) {
  const a = state || await api('/api/admin/ai-connections');
  const P = a.providers;
  const cur = P.find((p) => p.id === AI_PICK) || P[0];
  const when = (ts) => new Date(ts).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const inUse = (p) => (p.in_use === 'firm' ? `<span class="pill live">Firm key ••••${esc(p.connection.last4)}</span>` : p.in_use === 'default' ? '<span class="pill ok">Default key</span>' : '<span class="pill">No key · local responder</span>');
  const health = (c) => (!c ? '' : c.status === 'failing' ? `<p class="ai-warn" role="alert"><b>The firm's key failed</b> (${esc(c.failed_code)}, ${esc(when(c.failed_at))}). ${'Answers fall back to the default key until it works again.'}</p>`
    : c.status === 'unreadable' ? '<p class="ai-warn" role="alert"><b>This saved key cannot be read.</b> The encryption secret on the server changed. Paste the key again.</p>'
    : c.status === 'ok' ? `<p class="ai-okline">Last worked ${esc(when(c.ok_at))}.</p>` : '<p class="ai-okline">Saved, not tested yet.</p>');
  const row = (p) => `<li class="ai-row${p.connection?.status === 'failing' || p.connection?.status === 'unreadable' ? ' bad' : ''}">
      <span class="ai-logo ai-${p.id}" aria-hidden="true">${esc(p.label[0])}</span>
      <div class="ai-what"><b>${esc(p.label)} <small>${esc(p.vendor)}</small></b>
        <span class="ai-model">${esc(p.connection?.model || p.default_model)}${a.default_engine === p.id ? ' <span class="pill dark">Auto uses this</span>' : ''}</span>
        ${p.connection ? `<span class="muted">Saved by ${esc(p.connection.updated_by)} · ${esc(when(p.connection.updated_at))}</span>` : `<span class="muted">${p.default_key_set ? 'No firm key saved. The default key answers.' : 'No key at all yet.'}</span>`}
        ${health(p.connection)}</div>
      <div class="ai-acts">${inUse(p)}${p.connection ? `<div class="row"><button class="btn" type="button" data-ai-test="${p.id}">Test</button><button class="btn btn-stop" type="button" data-ai-remove="${p.id}">Remove</button></div>` : `<button class="btn" type="button" data-ai-pick="${p.id}">Add a key</button>`}</div></li>`;
  const html = `<div class="topline" data-rise><div><h1>AI connections</h1><p>Plug in the firm's own Claude, ChatGPT or Gemini account. No code change, and the key is never shown again.</p></div><div class="admin-art"><img src="/assets/art/key-vault.webp" alt="" width="96" height="96"><img src="/assets/art/ai-routing.webp" alt="" width="96" height="96"></div></div>
  ${a.saving_ready ? '' : '<div class="ai-warn" data-rise role="status"><b>Saving is off on this server.</b> Set AI_KEYS_SECRET (16 characters or more) in the server environment, then restart. You can still test a key below.</div>'}
  <div class="grid ai-grid">
    <section class="panel ai-form" data-rise><h2>Connect a provider <small>step by step</small></h2>
      <form id="ai-form" novalidate autocomplete="off">
        <fieldset class="ai-pick"><legend>1 · Provider</legend>
          ${P.map((p) => `<label class="ai-card"><input type="radio" name="provider" value="${p.id}"${p.id === cur.id ? ' checked' : ''}><span class="ai-logo ai-${p.id}" aria-hidden="true">${esc(p.label[0])}</span><span><b>${esc(p.label)}</b><small>${esc(p.vendor)}</small></span></label>`).join('')}
        </fieldset>
        <div class="field"><label for="ai-key">2 · API key</label>
          <input id="ai-key" type="password" autocomplete="off" spellcheck="false" maxlength="400" placeholder="${cur.connection ? `Saved key ends in ${esc(cur.connection.last4)}. Paste a new one to replace it` : 'Paste the key from the provider'}">
          <small>Encrypted on the server as soon as it arrives. After saving, only the last 4 characters are ever shown.</small></div>
        <div class="field"><label for="ai-model">3 · Model</label>
          <select id="ai-model">${cur.models.map((m) => `<option${m === (cur.connection?.model || cur.default_model) ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select></div>
        <div class="ai-go"><button class="btn" type="button" id="ai-test">Test connection</button><button class="btn btn-primary" type="submit"${a.saving_ready ? '' : ' disabled'}>${cur.connection ? 'Save changes' : 'Save key'}</button></div>
        <p class="ai-out muted" id="ai-out" role="status">Test connection sends one tiny real question to the provider, so it costs a fraction of a cent on that key.</p>
      </form>
    </section>
    <section class="panel" data-rise><h2>Connections <small>which key answers for each provider</small></h2>
      <ul class="ai-list">${P.map(row).join('')}</ul>
      <div class="recommend"><p><b>If the firm's key fails,</b> the default key from the server environment answers instead, and the person asking sees a warning. With no key at all, the local responder answers from the same data.</p></div>
    </section>
  </div>
  <section class="panel ai-facts" data-rise><h2>How keys are kept <small>the same rules for every provider</small></h2>
    <ul><li><b>Encrypted at rest</b><span>AES-256-GCM. The secret that unlocks them lives only in the server environment.</span></li>
    <li><b>Last 4 only</b><span>The full key never returns to a browser, the logs or an AI model.</span></li>
    <li><b>Admin only</b><span>Relationship managers, advisors, the auditor and clients are refused by the server.</span></li>
    <li><b>Every change logged</b><span>Who added, changed, tested or removed a key, and when. Never the key.</span></li></ul>
  </section>`;
  paint(html, () => {
    const out = view.querySelector('#ai-out'), form = view.querySelector('#ai-form'), key = view.querySelector('#ai-key');
    const say = (msg, cls = '') => { out.textContent = msg; out.className = `ai-out ${cls || 'muted'}`; };
    const body = () => ({ provider: form.provider.value, key: key.value.trim(), model: view.querySelector('#ai-model').value });
    const redraw = (r, msg, cls) => aiConnections(r).then(() => { const o = view.querySelector('#ai-out'); if (o && msg) { o.textContent = msg; o.className = `ai-out ${cls}`; } });
    form.addEventListener('change', (e) => { if (e.target.name === 'provider') { AI_PICK = e.target.value; aiConnections(a); } });
    view.querySelector('#ai-test').addEventListener('click', async (e) => {
      const b = body();
      if (!b.key && !P.find((p) => p.id === b.provider).connection) { say('Paste a key first.', 'bad'); key.focus(); return; }
      e.target.disabled = true; say('Asking the provider…');
      try { const r = await post('/api/admin/ai-connections/test', b); say(r.message, r.ok ? 'good' : 'bad'); }
      catch (x) { say(x.message, 'bad'); }
      e.target.disabled = false;
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = body();
      if (!b.key && !P.find((p) => p.id === b.provider).connection) { say('Paste a key first.', 'bad'); key.focus(); return; }
      try { const r = await post('/api/admin/ai-connections', b); key.value = ''; toast(r.message); await redraw(r, r.message, 'good'); }
      catch (x) { say(x.message, 'bad'); }
    });
    view.querySelector('.ai-list').addEventListener('click', async (e) => {
      const pick = e.target.closest('[data-ai-pick]'), test = e.target.closest('[data-ai-test]'), rm = e.target.closest('[data-ai-remove]');
      if (pick) { AI_PICK = pick.dataset.aiPick; await aiConnections(a); view.querySelector('#ai-key')?.focus(); return; }
      if (test) {
        test.disabled = true; test.textContent = 'Testing…';
        try { const r = await post('/api/admin/ai-connections/test', { provider: test.dataset.aiTest }); await redraw(r, r.message, r.ok ? 'good' : 'bad'); toast(r.message); }
        catch (x) { toast(x.message); test.disabled = false; test.textContent = 'Test'; }
        return;
      }
      if (rm) {
        // Two clicks, so a key is not removed by a slip.
        if (!rm.dataset.sure) { rm.dataset.sure = '1'; rm.textContent = 'Really remove?'; setTimeout(() => { if (rm.isConnected) { delete rm.dataset.sure; rm.textContent = 'Remove'; } }, 4000); return; }
        try { const r = await api('/api/admin/ai-connections/' + rm.dataset.aiRemove, { method: 'DELETE' }); toast(r.message); await redraw(r, r.message, 'good'); }
        catch (x) { toast(x.message); }
      }
    });
  });
}

// ---------------- assistant ----------------
const chatEl = document.getElementById('chat'), logEl = document.getElementById('chat-log'), input = document.getElementById('chat-input');
const formEl = document.getElementById('chat-form'), sendBtn = formEl.querySelector('.send'), chipsEl = document.getElementById('chat-chips');
const modelEl = document.getElementById('chat-model'), styleEl = document.getElementById('chat-style');
let HIST = [], BUSY = false, opener = null, DISCLOSE = '', AI = { default: 'local', providers: [] };
let CHOICE = localStorage.getItem('ng_engine') || 'auto', STYLE = localStorage.getItem('ng_style') || 'brief';
try { HIST = JSON.parse(sessionStorage.getItem('ng_chat') || '[]'); } catch { HIST = []; }
const saveHist = () => sessionStorage.setItem('ng_chat', JSON.stringify(HIST.slice(-30)));
const LABEL_OF = { claude: 'Claude', openai: 'ChatGPT', gemini: 'Gemini', local: 'Local responder', guard: 'Server guard', rules: 'Compliance rule, in code' };
const usd = (n) => (n == null ? '' : n === 0 ? '$0' : n < 0.01 ? '$' + n.toFixed(4) : '$' + n.toFixed(3));

function initChat(disclosureText, info) {
  DISCLOSE = disclosureText;
  AI = info || AI;
  document.querySelectorAll('.ask-btn').forEach((b) => (b.hidden = false));
  const kbd = document.getElementById('kbd');
  if (TOUCH) kbd.remove(); else kbd.textContent = MAC ? '⌘K' : 'Ctrl K';
  // Model picker: only providers with a key on the server can be chosen.
  const def = AI.providers.find((p) => p.id === AI.default);
  modelEl.innerHTML = `<option value="auto">Auto (${esc(def ? def.label : 'Local responder')})</option>`
    + AI.providers.map((p) => `<option value="${p.id}" ${p.available ? '' : 'disabled'}>${esc(p.label)} · ${esc(p.model)}${p.available ? '' : ' (no key)'}</option>`).join('')
    + '<option value="local">Local responder (no AI)</option>';
  if (![...modelEl.options].some((o) => o.value === CHOICE && !o.disabled)) CHOICE = 'auto';
  modelEl.value = CHOICE;
  modelEl.addEventListener('change', () => { CHOICE = modelEl.value; localStorage.setItem('ng_engine', CHOICE); updateEngineLine(); });
  styleEl.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === STYLE)));
  styleEl.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-style]'); if (!b) return;
    STYLE = b.dataset.style; localStorage.setItem('ng_style', STYLE);
    styleEl.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  });
  updateEngineLine();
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
  logEl.addEventListener('click', onLogClick);
  document.getElementById('chat-clear').addEventListener('click', async () => { HIST = []; saveHist(); renderLog(); renderChips(); input.focus(); post('/api/assistant/clear').catch(() => {}); });
  renderLog();
}

function engineLabel(id) {
  if (id === 'auto') return engineLabel(AI.default);
  const p = AI.providers.find((x) => x.id === id);
  return p ? `${p.label} (${p.model})` : 'Local responder, no API key';
}
function updateEngineLine() { document.getElementById('chat-engine').textContent = `${engineLabel(CHOICE)} · answers only from your book`; }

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

// Safe Markdown: everything is escaped first, then a small set of marks is turned into tags.
// Only client IDs from your own book become links; there are no other links and no raw HTML.
function md(text, cards = []) {
  const ok = new Set(cards.map((c) => c.id));
  const inline = (s) => esc(s)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])[*_]([^*_\n]+)[*_](?=[\s).,;:!?]|$)/g, '$1<em>$2</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\bC\d{6}\b/g, (id) => (ok.has(id) ? `<a href="#client/${id}">${id}</a>` : id));
  const out = []; let list = null;
  for (const raw of String(text).split('\n')) {
    const line = raw.trimEnd();
    const b = line.match(/^\s*[-*•]\s+(.*)$/), n = line.match(/^\s*\d+[.)]\s+(.*)$/), h = line.match(/^\s*#{1,6}\s+(.*)$/);
    if (b || n) {
      const tag = b ? 'ul' : 'ol';
      if (!list || list !== tag) { if (list) out.push(`</${list}>`); out.push(`<${tag}>`); list = tag; }
      out.push(`<li>${inline((b || n)[1])}</li>`); continue;
    }
    if (list) { out.push(`</${list}>`); list = null; }
    if (!line.trim()) continue;
    out.push(h ? `<p><strong>${inline(h[1])}</strong></p>` : `<p>${inline(line)}</p>`);
  }
  if (list) out.push(`</${list}>`);
  return out.join('');
}

function bubble(cls, html) {
  const b = document.createElement('div');
  b.className = 'bubble ' + cls;
  b.innerHTML = html;
  logEl.appendChild(b);
  logEl.scrollTop = logEl.scrollHeight;
  return b;
}

const ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 012 2v4h5.5a2 2 0 012 2.3l-1.2 6A2 2 0 0117.3 20H7"/></svg>';
const ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 13V4h3v9zM17 13l-4 7a2 2 0 01-2-2v-4H5.5a2 2 0 01-2-2.3l1.2-6A2 2 0 016.7 4H17"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 011-1h10"/></svg>';

function metaLine(m) {
  const bits = [LABEL_OF[m.engine] || m.engine];
  if (m.model) bits.push(m.model);
  if (m.latency_ms) bits.push((m.latency_ms / 1000).toFixed(1) + ' s');
  if (!['local', 'guard', 'rules'].includes(m.engine) && m.cost_usd != null) bits.push(usd(m.cost_usd));
  return bits.join(' · ');
}
function answerHtml(m) {
  const cards = (m.cards || []).map((c) => `<a class="ccard" href="#client/${esc(c.id)}"><b>${esc(c.name)}</b><span>${esc(c.id)}</span><em>${c.points == null ? 'not scored' : c.points}</em>${c.held ? '<i>held</i>' : ''}</a>`).join('');
  return `<div class="md">${md(m.text, m.cards)}</div>
    ${m.answer_en ? `<details class="en"><summary>Show in English</summary><div class="md">${md(m.answer_en, m.cards)}</div></details>` : ''}
    ${cards ? `<div class="ccards">${cards}</div>` : ''}
    ${(m.notices || []).map((n) => `<p class="note">${esc(n)}</p>`).join('')}
    <div class="foot"><span class="by">${esc(metaLine(m))}</span>${m.id ? `<span class="acts">
      <button type="button" data-copy title="Copy answer" aria-label="Copy answer">${ICON_COPY}</button>
      <button type="button" data-fb="1" data-id="${esc(m.id)}" aria-pressed="${m.fb === true}" title="Helpful" aria-label="Helpful">${ICON_UP}</button>
      <button type="button" data-fb="0" data-id="${esc(m.id)}" aria-pressed="${m.fb === false}" title="Not helpful" aria-label="Not helpful">${ICON_DOWN}</button></span>` : ''}</div>`;
}

async function onLogClick(e) {
  const copy = e.target.closest('[data-copy]');
  if (copy) {
    const text = copy.closest('.bubble').querySelector('.md').innerText;
    try { await navigator.clipboard.writeText(text); toast('Answer copied.'); } catch { toast('Copy is not allowed in this browser.'); }
    return;
  }
  const fb = e.target.closest('[data-fb]');
  if (fb) {
    const helpful = fb.dataset.fb === '1';
    try {
      await post('/api/assistant/feedback', { id: fb.dataset.id, helpful });
      fb.parentElement.querySelectorAll('[data-fb]').forEach((x) => x.setAttribute('aria-pressed', String(x === fb)));
      const m = HIST.find((x) => x.id === fb.dataset.id); if (m) { m.fb = helpful; saveHist(); }
      toast(helpful ? 'Thanks. Marked helpful.' : 'Thanks. Marked not helpful; the admin view counts it.');
    } catch (err) { toast(err.message); }
  }
}

function renderLog() {
  logEl.innerHTML = '';
  bubble('sys', esc(DISCLOSE));
  if (!HIST.length) {
    const who = ME.role === 'auditor' ? 'the demo books (read-only)' : 'your book';
    bubble('ai', `<div class="md"><p>${esc(greet())}, ${esc(ME.name.split(' ')[0])}. I answer questions about ${who} only, with client IDs you can open. Write in any language; I detect it and answer in it when an AI model is on.</p><p>I cannot send, approve or change anything; you do that on the client page.</p></div>`);
  }
  for (const m of HIST) {
    if (m.role === 'user') bubble('me', esc(m.text) + (m.lang && m.lang !== 'en' ? `<span class="lang">${esc(m.langName)} detected</span>` : ''));
    else if (m.warn) bubble('warn', esc(m.text));
    else bubble('ai', answerHtml(m));
  }
}

function renderChips() {
  if (!canAsk()) return;
  const c = CURRENT_CLIENT;
  const first = c ? c.name.split(' ')[0] : '';
  const qs = c
    ? [`Why is ${c.name} (${c.id}) on the list?`, `Prepare talking points for ${c.name} (${c.id})`, `What did ${first} say most recently?`, `When did ${first} join, and when did the contract end?`, `Is a key date coming up for ${first}?`, `Should ${first} sell the shares before moving them?`]
    : ['Give me my morning brief', 'Who should I start with today?', 'Who have I not contacted yet?', 'Which key dates fall in the next 60 days?', 'Which drafts are held, and why?', 'How does the score work?'];
  chipsEl.innerHTML = HIST.length > 6 ? '' : qs.map((q) => `<button type="button" data-q="${esc(q)}">${esc(q.replace(/ \(C\d{6}\)/, ''))}</button>`).join('');
}

async function reveal(el, html) {
  if (REDUCED) { el.innerHTML = html; return; }
  // Reveal word by word; tags stay whole so links and lists are never cut.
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
  const u = { role: 'user', text: q };
  HIST.push(u); saveHist();
  const mine = bubble('me', esc(q));
  const wait = bubble('ai', `<span class="typing" aria-label="Thinking"><i></i><i></i><i></i></span><span class="by">${esc(engineLabel(CHOICE))}</span>`);
  try {
    const r = await post('/api/assistant', { message: q, page_client: CURRENT_CLIENT?.id || null, engine: CHOICE, style: STYLE });
    if (r.language && r.language !== 'en') { u.lang = r.language; u.langName = r.language_name; mine.insertAdjacentHTML('beforeend', `<span class="lang">${esc(r.language_name)} detected</span>`); }
    const m = { role: 'assistant', id: r.id, text: r.answer, answer_en: r.answer_en, cards: r.cards || [], engine: r.engine, model: r.model, latency_ms: r.latency_ms, cost_usd: r.cost_usd, notices: r.notices || [] };
    HIST.push(m); saveHist();
    wait.innerHTML = answerHtml(m);
    const body = wait.querySelector('.md');
    const full = body.innerHTML;
    await reveal(body, full);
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
