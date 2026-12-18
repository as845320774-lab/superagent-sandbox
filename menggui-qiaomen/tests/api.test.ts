import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { createApp } from '../server/app'
import { Archive } from '../web/archive'
import { gameConfig } from '../game'
import { applyCommand, metaConfig, newProfile, rewardFor, type Purchase } from '../shared'

async function fixture(t: TestContext) {
  mkdirSync('.qa', { recursive: true })
  const dataDir = mkdtempSync(join('.qa', 'api-'))
  let app = createApp({ dataDir, webDir: 'web' })
  let origin = ''
  async function start() {
    app.listen(0, '127.0.0.1')
    await once(app, 'listening')
    const address = app.address()
    assert(address && typeof address !== 'string')
    origin = 'http://127.0.0.1:' + address.port
  }
  async function stop() {
    await new Promise<void>((resolve) => app.close(() => resolve()))
  }
  t.after(async () => {
    if (app.listening) await stop()
    rmSync(dataDir, { recursive: true, force: true })
  })
  await start()

  const raw = (path: string, init?: RequestInit) => fetch(origin + path, init)
  const call = async (route: string, payload?: unknown, status = 200, device = 'device_A') => {
    const [method, path] = route.split(' ')
    const response = await raw('/api/v1/' + path, {
      method,
      headers: { 'X-Device-Id': device, 'Content-Type': 'application/json' },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    })
    const result = await response.json()
    assert.equal(response.status, status, route + ': ' + JSON.stringify(result))
    return result
  }
  const restart = async () => {
    await stop()
    app = createApp({ dataDir, webDir: 'web' })
    await start()
  }
  return { raw, call, restart }
}

const match = { type: 'match', matchId: 'match-1', win: true, durationSec: 100 }
const payment = { type: 'payment', id: 'payment-1', packId: 'small', confirmed: true }
const order = { type: 'shop', id: 'order-1', sku: 'repair' }

test('启动配置与离线数据同源，静态白名单、版本、公告与健康检查可用', async (t) => {
  const { raw, call } = await fixture(t)
  assert.deepEqual(await call('GET health'), { ok: true, version: metaConfig.version })
  const { serverTime, game, ...meta } = await call('GET bootstrap')
  assert.ok(Number.isFinite(Date.parse(serverTime)))
  assert.deepEqual(game, gameConfig)
  assert.deepEqual(meta, metaConfig)
  assert.deepEqual((await call('GET announcements')).announcements, meta.announcements)
  assert.deepEqual((await call('GET coin-packages')).packs, meta.packs)
  assert.deepEqual(
    meta.shop.map((s: { price: number }) => s.price),
    [50, 50, 10, 0, 0, 0, 20, 50, 30, 10, 0, 30, 0, 100, 0, 30],
  )
  assert.equal(
    meta.characters.reduce((n: number, c: { skins: unknown[] }) => n + c.skins.length, 0),
    42,
  )
  assert.match(await (await raw('/')).text(), /<title>猛鬼敲门<\/title>/)
  assert.equal((await raw('/index.html')).status, 200)
  assert.match((await raw('/offline.js')).headers.get('Content-Type')!, /javascript/)
  assert.equal((await raw('/server/app.ts')).status, 404)
  assert.equal((await raw('/data/猛鬼敲门.sqlite')).status, 404)
})

