// Vercel serverless function: stores one progress blob in Upstash Redis.
// Required env vars: SYNC_KEY (your passphrase) and the Upstash REST URL/token
// (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN, or KV_REST_API_URL / KV_REST_API_TOKEN).
const crypto = require('crypto');

const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const SYNC_KEY = process.env.SYNC_KEY;
const REDIS_KEY = 'sde1prep:progress';

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  return (await r.json()).result;
}

function authorized(req) {
  const given = Buffer.from(String(req.headers['x-sync-key'] || ''));
  const want = Buffer.from(String(SYNC_KEY));
  return given.length === want.length && crypto.timingSafeEqual(given, want);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN || !SYNC_KEY) return res.status(501).json({ error: 'not configured' });
  if (!authorized(req)) return res.status(401).json({ error: 'unauthorized' });

  try {
    if (req.method === 'GET') {
      const v = await redis(['GET', REDIS_KEY]);
      return res.status(200).json(v ? JSON.parse(v) : {});
    }
    if (req.method === 'PUT') {
      const b = req.body;
      const ok = b && typeof b === 'object' && typeof b.done === 'object' && b.done !== null &&
        typeof b.star === 'object' && b.star !== null && Number.isFinite(b.updated);
      if (!ok) return res.status(400).json({ error: 'bad payload' });
      const payload = JSON.stringify({ done: b.done, star: b.star, updated: b.updated });
      if (payload.length > 200000) return res.status(413).json({ error: 'too large' });
      await redis(['SET', REDIS_KEY, payload]);
      return res.status(200).json({ ok: true });
    }
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: 'server error' });
  }
};
