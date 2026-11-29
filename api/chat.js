// Vercel serverless proxy for the SponsorOS analyst (Gemini function calling).
// Set GEMINI_API_KEY (and optionally GEMINI_MODEL) in Vercel project settings. The key never reaches the browser.
// The browser sends a standard generateContent body (systemInstruction, contents, tools); tools execute client-side
// against the same analytics engine as the dashboard, so the model never sees anything it did not ask for.
export default async function handler(req, res) {
  if (req.method === 'GET') return res.status(405).json({ ok: true, note: 'POST a Gemini generateContent body' });
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(503).json({ error: { message: 'GEMINI_API_KEY is not set on the server' } });
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  if (JSON.stringify(body).length > 400000) return res.status(413).json({ error: { message: 'Request too large' } });
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body)
  });
  const j = await r.json();
  res.status(r.status).json(j);
}
