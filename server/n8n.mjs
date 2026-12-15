// Server-side link to the team's n8n workflows.
// - Monthly preparation ("Opt5 Monthly Outreach Run") stays inside n8n and is never triggered from the website.
// - The website only reads the Worklist / Audit Log data tables and posts authenticated decisions
//   to the "Opt5 Dashboard Decision" webhook, which sends approved mail to the test inbox only.
// Keys, table IDs and webhook URLs live in environment variables and never reach the browser.
import { createHmac } from 'node:crypto';
import { config, n8nConfigured } from './config.mjs';

const TIMEOUT_MS = 15000;

async function call(url, init = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* plain text */ }
    if (!res.ok) throw Object.assign(new Error(`n8n answered ${res.status}`), { code: 'n8n_http_' + res.status });
    return json ?? text;
  } catch (e) {
    if (e.name === 'AbortError') throw Object.assign(new Error('n8n did not answer in time'), { code: 'n8n_timeout' });
    throw Object.assign(e, { code: e.code || 'n8n_unreachable' });
  } finally {
    clearTimeout(t);
  }
}

// Notices through the n8n "NorthGate notices" workflow: kind 'mfa' (a six-digit code) or 'digest'
// (follow-up lines with client IDs only). n8n writes the email and sends it to the demo inbox only.
export async function sendNotice(notice) {
  const payload = JSON.stringify({ ...notice, sent_at: new Date().toISOString() });
  const headers = { 'content-type': 'application/json' };
  if (config.n8n.webhookSecret) {
    headers['X-NorthGate-Key'] = config.n8n.webhookSecret;
    headers['X-NorthGate-Signature'] = createHmac('sha256', config.n8n.webhookSecret).update(payload).digest('hex');
  }
  return call(config.notify.webhookUrl, { method: 'POST', headers, body: payload });
}
export const maskEmail = (e) => String(e).replace(/^(.)(.*)(@.*)$/, (m, a, b, c) => a + '•'.repeat(Math.min(6, b.length)) + c);

const apiHeaders = () => ({ 'X-N8N-API-KEY': config.n8n.apiKey, accept: 'application/json' });

// Public API: GET /api/v1/data-tables/{id}/rows. Shape differs across n8n versions, so accept both.
async function tableRows(tableId, limit = 250) {
  const url = `${config.n8n.baseUrl}/api/v1/data-tables/${encodeURIComponent(tableId)}/rows?limit=${limit}`;
  const r = await call(url, { headers: apiHeaders() });
  return r?.data ?? r?.rows ?? (Array.isArray(r) ? r : []);
}

export function status() {
  return {
    mode: n8nConfigured() ? 'live' : 'demo',
    base_url_set: Boolean(config.n8n.baseUrl),
    api_key_set: Boolean(config.n8n.apiKey),
    worklist_table_set: Boolean(config.n8n.worklistTableId),
    audit_table_set: Boolean(config.n8n.auditTableId),
    decision_webhook_set: Boolean(config.n8n.decisionWebhookUrl),
    webhook_signing: Boolean(config.n8n.webhookSecret),
  };
}

export async function testConnection() {
  if (!n8nConfigured()) return { ok: false, mode: 'demo', message: 'n8n is not configured. Set the N8N_* variables on the server.' };
  const started = Date.now();
  const rows = await tableRows(config.n8n.worklistTableId, 1);
  return { ok: true, mode: 'live', latency_ms: Date.now() - started, sample_rows: rows.length };
}

// Rows for the given managers only: filtering happens here, before anything is returned.
export async function worklistFor(rmNames) {
  if (!n8nConfigured()) return null;
  const rows = await tableRows(config.n8n.worklistTableId);
  const allow = new Set(rmNames);
  return rows.filter((r) => allow.has(r.rm_name)).map((r) => ({
    client_id: r.client_id, status: r.status, updated_at: r.updatedAt || r.updated_at || null,
  }));
}

export async function auditFor(rmNames) {
  if (!n8nConfigured() || !config.n8n.auditTableId) return null;
  const rows = await tableRows(config.n8n.auditTableId, 100);
  const allow = new Set(rmNames);
  return rows.filter((r) => !r.reviewer || allow.has(r.reviewer)).map((r) => ({
    ts: r.createdAt || r.ts || null, client_id: r.client_id, step: r.step, result: r.result,
  }));
}

// Same body the original console sent: { client_id, decision, reviewer, note, body? }.
export async function decide({ client_id, decision, reviewer, note = '', body }) {
  if (!n8nConfigured()) return { mode: 'demo', status: decision === 'approve' ? 'approved_sent_simulated' : decision };
  const payload = JSON.stringify({ client_id, decision, reviewer, note, ...(body != null ? { body } : {}) });
  const headers = { 'content-type': 'application/json' };
  if (config.n8n.webhookSecret) {
    // The n8n Webhook node checks this header with a Header Auth credential; the HMAC lets a Code node verify the body too.
    headers['X-NorthGate-Key'] = config.n8n.webhookSecret;
    headers['X-NorthGate-Signature'] = createHmac('sha256', config.n8n.webhookSecret).update(payload).digest('hex');
  }
  const answer = await call(config.n8n.decisionWebhookUrl, { method: 'POST', headers, body: payload });
  if (answer && typeof answer === 'object' && answer.status) return { mode: 'live', status: answer.status };
  // Read back the Worklist row so the console shows what n8n actually did (sent, refused, rejected).
  await new Promise((r) => setTimeout(r, 2500));
  const rows = await tableRows(config.n8n.worklistTableId);
  const row = rows.find((r) => r.client_id === client_id);
  return { mode: 'live', status: row?.status || 'unknown' };
}
