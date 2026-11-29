// Vercel serverless function: persists the SponsorOS workspace (the append-only "changes" layer) in Supabase.
// Env vars (Vercel project settings): SUPABASE_URL, SUPABASE_SERVICE_KEY. The key never reaches the browser.
// GET  -> { configured, state }   POST { state } -> upsert.   Without env vars it answers { configured:false }
// and the app silently keeps using localStorage.
const ROW = 'default';
export default async function handler(req, res) {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return res.status(200).json({ configured: false });
  const base = `${url.replace(/\/$/, '')}/rest/v1/sponsoros_state`;
  const h = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  try {
    if (req.method === 'GET') {
      const r = await fetch(`${base}?id=eq.${ROW}&select=state,updated_at`, { headers: h });
      if (!r.ok) return res.status(502).json({ configured: true, error: await r.text() });
      const rows = await r.json();
      return res.status(200).json({ configured: true, state: rows[0] ? rows[0].state : null, updated_at: rows[0] ? rows[0].updated_at : null });
    }
    if (req.method === 'POST') {
      const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || typeof body.state !== 'object' || Array.isArray(body.state)) return res.status(400).json({ error: 'state object required' });
      if (JSON.stringify(body).length > 2_000_000) return res.status(413).json({ error: 'state too large' });
      const r = await fetch(`${base}?on_conflict=id`, { method: 'POST', headers: { ...h, Prefer: 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ id: ROW, state: body.state, updated_at: new Date().toISOString() }) });
      if (!r.ok) return res.status(502).json({ configured: true, error: await r.text() });
      return res.status(200).json({ configured: true, ok: true });
    }
    return res.status(405).json({ error: 'GET or POST only' });
  } catch (e) { return res.status(500).json({ error: String(e && e.message || e) }); }
}
