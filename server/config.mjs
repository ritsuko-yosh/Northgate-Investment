// Loads settings from the environment (and an optional .env file in the project root).
// Secrets stay on the server: nothing in this file is ever sent to a browser.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const envFile = path.join(ROOT, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const env = (k, d = '') => (process.env[k] ?? d).trim();

export const config = {
  port: Number(env('PORT', '8080')),
  host: env('HOST', '127.0.0.1'),
  secureCookies: env('SECURE_COOKIES', 'false') === 'true',
  // Behind a hosting proxy (Render and similar) every request arrives from the proxy's address, so the
  // sign-in rate limit would be shared by all visitors. With TRUST_PROXY=true it uses X-Forwarded-For instead.
  trustProxy: env('TRUST_PROXY', 'false') === 'true',
  // Demo sign-in. In production this is replaced by the firm's managed identity provider (OIDC/SAML with MFA).
  demoPasscode: env('DEMO_PASSCODE'),
  // Grader sign-in (class marking only): this second passcode skips the one-time code and opens a read-only
  // auditor session named "Grader". Environment only, never in code. Blank = the grader path is off.
  graderPasscode: env('GRADER_PASSCODE'),
  // Encrypts the AI provider keys an admin saves on the "AI connections" page. Blank = saving keys is off.
  aiKeysSecret: env('AI_KEYS_SECRET'),
  // Sign-in codes and follow-up reminders are emailed through the n8n "NorthGate notices" workflow,
  // which only ever sends to one fixed demo inbox. MFA_EMAIL is that inbox (shown masked in the app).
  // Webhook blank: codes are printed in the server console instead and reminder emails are off.
  notify: { email: env('MFA_EMAIL'), webhookUrl: env('N8N_NOTIFY_WEBHOOK_URL'), digestHour: Number(env('DIGEST_HOUR', '8')) },
  sessionIdleMinutes: Number(env('SESSION_IDLE_MINUTES', '30')),
  sessionMaxHours: Number(env('SESSION_MAX_HOURS', '8')),
  undoSeconds: 8,
  n8n: {
    baseUrl: env('N8N_BASE_URL').replace(/\/$/, ''),
    apiKey: env('N8N_API_KEY'),
    worklistTableId: env('N8N_WORKLIST_TABLE_ID'),
    auditTableId: env('N8N_AUDIT_TABLE_ID'),
    decisionWebhookUrl: env('N8N_DECISION_WEBHOOK_URL'),
    webhookSecret: env('N8N_WEBHOOK_SECRET'),
  },
};

export const n8nConfigured = () =>
  Boolean(config.n8n.decisionWebhookUrl && config.n8n.baseUrl && config.n8n.apiKey && config.n8n.worklistTableId);
