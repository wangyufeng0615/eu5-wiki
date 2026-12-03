import { GAMES, GAME_LIST, LANG_SET, SITE, entryPath } from '../web/src/shared.js'

const ID_RE = /^[A-Za-z0-9_.-]{1,120}$/
const CATEGORIES = new Set(['correction', 'improvement', 'translation', 'bug', 'other'])
const STATUSES = new Set(['pending', 'approved', 'rejected', 'applied'])
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000
const RATE_LIMIT_MAX = 5

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
}

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, ...extra } })
}

function cleanStr(v, maxLen) {
  if (typeof v !== 'string') return ''
  return v.trim().slice(0, maxLen)
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function isAuthorized(req, env) {
  const secret = env.SUGGESTIONS_ADMIN_TOKEN
  if (!secret) return false
  const auth = req.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ')) return false
  return timingSafeEqual(auth.slice(7).trim(), secret)
}

async function notifyBark(env, item) {
  const barkUrl = env.BARK_URL
  if (!barkUrl) return
  try {
    const base = barkUrl.replace(/\/+$/, '')
    const articleUrl = `${SITE}${entryPath(item.lang, item.game, item.kind, item.entry_id)}`
    const title = `Wiki 建议 · ${item.game.toUpperCase()} ${item.entry_name || item.entry_id}`
    const body = `[${item.category}/${item.lang}] ${item.suggested_text.slice(0, 140)}`
    await fetch(base, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ title, body, url: articleUrl, group: 'lore-wiki' }),
    })
  } catch {
    // Best-effort push; never fail submission on notification error.
  }
}

