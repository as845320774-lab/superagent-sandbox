import assert from 'node:assert/strict'
import test from 'node:test'
import { act, chooseRoom, createGame, gameConfig, quote, tick, type Command, type Game, type Kind } from '../game'

function room(funded = false) {
  const g = createGame(5)
  if (funded) {
    g.players[0].gold = 1_000_000
    g.players[0].power = 1_000_000
  }
  assert.equal(chooseRoom(g, '10_11'), '')
  return g
}

const build = (kind: Kind, slot = 1): Command => ({ action: 'build', kind, slot })
const upgrade = (slot: number): Command => ({ action: 'upgrade', slot })
const sell = (slot: number): Command => ({ action: 'sell', slot })
const repair: Command = { action: 'repair', slot: -1 }
const run = (g: Game, cmd: Command) => assert.equal(act(g, cmd), '')
function reject(g: Game, cmd: Command, expected: RegExp) {
  const before = structuredClone(g)
  const message = quote(g, cmd).error
  assert.match(message, expected)
  assert.equal(act(g, cmd), message)
  assert.deepEqual(g, before)
}

test('入住房间前不产出、不扣款，选房互斥，开局资源和一级床门对应配置快照', () => {
  const c = structuredClone(gameConfig)
  c.buildings.door[0].hp = 60
  const g = createGame(1, c)
  c.buildings.door[0].hp = 90
  const p = g.players[0]
  assert.equal(g.config.roomIds.length, 12)
  assert.equal(g.players.length, 6)
  tick(g, 50)
  reject(g, build('at'), /上床/)
  reject(g, upgrade(-1), /上床/)
  assert.deepEqual([p.gold, p.power, p.slots[0]], [0, 0, null])
  assert.ok(chooseRoom(g, 'X9'))
  assert.match(chooseRoom(g, g.players[1].room!), /占用/)
  const free = g.config.roomIds.find((id) => id !== g.players[1].room)!
  assert.equal(chooseRoom(g, free), '')
  assert.deepEqual([p.doorHp, p.door.level, p.slots[0]?.level, p.locked], [60, 1, 1, true])
  assert.ok(chooseRoom(g, '18_7'))
  assert.equal(p.room, free)
  tick(g, 9)
  assert.equal(p.gold, 0)
  tick(g)
  assert.equal(p.gold, 1)
})

test('锁门后才能建造：进入房间但未锁门时拒绝一切建造、升级、修复和拆除', () => {
  const g = createGame(7)
  const p = g.players[0]
  p.gold = 1_000_000
  p.power = 1_000_000
  p.room = '10_11' // 已进房但还没上床，房门未上锁
  assert.equal(p.locked, false)
  reject(g, build('at'), /锁门/)
  reject(g, build('game'), /锁门/)
  reject(g, upgrade(-1), /锁门/)
  reject(g, repair, /锁门/)
  p.room = null
  assert.equal(chooseRoom(g, '10_11'), '')
  assert.equal(p.locked, true)
  run(g, build('at'))
})

test('五类建筑逐级扣目标价，封顶后无副作用，累计与 §8.15.3 校对', () => {
  const g = room(true)
  const p = g.players[0]
  // 成本期望使用 PRD 合计值，防止测试与被测代码同时引用错误的抽取数据。
  const checks: [Kind, number, number, number, number][] = [
    ['door', -1, 13, 65521, 2033],
    ['bed', 0, 10, 12775, 241],
    ['game', 1, 10, 204600, 0],
    ['mine', 2, 5, 0, 11392],
    ['at', 3, 13, 130937, 4065],
  ]
  for (const [kind, slot, max, gold, power] of checks) {
    const initial = [p.gold, p.power]
    for (let i = slot > 0 ? 1 : 2; i <= max; i++) {
      const cmd = i === 1 ? build(kind, slot) : upgrade(slot)
      const info = quote(g, cmd).next!
      const before = [p.gold, p.power]
      assert.equal(info.level, i)
      run(g, cmd)
      assert.deepEqual([before[0] - p.gold, before[1] - p.power], [info.gold, info.power])
    }
    assert.deepEqual([initial[0] - p.gold, initial[1] - p.power], [gold, power], kind)
    reject(g, upgrade(slot), /已满级/)
  }
  assert.equal(p.doorHp, 40960)
  assert.equal(g.config.buildings.bed[6].goldPerSec, 65)
  assert.equal(g.config.buildings.at[12].attack, 16384)
})

test('金币、电与位置校验失败无副作用，不能建造第二张床、第二扇门', () => {
  const g = room()
  reject(g, build('at'), /金币不足/)
  reject(g, build('mine'), /闪电不足/)
  reject(g, build('game'), /金币不足/)
  reject(g, build('at', g.players[0].slots.length), /位置无效/)
  reject(g, build('game', 0), /已有/)
  reject(g, build('bed'), /不可建造/)
  reject(g, build('door'), /不可建造/)
  reject(g, upgrade(1), /没有建筑/)
  reject(g, sell(0), /不可拆/)
  reject(g, sell(-1), /不可拆/)
  g.players[0].gold = 1_000_000
  for (let i = 1; i < 6; i++) run(g, upgrade(-1))
  reject(g, upgrade(-1), /闪电不足/)
})

