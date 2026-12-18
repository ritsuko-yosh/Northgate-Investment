// NorthGate server: static site + signed-in API. Zero dependencies (Node 20+).
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { randomBytes, randomInt, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config, ROOT } from './config.mjs';
import * as store from './store.mjs';
import * as n8n from './n8n.mjs';
import { recheck } from './recheck.mjs';
import * as assistant from './assistant.mjs';
import * as providers from './providers.mjs';
import * as connections from './connections.mjs';
import { GRADER_GUIDE, TWO_OFFERS, KIND, kindLine, notesFor } from './grader_notes.mjs';

const PUBLIC = path.join(ROOT, 'public');
const USERS = JSON.parse(readFileSync(path.join(ROOT, 'server/users.json'), 'utf8')).users;
const userByName = new Map(USERS.map((u) => [u.username, u]));

// ---------------- sessions, sign-in, MFA ----------------
const sessions = new Map(); // id -> { user, created, seen }
const challenges = new Map(); // id -> { username, code, expires, tries }
const attempts = new Map(); // ip -> [timestamps]

// The visitor's address when TRUST_PROXY is on: the last X-Forwarded-For entry, the one the hosting proxy
// added. Earlier entries come from the visitor and can be made up, so they are not used.
const clientIp = (req) => (config.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean).pop()) || req.socket.remoteAddress;
function rateLimited(ip) {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter((t) => now - t < 10 * 60e3);
  list.push(now);
  attempts.set(ip, list);
  return list.length > 20;
}
function sameSecret(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}
// Grader sign-in. GRADER_PASSCODE skips the one-time code, so the professor can mark the site alone. The grader
// signs in as whichever demo person is picked on the sign-in page and gets exactly that person's rights, no more:
// the server still enforces every role rule. Off when the variable is blank or equal to the demo passcode.
const GRADER_NOTICE = 'Grader access: one-time code skipped for grading. Normal users must use MFA.';
const ROLE_LABEL = { manager: 'Relationship manager', advisor: 'Licensed advisor', auditor: 'Auditor', admin: 'Admin', client: 'Client' };
// What the grader bar and the grader-only reading notes say lives in grader_notes.mjs. The one line that depends on
// who is signed in: for a demo client, what kind of offer that client has and who must approve it first.
function graderInfo(user) {
  const g = { as: user.name, role: ROLE_LABEL[user.role] || user.role, guide: GRADER_GUIDE, two_offers: TWO_OFFERS, kinds: { product: KIND.product.tag, advice: KIND.advice.tag }, notes: notesFor(user.role), kind_lines: user.role === 'client' || user.role === 'admin' ? {} : { product_rm: kindLine('product', 'rm'), product_advisor: kindLine('product', 'advisor'), advice_advisor: kindLine('advice', 'advisor') } };
  if (user.role === 'client') {
    const b = store.offerBrief(user.client_id);
    if (b) {
      const approver = b.approver === 'advisor' ? USERS.find((u) => u.role === 'advisor' && (u.referrals_from || []).includes(b.rm_id))?.name || 'the licensed advisor' : b.rm_name;
      g.here = `You are in ${b.name}'s client portal. ${b.kind === 'advice' ? `The offer waiting for this client is advice, "${b.product_name}": a service, not an account.` : `The offer waiting for this client is a product, the "${b.product_name}": a real account to open and hold.`} The note shows on the Transfer page only after ${approver} approves it: sign out, sign in as ${approver}, approve the offer on the Offers page, then come back here. The client never sees a score or an expected value.`;
    }
  }
  return g;
}
const graderOn = () => Boolean(config.graderPasscode) && Boolean(config.demoPasscode) && !sameSecret(config.graderPasscode, config.demoPasscode);
// Wrong passcodes per visitor address: 5 within 15 minutes lock every passcode but the demo one (so the grader
// passcode too) for 15 minutes. A short passcode is easy to guess on a public site; this makes guessing slow.
const WRONG_MAX = 5, WRONG_LOCK_MS = 15 * 60e3;
const wrongTries = new Map(); // ip -> { n, first, until }
function passcodeLocked(ip) {
  const w = wrongTries.get(ip);
  if (!w) return false;
  if (w.until) { if (w.until > Date.now()) return true; wrongTries.delete(ip); return false; }
  if (Date.now() - w.first > WRONG_LOCK_MS) wrongTries.delete(ip);
  return false;
}
function wrongPasscode(ip) {
  if (wrongTries.size > 5000) for (const [k, w] of wrongTries) if ((w.until || w.first + WRONG_LOCK_MS) < Date.now()) wrongTries.delete(k);
  const w = wrongTries.get(ip) || { n: 0, first: Date.now(), until: 0 };
  w.n += 1;
  if (w.n >= WRONG_MAX) w.until = Date.now() + WRONG_LOCK_MS;
  wrongTries.set(ip, w);
}
function getSession(req) {
  const id = (req.headers.cookie || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === 'ng_session')?.[1];
  const s = id && sessions.get(id);
  if (!s) return null;
  const now = Date.now();
  if (now - s.seen > config.sessionIdleMinutes * 60e3 || now - s.created > config.sessionMaxHours * 3600e3) {
    sessions.delete(id);
    return null;
  }
  s.seen = now;
  return { id, ...s };
}
function cookie(id, maxAge) {
  return `ng_session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${config.secureCookies ? '; Secure' : ''}`;
}
function publicUser(u) {
  const { username, name, role, rm_id = null, photo = null } = u;
  return { username, name, role, rm_id, photo, ...(u.grader ? { grader: true } : {}) };
}

