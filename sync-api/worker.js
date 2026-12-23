/* API de sincronização do roteiro: guarda um documento JSON e as fotos por código secreto. */

const ALLOWED_ORIGINS = [
  'https://geovane-maia.github.io',
  'http://127.0.0.1:5173',
  'http://localhost:5173'
];
const CODE_RE = /^[A-Z0-9_-]{16,64}$/;
const PHOTO_ID_RE = /^[A-Za-z0-9_-]{4,80}$/;
const MAX_BODY = 400 * 1024;
const MAX_PHOTO_BODY = 3 * 1024 * 1024;
const PHOTO_PART = 40000;
const MAX_PHOTO_PARTS = 120;

function corsHeaders(origin) {
  const h = { 'Vary': 'Origin' };
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    h['Access-Control-Allow-Origin'] = origin;
    h['Access-Control-Allow-Methods'] = 'GET,PUT,DELETE,OPTIONS';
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
    schemaReady = (async () => {
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS sync_docs (code TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)'
      ).run();
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS sync_photos (code TEXT NOT NULL, id TEXT NOT NULL, owner TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, added_at INTEGER NOT NULL, size INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, PRIMARY KEY (code, id))'
      ).run();
      await env.DB.prepare(
        'CREATE TABLE IF NOT EXISTS sync_photo_parts (code TEXT NOT NULL, id TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (code, id, idx))'
      ).run();
    })().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

function decodeCode(raw) {
  let code = '';
  try { code = decodeURIComponent(raw).toUpperCase(); } catch (e) { code = ''; }
  return CODE_RE.test(code) ? code : '';
}

async function handleDoc(request, env, origin, code) {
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
}

async function listPhotos(env, origin, code) {
  const rows = await env.DB.prepare(
    'SELECT id, owner, name, type, added_at, size, deleted FROM sync_photos WHERE code = ?1'
  ).bind(code).all();
  const list = (rows && rows.results ? rows.results : []).map((r) => ({
    id: r.id,
    owner: r.owner,
    name: r.name,
    type: r.type,
    addedAt: Number(r.added_at) || 0,
    size: Number(r.size) || 0,
    deleted: !!Number(r.deleted)
  }));
  return json({ photos: list }, 200, origin);
}

async function handlePhoto(request, env, origin, code, id) {
  if (request.method === 'GET') {
    const row = await env.DB.prepare(
      'SELECT id, owner, name, type, added_at, size, deleted FROM sync_photos WHERE code = ?1 AND id = ?2'
    ).bind(code, id).first();
    if (!row || Number(row.deleted)) return json({ error: 'not found' }, 404, origin);
    const parts = await env.DB.prepare(
      'SELECT data FROM sync_photo_parts WHERE code = ?1 AND id = ?2 ORDER BY idx ASC'
    ).bind(code, id).all();
    const data = (parts && parts.results ? parts.results : []).map((p) => p.data || '').join('');
    if (!data) return json({ error: 'not found' }, 404, origin);
    return json({
      id: row.id,
      owner: row.owner,
      name: row.name,
      type: row.type,
      addedAt: Number(row.added_at) || 0,
      size: Number(row.size) || 0,
      data: data
    }, 200, origin);
  }

  if (request.method === 'PUT') {
    const text = await request.text();
    if (text.length > MAX_PHOTO_BODY) return json({ error: 'too large' }, 413, origin);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({ error: 'invalid json' }, 400, origin); }
    const data = body && typeof body.data === 'string' ? body.data : '';
    if (!data || data.length > MAX_PHOTO_BODY) return json({ error: 'invalid photo' }, 400, origin);
    if (Math.ceil(data.length / PHOTO_PART) > MAX_PHOTO_PARTS) return json({ error: 'too large' }, 413, origin);

    const owner = String(body.owner || '').slice(0, 120);
    const name = String(body.name || 'foto.jpg').slice(0, 120);
    const type = String(body.type || 'image/jpeg').slice(0, 60);
    const addedAt = Number(body.addedAt) || Date.now();
    const size = Number(body.size) || 0;
    const now = Date.now();

    await env.DB.prepare(
      'INSERT INTO sync_photos (code, id, owner, name, type, added_at, size, deleted, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 0, ?8) ' +
      'ON CONFLICT(code, id) DO UPDATE SET owner = excluded.owner, name = excluded.name, type = excluded.type, ' +
      'added_at = excluded.added_at, size = excluded.size, deleted = 0, updated_at = excluded.updated_at'
    ).bind(code, id, owner, name, type, addedAt, size, now).run();

    await env.DB.prepare('DELETE FROM sync_photo_parts WHERE code = ?1 AND id = ?2').bind(code, id).run();
    let idx = 0;
    for (let i = 0; i < data.length; i += PHOTO_PART) {
      await env.DB.prepare(
        'INSERT INTO sync_photo_parts (code, id, idx, data) VALUES (?1, ?2, ?3, ?4)'
      ).bind(code, id, idx, data.slice(i, i + PHOTO_PART)).run();
      idx++;
    }
    return json({ ok: true }, 200, origin);
  }

  if (request.method === 'DELETE') {
    await env.DB.prepare('DELETE FROM sync_photo_parts WHERE code = ?1 AND id = ?2').bind(code, id).run();
    const row = await env.DB.prepare('SELECT id FROM sync_photos WHERE code = ?1 AND id = ?2').bind(code, id).first();
    if (row) {
      await env.DB.prepare('UPDATE sync_photos SET deleted = 1, updated_at = ?3 WHERE code = ?1 AND id = ?2').bind(code, id, Date.now()).run();
    } else {
      await env.DB.prepare(
        "INSERT INTO sync_photos (code, id, owner, name, type, added_at, size, deleted, updated_at) VALUES (?1, ?2, '', '', '', 0, 0, 1, ?3)"
      ).bind(code, id, Date.now()).run();
    }
    return json({ ok: true }, 200, origin);
  }

  return json({ error: 'method not allowed' }, 405, origin);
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

    const docMatch = url.pathname.match(/^\/doc\/([^/]+)$/);
    const listMatch = url.pathname.match(/^\/photos\/([^/]+)$/);
    const photoMatch = url.pathname.match(/^\/photo\/([^/]+)\/([^/]+)$/);
    if (!docMatch && !listMatch && !photoMatch) return json({ error: 'not found' }, 404, origin);

    if (origin && !ALLOWED_ORIGINS.includes(origin)) {
      return json({ error: 'origin not allowed' }, 403, origin);
    }

    let code = '';
    if (docMatch) code = decodeCode(docMatch[1]);
    else if (listMatch) code = decodeCode(listMatch[1]);
    else code = decodeCode(photoMatch[1]);
    if (!code) return json({ error: 'invalid code' }, 400, origin);

    let photoId = '';
    if (photoMatch) {
      try { photoId = decodeURIComponent(photoMatch[2]); } catch (e) { photoId = ''; }
      if (!PHOTO_ID_RE.test(photoId)) return json({ error: 'invalid photo id' }, 400, origin);
    }

    try {
      await ensureSchema(env);
      if (docMatch) return await handleDoc(request, env, origin, code);
      if (listMatch) {
        if (request.method !== 'GET') return json({ error: 'method not allowed' }, 405, origin);
        return await listPhotos(env, origin, code);
      }
      return await handlePhoto(request, env, origin, code, photoId);
    } catch (e) {
      return json({ error: 'server error' }, 500, origin);
    }
  }
};
