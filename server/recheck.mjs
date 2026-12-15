// Code re-check for an edited draft, modelled on s04_draft_second_check.py (checks 1, 3, 7, 11 and the number check).
// It runs on the server before any approval, so an edited draft can never skip it.
import { DISCLAIMER } from './store.mjs';

const ADVICE = [
  /\brecommend(?!\w*\s+(that\s+you\s+)?consult)/i, /\byou should (sell|hold|buy|exercise|transfer|stay|keep)\b/i,
  /\b(we|i) (advise|suggest) (you )?(to )?(sell|hold|buy|exercise|keep|stay)/i, /\bdeber[ií]a (vender|mantener|comprar|ejercer|quedarse)\b/i,
  /\bbetter than\b/i, /\bmejor que\b/i, /\b(act|decide) (now|today)\b/i, /\blast chance\b/i, /\bbefore it'?s too late\b/i,
];
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const DIVIDER = /^\s*([-_*=])\1{2,}\s*$/m;

export function recheck(body, original, client) {
  const problems = [];
  const text = String(body || '');
  if (!text.trim()) problems.push('The draft is empty.');
  if (!text.trim().endsWith(DISCLAIMER)) problems.push('The disclaimer must end the message, word for word.');
  if (EMOJI.test(text)) problems.push('No emoji.');
  if (DIVIDER.test(text)) problems.push('No divider lines.');
  if (/\$\s?\d|\bUSD\b|\bd[oó]lares\b/i.test(text)) problems.push('No balances or dollar figures.');
  for (const re of ADVICE) if (re.test(text)) { problems.push('Advice or pressure wording found: "' + text.match(re)[0] + '".'); break; }
  // Numbers: only those already in the checked draft (RM phone, share counts) and the next key date.
  const allowed = new Set([...(String(original).match(/\d[\d,.]*/g) || [])].map(norm));
  if (client?.next_key_date) for (const p of client.next_key_date.split('-')) allowed.add(norm(p));
  const bad = [...new Set((text.match(/\d[\d,.]*/g) || []).map(norm).filter((n) => n && !allowed.has(n)))];
  if (bad.length) problems.push('Numbers not found in the records: ' + bad.slice(0, 5).join(', ') + '.');
  const first = `${client?.first_name || ''} ${client?.last_name || ''}`.trim();
  if (first && !text.includes(first)) problems.push('The greeting must use the client\'s full name.');
  return problems;
}
function norm(n) {
  return String(n).replace(/[.,]+$/, '').replace(/,/g, '');
}