test('设备档案设置与 42 槽皮肤，碎片扣除、切换、重复和不足', async (t) => {
  const { call } = await fixture(t)
  const initial = newProfile()
  assert.deepEqual((await call('GET profile')).profile, initial)
  const pref = { type: 'settings', id: 'pref', sound: false, music: true }
  await call('PUT profile', pref)
  const skin = { type: 'buy', id: 'skin', character: 0, skin: 1 }
  await call('PUT profile', { ...skin, type: 'equip' }, 409)
  await call('PUT profile', skin, 409)
  const result = applyCommand({ ...initial, skinFragments: 99 }, { ...skin, type: 'buy' })
  assert.equal(result.profile.skinFragments, 99 - 30)
  assert.equal(result.profile.selectedSkins[0], 1)
  assert.deepEqual(result.profile.ownedSkins[0], [0, 1])
  assert.throws(() => applyCommand(result.profile, { ...skin, type: 'buy' }), /已拥有/)
  await call('PUT profile', { ...skin, id: 'too-expensive', skin: 6 }, 409)
  const equip = { type: 'equip', id: 'swap', character: 1, skin: 0 }
  await call('PUT profile', equip, 409)
  await call('POST matches', match)
  await call('PUT profile', equip)
  await call('PUT profile', { ...pref, sound: true }, 409)
  const saved = (await call('GET profile')).profile
  assert.equal(saved.selectedCharacter, 1)
  assert.equal(saved.settings.sound, false)
  assert.equal(saved.skinFragments, 0)
  assert.equal(saved.revision, 3)
  assert.deepEqual((await call('GET profile', undefined, 200, 'device_B')).profile, initial)
})

test('胜利奖励使用基础值与时长公式，失败固定安慰奖，数值上限保护原对象', () => {
  assert.deepEqual(
    [0, 209, 210, 300, 330, 400].map((s) => rewardFor(true, s)),
    [10, 10, 16, 19, 20, 20],
  )
  assert.equal(rewardFor(false, 330), 10)
  const profile = newProfile()
  profile.ghostCoin = 2_147_483_647
  assert.throws(
    () => applyCommand(profile, { type: 'payment', id: 'test', confirmed: true, packId: 'small' }),
    /超出范围/,
  )
  assert.equal(profile.ghostCoin, 2_147_483_647)
})

test('对局并发幂等和同键冲突，返回原奖励及最新余额，世界榜仅统计已结算设备', async (t) => {
  const { call } = await fixture(t)
  assert.deepEqual((await call('GET leaderboard')).rows, [])
  const attempts = await Promise.all(Array.from({ length: 5 }, () => call('POST matches', match)))
  assert.equal(attempts.filter((r) => !r.repeated).length, 1)
  assert.ok(attempts.every((r) => r.profile.ghostCoin === 10 && r.reward === 10))
  await call('POST matches', { ...match, win: false }, 409)
  const loss = { ...match, win: false, matchId: 'loss' }
  assert.equal((await call('POST matches', loss)).reward, 10)
  const replay = await call('POST matches', loss)
  assert.deepEqual([replay.repeated, replay.reward, replay.profile.ghostCoin], [true, 10, 20])
  await call('POST matches', { ...match, durationSec: 300, matchId: 'dawn' })
  const retry = await call('POST matches', { durationSec: 100, win: true, matchId: 'match-1', type: 'match' })
  assert.equal(retry.profile.ghostCoin, 39)
  assert.equal(retry.reward, 10)
  assert.deepEqual(retry.profile.stats, { games: 3, wins: 2 })
  const history = (await call('GET matches')).matches
  assert.deepEqual(
    history.map((m: { reward: number }) => m.reward),
    [19, 10, 10],
  )
  assert.equal(history[1].win, false)
  await call('POST matches', match, 200, 'device_B')
  const board = await call('GET leaderboard', undefined, 200, 'device_B')
  assert.ok(Number.isFinite(Date.parse(board.updatedAt)))
  assert.equal(board.rows.length, 2)
  assert.equal(board.rows[0].wins, 2)
  assert.equal(board.rows[1].me, true)
  assert.ok(!JSON.stringify(board).includes('device_A'))
})

