// Private data access. data.json never leaves the server whole: every read goes through a scope check.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { ROOT } from './config.mjs';
import { composeNote } from './note_wording.mjs';

const DATA = JSON.parse(readFileSync(path.join(ROOT, 'server/data/data.json'), 'utf8'));
const VAR = process.env.NORTHGATE_VAR ? path.resolve(process.env.NORTHGATE_VAR) : path.join(ROOT, 'server/var');
export const VAR_DIR = VAR;
mkdirSync(VAR, { recursive: true });
const STATE_FILE = path.join(VAR, 'state.json');
const AUDIT_FILE = path.join(VAR, 'audit.jsonl');

export const NO_DATA = 'I do not have that data.';
export const DISCLAIMER = 'This message is for education only and is not financial, tax or legal advice.';
export const SESSION_DISCLOSURE = 'I am an AI assistant built for an academic project using synthetic data. This is not financial advice.';
export const AS_OF = DATA.as_of;

const clientById = new Map(DATA.clients.map((c) => [c.client_id, c]));
const rmById = new Map(DATA.rms.map((r) => [r.rm_id, r]));

// ---------- human review first ----------
// offer_plan.csv (Dec 15, v4) marks these clients NONE_HUMAN_REVIEW: a new product message hit the safety screen.
// A person reviews first, so there is no email draft, no call script and no product offer.
export const HUMAN_REVIEW = {
  C121987: {
    reason: 'product_message_rollover',
    why: 'A new product message mentions her 401(k). A person reviews it before any outreach or offer.',
    message_id: 'PM001062', ts: '2026-11-24 10:09:00',
    quote: "With the stock and the 401(k) together it's a lot of money now. Do you have a dedicated advisor?",
  },
};
for (const [id, h] of Object.entries(HUMAN_REVIEW)) {
  const c = clientById.get(id);
  if (!c) continue;
  Object.assign(c, { queue: 'Human first', human_review: h.why, draft: null, subject: null, benefits_chosen: null, second_check: null, needs_confirmation: null });
}

// ---------- the top list outside the demo books ----------
// Only 12 of the 44 top-list clients sit in the four demo books. An auditor checks the whole top list, so the
// other top-list clients are grouped by their own RM here, read-only and visible to the auditor only.
const inDemoBook = new Set(DATA.rms.flatMap((r) => r.book.map((b) => b[0])));
const topListRms = new Map();
for (const c of DATA.clients) {
  if (inDemoBook.has(c.client_id) || rmById.has(c.assigned_rm_id)) continue;
  const r = topListRms.get(c.assigned_rm_id) || { rm_id: c.assigned_rm_id, rm_name: c.rm_name, book: [], cases: [], top_list_only: true };
  r.book.push([c.client_id, `${c.first_name} ${c.last_name}`, c.queue, 'scored', c.score, Math.round(c.transferable_value_usd || 0), c.next_key_date, true]);
  const h = HUMAN_REVIEW[c.client_id];
  if (h) r.cases.push({ client_id: c.client_id, reason: h.reason, message_id: h.message_id, ts: h.ts, quote: h.quote, source: 'Product message', queue: 'Human first', queue_reason: 'human review first: product message', next_key_date: c.next_key_date, next_key_date_type: c.next_key_date_type, days_to_next_key_date: c.days_to_next_key_date, route: 'Human first' });
  topListRms.set(r.rm_id, r);
}
for (const r of topListRms.values()) rmById.set(r.rm_id, r);
const ALL_RMS = [...DATA.rms, ...topListRms.values()];

// ---------- quotes without email signatures ----------
// Display only: the stored message is never changed. Removes "Sent from my iPhone", "Get Outlook for iOS" and
// signatures cut off mid-word at the end of a quote.
// Only a capitalised signature on its own line (or after a double space), at the very end and a few words long,
// so "I sent from the portal" in a sentence is kept.
const SIGNATURE = /(?:^|\n|[ \t]{2,})(?:Sent (?:from|with|via|using) (?:my )?[A-Za-z0-9]{0,12}(?: [A-Za-z0-9]{0,10})?|Sent fro?m?(?: m?y?)?|Get Outlook(?: for [A-Za-z]{0,8})?|Get Out?l?o?o?)\s*$/;
export function stripSignature(text) {
  if (!text) return text;
  const t = String(text).replace(SIGNATURE, '').trimEnd();
  return t || String(text);
}

// ---------- compliance ----------
// A blackout insider case means the client may trade on non-public news: possible insider trading. These go to
// compliance as well as the licensed advisor.
export const COMPLIANCE_REASONS = ['blackout_insider'];

