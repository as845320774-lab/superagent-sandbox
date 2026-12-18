import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gameConfig } from '../game'
import { metaConfig, parseCommand, RuleError, validId, type Command } from '../shared'
import { Store } from './store'

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/app.css', ['app.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/offline.js', ['offline.js', 'text/javascript']],
])

const actions = new Map<string, Command['type'][]>([
  ['PUT /profile', ['settings','buy','equip','consume','task']],
  ['POST /matches', ['match']],
  ['POST /shop/purchase', ['shop']],
  ['POST /coins/purchase', ['payment']],
])

function json(res: ServerResponse, data: unknown, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

async function readCommand(req: IncomingMessage) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RuleError(400, 'INVALID_CONTENT_TYPE', '请使用 JSON 请求')
  }
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length
    if (length > 16384) {
      req.resume()
      throw new RuleError(400, 'BODY_TOO_LARGE', '请求内容过长')
    }
    chunks.push(chunk)
  }
  let payload: unknown
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RuleError(400, 'INVALID_JSON', '请求格式有误')
  }
  return parseCommand(payload)
}

function notFound(): never {
  throw new RuleError(404, 'NOT_FOUND', '未找到该资源')
}

async function api(store: Store, path: string, req: IncomingMessage, res: ServerResponse) {
  const route = req.method + ' ' + path
  const device = req.headers['x-device-id']
  const serverTime = new Date().toISOString()
  switch (route) {
    case 'GET /health':
      return json(res, { ok: true, version: metaConfig.version })
    case 'GET /bootstrap':
      return json(res, { ...metaConfig, game: gameConfig, serverTime })
    case 'GET /announcements':
      return json(res, { announcements: metaConfig.announcements, welcome: metaConfig.welcome })
    case 'GET /coin-packages':
      return json(res, { packs: metaConfig.packs })
    case 'GET /shop': {
      const profile = validId(device) ? store.profile(device) : undefined
      return json(res, { items: metaConfig.shop.map((s) => ({ ...s, owned: profile?.inventory[s.id] ?? 0 })) })
    }
    case 'GET /leaderboard':
      return json(res, { rows: store.leaderboard(validId(device) ? device : undefined), updatedAt: serverTime })
  }

  const allowed = actions.get(route)
  if (!allowed && !['GET /profile', 'GET /matches', 'GET /purchases'].includes(route)) return notFound()
  if (!validId(device)) throw new RuleError(400, 'INVALID_DEVICE', '需要有效的设备编号')
  switch (route) {
    case 'GET /profile':
      return json(res, { profile: store.profile(device) })
    case 'GET /matches':
      return json(res, { matches: store.matches(device) })
    case 'GET /purchases':
      return json(res, { purchases: store.purchases(device) })
  }

  const command = await readCommand(req)
  if (!allowed?.includes(command.type)) throw new RuleError(400, 'WRONG_ACTION', '接口与操作类型不匹配')
  const result = store.submit(device, command)
  // 任务单要求重复购买道具返回 4xx；仍附最新档案供断线重试后确认已入库。
  if (command.type === 'shop' && result.repeated) {
    return json(res, { ...result, code: 'DUPLICATE_PURCHASE', message: '该订单已完成' }, 409)
  }
  return json(res, result)
}

export function createApp({ dataDir, webDir = 'dist/web' }: { dataDir: string; webDir?: string }) {
  const store = new Store(dataDir)
  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    try {
      const path = (req.url || '/').split('?')[0]
      if (path.startsWith('/api/v1/')) return await api(store, path.slice('/api/v1'.length), req, res)
      const asset = assets.get(path)
      if (!asset || (req.method !== 'GET' && req.method !== 'HEAD')) return notFound()
      const [file, mime] = asset
      const body = await readFile(join(webDir, file))
      res.writeHead(200, { 'Content-Type': mime + '; charset=utf-8', 'Cache-Control': 'no-cache' })
      res.end(body)
    } catch (err) {
      if (err instanceof RuleError) return json(res, { code: err.code, message: err.message }, err.status)
      console.error('猛鬼敲门服务内部错误', err)
      json(res, { code: 'INTERNAL', message: '服务暂时不可用，请稍后再试' }, 500)
    }
  })
  server.on('close', () => store.close())
  return server
}
