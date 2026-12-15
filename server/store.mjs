// Private data access. data.json never leaves the server whole: every read goes through a scope check.
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.mjs';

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

// ---------- draft / outreach state (persisted locally) ----------
const state = existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : { drafts: {} };
export function draftState(id) {
  return (state.drafts[id] ||= { status: 'pending_approval', edited_body: null, reviewed_conflict: false, history: [] });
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
  const entry = { ts: new Date().toISOString(), actor: actor?.username || 'system', role: actor?.role || 'system', rm_id: rm_id || actor?.rm_id || null, action, client_id, detail: String(detail).slice(0, 240) };
  audit.push(entry);
  appendFileSync(AUDIT_FILE, JSON.stringify(entry) + '\n');
  return entry;
}
export function auditFor(user) {
  if (user.role === 'auditor') return audit.slice(-500).reverse();
  if (user.role === 'manager') return audit.filter((e) => e.rm_id === user.rm_id).slice(-200).reverse();
  if (user.role === 'admin') return audit.filter((e) => !e.client_id).slice(-200).reverse();
  if (user.role === 'advisor') return audit.filter((e) => e.actor === user.username).slice(-200).reverse();
  return [];
}

// ---------- scope ----------
export function rmIdsFor(user) {
  if (user.role === 'manager') return [user.rm_id];
  if (user.role === 'auditor') return DATA.rms.map((r) => r.rm_id);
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
  const [client_id, name, queue, queue_reason, score, value, next_key_date, on_today_list] = b;
  const full = clientById.get(client_id);
  return {
    client_id, name, queue, queue_reason, score, value, next_key_date, on_today_list,
    rm_id: rm.rm_id, rm_name: rm.rm_name,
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
  if (!c) return { ...row, detail: null, note: NO_DATA };
  const st = draftState(id);
  const locked = c.queue !== 'Email queue' || st.status === 'escalated';
  const transferring = (c.reasons || []).some((r) => r.field === 'A_planning_transfer');
  return {
    ...row,
    detail: {
      rank: c.rank, score: c.score, A: c.A_points, B: c.B_points, C: c.C_points,
      reasons: c.reasons, evidence: c.evidence, messages: c.messages,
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
    const cases = (r?.cases || []).map((k) => ({ ...k, rm_id: r.rm_id, rm_name: r.rm_name }));
    // Advisors see only cases routed to a licensed advisor; managers and auditors see all of theirs.
    return user.role === 'advisor' ? cases.filter((k) => /Licensed advisor/i.test(k.queue || k.route || '')) : cases;
  });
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
  return DATA.rms.flatMap((r) => r.book.map((b) => ({ id: b[0], name: b[1], rm_id: r.rm_id })));
}
