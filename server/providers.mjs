// Model providers for the manager assistant: Claude (Anthropic SDK), ChatGPT (OpenAI REST) and Gemini (Google REST).
// Keys live only in server environment variables, one per provider. Nothing here is sent to a browser except
// labels, model names, prices and whether a key is set (never the key itself).

// Prices in US dollars per 1 million tokens, standard tier, as read on 2026-12-14 from the providers' pricing pages
// (see README). "cached" is the price of reading a cached prompt prefix. Check the pages before relying on them.
export const PRICES_AS_OF = '2026-12-14';
export const PRICES = {
  'claude-opus-5-5': { input: 4.0, cached: 0.2, output: 20.0 },
  'claude-sonnet-5-5': { input: 2.0, cached: 0.1, output: 10.0 },
  'claude-haiku-5-5': { input: 0.1, cached: null, output: 0.5, note: 'Prompts up to 100K tokens; cached price not listed, counted at the input price.' },
  'gpt-6.3-astra': { input: 8.0, cached: 0.4, output: 40.0 },
  'gpt-5.4-mini': { input: 0.75, cached: 0.075, output: 4.5 },
  'gpt-5.4-nano': { input: 0.2, cached: 0.02, output: 1.25 },
  'gemini-4-carbon': { input: 4.0, cached: 0.2, output: 20.0 },
  'gemini-4-hydrogen': { input: 1.5, cached: 0.075, output: 7.5 },
  'gemini-3.5-flash-lite': { input: 0.3, cached: 0.03, output: 2.5, note: 'Read from a summary of the pricing page, not verified line by line.' },
};

export function costUsd(model, u) {
  const p = PRICES[model];
  if (!p || !u) return null;
  const cachedPrice = p.cached ?? p.input;
  return ((u.input || 0) * p.input + (u.cached || 0) * cachedPrice + (u.cache_write || 0) * p.input * 1.25 + (u.output || 0) * p.output) / 1e6;
}

const env = (k, d = '') => (process.env[k] ?? d).trim();
const timeout = () => AbortSignal.timeout(Number(env('ASSISTANT_TIMEOUT_MS', '45000')));

async function postJson(url, headers, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: timeout() });
  const j = await r.json().catch(() => ({}));
  // Never surface the provider's error body (it can echo request data); keep the status only.
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return j;
}

// ---------------- Claude (official Anthropic SDK) ----------------
let anthropic = null;
async function claudeClient() {
  if (anthropic) return anthropic;
  const { default: Anthropic } = await import('@anthropic-ai/sdk');
  anthropic = new Anthropic({ apiKey: env('ANTHROPIC_API_KEY'), maxRetries: 2, timeout: 60_000 });
  return anthropic;
}
// Server-side refusal fallback is available on these models; Haiku has none.
const CLAUDE_FALLBACK = /^claude-(opus|sonnet|fable)-/;

