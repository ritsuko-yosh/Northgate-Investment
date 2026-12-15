// NorthGate workspace. Every number and record comes from the server, already limited to the signed-in user's scope.
const view = document.getElementById('view');
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NO_DATA = 'I do not have that data.';
const money = (n) => (n == null ? '—' : '$' + Math.round(n).toLocaleString('en-US'));
const fmtDate = (d) => (d ? new Date(d.length <= 10 ? d + 'T12:00:00' : d.replace(' ', 'T')).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const fmtTime = (d) => (d ? new Date(d.replace(' ', 'T')).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
let ME = null, N8N = 'demo';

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
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 5000);
}
function widths(root = view) {
  root.querySelectorAll('[data-w]').forEach((el) => (el.style.width = Math.max(0, Math.min(100, Number(el.dataset.w))) + '%'));
}

const LABEL = {
  pending_approval: 'Draft waiting', approved_pending_send: 'Approved, undo open', sent_test_inbox: 'Sent to test inbox', sent_simulated: 'Sent (simulated)',
  rejected: 'Rejected', escalated: 'Escalated', call_task: 'Call task', call_logged: 'Call logged', refused_by_recheck: 'Refused by re-check',
  said_will_transfer: 'Said they will transfer', transfer_case_open: 'Transfer case open', viewed_transfer_pages: 'Viewed transfer pages', no_transfer_signal: 'No transfer signal',
};
const lab = (k) => LABEL[k] || (k ? k.replace(/_/g, ' ') : '—');

// ---------------- shell ----------------
async function boot() {
  const me = await api('/api/me');
  ME = me.user; N8N = me.n8n.mode;
  const links = {
    manager: [['#home', 'Overview'], ['#clients', 'Clients'], ['#cases', 'Cases'], ['#history', 'Action history']],
    auditor: [['#home', 'Overview'], ['#clients', 'Clients'], ['#cases', 'Cases'], ['#history', 'Audit log']],
    advisor: [['#cases', 'Referrals'], ['#history', 'My actions']],
    admin: [['#admin', 'Users and integrations'], ['#history', 'Admin log']],
  }[ME.role];
  document.getElementById('nav').innerHTML = links.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join('');
  const role = { manager: `Relationship manager · ${ME.rm_id}`, auditor: 'Auditor · read-only', advisor: 'Licensed advisor', admin: 'Admin' }[ME.role];
  document.getElementById('me').innerHTML = `${ME.photo ? `<img src="${esc(ME.photo)}" alt="">` : `<span class="avatar">${esc(ME.name[0])}</span>`}
    <div><b>${esc(ME.name)}</b><small>${esc(role)}</small></div><button type="button" id="signout">Sign out</button>`;
  document.getElementById('signout').addEventListener('click', async () => { await post('/api/auth/signout'); location.replace('/signin/'); });
  if (!sessionStorage.getItem('ng_disclosed')) { sessionStorage.setItem('ng_disclosed', '1'); window._disclose = me.disclosure; }
  window.addEventListener('hashchange', route);
  route();
}

function disclosure() {
  if (!window._disclose) return '';
  const d = window._disclose; window._disclose = null;
  return `<div class="disclosure"><span>${esc(d)}</span><button type="button" data-dismiss>Got it</button></div>`;
}

async function route() {
  const h = location.hash || (ME.role === 'admin' ? '#admin' : ME.role === 'advisor' ? '#cases' : '#home');
  document.querySelectorAll('#nav a').forEach((a) => a.setAttribute('aria-current', h.startsWith(a.getAttribute('href')) || (h.startsWith('#client/') && a.getAttribute('href') === '#clients') ? 'page' : 'false'));
  try {
    if (h === '#home') await home();
    else if (h.startsWith('#clients')) await clients(new URLSearchParams(h.split('?')[1] || ''));
    else if (h.startsWith('#client/')) await client(h.split('/')[1]);
    else if (h === '#cases') await cases();
    else if (h === '#history') await history();
    else if (h === '#admin') await admin();
    else view.innerHTML = '<p class="empty">Page not found.</p>';
  } catch (e) {
    if (e.message !== 'signed out') view.innerHTML = `<div class="notice stop">${esc(e.message)}</div>`;
  }
  view.querySelector('[data-dismiss]')?.addEventListener('click', (e) => e.target.closest('.disclosure').remove());
  widths();
}

const n8nPill = () => (N8N === 'live' ? '<span class="pill live">n8n connected</span>' : '<span class="pill warn" title="Set the N8N_* variables on the server to connect">n8n demo mode · delivery simulated</span>');

