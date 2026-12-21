/* API de sincronização do roteiro: guarda um documento JSON por código secreto. */

const ALLOWED_ORIGINS = [
  'https://geovane-maia.github.io',
  'http://127.0.0.1:5173',
  'http://localhost:5173'
];
const CODE_RE = /^[A-Z0-9_-]{16,64}$/;
const MAX_BODY = 400 * 1024;

function corsHeaders(origin) {
  const h = { 'Vary': 'Origin' };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET,PUT,OPTIONS';
    h['Access-Control-Allow-Headers'] = 'Content-Type';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }, corsHeaders(origin))
  });
}

let schemaReady = null;
function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS sync_docs (code TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)'
    ).run().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname === '/health') {
      return json({ ok: true, service: 'roteiro-sync' }, 200, origin);
    }

    const match = url.pathname.match(/^\/doc\/([^/]+)$/);
    if (!match) return json({ error: 'not found' }, 404, origin);

    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      return json({ error: 'origin not allowed' }, 403, origin);
    }

    let code = '';
    try { code = decodeURIComponent(match[1]).toUpperCase(); } catch (e) { code = ''; }
    if (!CODE_RE.test(code)) return json({ error: 'invalid code' }, 400, origin);

    try {
      await ensureSchema(env);

      if (request.method === 'GET') {
        const row = await env.DB.prepare('SELECT data, saved_at FROM sync_docs WHERE code = ?1').bind(code).first();
        if (!row) return json({ error: 'not found' }, 404, origin);
        let payload = null;
        try { payload = JSON.parse(row.data); } catch (e) { payload = null; }
        return json({ payload, savedAt: Number(row.saved_at) || 0 }, 200, origin);
      }

      if (request.method === 'PUT') {
        const text = await request.text();
        if (text.length > MAX_BODY) return json({ error: 'too large' }, 413, origin);
        let body;
        try { body = JSON.parse(text); } catch (e) { return json({ error: 'invalid json' }, 400, origin); }

        const savedAt = Number(body && body.savedAt);
        const payload = body && body.payload;
        if (!payload || !Array.isArray(payload.trips) || !payload.trips.length || !Number.isFinite(savedAt) || savedAt <= 0) {
          return json({ error: 'invalid payload' }, 400, origin);
        }

        const stamp = Math.round(savedAt);
        const res = await env.DB.prepare(
          'INSERT INTO sync_docs (code, data, saved_at, updated_at) VALUES (?1, ?2, ?3, ?4) ' +
          'ON CONFLICT(code) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at, updated_at = excluded.updated_at ' +
          'WHERE excluded.saved_at >= sync_docs.saved_at'
        ).bind(code, JSON.stringify(payload), stamp, Date.now()).run();

        if (res && res.meta && res.meta.changes > 0) {
          return json({ ok: true, savedAt: stamp }, 200, origin);
        }

        const row = await env.DB.prepare('SELECT data, saved_at FROM sync_docs WHERE code = ?1').bind(code).first();
        if (!row) return json({ error: 'conflict' }, 500, origin);
        let serverPayload = null;
        try { serverPayload = JSON.parse(row.data); } catch (e) { serverPayload = null; }
        return json({ error: 'stale', savedAt: Number(row.saved_at) || 0, payload: serverPayload }, 409, origin);
      }

      return json({ error: 'method not allowed' }, 405, origin);
    } catch (e) {
      return json({ error: 'server error' }, 500, origin);
    }
  }
};
