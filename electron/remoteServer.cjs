// LAN remote server for Struct Mobile (OpenCode-style pairing).
//
// The desktop app is the host: it owns the agent loop, sessions and tools.
// The phone is a thin client that pairs with a one-time 6-digit code
// (5-minute expiry, shown in the desktop window), claims a persistent token,
// then drives the desktop over HTTP + SSE on the local network.
//
// Renderer bridge: `deliver(event, payload)` (main -> renderer) and the
// renderer replies on `remote:reply:<requestId>` (see main.cjs pending map).
const http = require('node:http')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const DEFAULT_PORT = 47631
const PAIR_TTL_MS = 5 * 60 * 1000

function lanAddress() {
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces || []) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address
    }
  }
  return '127.0.0.1'
}

function loadTokens(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Array.isArray(raw.tokens) ? raw.tokens : []
  } catch {
    return []
  }
}
function saveTokens(file, tokens) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ tokens }, null, 2))
  } catch {}
}
const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex')

/**
 * @param {{ dataDir: string, deliver: (event: string, payload: any) => void,
 *           request: (type: string, payload: any, timeoutMs?: number) => Promise<any>,
 *           onPairing: (info: any) => void }} opts
 */
function startRemoteServer({ dataDir, deliver, request, onPairing }) {
  const port = Number(process.env.STRUCT_REMOTE_PORT) || DEFAULT_PORT
  const tokenFile = path.join(dataDir, 'remote-tokens.json')
  let tokens = loadTokens(tokenFile) // sha256 hashes of issued phone tokens
  const clients = new Set() // SSE response objects

  let pairCode = null
  let pairExpiresAt = 0
  function rotatePairCode() {
    pairCode = String(crypto.randomInt(0, 1000000)).padStart(6, '0')
    pairExpiresAt = Date.now() + PAIR_TTL_MS
    const info = { code: pairCode, port, host: lanAddress(), expiresAt: pairExpiresAt }
    try { onPairing(info) } catch {}
    return info
  }
  rotatePairCode()

  function broadcast(obj) {
    const frame = `event: ${obj.type}\ndata: ${JSON.stringify(obj)}\n\n`
    for (const res of clients) {
      try { res.write(frame) } catch { clients.delete(res) }
    }
  }

  function json(res, status, body) {
    res.writeHead(status, {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    })
    res.end(JSON.stringify(body))
  }
  function authed(req) {
    const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '')
    if (!m) return false
    const h = hashToken(m[1].trim())
    return tokens.some((t) => crypto.timingSafeEqual(Buffer.from(t), Buffer.from(h)))
  }
  function readBody(req) {
    return new Promise((resolve) => {
      let data = ''
      req.on('data', (c) => { data += c; if (data.length > 2_000_000) req.destroy() })
      req.on('end', () => {
        try { resolve(data ? JSON.parse(data) : {}) } catch { resolve({}) }
      })
      req.on('error', () => resolve({}))
    })
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1')
    if (req.method === 'OPTIONS') return json(res, 204, {})
    try {
      if (url.pathname === '/api/info' && !authed(req)) return json(res, 401, { error: 'unauthorized' })
      if (url.pathname === '/api/info') return json(res, 200, { name: 'Struct', host: lanAddress(), port })

      if (url.pathname === '/pair/claim' && req.method === 'POST') {
        const body = await readBody(req)
        const code = String(body.code || '').replace(/\D/g, '')
        if (!pairCode || Date.now() > pairExpiresAt || code !== pairCode) {
          return json(res, 401, { error: 'invalid or expired pair code' })
        }
        pairCode = null // one-time use
        pairExpiresAt = 0
        const token = crypto.randomBytes(24).toString('hex')
        tokens = [...tokens.slice(-9), hashToken(token)]
        saveTokens(tokenFile, tokens)
        rotatePairCode() // issue the next code for the next device
        return json(res, 200, { token, host: lanAddress(), port })
      }

      if (!authed(req)) return json(res, 401, { error: 'unauthorized' })

      if (url.pathname === '/api/sessions' && req.method === 'GET') {
        return json(res, 200, await request('get-sessions', {}, 15_000))
      }
      const sessionMatch = /^\/api\/sessions\/([^/]+)$/.exec(url.pathname)
      if (sessionMatch && req.method === 'GET') {
        const out = await request('get-session', { sessionId: sessionMatch[1] }, 15_000)
        return json(res, out ? 200 : 404, out || { error: 'session not found' })
      }
      if (url.pathname === '/api/messages' && req.method === 'POST') {
        const body = await readBody(req)
        if (!String(body.text || '').trim()) return json(res, 400, { error: 'text is required' })
        // Phone image attachments: decode data URLs to files under the remote
        // data dir so the desktop agent/media editor can open them by path.
        const attachments = []
        if (Array.isArray(body.images)) {
          const exts = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }
          const dir = path.join(dataDir, 'media')
          try { fs.mkdirSync(dir, { recursive: true }) } catch {}
          for (const [i, img] of body.images.slice(0, 4).entries()) {
            const m = /^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/s.exec(String(img || ''))
            if (!m || m[2].length > 11_000_000) continue // ~8MB decoded cap
            try {
              const name = `phone-${Date.now()}-${i}.${exts[m[1]] || 'png'}`
              const file = path.join(dir, name)
              fs.writeFileSync(file, Buffer.from(m[2], 'base64'))
              attachments.push({ path: file, name })
            } catch {}
          }
        }
        // The renderer acks immediately and streams the turn back over SSE
        // (session-updated / turn-done), so this POST never stays open.
        const out = await request('send', { sessionId: body.sessionId || null, text: String(body.text), attachments }, 15_000)
        return json(res, 200, out)
      }
      if (url.pathname === '/api/pending' && req.method === 'GET') {
        try {
          return json(res, 200, await request('get-pending', {}, 5_000))
        } catch {
          return json(res, 200, { approval: null, question: null })
        }
      }
      if (url.pathname === '/api/interrupt' && req.method === 'POST') {
        deliver('remote:interrupt', {})
        return json(res, 200, { ok: true })
      }
      if (url.pathname === '/api/questions' && req.method === 'POST') {
        const body = await readBody(req)
        deliver('remote:question-answer', { id: body.id, answer: body.answer ?? null })
        return json(res, 200, { ok: true })
      }
      if (url.pathname === '/api/approvals' && req.method === 'POST') {
        const body = await readBody(req)
        deliver('remote:approval-answer', { id: body.id, approved: !!body.approved })
        return json(res, 200, { ok: true })
      }
      if (url.pathname === '/api/events' && req.method === 'GET') {
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive',
          'access-control-allow-origin': '*',
        })
        res.write(`event: ready\ndata: ${JSON.stringify({ type: 'ready' })}\n\n`)
        clients.add(res)
        const ping = setInterval(() => { try { res.write(': ping\n\n') } catch {} }, 25_000)
        req.on('close', () => { clearInterval(ping); clients.delete(res) })
        return
      }
      return json(res, 404, { error: 'not found' })
    } catch (e) {
      return json(res, 500, { error: e instanceof Error ? e.message : String(e) })
    }
  })

  server.on('error', (e) => console.warn('[remote] server unavailable:', e.message))
  server.listen(port, '0.0.0.0', () => {
    console.log(`[remote] Struct Mobile server http://${lanAddress()}:${port} (pair code expires in 5 min)`)
  })

  return {
    rotatePairCode,
    broadcast,
    pairingInfo: () => ({ code: pairCode, port, host: lanAddress(), expiresAt: pairExpiresAt }),
    revokeAllTokens: () => { tokens = []; saveTokens(tokenFile, tokens) },
    close: () => { for (const res of clients) { try { res.end() } catch {} } clients.clear(); server.close() },
  }
}

module.exports = { startRemoteServer, DEFAULT_PORT }