export async function handleSuggestionsApi(req, env, ctx) {
  const url = new URL(req.url)
  const path = url.pathname

  if (!env.DB) {
    return json({ ok: false, error: 'Database binding not configured' }, 503)
  }

  // Public submission endpoint: POST /_api/suggestions
  if (path === '/_api/suggestions') {
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': SITE,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '86400',
        },
      })
    }
    if (req.method !== 'POST') {
      return json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST, OPTIONS' })
    }

    let body
    try {
      const raw = await req.text()
      if (raw.length > 16384) return json({ ok: false, error: 'Payload too large' }, 413)
      body = JSON.parse(raw)
    } catch {
      return json({ ok: false, error: 'Invalid JSON body' }, 400)
    }

    // Honeypot trap for bots
    if (typeof body?.website === 'string' && body.website.trim().length > 0) {
      return json({ ok: true, id: crypto.randomUUID(), status: 'pending', created_at: new Date().toISOString() }, 201)
    }

    const game = cleanStr(body?.game, 16).toLowerCase()
    const kind = cleanStr(body?.kind, 40)
    const entryId = cleanStr(body?.entry_id, 120)
    const lang = cleanStr(body?.lang, 16).toLowerCase()
    const entryName = cleanStr(body?.entry_name, 160)
    const category = cleanStr(body?.category || 'correction', 24).toLowerCase()
    const suggestedText = cleanStr(body?.suggested_text, 4000)
    const reason = cleanStr(body?.reason, 1000)
    const authorName = cleanStr(body?.author_name, 80)
    const contact = cleanStr(body?.contact, 120)

    if (!GAME_LIST.includes(game)) return json({ ok: false, error: 'Invalid game' }, 400)
    if (!GAMES[game].kinds.includes(kind)) return json({ ok: false, error: 'Invalid kind for game' }, 400)
    if (!ID_RE.test(entryId)) return json({ ok: false, error: 'Invalid entry_id' }, 400)
    if (!LANG_SET.has(lang)) return json({ ok: false, error: 'Invalid lang' }, 400)
    if (!CATEGORIES.has(category)) return json({ ok: false, error: 'Invalid category' }, 400)
    if (suggestedText.length < 5) return json({ ok: false, error: 'suggested_text must be at least 5 characters' }, 400)

    const ip = req.headers.get('CF-Connecting-IP') || 'unknown'
    const ipHash = (await sha256Hex(`${ip}:${env.SUGGESTIONS_ADMIN_TOKEN || 'lore-salt'}`)).slice(0, 32)
    const sinceIso = new Date(Date.now() - RATE_LIMIT_WINDOW_MS).toISOString()
    const rateRow = await env.DB.prepare(
      'SELECT COUNT(*) AS cnt FROM suggestions WHERE ip_hash = ? AND created_at >= ?'
    ).bind(ipHash, sinceIso).first()
    if ((rateRow?.cnt || 0) >= RATE_LIMIT_MAX) {
      return json({ ok: false, error: 'Rate limit exceeded, please try again later' }, 429)
    }

    const now = new Date().toISOString()
    const id = crypto.randomUUID()
    const ua = cleanStr(req.headers.get('User-Agent') || '', 200)

    await env.DB.prepare(
      `INSERT INTO suggestions (
        id, game, kind, entry_id, lang, entry_name, category,
        suggested_text, reason, author_name, contact,
        status, admin_note, ip_hash, user_agent, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', '', ?, ?, ?, ?)`
    ).bind(
      id, game, kind, entryId, lang, entryName, category,
      suggestedText, reason, authorName, contact,
      ipHash, ua, now, now
    ).run()

    ctx.waitUntil(notifyBark(env, {
      id, game, kind, entry_id: entryId, lang, entry_name: entryName, category, suggested_text: suggestedText,
    }))

    return json({ ok: true, id, status: 'pending', created_at: now }, 201)
  }

  // Admin endpoints: /_api/admin/suggestions[/:id]
  if (path === '/_api/admin/suggestions' || path.startsWith('/_api/admin/suggestions/')) {
    if (!isAuthorized(req, env)) {
      return json({ ok: false, error: 'Unauthorized' }, 401, { 'WWW-Authenticate': 'Bearer' })
    }

    if (path === '/_api/admin/suggestions') {
      if (req.method !== 'GET') return json({ ok: false, error: 'Method not allowed' }, 405)
      const status = cleanStr(url.searchParams.get('status') || '', 24).toLowerCase()
      const game = cleanStr(url.searchParams.get('game') || '', 16).toLowerCase()
      const entryId = cleanStr(url.searchParams.get('entry_id') || '', 120)
      const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50))
      const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0)

      const where = []
      const binds = []
      if (status && STATUSES.has(status)) { where.push('status = ?'); binds.push(status) }
      if (game && GAME_LIST.includes(game)) { where.push('game = ?'); binds.push(game) }
      if (entryId) { where.push('entry_id = ?'); binds.push(entryId) }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : ''

      const [listRes, countRes] = await Promise.all([
        env.DB.prepare(
          `SELECT id, game, kind, entry_id, lang, entry_name, category, suggested_text, reason,
                  author_name, contact, status, admin_note, created_at, updated_at
           FROM suggestions ${clause}
           ORDER BY created_at DESC LIMIT ? OFFSET ?`
        ).bind(...binds, limit, offset).all(),
        env.DB.prepare('SELECT status, COUNT(*) AS cnt FROM suggestions GROUP BY status').all(),
      ])

      const counts = { pending: 0, approved: 0, rejected: 0, applied: 0, total: 0 }
      for (const row of countRes.results || []) {
        if (row.status in counts) counts[row.status] = Number(row.cnt)
        counts.total += Number(row.cnt)
      }
      return json({ ok: true, counts, items: listRes.results || [] })
    }

    const id = decodeURIComponent(path.slice('/_api/admin/suggestions/'.length))
    if (!id || id.includes('/')) return json({ ok: false, error: 'Invalid suggestion id' }, 400)

    if (req.method === 'GET') {
      const item = await env.DB.prepare(
        `SELECT id, game, kind, entry_id, lang, entry_name, category, suggested_text, reason,
                author_name, contact, status, admin_note, created_at, updated_at
         FROM suggestions WHERE id = ?`
      ).bind(id).first()
      if (!item) return json({ ok: false, error: 'Not found' }, 404)
      return json({ ok: true, item })
    }

    if (req.method === 'PATCH') {
      let body
      try { body = await req.json() } catch { return json({ ok: false, error: 'Invalid JSON body' }, 400) }
      const sets = []
      const binds = []
      if (body?.status !== undefined) {
        const st = cleanStr(body.status, 24).toLowerCase()
        if (!STATUSES.has(st)) return json({ ok: false, error: 'Invalid status' }, 400)
        sets.push('status = ?'); binds.push(st)
      }
      if (body?.admin_note !== undefined) {
        sets.push('admin_note = ?'); binds.push(cleanStr(body.admin_note, 1000))
      }
      if (!sets.length) return json({ ok: false, error: 'No updatable fields provided' }, 400)
      const now = new Date().toISOString()
      sets.push('updated_at = ?'); binds.push(now, id)

      const res = await env.DB.prepare(`UPDATE suggestions SET ${sets.join(', ')} WHERE id = ?`).bind(...binds).run()
      if (!res.meta?.changes) return json({ ok: false, error: 'Not found' }, 404)
      const item = await env.DB.prepare(
        `SELECT id, game, kind, entry_id, lang, entry_name, category, suggested_text, reason,
                author_name, contact, status, admin_note, created_at, updated_at
         FROM suggestions WHERE id = ?`
      ).bind(id).first()
      return json({ ok: true, item })
    }

    if (req.method === 'DELETE') {
      const res = await env.DB.prepare('DELETE FROM suggestions WHERE id = ?').bind(id).run()
      if (!res.meta?.changes) return json({ ok: false, error: 'Not found' }, 404)
      return json({ ok: true, deleted: id })
    }

    return json({ ok: false, error: 'Method not allowed' }, 405)
  }

  return json({ ok: false, error: 'Not found' }, 404)
}