// ---------- draft / outreach state (persisted locally) ----------
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : { drafts: {} };
export function draftState(id) {
  return (state.drafts[id] ||= { status: 'pending_approval', edited_body: null, reviewed_conflict: false, history: [] });
}
// ---------- work log: the RM's own notes, call outcomes and follow-ups ----------
// Written by the RM, kept in their own book, never sent to an AI model.
export const OUTCOMES = {
  staying: 'Reached: staying with us',
  deciding: 'Reached: still deciding',
  moving: 'Reached: moving the shares',
  voicemail: 'Left a voicemail',
  no_answer: 'No answer',
  do_not_contact: 'Asked not to be contacted',
};
export function workState(id) {
  state.work ||= {};
  return (state.work[id] ||= { notes: [], calls: [], followup: null, do_not_contact: false });
}
export function workView(id) {
  const w = state.work?.[id];
  return w ? { notes: w.notes.slice(-30).reverse(), calls: w.calls.slice(-30).reverse(), followup: w.followup, do_not_contact: w.do_not_contact }
    : { notes: [], calls: [], followup: null, do_not_contact: false };
}
// Private calendar subscription links: one secret token per manager, stored server-side only.
export function calLink(username, { create = false, rotate = false } = {}) {
  state.cal ||= {};
  if (rotate || (create && !state.cal[username])) state.cal[username] = { token: randomBytes(24).toString('hex'), created: new Date().toISOString(), last_fetch: null };
  return state.cal[username] || null;
}
export function calUnlink(username) { if (state.cal) delete state.cal[username]; }
export function calByToken(token) {
  for (const [username, c] of Object.entries(state.cal || {})) if (c.token.length === token.length && timingSafeEqual(Buffer.from(c.token), Buffer.from(token))) return { username, link: c };
  return null;
}
export function kv(key, value) { state.kv ||= {}; if (value !== undefined) state.kv[key] = value; return state.kv[key]; }

export function today() { return new Date().toISOString().slice(0, 10); }
export function followupsFor(user) {
  const t = today();
  return bookFor(user).flatMap((r) => {
    const f = state.work?.[r.client_id]?.followup;
    if (!f) return [];
    const due_in = Math.round((Date.parse(f.date) - Date.parse(t)) / 86400000);
    return [{ client_id: r.client_id, name: r.name, rm_id: r.rm_id, date: f.date, note: f.note, set_by: f.by, due_in, channel: r.channel, score: r.score }];
  }).sort((a, b) => a.date.localeCompare(b.date) || b.score - a.score);
}
export function lastCallIn(id, month) {
  const calls = state.work?.[id]?.calls || [];
  return [...calls].reverse().find((c) => c.ts.startsWith(month)) || null;
}
export function saveState() {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 1));
}