test('模拟支付校验、并发幂等、冲突与档位入账，重启后账本和余额保持', async (t) => {
  const { call, restart } = await fixture(t)
  await call('POST coins/purchase', { ...payment, confirmed: false }, 400)
  await call('POST coins/purchase', { ...payment, packId: 'unknown' }, 404)
  await call('POST coins/purchase', { ...payment, coins: 1000 }, 400)
  await call('POST coins/purchase', { ...payment, priceFen: -1 }, 400)
  const attempts = await Promise.all([
    call('POST coins/purchase', payment),
    call('POST coins/purchase', payment),
  ])
  assert.equal(attempts.filter((r) => r.repeated).length, 1)
  assert.ok(attempts.every((r) => r.profile.ghostCoin === 60))
  await call('POST coins/purchase', { ...payment, packId: 'large' }, 409)
  await call('POST coins/purchase', { ...payment, id: 'payment-2', packId: 'large' })
  await restart()
  const retry = await call('POST coins/purchase', payment)
  assert.equal(retry.profile.ghostCoin, 360)
  assert.equal(retry.repeated, true)
  const { purchases } = await call('GET purchases')
  assert.deepEqual(
    purchases.map((p: Purchase) => [p.coins, p.productId, p.priceFen]),
    [
      [300, 'large', 3000],
      [60, 'small', 600],
    ],
  )
  assert.deepEqual((await call('GET purchases', undefined, 200, 'device_B')).purchases, [])
})

test('商店余额不足、重复、非法商品均不扣款，库存及购买记录在重启后可查', async (t) => {
  const { call, restart } = await fixture(t)
  assert.equal((await call('POST shop/purchase', order, 409)).message, '猛鬼币不足')
  await call('POST shop/purchase', { ...order, sku: 'constructor' }, 404)
  await call('POST shop/purchase', { ...order, price: 0 }, 400)
  assert.deepEqual((await call('GET profile')).profile, newProfile())
  assert.deepEqual((await call('GET purchases')).purchases, [])
  await call('POST matches', match)
  const purchase = await call('POST shop/purchase', order)
  assert.equal(purchase.profile.ghostCoin, 0)
  assert.equal(purchase.profile.inventory.repair, 11)
  await call('POST coins/purchase', payment)
  await call('POST shop/purchase', { ...order, sku: 'dice', id: 'no-price' }, 409)
  await call('POST shop/purchase', { ...order, id: 'second' })
  await call('POST shop/purchase', { ...order, sku: 'ice' }, 409)
  await call('POST shop/purchase', { ...order, sku: 'ice', id: 'ice-1' })
  await restart()
  const retry = await call('POST shop/purchase', order, 409)
  assert.equal(retry.repeated, true)
  assert.equal(retry.profile.ghostCoin, 20)
  assert.equal((await call('GET shop')).items.find((s: { id: string }) => s.id === 'repair').owned, 12)
  assert.deepEqual(retry.profile.inventory, { ...purchase.profile.inventory, repair: 12, ice: 2 })
  assert.deepEqual(
    (await call('GET purchases')).purchases.map((p: Purchase) => p.coins),
    [-30, -10, 60, -10],
  )
  assert.equal((await call('GET matches')).matches.length, 1)
})

test('拒绝非法设备、损坏 JSON、超长请求、错路由和客户端覆盖档案或奖励', async (t) => {
  const { raw, call } = await fixture(t)
  assert.equal((await raw('/api/v1/profile')).status, 400)
  await call('GET profile', undefined, 400, 'x/y')
  await call('GET unknown', undefined, 404)
  for (const body of ['{', ''.padEnd(17000, 'x')]) {
    const res = await raw('/api/v1/profile', {
      method: 'PUT',
      headers: { 'X-Device-Id': 'device_A', 'Content-Type': 'application/json' },
      body,
    })
    assert.equal(res.status, 400)
  }
  for (const payload of [
    null,
    [],
    { ghostCoin: -1 },
    { type: 'buy', id: 'k', skin: 8, character: 0 },
    { type: 'settings', id: 'k', music: 0, sound: true },
    payment,
  ]) {
    await call('PUT profile', payload, 400)
  }
  for (const override of [
    { reward: 999 },
    { matchId: '' },
    { win: 1 },
    { durationSec: -1 },
    { durationSec: 0.5 },
    { durationSec: 86401 },
  ]) {
    await call('POST matches', { ...match, ...override }, 400)
  }
  assert.deepEqual((await call('GET profile')).profile, newProfile())
})

