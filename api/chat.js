// Vercel serverless proxy for the SponsorOS analyst (Gemini function calling).
// Env (Vercel project settings):
//   GEMINI_API_KEY          required
//   GEMINI_MODEL            primary model (default gemini-3.8-flash)
//   GEMINI_FALLBACK_MODELS  comma-separated, tried in order when the primary is busy, slow or retired
//   GEMINI_THINKING_LEVEL   low | medium | high (default low: Gemini 3 defaults to high, which is slow for chat)
// The key never reaches the browser. Tools execute client-side against the same analytics engine as the dashboard.
const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const BUDGET_MS = 50000;      // always answer before Vercel's 60 s maxDuration (vercel.json)
const ATTEMPT_MS = 22000;     // one slow call must not eat the whole budget
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function callGemini(model, key, body, timeoutMs) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, j };
  } catch (e) {
    const timedOut = e && e.name === 'AbortError';
    return { ok: false, status: timedOut ? 408 : 503, timedOut, j: { error: { message: timedOut ? `timed out after ${Math.round(timeoutMs / 1000)} s` : String(e && e.message || e) } } };
  } finally { clearTimeout(t); }
}

export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(405).json({ ok: true, note: 'POST a Gemini generateContent body' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: { message: 'GEMINI_API_KEY is not set on the server' } });

  const started = Date.now(); const left = () => BUDGET_MS - (Date.now() - started);
  const primary = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const fallbacks = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-3.7-flash,gemini-3.5-flash-lite').split(',').map(s => s.trim()).filter(Boolean);
  const level = (process.env.GEMINI_THINKING_LEVEL || 'low').trim();

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : { ...req.body };
  const pinned = typeof body.__model === 'string' ? body.__model : null;   // keep one model per multi-step answer
  delete body.__model;
  if (JSON.stringify(body).length > 400000) return res.status(413).json({ error: { message: 'Request too large' } });
  let useThinking = level && level !== 'default';
  const withConfig = () => useThinking
    ? { ...body, generationConfig: { ...(body.generationConfig || {}), thinkingConfig: { ...((body.generationConfig || {}).thinkingConfig || {}), thinkingLevel: level } } }
    : body;

  const chain = pinned ? [pinned] : [primary, ...fallbacks.filter(m => m !== primary)];
  const tried = []; let last = null;
  outer: for (const model of chain) {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (left() < 4000) break outer;
      const r = await callGemini(model, key, withConfig(), Math.min(ATTEMPT_MS, left() - 1500));
      tried.push(`${model}:${r.timedOut ? 'timeout' : r.status}`);
      if (r.ok) { res.setHeader('x-gemini-model', model); return res.status(200).json({ ...r.j, _model: model, _tried: tried, _ms: Date.now() - started }); }
      last = r;
      const msg = (r.j.error && r.j.error.message || '').toLowerCase();
      if (r.status === 400 && useThinking && msg.includes('think')) { useThinking = false; attempt--; continue; } // model rejects thinkingLevel
      if (r.status === 404 || msg.includes('no longer available') || msg.includes('not found')) break; // retired: next model
      if (r.timedOut) break;                                  // slow: try the next model instead of waiting again
      if (!RETRYABLE.has(r.status)) return res.status(r.status).json({ ...r.j, _tried: tried }); // bad key or request: stop
      if (attempt < 2 && left() > 6000) await sleep(700 * 2 ** attempt + Math.random() * 300);
    }
  }
  return res.status(503).json({ _tried: tried, error: { message: `Gemini is busy or slow right now (${tried.join(', ')}). Try again in a minute.` }, detail: last && last.j });
}