test('床等级受门限制，炮台受游戏机等级限制，每个前置逐一校验', () => {
  const g = room(true)
  const p = g.players[0]
  for (const [slot, prereqs] of [
    [0, [0, 0, 0, 2, 0, 5, 0, 8, 10, 11, 12]],
    [1, [0, 0, 0, 0, 0, 1, 0, 2, 0, 3, 4, 5, 6, 0]],
  ] as const) {
    if (slot) run(g, build('at'))
    for (let i = 2; i < prereqs.length; i++) {
      const need = prereqs[i]
      if (need) {
        reject(g, upgrade(slot), new RegExp('需要：' + (slot ? '游戏机' : '门') + ' Lv[.]' + need))
        if (slot && !p.slots[2]) run(g, build('game', 2))
        const prerequisite = slot ? p.slots[2]! : p.door
        while (prerequisite.level < need) run(g, upgrade(slot ? 2 : -1))
      }
      run(g, upgrade(slot))
    }
  }
})

test('床与矿每秒结算，游戏机一级每两秒、二级起每秒，拆除即停产', () => {
  const g = room(true)
  const p = g.players[0]
  run(g, build('game'))
  run(g, build('mine', 2))
  const { gold, power } = p
  assert.equal(p.slots[1]?.lastYieldMs, -1)
  tick(g, 9)
  assert.deepEqual([p.gold, p.power], [gold, power])
  tick(g)
  assert.deepEqual([p.gold, p.power], [gold + 9, power])
  tick(g, 10)
  assert.deepEqual([p.gold, p.power], [gold + 18, power + 1])
  assert.equal(p.slots[1]?.lastYieldMs, 2000)
  run(g, upgrade(1))
  run(g, upgrade(0))
  tick(g, 9)
  assert.equal(p.power, power + 1)
  tick(g)
  assert.deepEqual([p.gold, p.power], [gold + 28 - 400 - 25, power + 3])
  run(g, sell(1))
  run(g, sell(2))
  const before = p.gold
  tick(g, 20)
  assert.deepEqual([p.gold, p.power], [before + 4, power + 3 + 65])
})

test('拆除按当前级双币分别退，65 折半为 32、128 折半特殊退 65', () => {
  const g = room(true)
  const p = g.players[0]
  run(g, build('game', 2))
  run(g, upgrade(2))
  for (const [level, gold, power] of [
    [4, 32, 0],
    [7, 512, 16],
    [8, 1024, 32],
  ]) {
    run(g, build('at'))
    for (let i = 1; i < level; i++) run(g, upgrade(1))
    const before = [p.gold, p.power]
    run(g, sell(1))
    assert.deepEqual([p.gold - before[0], p.power - before[1]], [gold, power])
    reject(g, sell(1), /没有建筑/)
  }
  run(g, build('mine'))
  const power = p.power
  run(g, sell(1))
  assert.equal(p.power - power, 65)
})

test('顶配游戏机和钻石矿单房上限 1，拆掉亦需等待原有 60 秒冷却', () => {
  for (const [kind, max] of [
    ['game', 10],
    ['mine', 4],
  ] as const) {
    const g = room(true)
    g.config.prepareMs = 90000
    for (const slot of [1, 2]) {
      run(g, build(kind, slot))
      for (let i = 1; i < max - 1; i++) run(g, upgrade(slot))
    }
    run(g, upgrade(1))
    reject(g, upgrade(2), /上限/)
    run(g, sell(1))
    reject(g, upgrade(2), /冷却中 · 60秒/)
    tick(g, 599)
    reject(g, upgrade(2), /冷却中 · 1秒/)
    tick(g)
    run(g, upgrade(2))
  }
})

test('手动修复五秒内分二十次回复一半，冷却二十秒，升级立即回满', () => {
  const g = room(true),
    p = g.players[0]
  reject(g, repair, /满血/)
  p.doorHp = 2
  run(g, repair)
  reject(g, repair, /修复中/)
  tick(g, 2)
  assert.equal(p.doorHp, 2)
  tick(g)
  assert.equal(p.doorHp, 3.25)
  tick(g, 47)
  assert.equal(p.doorHp, 27)
  reject(g, repair, /冷却中 · 15秒/)
  tick(g, 150)
  run(g, repair)
  run(g, upgrade(-1))
  assert.deepEqual([p.doorHp, p.repairEndMs], [80, 0])
  p.doorHp = 0
  reject(g, repair, /被摧毁/)
  reject(g, upgrade(-1), /被摧毁/)
})