test('本机档案断网结算、刷新补传，服务端已入账但回执丢失时复用订单号', async (t) => {
  const { raw, restart } = await fixture(t)
  const data = new Map<string, string>()
  const local = {
    getItem(key: string) {
      return data.get(key) ?? null
    },
    setItem(key: string, value: string) {
      data.set(key, value)
    },
  }
  let disconnected = true
  let loseResponse = false
  const network: typeof fetch = async (url, init) => {
    if (disconnected) throw new Error('断网')
    const response = await raw(String(url), init)
    if (loseResponse) {
      await response.text()
      throw new Error('回执丢失')
    }
    return response
  }
  const offline = new Archive(local, network)
  await offline.start()
  assert.equal(offline.offline, true)
  offline.commit({ type: 'match', matchId: 'offline-win', win: true, durationSec: 300 })
  offline.commit({ type: 'settings', id: 'pref', music: false, sound: true })
  offline.commit({ type: 'equip', id: 'outfit', character: 1, skin: 0 })
  await offline.sync()
  assert.equal(offline.count, 3)
  assert.equal(offline.profile.ghostCoin, 19)
  disconnected = false
  const restored = new Archive(local, network)
  await restored.start()
  assert.equal(restored.count, 0)
  assert.equal(restored.offline, false)
  assert.deepEqual(restored.profile, offline.profile)
  assert.equal((await restored.request<{ matches: unknown[] }>('matches')).matches.length, 1)
  assert.equal(restored.profile.settings.music, false)
  assert.equal(restored.profile.selectedCharacter, 1)

  loseResponse = true
  await assert.rejects(restored.checkout({ type: 'payment', id: 'pay', packId: 'small', confirmed: true }))
  assert.equal(restored.waiting, true)
  assert.equal(restored.profile.ghostCoin, 19)
  await assert.rejects(restored.checkout({ type: 'payment', id: 'again', packId: 'small', confirmed: true }))
  await restart()
  loseResponse = false
  const recovered = new Archive(local, network)
  await recovered.start()
  assert.equal(recovered.profile.ghostCoin, 79)
  assert.equal(recovered.waiting, false)

  loseResponse = true
  await assert.rejects(recovered.checkout({ type: 'shop', id: 'repair-1', sku: 'repair' }))
  assert.equal(recovered.profile.inventory.repair, 10)
  loseResponse = false
  await recovered.sync()
  assert.equal(recovered.profile.ghostCoin, 69)
  assert.equal(recovered.profile.inventory.repair, 11)
  assert.equal(recovered.count, 0)
  assert.equal((await recovered.request<{ purchases: Purchase[] }>('purchases')).purchases.length, 2)
})

test('任务和建造消耗跨重试各入账一次，超过新手期拒绝奖励', async (t) => {
  const { call } = await fixture(t)
  const task = { type: 'task', step: 1, id: 'first' }
  const use = { type: 'consume', sku: 'dice', id: 'box' }
  await call('PUT profile', { ...task, step: 2 }, 409)
  await call('PUT profile', task)
  assert.equal((await call('PUT profile', task)).profile.ghostCoin, 5)
  await call('PUT profile', { ...task, id: 'other' }, 409)
  await call('PUT profile', use)
  assert.equal((await call('PUT profile', use)).profile.inventory.dice, 2)
  await call('PUT profile', { ...use, id: 'extra', amount: 2 }, 400)
  for (let n = 1; n <= 3; n++) await call('POST matches', { ...match, win: false, matchId: 'lose' + n })
  await call('PUT profile', { ...task, id: 'late', step: 2 }, 409)
  assert.equal((await call('GET profile')).profile.ghostCoin, 35)
})