// ---------------- overview ----------------
async function home() {
  const o = await api('/api/overview');
  const max = Math.max(...o.buckets.map((b) => b.count), 1);
  const ro = ME.role === 'auditor';
  view.innerHTML = `${disclosure()}
  <div class="topline"><div><h1>${ro ? 'Overview, all demo books' : 'Good morning, ' + esc(ME.name.split(' ')[0])}</h1>
    <p>Ranked on ${fmtDate(o.as_of)} · ${o.book_size.toLocaleString()} clients in ${ro ? 'the four demo books' : 'your book'}</p></div>
    <div class="status3">${n8nPill()}${ro ? '<span class="pill dark">Read-only</span>' : ''}</div></div>

  <div class="grid g4">
    <a class="panel kpi" href="#clients?list=today&channel=email"><b>${o.review.drafts}</b><span>Email drafts waiting for you</span></a>
    <a class="panel kpi" href="#clients?list=today&channel=phone"><b>${o.review.calls}</b><span>Call tasks with a script</span></a>
    <a class="panel kpi" href="#clients?list=today&conflict=1"><b>${o.review.conflicts}</b><span>Drafts held: offer wording to confirm</span></a>
    <a class="panel kpi" href="#cases"><b>${o.review.cases}</b><span>Escalations and human-review cases</span></a>
  </div>

  <div class="grid g2" data-mt="16">
    <section class="panel"><h2>Priority list <small>${o.today.length} clients above the cut-off · sorted by points</small></h2>
      ${o.today.length ? `<div class="table-wrap"><table><thead><tr><th>Client</th><th class="num">Points</th><th>Intent · Behavior · Relationship</th><th>Channel</th><th>Outreach</th></tr></thead><tbody>
      ${o.today.map((c) => `<tr class="rowlink" data-go="#client/${esc(c.client_id)}"><td><b>${esc(c.name)}</b><br><span class="muted">${esc(c.client_id)}</span></td><td class="num"><b>${c.score}</b></td><td>${c.A} · ${c.B} · ${c.C}</td><td>${esc(c.channel)}${c.language === 'es' ? ' · ES' : ''}</td><td><span class="pill ${c.rule_conflict ? 'warn' : ''}">${esc(c.rule_conflict ? 'Held for review' : lab(c.outreach_status))}</span></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="empty">No clients above the cut-off this month.</p>'}
    </section>
    <div class="grid">
      <section class="panel"><h2>Risk distribution <small>points out of 100 · whole book</small></h2>
        <div class="bars">${o.buckets.map((b) => `<div class="bar-row"><span>${esc(b.range)}</span><span class="track"><span class="fill" data-w="${(b.count / max) * 100}"></span></span><output>${b.count}</output></div>`).join('')}</div>
        <p class="muted" data-mt="10">Cut-off for the priority list: 59 points. Points, not probabilities.</p>
      </section>
      <section class="panel"><h2>Exposure <small>context only · never used to rank</small></h2>
        <div class="grid g2"><div class="kpi"><b>${money(o.exposure_today)}</b><span>Transferable value, priority list</span></div><div class="kpi"><b>${money(o.exposure_book)}</b><span>Transferable value, whole book</span></div></div>
      </section>
      <section class="panel"><h2>Upcoming key dates <small>next 90 days · ${o.priority_window_days}-day internal priority window</small></h2>
        ${o.deadlines.length ? o.deadlines.map((d) => `<div class="deadline"><b>${fmtDate(d.next_key_date)}</b><span>${esc(d.name)} <span class="muted">· ${esc(d.next_key_date_type || 'key date')}</span></span>${d.days_to_next_key_date <= o.priority_window_days ? '<span class="pill warn">In window</span>' : '<span class="pill">Later</span>'}</div>`).join('') : `<p class="muted">${NO_DATA}</p>`}
        <p class="muted" data-mt="8">The 60 days is the team's own priority window, not a legal deadline.</p>
      </section>
    </div>
  </div>
  <section class="panel" data-mt="16"><h2>Clients by queue <small>where Step 0 and the safety screen routed them</small></h2>
    <div class="status3">${Object.entries(o.queues).sort((a, b) => b[1] - a[1]).map(([q, n]) => `<a class="pill" href="#clients?queue=${encodeURIComponent(q)}">${esc(q)} · ${n}</a>`).join('')}</div>
  </section>`;
  view.querySelectorAll('[data-go]').forEach((tr) => tr.addEventListener('click', () => (location.hash = tr.dataset.go)));
}

// ---------------- clients ----------------
async function clients(params) {
  const { rows } = await api('/api/clients');
  view.innerHTML = `<div class="topline"><div><h1>Clients</h1><p>${rows.length.toLocaleString()} in ${ME.role === 'auditor' ? 'the demo books' : 'your book'}. Search by name or client ID.</p></div>${n8nPill()}</div>
  <form class="filters" id="f">
    <div class="field"><label for="q">Search</label><input id="q" type="search" value="${esc(params.get('q') || '')}" placeholder="Name or C1…"></div>
    <div class="field"><label for="list">List</label><select id="list"><option value="">Whole book</option><option value="today">Priority list only</option></select></div>
    <div class="field"><label for="queue">Queue</label><select id="queue"><option value="">Any queue</option>${[...new Set(rows.map((r) => r.queue))].sort().map((q) => `<option>${esc(q)}</option>`).join('')}</select></div>
    <div class="field"><label for="channel">Channel</label><select id="channel"><option value="">Any</option><option value="email">Email</option><option value="phone">Phone</option></select></div>
    <div class="field"><label for="emp">Employment</label><select id="emp"><option value="">Any</option><option value="active">Active (verified field)</option><option value="departing" disabled>Departing (no verified field yet)</option><option value="former" disabled>Former (no verified field yet)</option></select></div>
    <div class="field"><label for="conflict">Held</label><select id="conflict"><option value="">Any</option><option value="1">Offer wording to confirm</option></select></div>
  </form>
  <div class="panel"><div class="table-wrap"><table><thead><tr><th>Client</th><th class="num">Points</th><th>Queue</th><th>Employment</th><th>Transfer</th><th>Outreach</th><th>Next key date</th></tr></thead><tbody id="rows"></tbody></table></div><p class="muted" id="count" data-mt="10"></p></div>`;
  const f = view.querySelector('#f');
  for (const k of ['list', 'queue', 'channel', 'conflict']) if (params.get(k)) f.querySelector('#' + k).value = params.get(k);
  const draw = () => {
    const q = f.q.value.trim().toLowerCase(), list = f.list.value, queue = f.queue.value, ch = f.channel.value, emp = f.emp.value, cf = f.conflict.value;
    const out = rows.filter((r) => (!q || r.name.toLowerCase().includes(q) || r.client_id.toLowerCase().includes(q)) && (!list || r.on_today_list) && (!queue || r.queue === queue) && (!ch || r.channel === ch) && (!emp || r.employment_status === emp) && (!cf || r.rule_conflict));
    view.querySelector('#rows').innerHTML = out.slice(0, 300).map((r) => `<tr class="rowlink" data-go="#client/${esc(r.client_id)}"><td><b>${esc(r.name)}</b><br><span class="muted">${esc(r.client_id)}</span></td><td class="num"><b>${r.score}</b></td><td>${esc(r.queue)}</td><td>${r.employment_status ? 'Active' : '<span class="muted">Not recorded</span>'}</td><td>${r.transfer_status ? esc(lab(r.transfer_status)) : '<span class="muted">—</span>'}</td><td>${r.outreach_status ? `<span class="pill">${esc(r.rule_conflict ? 'Held for review' : lab(r.outreach_status))}</span>` : '<span class="muted">Not on list</span>'}</td><td>${fmtDate(r.next_key_date)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No clients match.</td></tr>';
    view.querySelector('#count').textContent = `${out.length.toLocaleString()} shown${out.length > 300 ? ' (first 300)' : ''}. Employment status appears only where a synthetic field verifies it; transfer intent never implies departure.`;
    view.querySelectorAll('[data-go]').forEach((tr) => tr.addEventListener('click', () => (location.hash = tr.dataset.go)));
  };
  f.addEventListener('input', draw); f.addEventListener('submit', (e) => e.preventDefault());
  draw();
}

// ---------------- client page ----------------
let undoTimer = null;
async function client(id) {
  clearInterval(undoTimer);
  const c = await api('/api/clients/' + encodeURIComponent(id));
  const d = c.detail;
  const head = `<div class="topline"><div><h1>${esc(c.name)}</h1><p>${esc(c.client_id)} · ${esc(c.queue)}${d ? ` · Rank ${d.rank} · prefers ${esc(d.preferred_channel)}, ${d.preferred_language === 'es' ? 'Spanish' : 'English'}, ${esc(d.best_contact_time || '')}` : ''}</p></div>
    <div class="status3"><span class="pill" title="Employment status">Employment: ${c.employment_status ? 'Active' : 'not recorded'}</span><span class="pill" title="Transfer status">Transfer: ${esc(lab(c.transfer_status) || '—')}</span><span class="pill" title="Outreach status">Outreach: ${esc(c.outreach_status ? lab(c.outreach_status) : 'not on list')}</span></div></div>`;
  if (!d) {
    view.innerHTML = `${head}<div class="panel"><h2>Not on this month's priority list</h2><p>Points: <b>${c.score}</b>. Queue reason: ${esc(c.queue_reason)}.</p><p class="muted">Details for this client: ${NO_DATA}</p><p><a href="#clients">Back to clients</a></p></div>`;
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
  view.innerHTML = `${head}
  <div class="grid g-detail">
    <div class="grid">
      <section class="panel"><h2>Why this client is on the list <small>calculated in Python</small></h2>
        <div class="score-big"><b>${d.score}</b><span class="muted">points · ${d.A} + ${d.B} + ${d.C}</span></div>
        <div class="bars" data-my="16">${part('Intent', d.A, 40)}${part('Behavior', d.B, 40)}${part('Relation.', d.C, 20)}</div>
        ${reasons}
        <p class="muted" data-mt="10">Balances are never scored. Each quote matches its message word for word.</p>
      </section>
      <section class="panel"><h2>Holdings and products</h2>
        <p>Products with us: <b>${esc(d.has_products === 'none' ? 'none' : d.has_products)}</b></p>
        <p>Transferable value: <b>${money(c.value)}</b> <span class="muted">(context only)</span></p>
        <p class="muted">Lot-level holdings: ${NO_DATA}</p>
        ${d.conversation_ideas ? `<p data-mt="8">Notes for you: ${esc(d.conversation_ideas)}</p>` : ''}
      </section>
      <section class="panel"><h2>Communication history <small>${(d.messages || []).length} messages</small></h2><div class="thread">${thread || `<p class="muted">${NO_DATA}</p>`}</div></section>
    </div>
    <div class="grid">
      <section class="panel" id="draft-panel">${draftPanel(c, ro)}</section>
      <section class="panel"><h2>Action history for this client</h2>${d.history.length ? `<ul class="log">${d.history.slice().reverse().map((h) => `<li><span class="muted">${fmtTime(h.ts)}</span><span>${esc(h.by)} · ${esc(lab(h.action))}</span></li>`).join('')}</ul>` : '<p class="muted">No actions yet.</p>'}</section>
    </div>
  </div>`;
  wireDraft(c);
  widths();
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
  const done = ['sent_test_inbox', 'sent_simulated', 'rejected', 'escalated', 'call_logged'].includes(status);
  let actions = '';
  if (ro) actions = '<p class="muted">Read-only. Only the assigned manager can approve, edit or reject.</p>';
  else if (done) actions = `<div class="notice ok">${esc(lab(status))}.${status === 'sent_simulated' ? ' n8n is in demo mode, so nothing left the server.' : ''}</div>`;
  else if (status === 'approved_pending_send') actions = `<div class="undo" id="undo"><div class="row"><span id="undo-left">Sending…</span><button class="btn" type="button" data-act="undo">Undo</button></div><span class="track"><span class="fill" id="undo-bar"></span></span></div>`;
  else if (phone) actions = `<div class="decide"><div class="row"><button class="btn btn-primary" type="button" data-act="log-call">Log call done</button><button class="btn btn-stop" type="button" data-act="escalate">Escalate</button></div><p class="muted">Phone clients get a call script, never an email.</p></div>`;
  else actions = `<div class="decide"><label class="tick"><input type="checkbox" id="read"> I have read this reply</label>
      <div class="row"><button class="btn btn-primary" type="button" data-act="approve" disabled>Approve and send</button><button class="btn" type="button" data-act="edit">Edit</button><button class="btn" type="button" data-act="reject">Reject</button><button class="btn btn-stop" type="button" data-act="escalate">Escalate</button></div>
      <p class="muted">After approval there is an 8-second undo. ${N8N === 'live' ? 'n8n re-checks the text and sends to the test inbox only.' : 'Delivery is simulated until n8n is connected.'}</p></div>`;
  return `<h2>${phone ? 'Call script' : 'Draft reply'} <small>${phone ? 'phone' : 'email'} · ${d.preferred_language === 'es' ? 'Spanish' : 'English'}</small></h2>
    <div class="status3" data-mb="12">${flags}</div>${conflict}
    ${phone ? '' : `<p><b>${esc(d.subject)}</b></p>`}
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
  view.innerHTML = `${disclosure()}<div class="topline"><div><h1>${ME.role === 'advisor' ? 'Referrals' : 'Cases'}</h1><p>Locked from outreach. No AI draft, no product offer. Handled by a licensed advisor or a person.</p></div>
    <div class="field"><label for="rf">Reason</label><select id="rf"><option value="">All reasons</option>${reasons.map((r) => `<option>${esc(r)}</option>`).join('')}</select></div></div>
    <div class="panel"><div class="table-wrap"><table><thead><tr><th>Client</th><th>Reason</th><th>Client's words</th><th>Date</th>${ME.role === 'advisor' ? '<th>Referred by</th>' : ''}</tr></thead><tbody id="cr"></tbody></table></div></div>`;
  const draw = () => {
    const f = view.querySelector('#rf').value;
    view.querySelector('#cr').innerHTML = cases.filter((k) => !f || k.reason === f).map((k) => `<tr><td><b>${esc(k.client_id)}</b></td><td><span class="pill warn">${esc(k.reason.replace(/_/g, ' '))}</span></td><td>${k.quote ? `<q>${esc(k.quote)}</q><br><span class="muted">${esc(k.message_id || '')}</span>` : `<span class="muted">${NO_DATA}</span>`}</td><td>${fmtDate(k.ts)}</td>${ME.role === 'advisor' ? `<td>${esc(k.rm_name)}</td>` : ''}</tr>`).join('') || '<tr><td colspan="5" class="empty">No cases.</td></tr>';
  };
  view.querySelector('#rf').addEventListener('change', draw);
  draw();
}

async function history() {
  const { entries } = await api('/api/audit');
  view.innerHTML = `<div class="topline"><div><h1>${ME.role === 'auditor' ? 'Audit log' : 'Action history'}</h1><p>Every sign-in, approval, edit, rejection, escalation and undo, newest first.</p></div></div>
  <div class="panel">${entries.length ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Client</th><th>Detail</th></tr></thead><tbody>${entries.map((e) => `<tr><td>${fmtTime(e.ts)}</td><td>${esc(e.actor)}<br><span class="muted">${esc(e.role)}</span></td><td>${esc(e.action)}</td><td>${e.client_id ? `<a href="#client/${esc(e.client_id)}">${esc(e.client_id)}</a>` : '—'}</td><td>${esc(e.detail)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Nothing yet.</p>'}</div>`;
}

async function admin() {
  const a = await api('/api/admin/integrations');
  const yes = (b) => (b ? '<span class="pill live">Set</span>' : '<span class="pill warn">Missing</span>');
  view.innerHTML = `<div class="topline"><div><h1>Users and integrations</h1><p>Admins manage access and connections. Admins do not see client data.</p></div></div>
  <div class="grid g2">
    <section class="panel"><h2>n8n <small>${a.n8n.mode === 'live' ? 'connected' : 'demo mode'}</small></h2>
      <table><tbody>
        <tr><td>Base URL</td><td>${yes(a.n8n.base_url_set)}</td></tr><tr><td>API key</td><td>${yes(a.n8n.api_key_set)}</td></tr>
        <tr><td>Worklist table</td><td>${yes(a.n8n.worklist_table_set)}</td></tr><tr><td>Audit Log table</td><td>${yes(a.n8n.audit_table_set)}</td></tr>
        <tr><td>Dashboard Decision webhook</td><td>${yes(a.n8n.decision_webhook_set)}</td></tr><tr><td>Webhook signing secret</td><td>${yes(a.n8n.webhook_signing)}</td></tr>
      </tbody></table>
      <p class="muted" data-my="10">Values live in server environment variables and are never shown here. The monthly run stays inside n8n; this site only sends signed-in approval decisions.</p>
      <button class="btn btn-primary" type="button" id="test">Test connection</button> <span id="test-out" class="muted"></span>
    </section>
    <section class="panel"><h2>Users <small>demo directory</small></h2>
      <table><thead><tr><th>Name</th><th>Role</th><th>Book</th></tr></thead><tbody>${a.users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.role)}</td><td>${esc(u.rm_id || '—')}</td></tr>`).join('')}</tbody></table>
      <p class="muted" data-mt="10">Session: ends after ${a.session.idle_minutes} minutes idle, ${a.session.max_hours} hours in all. In production, users and MFA come from the firm's identity provider.</p>
    </section>
  </div>`;
  view.querySelector('#test').addEventListener('click', async () => {
    const out = view.querySelector('#test-out'); out.textContent = 'Testing…';
    try { const r = await post('/api/admin/integrations/n8n/test'); out.textContent = r.ok ? `Connected in ${r.latency_ms} ms.` : r.message; }
    catch (e) { out.textContent = e.message; }
  });
}

boot().catch((e) => { if (e.message !== 'signed out') view.innerHTML = `<div class="notice stop">${esc(e.message)}</div>`; });
