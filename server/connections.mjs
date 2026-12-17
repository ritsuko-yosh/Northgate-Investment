// AI connections: the firm's own provider keys, saved by an admin on the "AI connections" page.
// Keys are encrypted at rest (AES-256-GCM) with a secret that lives only in the AI_KEYS_SECRET environment variable.
// Nothing here ever returns a key to a caller outside the server: the public view carries the last 4 characters only.
// Storage is one small file next to the rest of the saved state (NORTHGATE_VAR, default server/var). On a host
// without a persistent disk that folder is wiped on restart, and the site falls back to the default keys in the
// environment.
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { config } from './config.mjs';
import { VAR_DIR } from './store.mjs';

// AI_KEYS_DIR lets the key file live on a persistent disk (Render: /var/data) while the rest of the saved
// state stays where it is. Blank = same folder as the rest.
const DIR = process.env.AI_KEYS_DIR ? path.resolve(process.env.AI_KEYS_DIR) : VAR_DIR;
try { mkdirSync(DIR, { recursive: true }); } catch { /* saving reports the problem */ }
const FILE = path.join(DIR, 'ai_connections.json');
const IDS = ['claude', 'openai', 'gemini'];

// Saving needs a real secret. Short ones are refused so a weak value cannot guard real keys.
export const ready = () => config.aiKeysSecret.length >= 16;
let derived = null;
function aesKey() {
  if (!ready()) return null;
  return (derived ||= scryptSync(config.aiKeysSecret, 'northgate-ai-connections-v1', 32));
}

function load() {
  if (!existsSync(FILE)) return {};
  try {
    const j = JSON.parse(readFileSync(FILE, 'utf8'));
    return j && typeof j.connections === 'object' && j.connections ? j.connections : {};
  } catch { return {}; }
}
const saved = load();
function persist() {
  const tmp = FILE + '.tmp';
  writeFileSync(tmp, JSON.stringify({ version: 1, note: 'Encrypted AI provider keys. Useless without AI_KEYS_SECRET.', connections: saved }, null, 1), { mode: 0o600 });
  renameSync(tmp, FILE);
}

function seal(provider, plain) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', aesKey(), iv);
  c.setAAD(Buffer.from(provider));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return { iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') };
}
function open(provider, rec) {
  const k = aesKey();
  if (!k || !rec?.ct) return null;
  try {
    const d = createDecipheriv('aes-256-gcm', k, Buffer.from(rec.iv, 'base64'));
    d.setAAD(Buffer.from(provider));
    d.setAuthTag(Buffer.from(rec.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(rec.ct, 'base64')), d.final()]).toString('utf8');
  } catch { return null; } // wrong secret or a damaged file: treated as "no usable firm key"
}

// A key as typed by the admin: one line, no spaces, a sensible length. The value is never logged or echoed.
export function cleanKey(raw) {
  const k = String(raw ?? '').trim();
  if (k.length < 16 || k.length > 400 || /[^\x21-\x7E]/.test(k)) return null;
  return k;
}

// For server code that makes the provider call. Never send the result anywhere else.
export function active(provider) {
  const rec = saved[provider];
  if (!rec) return null;
  const key = open(provider, rec);
  return key ? { key, model: rec.model } : null;
}
export const has = (provider) => Boolean(saved[provider]);
export function secretValues() { return IDS.map((id) => active(id)?.key).filter(Boolean); }

// What an admin's browser may see. Last 4 characters only.
export function view(provider) {
  const rec = saved[provider];
  if (!rec) return null;
  const readable = Boolean(open(provider, rec));
  return {
    model: rec.model, last4: rec.last4, updated_at: rec.updated_at, updated_by: rec.updated_by,
    status: !readable ? 'unreadable' : rec.failed ? 'failing' : rec.ok_at ? 'ok' : 'untested',
    failed_at: rec.failed?.ts || null, failed_code: rec.failed?.code || null, ok_at: rec.ok_at || null,
  };
}

export function save(provider, { key = null, model, by }) {
  if (!IDS.includes(provider)) throw Object.assign(new Error('Unknown provider.'), { status: 400 });
  if (!ready()) throw Object.assign(new Error('Saving keys is off: set AI_KEYS_SECRET (16 characters or more) on the server.'), { status: 503 });
  const before = saved[provider] || null;
  if (!key && !before) throw Object.assign(new Error('Paste the API key first.'), { status: 400 });
  const now = new Date().toISOString();
  if (key) saved[provider] = { model, last4: key.slice(-4), ...seal(provider, key), updated_at: now, updated_by: by, failed: null, ok_at: null };
  else saved[provider] = { ...before, model, updated_at: now, updated_by: by, failed: null };
  persist();
  return { created: !before, key_changed: Boolean(key), model_changed: Boolean(before) && before.model !== model };
}
export function remove(provider) {
  if (!saved[provider]) return false;
  delete saved[provider];
  persist();
  return true;
}
// Health marks from real calls, so the admin page can warn when the firm's key stops working.
export function markFailed(provider, code) {
  if (!saved[provider]) return;
  saved[provider].failed = { ts: new Date().toISOString(), code: String(code || 'error').slice(0, 40) };
  persist();
}
export function markOk(provider) {
  const rec = saved[provider];
  if (!rec) return;
  const had = rec.failed;
  rec.failed = null;
  // Written at most once a minute: this runs on every answered question.
  if (had || !rec.ok_at || Date.now() - Date.parse(rec.ok_at) > 60e3) { rec.ok_at = new Date().toISOString(); persist(); }
}