async function callClaude({ model, system, turns }) {
  const c = await claudeClient();
  const req = {
    model,
    max_tokens: 4000,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: 'low' },
    messages: turns.map((t) => ({ role: t.role, content: t.text })),
  };
  const r = CLAUDE_FALLBACK.test(model)
    ? await c.beta.messages.create({ ...req, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
    : await c.messages.create(req);
  const u = r.usage || {};
  return {
    text: r.stop_reason === 'refusal' ? '' : r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim(),
    refusal: r.stop_reason === 'refusal',
    usage: { input: u.input_tokens || 0, cached: u.cache_read_input_tokens || 0, cache_write: u.cache_creation_input_tokens || 0, output: u.output_tokens || 0 },
  };
}

// ---------------- ChatGPT (OpenAI Chat Completions, plain HTTPS) ----------------
async function callOpenAI({ model, system, turns }) {
  const body = {
    model,
    messages: [{ role: 'developer', content: system }, ...turns.map((t) => ({ role: t.role, content: t.text }))],
    max_completion_tokens: 4000,
  };
  const effort = env('OPENAI_REASONING_EFFORT', 'low');
  if (effort) body.reasoning_effort = effort;
  const j = await postJson(`${env('OPENAI_BASE_URL', 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`, { authorization: `Bearer ${env('OPENAI_API_KEY')}` }, body);
  const m = j.choices?.[0]?.message || {};
  const u = j.usage || {};
  const cached = u.prompt_tokens_details?.cached_tokens || 0;
  return {
    text: String(m.content || '').trim(),
    refusal: Boolean(m.refusal) || j.choices?.[0]?.finish_reason === 'content_filter',
    usage: { input: Math.max(0, (u.prompt_tokens || 0) - cached), cached, cache_write: 0, output: u.completion_tokens || 0 },
  };
}

// ---------------- Gemini (Google Gemini API generateContent, plain HTTPS) ----------------
async function callGemini({ model, system, turns }) {
  const base = env('GEMINI_BASE_URL', 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '');
  const j = await postJson(`${base}/models/${encodeURIComponent(model)}:generateContent`, { 'x-goog-api-key': env('GEMINI_API_KEY') }, {
    systemInstruction: { parts: [{ text: system }] },
    contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })),
    generationConfig: { maxOutputTokens: 4000 },
  });
  const cand = j.candidates?.[0];
  const u = j.usageMetadata || {};
  const cached = u.cachedContentTokenCount || 0;
  const blocked = Boolean(j.promptFeedback?.blockReason) || ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(cand?.finishReason);
  return {
    text: (cand?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim(),
    refusal: blocked,
    usage: { input: Math.max(0, (u.promptTokenCount || 0) - cached), cached, cache_write: 0, output: (u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0) },
  };
}

// ---------------- registry ----------------
export const PROVIDERS = {
  claude: { id: 'claude', label: 'Claude', vendor: 'Anthropic', keyVar: 'ANTHROPIC_API_KEY', modelVar: 'CLAUDE_MODEL', defaultModel: 'claude-opus-5-5', call: callClaude },
  openai: { id: 'openai', label: 'ChatGPT', vendor: 'OpenAI', keyVar: 'OPENAI_API_KEY', modelVar: 'OPENAI_MODEL', defaultModel: 'gpt-5.4-mini', call: callOpenAI },
  gemini: { id: 'gemini', label: 'Gemini', vendor: 'Google', keyVar: 'GEMINI_API_KEY', modelVar: 'GEMINI_MODEL', defaultModel: 'gemini-4-hydrogen', call: callGemini },
};
export const ORDER = ['claude', 'openai', 'gemini'];

export const modelOf = (id) => env(PROVIDERS[id].modelVar, PROVIDERS[id].defaultModel);
export const configured = (id) => Boolean(PROVIDERS[id] && env(PROVIDERS[id].keyVar));

// The default engine: ASSISTANT_PROVIDER if set and configured, otherwise the first provider with a key, otherwise local.
export function defaultEngine() {
  const want = env('ASSISTANT_PROVIDER', 'auto').toLowerCase();
  if (want === 'local') return 'local';
  if (configured(want)) return want;
  return ORDER.find(configured) || 'local';
}

// What the browser may know: labels, models, prices, availability. Never keys.
export function publicList() {
  return ORDER.map((id) => ({ id, label: PROVIDERS[id].label, vendor: PROVIDERS[id].vendor, model: modelOf(id), available: configured(id), price: PRICES[modelOf(id)] || null }));
}

export async function call(id, args) {
  const p = PROVIDERS[id];
  if (!p || !configured(id)) throw Object.assign(new Error('not configured'), { status: 503 });
  const model = modelOf(id);
  const t0 = Date.now();
  const r = await p.call({ model, ...args });
  return { ...r, model, latency_ms: Date.now() - t0, cost_usd: costUsd(model, r.usage) };
}