// ---------------- helpers ----------------
const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
function send(res, code, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(code, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...(isObj ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw Object.assign(new Error('Body too large'), { status: 413 });
    chunks.push(c);
  }
  try { return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}
const deny = (res, msg = 'You do not have access to this.') => send(res, 403, { error: msg });

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Not found');
  try {
    let f = file;
    if ((await stat(f)).isDirectory()) f = path.join(f, 'index.html');
    const buf = await readFile(f);
    const ext = path.extname(f);
    // Own code revalidates every load; vendored libraries and images can be cached.
    const cache = /^\/(vendor|assets)\//.test(rel) ? 'public, max-age=3600' : 'no-cache';
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
    res.end(buf);
  } catch {
    send(res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  }
}

// ---------------- pending sends (8-second undo, server-side) ----------------
const pending = new Map(); // client_id -> timeout

async function finishSend(user, id, body) {
  pending.delete(id);
  const st = store.draftState(id);
  if (st.status !== 'approved_pending_send') return;
  try {
    const r = await n8n.decide({ client_id: id, decision: 'approve', reviewer: user.name, body: st.edited_body ?? undefined });
    st.status = r.status === 'approved_sent' ? 'sent_test_inbox' : r.status === 'approved_recorded' ? 'recorded_in_n8n' : r.status === 'approved_sent_simulated' ? 'sent_simulated' : r.status === 'refused_needs_redraft' ? 'refused_by_recheck' : 'n8n_' + r.status;
    store.log(user, st.status === 'sent_simulated' ? 'Sent (simulated, delivery disabled)' : 'Decision sent to n8n', { client_id: id, detail: `result: ${r.status}` });
  } catch (e) {
    st.status = 'pending_approval';
    store.log(user, 'n8n error, nothing sent', { client_id: id, detail: e.code || 'error' });
  }
  st.undo_until = null;
  st.history.push({ ts: new Date().toISOString(), by: user.name, action: st.status });
  store.saveState();
}

// ---------------- calendar and reminders ----------------
const proto = (req) => (config.trustProxy && req.headers['x-forwarded-proto'] === 'https') || config.secureCookies ? 'https' : 'http';
const hostOf = (req) => String(req.headers.host || 'localhost').replace(/[^\w.:-]/g, '') || 'localhost';
function calView(link, req) {
  const url = `${proto(req)}://${hostOf(req)}/api/calendar/feed/${link.token}.ics`;
  return { url, webcal: url.replace(/^https?/, 'webcal'), created: link.created, last_fetch: link.last_fetch };
}
// One calendar for a manager: open follow-ups (reminder 9:00 that day) and key dates in the next 120 days
// (reminder 9:00 the day before). Client IDs only: no names or notes leave NorthGate in a calendar.
function icsFor(user, req) {
  const base = `${proto(req)}://${hostOf(req)}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const day = (d) => d.replace(/-/g, '');
  const next = (d) => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
  const esc = (t) => String(t).replace(/[\;,]/g, (m) => '\\' + m).replace(/\r?\n/g, ' ');
  const ev = [];
  for (const f of store.followupsFor(user)) ev.push({ id: f.client_id, uid: `fu-${f.client_id}`, date: f.date, title: `NorthGate follow-up · ${f.client_id}`, alarm: 'PT9H', remind: `Follow up with ${f.client_id} today` });
  const t = store.today();
  for (const r of store.bookFor(user)) {
    if (!r.next_key_date || r.next_key_date < t || r.days_to_next_key_date > 120) continue;
    ev.push({ id: r.client_id, uid: `kd-${r.client_id}-${r.next_key_date}`, date: r.next_key_date, title: `NorthGate key date · ${r.client_id}`, alarm: '-PT15H', remind: `Key date tomorrow for ${r.client_id}` });
  }
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NorthGate class prototype//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:NorthGate', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const e of ev) lines.push('BEGIN:VEVENT', `UID:${e.uid}@northgate.local`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${day(e.date)}`, `DTEND;VALUE=DATE:${next(e.date)}`, `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc('Open the client in NorthGate. Names are left out of calendars on purpose. Synthetic class data.')}`, `URL:${base}/app/#client/${e.id}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.remind)}`, `TRIGGER;RELATED=START:${e.alarm}`, 'END:VALARM', 'END:VEVENT');
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
// Digest lines: overdue and due follow-ups plus key dates within `days`. Client IDs only.
function digestLines(user, days) {
  const lines = [];
  for (const f of store.followupsFor(user)) if (f.due_in <= days) lines.push(`${f.client_id} · follow-up ${f.due_in < 0 ? `${-f.due_in} days overdue` : f.due_in === 0 ? 'today' : `in ${f.due_in} days (${f.date})`}`);
  const t = store.today();
  for (const r of store.bookFor(user)) if (r.next_key_date && r.next_key_date >= t && (Date.parse(r.next_key_date) - Date.parse(t)) / 86400000 <= days) lines.push(`${r.client_id} · key date ${r.next_key_date}`);
  return lines;
}
const digestSent = new Map();
// Morning digest: once a day after DIGEST_HOUR, for each manager with something due today or overdue.
async function morningDigest() {
  if (!config.notify.webhookUrl || new Date().getHours() < config.notify.digestHour) return;
  const t = store.today();
  if (store.kv('digest_day') === t) return;
  store.kv('digest_day', t); store.saveState();
  for (const u of USERS.filter((x) => x.role === 'manager')) {
    const lines = digestLines(u, 0);
    if (!lines.length) continue;
    try { await n8n.sendNotice({ kind: 'digest', lines }); store.log(u, 'Morning reminder email sent', { detail: `${lines.length} lines, client IDs only` }); }
    catch (e) { console.log(`[reminders] morning email for ${u.username} failed (${e.code || e.message})`); }
  }
}
setInterval(() => morningDigest().catch(() => {}), 5 * 60e3).unref();

// ---------------- API ----------------
async function api(req, res, url, session) {
  const p = url.pathname;
  const method = req.method;

  // CSRF: state-changing requests must come from our own scripts (SameSite=Strict cookie + custom header).
  if (method !== 'GET' && req.headers['x-requested-with'] !== 'northgate') return send(res, 403, { error: 'Missing request header.' });

  // ---- sign-in (no session yet) ----
  if (p === '/api/auth/start' && method === 'POST') {
    const ip = clientIp(req);
    if (rateLimited(ip)) return send(res, 429, { error: 'Too many attempts. Wait ten minutes.' });
    if (!config.demoPasscode) return send(res, 503, { error: 'Sign-in is not configured. Set DEMO_PASSCODE on the server.' });
    const { username, passcode } = await readJson(req);
    // The page is the same for everyone; the passcode decides. Both comparisons always run, in constant time.
    const isDemo = sameSecret(passcode, config.demoPasscode);
    const isGrader = sameSecret(passcode, config.graderPasscode || config.demoPasscode) && graderOn();
    if (!isDemo) {
      if (passcodeLocked(ip)) return send(res, 429, { error: 'Too many wrong tries. Wait 15 minutes.' });
      if (!isGrader) { wrongPasscode(ip); return send(res, 401, { error: 'Wrong passcode.' }); }
      wrongTries.delete(ip);
      const picked = userByName.get(String(username || ''));
      if (!picked) return send(res, 401, { error: 'That sign-in did not match.' });
      const g = { ...picked, grader: true };
      const sid = randomBytes(32).toString('hex');
      sessions.set(sid, { user: g, created: Date.now(), seen: Date.now() });
      store.log(g, 'Grader signed in', { detail: `One-time code skipped for grading (grader passcode). Signed in as ${picked.name}, ${ROLE_LABEL[picked.role] || picked.role}, with that person's rights.` });
      console.log(`[grader] signed in as ${picked.username}: one-time code skipped`);
      return send(res, 200, { user: publicUser(g), grader: true }, { 'Set-Cookie': cookie(sid, config.sessionMaxHours * 3600) });
    }
    const u = userByName.get(String(username || ''));
    if (!u) return send(res, 401, { error: 'That sign-in did not match.' });
    wrongTries.delete(ip);
    const cid = randomBytes(16).toString('hex');
    const code = String(randomInt(0, 1e6)).padStart(6, '0');
    challenges.set(cid, { username: u.username, code, expires: Date.now() + 5 * 60e3, tries: 0 });
    // Second factor: emailed through n8n when MFA_EMAIL and N8N_MFA_WEBHOOK_URL are set,
    // otherwise printed in the server console (simulated, standing in for an authenticator app).
    if (config.notify.webhookUrl) {
      try {
        await n8n.sendNotice({ kind: 'mfa', name: u.name, code });
        const to = config.notify.email ? n8n.maskEmail(config.notify.email) : 'the demo inbox';
        console.log(`[MFA] one-time code for ${u.username} emailed to ${to}`);
        return send(res, 200, { challenge: cid, delivery: 'email', sent_to: to });
      } catch (e) {
        console.log(`[MFA] email through n8n failed (${e.code || e.message}); falling back to the console`);
      }
    }
    console.log(`[MFA simulated] one-time code for ${u.username}: ${code} (valid 5 minutes)`);
    return send(res, 200, { challenge: cid, delivery: 'console', mfa: 'simulated: code printed in the server console' });
  }
  if (p === '/api/auth/verify' && method === 'POST') {
    const { challenge, code } = await readJson(req);
    const ch = challenges.get(String(challenge || ''));
    if (!ch || ch.expires < Date.now() || ch.tries >= 5) { challenges.delete(challenge); return send(res, 401, { error: 'The code expired. Start again.' }); }
    ch.tries++;
    if (!sameSecret(code, ch.code)) return send(res, 401, { error: 'That code did not match.' });
    challenges.delete(challenge);
    const sid = randomBytes(32).toString('hex');
    const u = userByName.get(ch.username);
    sessions.set(sid, { user: u, created: Date.now(), seen: Date.now() });
    store.log(u, 'Signed in', { detail: 'MFA (simulated)' });
    return send(res, 200, { user: publicUser(u) }, { 'Set-Cookie': cookie(sid, config.sessionMaxHours * 3600) });
  }

  // Calendar subscription feed: no session (calendar apps cannot sign in); the 48-character secret in the
  // address is the key. Client IDs only. Turning the link off or making a new one kills the old address.
  const mFeed = p.match(/^\/api\/calendar\/feed\/([a-f0-9]{48})\.ics$/);
  if (mFeed && method === 'GET') {
    const hit = store.calByToken(mFeed[1]);
    const owner = hit && userByName.get(hit.username);
    if (!owner || owner.role !== 'manager') return send(res, 404, { error: 'Not found.' });
    hit.link.last_fetch = new Date().toISOString(); store.saveState();
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(icsFor(owner, req));
  }

  if (!session) return send(res, 401, { error: 'Your session ended. Sign in again.' });
  const user = session.user;

  if (p === '/api/auth/signout' && method === 'POST') {
    sessions.delete(session.id);
    assistant.clearConversation(session.id);
    store.log(user, 'Signed out');
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookie('', 0) });
  }
  if (p === '/api/me' && method === 'GET') {
    return send(res, 200, { user: publicUser(user), as_of: store.AS_OF, disclosure: store.SESSION_DISCLOSURE, idle_minutes: config.sessionIdleMinutes, n8n: { mode: n8n.status().mode }, assistant: assistant.engineInfo(), notice: user.grader ? GRADER_NOTICE : null, grader: user.grader ? graderInfo(user) : null });
  }

  // ---- the client portal (demo client sign-in) ----
  // A client reaches only their own Transfer page. The six checks run in code exactly as for the RM's client view;
  // the client gets back the note text and two buttons, in their own language, and nothing else.
  const mPortal = p.match(/^\/api\/portal(?:\/(open|event|demo|accounts|dates|messages))?$/);
  if (user.role === 'client') {
    if (!mPortal) return deny(res, 'A client signs in to the client portal only.');
    const id = user.client_id;
    const view = store.portalFor(user);
    if (!view) return send(res, 404, { error: 'Not found.' });
    const part = mPortal[1];
    if (!part) return method === 'GET' ? send(res, 200, view) : send(res, 405, { error: 'Method not allowed' });
    if (['accounts', 'dates', 'messages'].includes(part)) {
      if (method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const sec = store.portalSection(user, part);
      return sec ? send(res, 200, sec) : send(res, 404, { error: 'Not found.' });
    }
    if (method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const body = await readJson(req);
    if (part === 'open') {
      // The client opened the Transfer page. The banner shows only when the six checks pass; the form never waits.
      if (view.continued) return send(res, 200, { show: false, note: null });
      store.clientAppEvent(user, id, 'open_transfer');
      const { show } = store.noteChecks(id);
      const note = show ? store.clientNote(id, 'client') : null;
      if (show) store.clientAppEvent(user, id, 'shown', note.language);
      return send(res, 200, { show, note });
    }
    if (part === 'demo') {
      // Demo only: the client starts the walkthrough again on their own account. Approvals are not touched.
      if (body.reset !== true) return send(res, 400, { error: 'Nothing to do.' });
      store.clientAppDemo(user, id, { reset: true });
      return send(res, 200, { ok: true, view: store.portalFor(user) });
    }
    const ev = String(body.event || '');
    if (!['learn_more', 'meet_advisor', 'dismiss', 'continue', 'submit'].includes(ev)) return send(res, 400, { error: 'Unknown event.' });
    store.clientAppEvent(user, id, ev);
    return send(res, 200, { ok: true, view: store.portalFor(user) });
  }
  if (mPortal) return deny(res, 'The client portal is for clients.');

  // ---- assistant: questions only, never actions. Auditors may ask too. ----
  if (p.startsWith('/api/assistant') && !['manager', 'auditor'].includes(user.role)) return deny(res);
  if (p === '/api/assistant' && method === 'POST') {
    if (rateLimited('ask:' + user.username)) return send(res, 429, { error: 'Too many questions in a short time. Try again in a few minutes.' });
    const body = await readJson(req);
    const page = typeof body.page_client === 'string' ? body.page_client : null;
    const engine = typeof body.engine === 'string' ? body.engine : 'auto';
    const style = body.style === 'detailed' ? 'detailed' : 'brief';
    const r = await assistant.answer(user, { message: body.message, page_client: page, engine, style, sessionKey: session.id });
    // The audit log keeps the cleaned question (sensitive numbers already masked), never the answer.
    store.log(user, 'Asked the assistant', { detail: `${r.engine}${r.model ? ' ' + r.model : ''} · ${r.language_name}: ${assistant.cleanInput(body.message).text.slice(0, 100)}` });
    return send(res, 200, { ...r, disclosure: store.SESSION_DISCLOSURE });
  }
  if (p === '/api/assistant/feedback' && method === 'POST') {
    const body = await readJson(req);
    const ok = assistant.feedback(user, String(body.id || ''), Boolean(body.helpful));
    return ok ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Answer not found.' });
  }
  if (p === '/api/assistant/clear' && method === 'POST') {
    assistant.clearConversation(session.id);
    return send(res, 200, { ok: true });
  }
  if (p === '/api/assistant/translate' && method === 'POST') {
    if (rateLimited('ask:' + user.username)) return send(res, 429, { error: 'Too many requests in a short time.' });
    const body = await readJson(req);
    const id = String(body.client_id || ''), mid = String(body.message_id || '');
    if (!/^C\d{6}$/.test(id) || !/^M\d{8}$/.test(mid) || !store.canSeeClient(user, id)) return send(res, 404, { error: 'Not found' });
    const r = await assistant.translateMessage(user, id, mid, typeof body.engine === 'string' ? body.engine : 'auto');
    if (!r) return send(res, 404, { error: 'Not found' });
    store.log(user, 'Translated a client message', { client_id: id, detail: `${r.engine} · ${r.language_name} · ${mid}` });
    return send(res, 200, r);
  }

  // Auditors are read-only everywhere.
  if (method !== 'GET' && user.role === 'auditor') return deny(res, 'Auditors have read-only access.');

  // ---- manager / auditor book ----
  if (p === '/api/overview' && method === 'GET') {
    if (!['manager', 'auditor'].includes(user.role)) return deny(res);
    const book = store.bookFor(user);
    const today = book.filter((b) => b.on_today_list).sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9) || b.score - a.score);
    const queues = {};
    for (const b of book) queues[b.queue] = (queues[b.queue] || 0) + 1;
    const buckets = [[0, 20], [20, 40], [40, 59], [59, 70], [70, 101]].map(([lo, hi]) => ({ range: hi > 100 ? `${lo}+` : `${lo}–${hi - 1}`, count: book.filter((b) => b.score >= lo && b.score < hi).length }));
    const deadlines = book.filter((b) => b.days_to_next_key_date != null && b.days_to_next_key_date >= 0 && b.days_to_next_key_date <= 90).sort((a, b) => a.days_to_next_key_date - b.days_to_next_key_date).slice(0, 12);
    return send(res, 200, {
      as_of: store.AS_OF,
      book_size: book.length,
      // Exposure is shown for context only. Balances are never used to rank.
      exposure_today: today.reduce((s, b) => s + (b.value || 0), 0),
      exposure_book: book.reduce((s, b) => s + (b.value || 0), 0),
      today, queues, buckets, deadlines,
      priority_window_days: 60,
      review: {
        drafts: today.filter((b) => b.channel === 'email' && b.outreach_status === 'pending_approval').length,
        calls: today.filter((b) => b.channel === 'phone' && b.outreach_status === 'call_task').length,
        conflicts: today.filter((b) => b.rule_conflict).length,
        cases: store.casesFor(user).length,
      },
    });
  }
  if (p === '/api/clients' && method === 'GET') {
    if (!['manager', 'auditor'].includes(user.role)) return deny(res);
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const queue = url.searchParams.get('queue');
    let rows = store.bookFor(user);
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q) || r.client_id.toLowerCase().includes(q));
    if (queue) rows = rows.filter((r) => r.queue === queue);
    return send(res, 200, { rows: rows.sort((a, b) => b.score - a.score) });
  }
  const mClient = p.match(/^\/api\/clients\/(C\d{6})$/);
  if (mClient && method === 'GET') {
    if (!['manager', 'auditor'].includes(user.role)) return deny(res);
    const c = store.clientFor(user, mClient[1]);
    if (!c) return send(res, 404, { error: 'No client with that ID in your book.' });
    return send(res, 200, c);
  }
  if (p === '/api/cases' && method === 'GET') {
    if (!['manager', 'auditor', 'advisor'].includes(user.role)) return deny(res);
    return send(res, 200, { as_of: store.AS_OF, cases: store.casesFor(user) });
  }
  if (p === '/api/audit' && method === 'GET') {
    const cid = url.searchParams.get('client');
    if (cid) {
      if (!/^C\d{6}$/.test(cid) || !store.canSeeClient(user, cid)) return send(res, 404, { error: 'Not found' });
      return send(res, 200, { entries: store.auditFor(user, { client_id: cid }) });
    }
    return send(res, 200, { entries: store.auditFor(user) });
  }
  if (p === '/api/report' && method === 'GET') {
    if (!['manager', 'auditor'].includes(user.role)) return deny(res);
    const month = url.searchParams.get('month') || new Date().toISOString().slice(0, 7);
    if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return send(res, 400, { error: 'Month must look like 2026-12.' });
    return send(res, 200, store.report(user, month));
  }

  // ---- work log: follow-ups, calendar, notes, calls (managers write their own book; auditors read) ----
  if (p === '/api/followups' && method === 'GET') {
    if (!['manager', 'auditor'].includes(user.role)) return deny(res);
    const link = user.role === 'manager' ? store.calLink(user.username) : null;
    return send(res, 200, { today: store.today(), followups: store.followupsFor(user), email_to: config.notify.webhookUrl && user.role === 'manager' ? (config.notify.email ? n8n.maskEmail(config.notify.email) : 'the demo inbox') : null, calendar: link ? calView(link, req) : null, digest_hour: config.notify.digestHour });
  }
  if (p === '/api/calendar.ics' && method === 'GET') {
    if (user.role !== 'manager') return deny(res);
    const ics = icsFor(user, req);
    store.log(user, 'Calendar file exported', { detail: `${(ics.match(/BEGIN:VEVENT/g) || []).length} events, client IDs only` });
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="northgate.ics"', 'Cache-Control': 'no-store' });
    return res.end(ics);
  }
  if (p === '/api/calendar/link' && (method === 'GET' || method === 'POST')) {
    if (user.role !== 'manager') return deny(res);
    const body = method === 'POST' ? await readJson(req) : {};
    if (method === 'POST' && body.action === 'off') {
      store.calUnlink(user.username); store.saveState();
      store.log(user, 'Calendar link turned off');
      return send(res, 200, { ok: true, link: null, message: 'Calendar link turned off. Calendars using it stop updating.' });
    }
    const had = store.calLink(user.username);
    const link = method === 'POST' ? store.calLink(user.username, { create: true, rotate: body.action === 'new' }) : had;
    if (method === 'POST') { store.saveState(); store.log(user, had && body.action !== 'new' ? 'Calendar link opened' : had ? 'Calendar link replaced' : 'Calendar link created', { detail: 'client IDs only' }); }
    return send(res, 200, { ok: true, link: link ? calView(link, req) : null });
  }
  if (p === '/api/reminders/email' && method === 'POST') {
    if (user.role !== 'manager') return deny(res);
    if (!config.notify.webhookUrl) return send(res, 503, { error: 'Email reminders are off. Set N8N_NOTIFY_WEBHOOK_URL in .env.' });
    const last = digestSent.get(user.username) || 0;
    if (Date.now() - last < 60e3) return send(res, 429, { error: 'Already sent. Wait a minute.' });
    const lines = digestLines(user, 7);
    if (!lines.length) return send(res, 200, { ok: true, message: 'Nothing due in the next 7 days, so no email was sent.' });
    digestSent.set(user.username, Date.now());
    try {
      await n8n.sendNotice({ kind: 'digest', lines });
      store.log(user, 'Reminder email sent', { detail: `${lines.length} lines, client IDs only` });
      return send(res, 200, { ok: true, message: `Emailed ${lines.length} reminder${lines.length === 1 ? '' : 's'} to ${config.notify.email ? n8n.maskEmail(config.notify.email) : 'the demo inbox'}.` });
    } catch (e) {
      digestSent.delete(user.username);
      return send(res, 502, { error: `n8n could not send it (${e.code || 'error'}). In n8n, connect Gmail in "NorthGate notices" and publish it.` });
    }
  }
  // Product offers, staff side. The offer file stays on the server; each user gets only the offers in their scope.
  if (p === '/api/offers' && method === 'GET') {
    if (user.role === 'admin') return deny(res, 'Admins do not see client data.');
    return send(res, 200, { offers: store.offerQueue(user) });
  }
  const mOff = p.match(/^\/api\/offers\/(C\d{6})(?:\/(decision))?$/);
  if (mOff) {
    if (user.role === 'admin') return deny(res, 'Admins do not see client data.');
    const [, id, action] = mOff;
    const offer = store.offerFor(user, id);
    if (!offer) return send(res, 404, { error: 'No offer plan for that client in your scope.' });
    if (!action && method === 'GET') return send(res, 200, offer);
    if (!action || method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    if (offer.kind !== 'offer') return send(res, 400, { error: 'There is no product offer to approve for this client.' });
    if (!store.canDecideOffer(user, id)) return deny(res, offer.approver === 'advisor' ? 'Only the licensed advisor can approve this offer: it needs a Series 7 or 66 licence.' : "Only the client's RM can approve this offer.");
    const body = await readJson(req);
    const decision = String(body.decision || '');
    if (!['approve', 'reject'].includes(decision)) return send(res, 400, { error: 'Approve or reject.' });
    const reason = String(body.reason ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, 400);
    if (decision === 'reject' && !reason) return send(res, 400, { error: 'Say why the offer is rejected.' });
    if (decision === 'approve' && offer.note?.second_check !== 'PASS') return send(res, 400, { error: 'The in-app note has not passed the second check, so it cannot be approved.' });
    store.offerDecide(user, id, decision, reason);
    return send(res, 200, { ok: true, message: decision === 'approve' ? 'Offer approved. Saved to the audit log.' : 'Offer rejected. Saved to the audit log.', offer: store.offerFor(user, id) });
  }
  // Client app simulation. The RM drives it for their own client; the auditor can look. The phone side receives
  // only the note text and two buttons, decided by the six checks in code.
  const mApp = p.match(/^\/api\/client-app\/(C\d{6})(?:\/(open|event|demo))?$/);
  if (mApp) {
    if (!['manager', 'auditor'].includes(user.role)) return deny(res, 'Only the RM or the auditor can open the client view.');
    const [, id, action] = mApp;
    const view = store.clientAppFor(user, id);
    if (!view) return send(res, 404, { error: 'No client with that ID in your book.' });
    if (!store.hasProductOffer(id)) return send(res, 409, { error: 'Client view is only for clients with a product offer: a chosen product with a positive expected value. This client has none, or needs human review first.' });
    if (!action && method === 'GET') return send(res, 200, view);
    if (!action || method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    if (user.role !== 'manager') return deny(res, 'The auditor can look at the client view but not drive it.');
    const body = await readJson(req);
    if (action === 'open') {
      if (view.submitted || view.continued) return send(res, 200, { show: false, note: null, checks: view.checks, view });
      store.clientAppEvent(user, id, 'open_transfer');
      const { show, checks } = store.noteChecks(id);
      const lang = body.lang === 'client' ? 'client' : 'en';
      const note = show ? store.clientNote(id, lang) : null;
      if (show) store.clientAppEvent(user, id, 'shown', note.language);
      return send(res, 200, { show, note, checks, view: store.clientAppFor(user, id) });
    }
    if (action === 'event') {
      const ev = String(body.event || '');
      if (!['learn_more', 'meet_advisor', 'dismiss', 'continue', 'submit'].includes(ev)) return send(res, 400, { error: 'Unknown event.' });
      store.clientAppEvent(user, id, ev);
      return send(res, 200, { ok: true, view: store.clientAppFor(user, id) });
    }
    if (typeof body.holdout !== 'boolean' && body.reset !== true) return send(res, 400, { error: 'Send holdout true or false, or reset.' });
    store.clientAppDemo(user, id, { holdout: body.holdout, reset: body.reset === true });
    return send(res, 200, { ok: true, view: store.clientAppFor(user, id) });
  }
  // The licensed advisor's case page: only clients referred to this advisor, no drafts, no offers.
  const mRef = p.match(/^\/api\/referrals\/(C\d{6})(?:\/(outcome|note))?$/);
  if (mRef) {
    if (user.role !== 'advisor') return deny(res, 'Only the licensed advisor a client was referred to can open the case.');
    const [, id, action] = mRef;
    const ref = store.referralFor(user, id);
    if (!ref) return send(res, 404, { error: 'No referral with that ID for you.' });
    if (!action && method === 'GET') {
      store.log(user, 'Opened referral', { client_id: id, rm_id: ref.rm_id });
      return send(res, 200, ref);
    }
    if (!action || method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const body = await readJson(req);
    const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
    if (action === 'outcome') {
      const key = String(body.outcome || '');
      if (!store.REFERRAL_OUTCOMES[key]) return send(res, 400, { error: 'Pick an outcome: called client, resolved or sent to compliance.' });
      const note = clean(body.note, 600);
      if (key === 'compliance' && !note) return send(res, 400, { error: 'Say why this goes to compliance.' });
      if (key === 'resolved' && !note) return send(res, 400, { error: 'Say how it was resolved.' });
      store.referralOutcome(user, id, key, note);
      return send(res, 200, { ok: true, message: `${store.REFERRAL_OUTCOMES[key].label}. Saved to the audit log.`, referral: store.referralFor(user, id) });
    }
    const text = clean(body.text, 600);
    if (!text) return send(res, 400, { error: 'Write the note first.' });
    store.referralNote(user, id, text);
    return send(res, 200, { ok: true, message: 'Note saved.', referral: store.referralFor(user, id) });
  }
  const mWork = p.match(/^\/api\/clients\/(C\d{6})\/(note|followup|followup-done|call|contact-ok)$/);
  if (mWork && method === 'POST') {
    if (user.role !== 'manager') return deny(res, 'Only the assigned manager can update this client.');
    const [, id, action] = mWork;
    const c = store.clientFor(user, id);
    if (!c) return send(res, 404, { error: 'No client with that ID in your book.' });
    const body = await readJson(req);
    const w = store.workState(id);
    const now = new Date().toISOString();
    const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, max);
    const dateOk = (d) => {
      if (!/^20\d\d-\d\d-\d\d$/.test(d) || Number.isNaN(Date.parse(d))) return 'Pick a date like 2026-12-20.';
      const days = (Date.parse(d) - Date.parse(store.today())) / 86400000;
      if (days < 0) return 'The follow-up date is in the past.';
      if (days > 366) return 'Pick a date within a year.';
      return null;
    };
    const ok = (message) => { store.saveState(); return send(res, 200, { ok: true, message, work: store.workView(id) }); };
    const setFollowup = (date, note) => { w.followup = { date, note: clean(note, 160), by: user.name, ts: now }; };

    if (action === 'note') {
      const text = clean(body.text, 600);
      if (!text) return send(res, 400, { error: 'Write the note first.' });
      w.notes.push({ ts: now, by: user.name, text });
      store.log(user, 'Note added', { client_id: id, detail: `${text.length} characters (note text stays on the client)` });
      return ok('Note saved.');
    }
    if (action === 'followup') {
      if (!body.date) { w.followup = null; store.log(user, 'Follow-up cleared', { client_id: id }); return ok('Follow-up cleared.'); }
      if (w.do_not_contact) return send(res, 409, { error: 'This client asked not to be contacted.' });
      const bad = dateOk(String(body.date)); if (bad) return send(res, 400, { error: bad });
      setFollowup(String(body.date), body.note);
      store.log(user, 'Follow-up set', { client_id: id, detail: String(body.date) });
      return ok(`Follow-up set for ${body.date}.`);
    }
    if (action === 'followup-done') {
      if (!w.followup) return send(res, 409, { error: 'There is no open follow-up.' });
      store.log(user, 'Follow-up done', { client_id: id, detail: w.followup.date });
      w.followup = null;
      return ok('Follow-up marked done.');
    }
    if (action === 'contact-ok') {
      const why = clean(body.note, 160);
      if (!why) return send(res, 400, { error: 'Say why contact is allowed again (for example, the client called in).' });
      w.do_not_contact = false;
      store.log(user, 'Contact allowed again', { client_id: id, detail: why });
      return ok('Contact allowed again.');
    }
    // action === 'call'
    if (/Licensed advisor|Human first/.test(c.queue)) return send(res, 409, { error: 'A licensed advisor or a person handles this client. Log the call there.' });
    if (w.do_not_contact) return send(res, 409, { error: 'This client asked not to be contacted.' });
    const outcome = String(body.outcome || '');
    if (!store.OUTCOMES[outcome]) return send(res, 400, { error: 'Pick how the call went.' });
    const note = clean(body.note, 400);
    if (body.followup_date && outcome !== 'do_not_contact') { const bad = dateOk(String(body.followup_date)); if (bad) return send(res, 400, { error: bad }); }
    w.calls.push({ ts: now, by: user.name, outcome, label: store.OUTCOMES[outcome], note });
    if (outcome === 'do_not_contact') { w.do_not_contact = true; w.followup = null; }
    else if (body.followup_date) setFollowup(String(body.followup_date), body.followup_note || '');
    else if (w.followup && ['staying', 'moving'].includes(outcome)) w.followup = null;
    // A phone client on this month's list now counts as called.
    if (c.detail && !c.detail.locked && c.channel === 'phone') store.draftState(id).status = 'call_logged';
    store.log(user, 'Call logged', { client_id: id, detail: store.OUTCOMES[outcome] + (w.followup ? ` · follow-up ${w.followup.date}` : '') });
    return ok(`Call logged: ${store.OUTCOMES[outcome]}.`);
  }

  // ---- decisions (managers only, own book only) ----
  const mAct = p.match(/^\/api\/drafts\/(C\d{6})\/(approve|undo|edit|reject|escalate|confirm-wording|log-call)$/);
  if (mAct && method === 'POST') {
    if (user.role !== 'manager') return deny(res, 'Only the assigned manager can act on a draft.');
    const [, id, action] = mAct;
    const c = store.clientFor(user, id);
    if (!c || !c.detail) return send(res, 404, { error: 'No draft for that client in your book.' });
    const raw = store.rawClient(id);
    const st = store.draftState(id);
    const body = await readJson(req);
    const done = (msg, extra = {}) => { st.history.push({ ts: new Date().toISOString(), by: user.name, action }); store.saveState(); return send(res, 200, { ok: true, message: msg, client: store.clientFor(user, id), ...extra }); };

    if (c.detail.locked && action !== 'escalate') return send(res, 409, { error: 'This case is locked for a licensed advisor or a person. There is no draft.' });

    if (action === 'log-call') {
      if (raw.channel !== 'phone') return send(res, 409, { error: 'This client prefers email.' });
      st.status = 'call_logged';
      store.log(user, 'Call logged', { client_id: id, detail: String(body.note || '').slice(0, 120) });
      return done('Call logged.');
    }
    if (raw.channel === 'phone' && ['approve', 'edit'].includes(action)) return send(res, 409, { error: 'Phone clients get a call script, never an email.' });

    if (action === 'confirm-wording') {
      if (!String(body.note || '').trim()) return send(res, 400, { error: 'Say who confirmed the wording.' });
      st.reviewed_conflict = true;
      store.log(user, 'Offer wording conflict reviewed', { client_id: id, detail: String(body.note).slice(0, 160) });
      return done('Wording conflict marked as reviewed.');
    }
    if (action === 'edit') {
      const problems = recheck(body.body, raw.draft, raw);
      if (problems.length) { store.log(user, 'Edit refused by re-check', { client_id: id, detail: problems.join(' ') }); return send(res, 422, { error: 'The edited draft failed the re-check.', problems }); }
      st.edited_body = String(body.body);
      store.log(user, 'Draft edited and re-checked', { client_id: id, detail: 'PASS' });
      return done('Edit saved. Re-check passed.');
    }
    if (action === 'reject') {
      const reason = String(body.reason || '').trim();
      if (!reason) return send(res, 400, { error: 'Give a reason for rejecting.' });
      st.status = 'rejected';
      store.log(user, 'Draft rejected', { client_id: id, detail: reason });
      n8n.decide({ client_id: id, decision: 'reject', reviewer: user.name, note: reason }).catch((e) => store.log(user, 'n8n error', { client_id: id, detail: e.code }));
      return done('Draft rejected. Nothing was sent.');
    }
    if (action === 'escalate') {
      st.status = 'escalated';
      store.log(user, 'Escalated to licensed advisor', { client_id: id, detail: String(body.reason || '').slice(0, 160) });
      n8n.decide({ client_id: id, decision: 'escalate', reviewer: user.name, note: String(body.reason || '').slice(0, 160) }).catch((e) => store.log(user, 'n8n error', { client_id: id, detail: e.code }));
      return done('Escalated. Outreach is locked for this client.');
    }
    if (action === 'approve') {
      if (body.read_confirmed !== true) return send(res, 400, { error: 'Tick "I have read this reply" first.' });
      if (st.status !== 'pending_approval') return send(res, 409, { error: `This draft is ${st.status.replace(/_/g, ' ')}.` });
      if (raw.needs_confirmation && !st.reviewed_conflict) return send(res, 409, { error: 'Held for review: the offer wording conflicts with a rule. Mark it reviewed first.' });
      // The team's second check gives PASS, PASS_WITH_EDIT (passed, with an instruction for the RM) or BLOCKED. Only a pass may be sent.
      if (!['PASS', 'PASS_WITH_EDIT'].includes(raw.second_check)) return send(res, 409, { error: 'The second check did not pass. This draft is blocked.' });
      const problems = recheck(st.edited_body ?? raw.draft, raw.draft, raw);
      if (problems.length) return send(res, 422, { error: 'The draft failed the re-check.', problems });
      st.status = 'approved_pending_send';
      st.undo_until = Date.now() + config.undoSeconds * 1000;
      store.log(user, 'Approved, undo window open', { client_id: id, detail: `${config.undoSeconds}s` });
      pending.set(id, setTimeout(() => finishSend(user, id), config.undoSeconds * 1000));
      return done(`Approved. Sending to the test inbox in ${config.undoSeconds} seconds.`, { undo_until: st.undo_until });
    }
    if (action === 'undo') {
      if (st.status !== 'approved_pending_send' || !pending.has(id)) return send(res, 409, { error: 'Too late to undo.' });
      clearTimeout(pending.get(id));
      pending.delete(id);
      st.status = 'pending_approval';
      st.undo_until = null;
      store.log(user, 'Approval undone before send', { client_id: id });
      return done('Undone. Nothing was sent.');
    }
  }

  // ---- n8n ----
  if (p === '/api/n8n/sync' && method === 'POST') {
    if (user.role !== 'manager') return deny(res);
    try {
      const rows = await n8n.worklistFor([user.name]);
      if (!rows) return send(res, 200, { mode: 'demo', rows: [] });
      store.log(user, 'Synced with n8n Worklist', { detail: `${rows.length} rows` });
      return send(res, 200, { mode: 'live', rows });
    } catch (e) {
      return send(res, 502, { error: 'Could not reach n8n.', code: e.code });
    }
  }
  if (p === '/api/admin/integrations' && method === 'GET') {
    if (user.role !== 'admin') return deny(res);
    const demoManager = USERS.find((u) => u.role === 'manager');
    const typical = assistant.typicalTokens(demoManager);
    const estimates = Object.entries(providers.PRICES).map(([model, pr]) => ({ model, ...pr, per_message_usd: providers.costUsd(model, typical), per_1000_messages_usd: providers.costUsd(model, typical) * 1000 }));
    return send(res, 200, {
      n8n: n8n.status(),
      assistant: { ...assistant.engineInfo(), budget: assistant.budget(), spent_today_usd: assistant.spentToday(), usage: assistant.summary(), typical_tokens: typical, prices_as_of: providers.PRICES_AS_OF, estimates },
      session: { idle_minutes: config.sessionIdleMinutes, max_hours: config.sessionMaxHours }, users: USERS.map(publicUser),
    });
  }
  // ---- AI connections: the firm's own provider keys. Admin only, on the server. Keys go in, never out. ----
  if (p.startsWith('/api/admin/ai-connections')) {
    if (user.role !== 'admin') return deny(res, 'Only an admin can see or change AI connections.');
    const aiView = () => ({
      saving_ready: connections.ready(),
      default_engine: providers.defaultEngine(),
      providers: providers.ORDER.map((id) => ({
        id, label: providers.PROVIDERS[id].label, vendor: providers.PROVIDERS[id].vendor,
        models: providers.modelsFor(id), default_model: providers.defaultModelOf(id), default_key_set: providers.defaultKeySet(id),
        in_use: providers.sourceOf(id), connection: connections.view(id),
      })),
    });
    const mDel = p.match(/^\/api\/admin\/ai-connections\/(claude|openai|gemini)$/);
    if (p === '/api/admin/ai-connections' && method === 'GET') return send(res, 200, aiView());
    if (mDel && method === 'DELETE') {
      const label = providers.PROVIDERS[mDel[1]].label;
      if (!connections.remove(mDel[1])) return send(res, 404, { error: `There is no saved ${label} key.` });
      store.log(user, 'AI connection removed', { detail: `${label}: the firm's key was removed. ${providers.defaultKeySet(mDel[1]) ? 'The default key answers again.' : 'No default key is set.'}` });
      return send(res, 200, { ok: true, message: `${label} key removed.`, ...aiView() });
    }
    if (method !== 'POST' || !['/api/admin/ai-connections', '/api/admin/ai-connections/test'].includes(p)) return send(res, 405, { error: 'Method not allowed' });
    const body = await readJson(req);
    const id = String(body.provider || '');
    if (!providers.PROVIDERS[id]) return send(res, 400, { error: 'Pick a provider: Claude, ChatGPT or Gemini.' });
    const label = providers.PROVIDERS[id].label;
    const typed = body.key == null || body.key === '' ? null : connections.cleanKey(body.key);
    if (body.key && !typed) return send(res, 400, { error: 'That does not look like an API key. Paste the whole key, with no spaces.' });
    const model = String(body.model || connections.view(id)?.model || providers.defaultModelOf(id));
    if (!providers.modelsFor(id).includes(model)) return send(res, 400, { error: `Pick one of the listed ${label} models.` });
    if (p === '/api/admin/ai-connections/test') {
      // A real call to the provider, so it is rate limited. It costs a fraction of a cent on the key being tested.
      if (rateLimited('aitest:' + user.username)) return send(res, 429, { error: 'Too many tests in a short time. Try again in a few minutes.' });
      const r = await providers.test(id, { key: typed, model });
      store.log(user, 'Tested AI connection', { detail: `${label} · ${r.model} · ${typed ? 'typed key' : 'saved key'} · ${r.ok ? `ok ${r.latency_ms} ms` : `failed (${r.code})`}` });
      return send(res, 200, { ...r, message: r.ok ? `${label} answered in ${r.latency_ms} ms with ${r.model}.` : r.message, ...aiView() });
    }
    const r = connections.save(id, { key: typed, model, by: user.name });
    // The log says who, when, which provider and which model. Never the key, not even its last characters.
    store.log(user, r.created ? 'AI connection added' : 'AI connection changed', { detail: `${label} · ${model}${r.created ? '' : r.key_changed ? ' · key replaced' : ' · model changed, same key'}` });
    return send(res, 200, { ok: true, message: `${label} key saved. Only its last 4 characters are shown from now on.`, ...aiView() });
  }
  if (p === '/api/admin/assistant/compare' && method === 'POST') {
    if (user.role !== 'admin') return deny(res);
    if (rateLimited('compare:' + user.username)) return send(res, 429, { error: 'Too many comparison runs. Try again later.' });
    const demoManager = USERS.find((u) => u.role === 'manager');
    const r = await assistant.compare(demoManager);
    store.log(user, 'Ran the assistant comparison', { detail: r.engines.map((e) => `${e.engine}: ${e.cases.filter((c) => c.pass).length}/${e.cases.length}`).join(', ') });
    return send(res, 200, r);
  }
  if (p === '/api/admin/integrations/n8n/test' && method === 'POST') {
    if (user.role !== 'admin') return deny(res);
    try {
      const r = await n8n.testConnection();
      store.log(user, 'Tested n8n connection', { detail: r.ok ? `ok ${r.latency_ms}ms` : 'not configured' });
      return send(res, 200, r);
    } catch (e) {
      store.log(user, 'n8n connection failed', { detail: e.code });
      return send(res, 502, { ok: false, message: 'n8n did not answer.', code: e.code });
    }
  }

  return send(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url, getSession(req));
    // The workspace pages are shells; their data comes only from the API above.
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    if (!res.headersSent) send(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong.' });
    if (!e.status) console.error(e);
  }
});

server.listen(config.port, config.host, () => {
  console.log(`NorthGate running at http://${config.host}:${config.port}`);
  console.log(`n8n: ${n8n.status().mode} mode${n8n.status().mode === 'demo' ? ' (set N8N_* in .env to connect)' : ''}`);
  if (!config.demoPasscode) console.log('Sign-in disabled: set DEMO_PASSCODE in .env');
  if (config.graderPasscode) console.log(graderOn() ? 'Grader sign-in: on (one-time code skipped, signs in as the person picked, every use is logged)' : 'Grader sign-in: off (GRADER_PASSCODE must differ from DEMO_PASSCODE)');
});