// ---------- audit trail ----------
const audit = existsSync(AUDIT_FILE)
  ? readFileSync(AUDIT_FILE, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
  : [];
export function log(actor, action, { client_id = null, detail = '', rm_id = null } = {}) {
  // Short, structured entries only: no message text, no keys, no workflow definitions.
  const entry = { ts: new Date().toISOString(), actor: actor?.username || 'system', role: actor?.role || 'system', rm_id: rm_id || actor?.rm_id || null, action, client_id, detail: String(detail).slice(0, 240), ...(actor?.grader ? { grader: true } : {}) };
  audit.push(entry);
  appendFileSync(AUDIT_FILE, JSON.stringify(entry) + '\n');
  return entry;
}
export function auditFor(user, { client_id = null } = {}) {
  if (client_id) {
    // One client's whole trail, for the client page. Scope was checked by the caller (canSeeClient).
    const mine = user.role === 'manager' ? (e) => e.rm_id === user.rm_id : () => true;
    return audit.filter((e) => e.client_id === client_id && mine(e)).slice(-100).reverse();
  }
  if (user.role === 'auditor') return audit.slice(-500).reverse();
  if (user.role === 'manager') return audit.filter((e) => e.rm_id === user.rm_id).slice(-200).reverse();
  if (user.role === 'admin') return audit.filter((e) => !e.client_id).slice(-200).reverse();
  if (user.role === 'advisor') return audit.filter((e) => e.actor === user.username).slice(-200).reverse();
  return [];
}

// Blackout insider cases also go to compliance. Recorded once in the audit log, by the system.
if (!kv('compliance_routed_v1')) {
  for (const r of DATA.rms) for (const k of r.cases) {
    if (COMPLIANCE_REASONS.includes(k.reason)) log(null, 'Sent to compliance', { client_id: k.client_id, rm_id: r.rm_id, detail: 'blackout_insider: the client may trade on non-public news (possible insider trading)' });
  }
  kv('compliance_routed_v1', AS_OF);
  saveState();
}

// ---------- scope ----------
export function rmIdsFor(user) {
  if (user.role === 'manager') return [user.rm_id];
  // The auditor checks everything on the top list: the four demo books plus the top-list clients of other RMs.
  if (user.role === 'auditor') return ALL_RMS.map((r) => r.rm_id);
  return [];
}
export function canSeeClient(user, clientId) {
  return rmIdsFor(user).some((rm) => rmById.get(rm)?.book.some((b) => b[0] === clientId));
}

// Employment status is shown only where a synthetic field verifies it. Transfer intent never implies departure.
function employmentOf(queue, queueReason) {
  if (queue === 'Out of scope' && /employment_status = active/.test(queueReason || '')) return 'active';
  return null;
}
function transferStatusOf(c) {
  if (!c) return null;
  const f = new Set((c.reasons || []).map((r) => r.field));
  if (f.has('B_transfer_case')) return 'transfer_case_open';
  if (f.has('A_planning_transfer')) return 'said_will_transfer';
  if (f.has('B_transfer_page')) return 'viewed_transfer_pages';
  return 'no_transfer_signal';
}
export function outreachStatusOf(id) {
  const c = clientById.get(id);
  if (!c) return null;
  if (HUMAN_REVIEW[id]) return 'human_review';
  const s = state.drafts[id]?.status || 'pending_approval';
  if (c.channel === 'phone') return s === 'call_logged' ? 'call_logged' : s === 'pending_approval' ? 'call_task' : s;
  return s;
}

// ---------- generated demo profile ----------
// The synthetic data set has no plan-join or employment-end dates. These are generated from the client ID so they are
// stable between runs, and every screen labels them as generated. They are never used for ranking.
function seeded(id, salt) {
  let h = 2166136261;
  for (const ch of id + salt) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}
const iso = (t) => new Date(t).toISOString().slice(0, 10);
export function demoProfile(id, employment) {
  const joined = Date.UTC(2011, 0, 1) + Math.floor(seeded(id, 'join') * 12 * 365) * 86400000;
  // Clients verified as still employed get no end date.
  const end = employment === 'active' ? null : Date.UTC(2025, 0, 6) + Math.floor(seeded(id, 'end') * 690) * 86400000;
  const awards = ['RSU', 'ESPP', 'RSU + ESPP', 'SAR', 'RSU + SAR', 'Phantom stock'][Math.floor(seeded(id, 'award') * 6)];
  return { joined: iso(joined), contract_end: end ? iso(Math.max(end, joined + 400 * 86400000)) : null, awards, generated: true };
}

function bookRow(b, rm) {
  const [client_id, name, bookQueue, bookQueueReason, score, value, next_key_date, on_today_list] = b;
  const full = clientById.get(client_id);
  const human = HUMAN_REVIEW[client_id];
  const queue = human ? 'Human first' : bookQueue;
  const queue_reason = human ? 'human review first: product message' : bookQueueReason;
  return {
    client_id, name, queue, queue_reason, score, value, next_key_date, on_today_list,
    // Rank on the top list (1 = first). Null for clients who are not on it.
    rank: full?.rank != null ? Math.round(full.rank) : null,
    rm_id: rm.rm_id, rm_name: rm.rm_name, top_list_only: Boolean(rm.top_list_only),
    employment_status: employmentOf(queue, queue_reason),
    transfer_status: transferStatusOf(full),
    outreach_status: on_today_list ? outreachStatusOf(client_id) : null,
    channel: full?.channel || null,
    language: full?.language || null,
    A: full?.A_points ?? null, B: full?.B_points ?? null, C: full?.C_points ?? null,
    days_to_next_key_date: full?.days_to_next_key_date ?? daysTo(next_key_date),
    next_key_date_type: full?.next_key_date_type ?? null,
    rule_conflict: Boolean(full?.needs_confirmation) && !state.drafts[client_id]?.reviewed_conflict,
    segment: full?.client_segment || null,
    profile: demoProfile(client_id, employmentOf(queue, queue_reason)),
  };
}
function daysTo(d) {
  if (!d) return null;
  return Math.round((Date.parse(d) - Date.parse(DATA.as_of)) / 86400000);
}

export function bookFor(user) {
  return rmIdsFor(user).flatMap((rm) => {
    const r = rmById.get(rm);
    return r ? r.book.map((b) => bookRow(b, r)) : [];
  });
}

export function clientFor(user, id) {
  if (!canSeeClient(user, id)) return null;
  const rm = rmIdsFor(user).map((x) => rmById.get(x)).find((r) => r.book.some((b) => b[0] === id));
  const row = bookRow(rm.book.find((b) => b[0] === id), rm);
  const c = clientById.get(id);
  if (!c) return { ...row, work: workView(id), detail: null, note: NO_DATA };
  const st = draftState(id);
  const locked = c.queue !== 'Email queue' || st.status === 'escalated';
  const transferring = (c.reasons || []).some((r) => r.field === 'A_planning_transfer');
  return {
    ...row,
    work: workView(id),
    detail: {
      rank: c.rank, score: c.score, A: c.A_points, B: c.B_points, C: c.C_points,
      reasons: c.reasons,
      evidence: (c.evidence || []).map((e) => (e.quote ? { ...e, quote: stripSignature(e.quote) } : e)),
      messages: [...(c.messages || []), ...(OFFERS.clients[id]?.product_messages || [])].sort((a, b) => String(a.ts).localeCompare(String(b.ts))).map((m) => (m.body ? { ...m, body: stripSignature(m.body) } : m)),
      human_review: c.human_review || null,
      client_view: hasProductOffer(id),
      segment: c.client_segment, best_contact_time: c.best_contact_time,
      preferred_channel: c.preferred_channel, preferred_language: c.preferred_language,
      has_products: c.has_products, conversation_ideas: c.conversation_ideas_for_rm,
      subject: c.subject, draft: st.edited_body ?? c.draft, original_draft: c.draft,
      second_check: c.second_check, second_check_notes: c.second_check_notes,
      needs_confirmation: c.needs_confirmation, reviewed_conflict: st.reviewed_conflict,
      approval_status: st.status, undo_until: st.undo_until || null,
      locked, product_offers_disabled: transferring,
      history: st.history.slice(-20),
    },
  };
}

export function casesFor(user) {
  let rms = [];
  if (user.role === 'manager' || user.role === 'auditor') rms = rmIdsFor(user);
  if (user.role === 'advisor') rms = user.referrals_from || [];
  return rms.flatMap((id) => {
    const r = rmById.get(id);
    const cases = (r?.cases || []).map((k) => caseView(k, r));
    // Advisors see only cases routed to a licensed advisor; managers and auditors see all of theirs.
    return user.role === 'advisor' ? cases.filter((k) => /Licensed advisor/i.test(k.queue || k.route || '')) : cases;
  });
}

// Waiting is counted from the referral, not from the client's message: cases are referred by the monthly run on
// the snapshot date (AS_OF). The message's own age and the days to any key date are shown separately.
const dayDiff = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
function caseView(k, r) {
  const compliance = COMPLIANCE_REASONS.includes(k.reason);
  return {
    ...k,
    quote: stripSignature(k.quote),
    rm_id: r.rm_id, rm_name: r.rm_name,
    referred_on: AS_OF,
    waiting_days: Math.max(0, dayDiff(AS_OF, today())),
    message_age_days: k.ts ? Math.max(0, dayDiff(k.ts.slice(0, 10), AS_OF)) : null,
    days_to_key_date: k.next_key_date ? dayDiff(today(), k.next_key_date) : null,
    compliance,
    route_label: compliance ? `${k.route || k.queue} + Compliance` : (k.route || k.queue),
    outcome: state.referrals?.[k.client_id]?.status || 'open',
  };
}

// ---------- referrals: the licensed advisor's case page ----------
// referrals.json is built by tools/build_referrals.py: holdings, grants, key dates and messages for referred clients
// only. It stays on the server and is handed out one client at a time, to the advisor the client was referred to.
const REF_FILE = path.join(ROOT, 'server/data/referrals.json');
const REFERRALS = existsSync(REF_FILE) ? JSON.parse(readFileSync(REF_FILE, 'utf8')).clients : {};
export const REFERRAL_OUTCOMES = {
  called: { label: 'Called client', status: 'contacted' },
  resolved: { label: 'Resolved', status: 'resolved' },
  compliance: { label: 'Sent to compliance', status: 'with_compliance' },
};
export const REFERRAL_STATUS = { open: 'Open', contacted: 'Client called', resolved: 'Resolved', with_compliance: 'With compliance' };
function referralState(id) {
  state.referrals ||= {};
  return (state.referrals[id] ||= { status: 'open', events: [], notes: [] });
}
export function referralFor(user, id) {
  if (user.role !== 'advisor') return null;
  const cases = casesFor(user).filter((k) => k.client_id === id);
  if (!cases.length) return null;
  const r = REFERRALS[id] || null;
  const rm = rmById.get(cases[0].rm_id);
  const t = today();
  const st = state.referrals?.[id] || { status: 'open', events: [], notes: [] };
  return {
    client_id: id,
    name: r?.name || rm?.book.find((b) => b[0] === id)?.[1] || null,
    rm_id: cases[0].rm_id, rm_name: cases[0].rm_name,
    cases,
    profile: r?.profile || null,
    key_dates: (r?.key_dates || []).map((d) => ({ ...d, days: dayDiff(t, d.date) })),
    grants: r?.grants || [],
    holdings: r?.holdings || [],
    messages: (r?.messages || []).map((m) => ({ ...m, body: stripSignature(m.body) })),
    outcome: { status: st.status, label: REFERRAL_STATUS[st.status], events: st.events.slice(-30).reverse(), notes: st.notes.slice(-30).reverse() },
    limits: 'No AI drafts and no product offers. You see only clients referred to you.',
  };
}
// Outcomes and notes are written by the advisor. The note text stays on the case; the audit log records the action.
export function referralOutcome(user, id, key, note) {
  const o = REFERRAL_OUTCOMES[key];
  const st = referralState(id);
  const ts = new Date().toISOString();
  st.status = o.status;
  st.events.push({ ts, by: user.name, outcome: key, label: o.label });
  if (note) st.notes.push({ ts, by: user.name, text: note, outcome: key });
  saveState();
  const rm_id = casesFor(user).find((k) => k.client_id === id)?.rm_id || null;
  log(user, `Referral: ${o.label.toLowerCase()}`, { client_id: id, rm_id, detail: note ? `${o.label}; note of ${note.length} characters stays on the case` : o.label });
}
export function referralNote(user, id, text) {
  const st = referralState(id);
  st.notes.push({ ts: new Date().toISOString(), by: user.name, text });
  saveState();
  const rm_id = casesFor(user).find((k) => k.client_id === id)?.rm_id || null;
  log(user, 'Referral: note added', { client_id: id, rm_id, detail: `${text.length} characters (note text stays on the case)` });
}

// ---------- product offers (staff side) ----------
// offers.json is built by tools/build_offers.py from the team's offer plan (v4, Dec 15) for the 44 top-list clients.
// Code decides: chosen_offer_id says what shows. OFF_... is an offer, INFO_ONLY means no product offer,
// NONE_HUMAN_REVIEW means a person looks first. Expected value is a staff-only estimate; a client view never gets it.
// Approvals: an offer that needs a Series 7/66 rep is approved by the licensed advisor covering that RM; any other
// offer by the client's own RM. A rejection needs a reason. Each decision goes to the audit log.
const OFFER_FILE = path.join(ROOT, 'server/data/offers.json');
const OFFERS = existsSync(OFFER_FILE) ? JSON.parse(readFileSync(OFFER_FILE, 'utf8')) : { clients: {} };
export const OFFER_STATUS = { pending: 'Waiting for approval', approved: 'Approved', rejected: 'Rejected' };
const REP_LABEL = { series_7_or_66: 'Series 7 or 66 licensed advisor', none: 'No licence needed' };
// A blank chosen_product_id means no product offer, for one of three reasons.
export const NO_OFFER = {
  not_worth_it: 'Not worth offering',
  not_relevant: 'Not relevant',
  escalated: 'Escalated to a licensed advisor',
};
// The plan's "why" column in plain words.
function offerWhy(o) {
  const n = /among (\d+)/.exec(o.why)?.[1];
  if (o.kind === 'offer') return `Worth offering: the highest expected value of ${n || 'the'} eligible offer${n === '1' ? '' : 's'}.`;
  if (o.kind === 'human_review') return /rollover/.test(o.why) ? 'Human review first: a new message mentions a rollover, so it was escalated to a licensed advisor before any offer.' : 'Human review first: a new message hit the safety screen.';
  if (/no offer with EV > 0/.test(o.why)) return 'No product offer: none of the offers this client qualifies for is worth its cost.';
  if (/no eligible offer/.test(o.why)) return "No product offer: the client doesn't qualify for any offer.";
  if (/no reason found/.test(o.why)) return 'No product offer: the data shows no reason to make one.';
  return `No product offer: ${o.why}.`;
}
// Product or advice? From the team's product catalogue (products.csv, account_type): a planning_service is advice
// from a licensed person; every other product offered here is an account the client can open. Shown to graders only.
const ADVICE_PRODUCTS = new Set(['NG_CONCENTRATED_STOCK_PLAN']);
export function offerKind(id) {
  const o = OFFERS.clients[id];
  if (!o || o.kind !== 'offer') return null;
  return ADVICE_PRODUCTS.has(o.product_id) ? 'advice' : 'product';
}
// The few facts the grader's guide needs about one demo client's offer. No scores, no expected value.
export function offerBrief(id) {
  const o = OFFERS.clients[id];
  const c = clientById.get(id);
  if (!o || o.kind !== 'offer' || !c) return null;
  return { client_id: id, name: `${c.first_name} ${c.last_name}`, kind: offerKind(id), product_name: o.product_name, approver: approverOf(o), rm_id: o.rm_id, rm_name: o.rm_name };
}
// Who decides on this offer: 'advisor' when a licensed rep is required, else 'rm'.
const approverOf = (o) => (o.kind !== 'offer' ? null : o.licensed_rep_required && o.licensed_rep_required !== 'none' ? 'advisor' : 'rm');
function offerState(id) { return state.offers?.[id] || { status: 'pending', events: [] }; }
// Can this user decide on this offer? The server checks this on every approval.
export function canDecideOffer(user, id) {
  const o = OFFERS.clients[id];
  if (!o || o.kind !== 'offer') return false;
  const who = approverOf(o);
  if (who === 'advisor') return user.role === 'advisor' && (user.referrals_from || []).includes(o.rm_id);
  return user.role === 'manager' && user.rm_id === o.rm_id;
}
// Can this user see the offer at all? The client's RM and the auditor; the advisor only offers waiting on them.
function canSeeOffer(user, id) {
  const o = OFFERS.clients[id];
  if (!o) return false;
  if (user.role === 'advisor') return canDecideOffer(user, id);
  if (user.role === 'auditor') return true;
  return user.role === 'manager' && user.rm_id === o.rm_id;
}
export function offerFor(user, id) {
  if (!canSeeOffer(user, id)) return null;
  const o = OFFERS.clients[id];
  const c = clientById.get(id);
  const st = offerState(id);
  const approver = approverOf(o);
  return {
    client_id: id, name: c ? `${c.first_name} ${c.last_name}` : null, rank: o.rank, rm_id: o.rm_id, rm_name: o.rm_name,
    kind: o.kind, chosen_offer_id: o.chosen_offer_id, offer_name: o.offer_name, product_name: o.product_name,
    ...(user.grader ? { grader_kind: offerKind(id) } : {}),
    no_offer_reason: o.no_offer_reason, no_offer_label: NO_OFFER[o.no_offer_reason] || null,
    why_it_keeps_assets: o.why_it_keeps_assets,
    why: offerWhy(o), why_raw: o.why,
    ev_usd: o.ev_usd, annual_revenue_usd: o.annual_revenue_usd, break_even_lift_pp: o.break_even_lift_pp,
    value_tier: o.value_tier, holdout: o.holdout, channels: o.channels,
    licensed_rep_required: o.licensed_rep_required, licence_label: REP_LABEL[o.licensed_rep_required] || o.licensed_rep_required,
    approver, approver_label: approver === 'advisor' ? 'The licensed advisor' : approver === 'rm' ? `${o.rm_name} (the RM)` : null,
    can_decide: canDecideOffer(user, id),
    reasons: o.reasons,
    evidence: o.evidence.map((e) => (e.source === 'message' ? { ...e, evidence: stripSignature(e.evidence) } : e)),
    considered: o.considered,
    note: o.note && o.kind === 'offer' ? offerNoteView(id, o) : null,
    approval: { status: o.kind === 'offer' ? st.status : null, label: o.kind === 'offer' ? OFFER_STATUS[st.status] : null, events: (st.events || []).slice(-20).reverse() },
    human_review: HUMAN_REVIEW[id]?.why || null,
    caveats: [
      'Expected value is an estimate for staff. Clients never see it.',
      'Lift labelled ASSUMPTION is a planning guess, not a measured result.',
      'Pilot lift is the leave rate without an offer minus the leave rate with one (Sep 2026 pilot); the team flagged its direction to confirm.',
    ],
  };
}
// What the approver reads before deciding: the words the client will see. Where NorthGate's own wording applies
// (note_wording.mjs) that is shown, with the plan's original text beside it, because the second check ran on the original.
function offerNoteView(id, o) {
  const n = o.note, ours = ourNote(id);
  const base = { language: n.language, text: n.text, buttons: n.buttons, text_en: n.language !== 'en' ? n.text_en : null, rm_call_also: n.rm_call_also, second_check: n.second_check, wording: 'plan', title: null, plan_text: null };
  if (!ours) return base;
  if (n.language === 'en') return { ...base, text: ours.text, buttons: ours.buttons, wording: 'northgate', title: ours.title, plan_text: n.text };
  return { ...base, text_en: ours.text, wording: 'northgate', title: ours.title, plan_text: n.text_en };
}
// The approval queue: what this user decides on (advisor, RM) or every offer (auditor, read-only).
export function offerQueue(user) {
  const ids = Object.keys(OFFERS.clients).filter((id) => OFFERS.clients[id].kind === 'offer' && (user.role === 'auditor' ? true : canDecideOffer(user, id)));
  // A manager also sees the offers in their book that wait on the advisor, so they know where each one stands.
  if (user.role === 'manager') for (const [id, o] of Object.entries(OFFERS.clients)) if (o.kind === 'offer' && o.rm_id === user.rm_id && !ids.includes(id)) ids.push(id);
  const order = { pending: 0, rejected: 1, approved: 2 };
  return ids.map((id) => {
    const o = OFFERS.clients[id];
    const c = clientById.get(id);
    const st = offerState(id);
    return {
      client_id: id, name: c ? `${c.first_name} ${c.last_name}` : null, rank: o.rank, rm_id: o.rm_id, rm_name: o.rm_name,
      offer_name: o.offer_name, product_name: o.product_name, ev_usd: o.ev_usd, language: o.note?.language || 'en',
      approver: approverOf(o), licence_label: REP_LABEL[o.licensed_rep_required] || o.licensed_rep_required,
      can_decide: canDecideOffer(user, id), status: st.status, label: OFFER_STATUS[st.status],
      decided_by: st.events?.at(-1)?.by || null, decided_at: st.events?.at(-1)?.ts || null,
      ...(user.grader ? { grader_kind: offerKind(id) } : {}),
    };
  }).sort((a, b) => order[a.status] - order[b.status] || a.rank - b.rank);
}
export function offerDecide(user, id, decision, reason) {
  state.offers ||= {};
  const st = (state.offers[id] ||= { status: 'pending', events: [] });
  st.status = decision === 'approve' ? 'approved' : 'rejected';
  st.events.push({ ts: new Date().toISOString(), by: user.name, role: user.role, decision: st.status, reason: reason || null });
  saveState();
  const o = OFFERS.clients[id];
  log(user, decision === 'approve' ? 'Offer approved' : 'Offer rejected', { client_id: id, rm_id: o.rm_id, detail: `${o.chosen_offer_id}${reason ? `; reason of ${reason.length} characters stays on the offer` : ''}` });
}
export function offerRaw(id) { return OFFERS.clients[id] || null; }

// ---------- client app simulation: the in-app note on the Transfer page ----------
// When the client opens the Transfer page, code decides whether the approved note appears as a banner above the
// form (offer_rules_and_value.md, step 7). All six conditions must hold. The Transfer button itself is never
// interrupted: it always submits at once. "Continue transfer" on the banner hides offers for good, and so does
// submitting. The client side gets the product name, the note text and two equal buttons only: never expected
// value, dollar figures or links.
const APP_BLANK = () => ({ continued: false, submitted: false, note_closed: false, holdout_demo: false, events: [] });
function appState(id) { return { ...APP_BLANK(), ...(state.clientApp?.[id] || {}) }; }
function appStateW(id) { state.clientApp ||= {}; return (state.clientApp[id] = { ...APP_BLANK(), ...(state.clientApp[id] || {}) }); }
const NOTE_BLOCK = /\$|\bUSD\b|https?:|www\.|\.com\b|click/i;
export function noteChecks(id) {
  const o = OFFERS.clients[id];
  const c = clientById.get(id);
  const app = appState(id);
  const approved = state.offers?.[id]?.status === 'approved';
  const escalated = Boolean(HUMAN_REVIEW[id]) || state.drafts?.[id]?.status === 'escalated' || /Licensed advisor|Human first/.test(c?.queue || '') || o?.no_offer_reason === 'escalated';
  const holdout = Boolean(o?.holdout) || app.holdout_demo;
  const checks = [
    { key: 'offer', label: 'The plan chose a product offer (OFF_… with a product)', ok: Boolean(o && o.kind === 'offer' && o.chosen_offer_id.startsWith('OFF_') && o.product_id) },
    { key: 'approved', label: 'The offer and its note are approved', ok: approved },
    { key: 'second_check', label: 'The note passed the second check', ok: o?.note?.second_check === 'PASS' },
    { key: 'not_escalated', label: 'The client is not escalated', ok: Boolean(o) && !escalated },
    { key: 'not_holdout', label: `The client is not in the holdout group${app.holdout_demo ? ' (demo switch on)' : ''}`, ok: Boolean(o) && !holdout },
    { key: 'not_continued', label: 'The client has not chosen Continue transfer or submitted a transfer', ok: !app.continued },
  ];
  // A last safety net on the text itself: no dollar figures, no links.
  const ours = ourNote(id);
  const clean = Boolean(o?.note?.text) && !NOTE_BLOCK.test(o.note.text) && !NOTE_BLOCK.test(o.note.text_en || '') && !(ours && NOTE_BLOCK.test(`${ours.title}\n${ours.text}`));
  // After Learn more the client has had the note; it does not come back on the next visit.
  return { checks, show: checks.every((x) => x.ok) && clean && !app.note_closed, text_clean: clean, note_closed: app.note_closed };
}
// The Client view demo is only for clients the plan chose a product for, with a positive expected value. A client with
// no offer (not worth it, not relevant) or one sent to human review first has nothing to show there.
export function hasProductOffer(id) {
  const o = OFFERS.clients[id];
  return Boolean(o && o.kind === 'offer' && o.product_id && o.ev_usd > 0);
}
export function clientAppFor(user, id) {
  if (!canSeeClient(user, id)) return null;
  const c = clientById.get(id);
  const o = OFFERS.clients[id];
  const app = appState(id);
  const { checks, show } = noteChecks(id);
  return {
    client_id: id, first_name: c?.first_name || null, language: o?.note?.language || c?.preferred_language || 'en',
    has_english: Boolean(o?.note?.text_en),
    continued: app.continued, submitted: app.submitted, note_closed: app.note_closed, holdout_demo: app.holdout_demo, holdout_plan: Boolean(o?.holdout),
    has_plan: Boolean(o), checks, would_show: show,
    events: app.events.slice(-20).reverse(),
    can_drive: user.role === 'manager',
  };
}
export const APP_EVENTS = {
  open_transfer: 'Client app: opened the Transfer page',
  shown: 'Client app: in-app note shown',
  learn_more: 'Client app: tapped Learn more',
  meet_advisor: 'Client app: tapped Meet my advisor',
  dismiss: 'Client app: closed the note',
  continue: 'Client app: tapped Continue transfer',
  submit: 'Client app: submitted the transfer',
};
export function clientAppEvent(user, id, event, language = null) {
  const app = appStateW(id);
  const self = user.role === 'client';
  app.events.push({ ts: new Date().toISOString(), event, label: APP_EVENTS[event], language, by: `${user.name} (${self ? 'client' : 'demo'})` });
  if (event === 'continue') app.continued = true;
  if (event === 'submit') { app.submitted = true; app.continued = true; }
  if (event === 'learn_more' || event === 'meet_advisor' || event === 'dismiss') app.note_closed = true;
  saveState();
  log(user, APP_EVENTS[event], { client_id: id, rm_id: OFFERS.clients[id]?.rm_id || null, detail: `${self ? 'Client portal (demo client sign-in)' : 'Client app simulation'}${language ? `; note in ${language === 'es' ? 'Spanish' : 'English'}` : ''}` });
}
// What the client's screen receives: the note and two equal buttons. Nothing else. The demo shows the approved
// English version by default; 'client' shows it in the client's own language, as the real app would.
// NorthGate's own wording (note_wording.mjs) for products that have one, filled from the client's own records.
// Share counts come from the client's account summary where the portal has it, otherwise from the counts in the
// plan's own note sentence. Null means: use the plan's note text as it is.
function holdingsOf(id) {
  const s = PORTAL[id]?.summary;
  if (s) return { rsu: s.rsu_shares || 0, espp: s.espp_shares || 0 };
  const t = OFFERS.clients[id]?.note?.text_en || '';
  const n = (re) => Number((re.exec(t)?.[1] || '0').replace(/,/g, ''));
  return { rsu: n(/([\d,]+) RSU shares/), espp: n(/([\d,]+) ESPP shares/) };
}
function ourNote(id) {
  const o = OFFERS.clients[id];
  const c = clientById.get(id);
  if (!o?.note || o.kind !== 'offer' || !c) return null;
  return composeNote(o.product_id, { first_name: c.first_name, ...holdingsOf(id) }, DISCLAIMER);
}
export function clientNote(id, lang = 'en') {
  const n = OFFERS.clients[id]?.note;
  if (!n) return null;
  // Our wording is English. A client who reads Spanish still gets the plan's Spanish note when it is asked for.
  const ours = lang === 'client' && n.language !== 'en' ? null : ourNote(id);
  if (ours) return { language: 'en', product: ours.title, text: ours.text, buttons: ours.buttons };
  const product = OFFERS.clients[id]?.product_name || null;
  if (lang === 'client' || n.language === 'en' || !n.text_en) return { language: n.language, product, text: n.text, buttons: n.buttons.slice(0, 2) };
  return { language: 'en', product, text: n.text_en, buttons: n.buttons_en.slice(0, 2) };
}
// The client's own sign-in (demo): the portal page knows only the client's first name, language and whether the
// transfer was already submitted. No checks, scores, offers or expected value.
export function portalFor(user) {
  const id = user.client_id;
  const c = clientById.get(id);
  if (!c) return null;
  const o = OFFERS.clients[id];
  return { first_name: c.first_name, language: o?.note?.language || c.preferred_language || 'en', continued: appState(id).submitted };
}
// The client's own account pages, from portal.json (tools/build_portal.py). One client, their own facts only:
// holdings, key dates, products held and not held, their messages and their RM's contact. Never scores, reasons,
// offers, expected value or staff notes.
const PORTAL_FILE = path.join(ROOT, 'server/data/portal.json');
const PORTAL = existsSync(PORTAL_FILE) ? JSON.parse(readFileSync(PORTAL_FILE, 'utf8')).clients : {};
export function portalSection(user, section) {
  const p = PORTAL[user.client_id];
  if (!p) return null;
  if (section === 'accounts') {
    const app = appState(user.client_id);
    const sub = app.events.filter((e) => e.event === 'submit').at(-1);
    const activity = [...(sub ? [{ date: sub.ts.slice(0, 10), ts: sub.ts, text: 'Transfer of shares to another firm requested' }] : []), ...p.activity];
    return { as_of: AS_OF, summary: p.summary, accounts: p.accounts || [], lots: p.lots, activity, products: p.products };
  }
  if (section === 'dates') return { as_of: AS_OF, key_dates: p.key_dates };
  if (section === 'messages') return { rm: p.rm, messages: p.messages.map((m) => ({ ...m, body: stripSignature(m.body) })) };
  return null;
}
export function clientAppDemo(user, id, { holdout, reset }) {
  const app = appStateW(id);
  if (reset) Object.assign(app, APP_BLANK());
  if (typeof holdout === 'boolean') app.holdout_demo = holdout;
  saveState();
  log(user, reset ? 'Client app: demo reset' : `Client app: holdout demo switch ${holdout ? 'on' : 'off'}`, { client_id: id, rm_id: OFFERS.clients[id]?.rm_id || null, detail: 'Client app simulation' });
}

export function rawClient(id) {
  return clientById.get(id) || null;
}
export function rmName(id) {
  return rmById.get(id)?.rm_name || null;
}

// Every client ID and name in the data, with its book. Used only by the assistant's output check,
// to remove anything from another manager's book that a model might print.
export function directory() {
  return ALL_RMS.flatMap((r) => r.book.map((b) => ({ id: b[0], name: b[1], rm_id: r.rm_id })));
}

// ---------- monthly report ----------
// One status per client for the month, from the snapshot plus this month's recorded actions.
// The data is a single snapshot, so there is no month-on-month trend; the report says so.
const CONTACTED = ['approved_pending_send', 'sent_test_inbox', 'sent_simulated', 'recorded_in_n8n', 'call_logged'];
export const MONTHLY_STATUS = {
  act: { label: 'Needs action', next: (r) => (r.channel === 'phone' ? 'Call with the script' : 'Read and approve the draft') },
  held: { label: 'Held: confirm wording', next: () => 'Confirm the offer wording, then approve' },
  contacted: { label: 'Contacted', next: () => 'Wait for a reply; check again next month' },
  rejected: { label: 'Draft rejected', next: () => 'Redraft, or leave until next month' },
  escalated: { label: 'Escalated', next: () => 'An advisor or person follows up' },
  case: { label: 'With an advisor or person', next: () => 'An advisor or person follows up' },
  watch: { label: 'Watch', next: () => 'Below the cut-off; review next month' },
  snoozed: { label: 'Snoozed', next: () => 'Snoozed by rule; no outreach' },
  out: { label: 'Not contactable here', next: () => 'No outreach' },
  quiet: { label: 'Quiet', next: () => 'No action' },
};
export function monthlyStatus(r, month = null) {
  const o = r.outreach_status;
  if (state.work?.[r.client_id]?.do_not_contact) return 'out';
  if (month && lastCallIn(r.client_id, month) && !/Licensed advisor|Human first/.test(r.queue)) return 'contacted';
  if (HUMAN_REVIEW[r.client_id]) return 'case';
  if (r.on_today_list) {
    if (CONTACTED.includes(o)) return 'contacted';
    if (o === 'rejected') return 'rejected';
    if (o === 'escalated') return 'escalated';
    if (r.rule_conflict) return 'held';
    return 'act';
  }
  if (/Licensed advisor|Human first/.test(r.queue)) return 'case';
  if (r.queue === 'Snooze') return 'snoozed';
  if (['Out of scope', 'Excluded', 'Error or trap in data', 'Other channel'].includes(r.queue)) return 'out';
  if (r.score >= 40 || ['said_will_transfer', 'transfer_case_open'].includes(r.transfer_status)) return 'watch';
  return 'quiet';
}
export function report(user, month) {
  const rms = new Set(rmIdsFor(user));
  const book = bookFor(user);
  const entries = audit.filter((e) => e.ts.startsWith(month) && (rms.has(e.rm_id) || (user.role === 'auditor' && e.client_id)));
  const lastFor = new Map();
  for (const e of entries) if (e.client_id) lastFor.set(e.client_id, e);
  const rows = book.map((r) => {
    const status = monthlyStatus(r, month);
    const last = lastFor.get(r.client_id);
    const f = state.work?.[r.client_id]?.followup;
    return {
      client_id: r.client_id, name: r.name, rm_id: r.rm_id, score: r.score, channel: r.channel, queue: r.queue,
      transfer_status: r.transfer_status, next_key_date: r.next_key_date, days_to_next_key_date: r.days_to_next_key_date,
      status, status_label: MONTHLY_STATUS[status].label,
      next_step: f ? `Follow up ${f.date}${f.note ? `: ${f.note}` : ''}` : MONTHLY_STATUS[status].next(r),
      followup: f ? f.date : null,
      last_action: last ? { ts: last.ts, action: last.action, actor: last.actor } : null,
    };
  });
  const order = Object.keys(MONTHLY_STATUS);
  const counts = Object.fromEntries(order.map((k) => [k, rows.filter((r) => r.status === k).length]));
  const actions = {};
  for (const e of entries) actions[e.action] = (actions[e.action] || 0) + 1;
  const signals = {};
  for (const r of book) { const k = r.transfer_status || 'not_scored'; signals[k] = (signals[k] || 0) + 1; }
  const [y, m] = month.split('-').map(Number);
  const inMonth = (d, add) => { const t = new Date(Date.UTC(y, m - 1 + add, 1)).toISOString().slice(0, 7); return d && d.startsWith(t); };
  return {
    month, as_of: AS_OF, book_size: book.length,
    statuses: order.map((k) => ({ key: k, label: MONTHLY_STATUS[k].label, count: counts[k] })),
    actions, signals,
    key_dates: { this_month: book.filter((r) => inMonth(r.next_key_date, 0)).length, next_month: book.filter((r) => inMonth(r.next_key_date, 1)).length },
    on_list: book.filter((r) => r.on_today_list).length,
    rows: rows.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || (b.score ?? -1) - (a.score ?? -1)),
    note: 'The data is one snapshot, so this report shows status, not change since last month.',
  };
}
