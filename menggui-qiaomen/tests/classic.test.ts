import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  act,
  chooseRoom,
  classicMap,
  createGame,
  doorPos,
  drops,
  gameConfig,
  layout,
  quote,
  route,
  tick,
  taskComplete,
  tasks,
} from '../game'
import { random } from '../game/combat'
import { newProfile, applyCommand, characterState, metaConfig } from '../shared'
import { Session } from '../web/session'

test('首日按胜局选图，后续默认 map0。每图六人和四个猎梦者起点都能到达每张床及门', () => {
  for (const [i, id] of [26, 2, 22, 1, 23, 5, 6, 0].entries()) {
    const c = classicMap(gameConfig, i, i !== 7)
    const m = layout(c.floor)
    assert.equal(c.floor.id, 'map' + id)
    assert.equal(m.rooms.length, [12, 14, 16, 12, 12, 12, 13, 12][i])
    assert.equal(new Set(m.rooms.map((r) => r.doorX + '-' + r.doorY)).size, m.rooms.length)
    for (const r of m.rooms) {
      for (const p of m.starts)
        assert.ok(route(m, p, r.bed, r.id).some((q) => q.x === r.doorX && q.y === r.doorY))
      for (const p of m.spawns) assert.ok(route(m, p, { x: r.doorX, y: r.doorY }).length)
    }
    for (let seed = 1; seed <= 5; seed++) {
      const s = new Session('walk', seed, c)
      tick(s.game, 300)
      const ids = s.game.players.slice(1).map((p) => p.room)
      assert.ok(ids.every(Boolean))
      assert.equal(new Set(ids).size, 5)
      for (const p of s.game.players.slice(1)) assert.ok(p.slots[s.game.furniture[p.room!].slot])
    }
  }
  assert.equal(classicMap(gameConfig, 7, true).floor.id, 'map26')
})

function ready() {
  const g = createGame(42, classicMap(gameConfig, 0, true))
  chooseRoom(g, '10_11')
  const p = g.players[0]
  Object.assign(p, { inventory: newProfile().inventory, power: 5000, gold: 10000 })
  return { g, p, h: g.ghost }
}

test('普通入口 dbb 炮价和直接建矿各档均按配置预检和扣款', () => {
  const { g, p } = ready()
  assert.deepEqual(
    g.config.buildings.at.map((r) => r.gold),
    [8, 16, 40, 88, 176, 440, 968, 2420, 4840, 9680, 21296, 42592, 106480],
  )
  const cmd = { action: 'build', kind: 'mine', slot: 2, level: 4 } as const
  assert.equal(quote(g, cmd).next?.power, 4096)
  assert.equal(act(g, cmd), '')
  assert.equal(p.power, 904)
  assert.match(act(g, { ...cmd, slot: 1 }), /上限/)
  assert.match(act(g, { ...cmd, slot: 1, level: 5 }), /不可建造/)
  assert.match(act(g, { action: 'build', slot: 1, kind: 'grave' }), /不可建造/)
})
test('十一条任务使用上床、床门等级、炮台和游戏机数量、高压水枪及矿判定', () => {
  const { g, p } = ready()
  assert.equal(tasks.length, 11)
  assert.ok(taskComplete(p, 0))
  assert.ok(!taskComplete(p, 1))
  p.door.level = 8
  p.slots[0]!.level = 7
  for (const [i, kind] of (['game', 'game', 'at', 'at', 'mine'] as const).entries()) {
    assert.equal(act(g, { action: 'build', kind, slot: i + 1 }), '')
  }
  assert.ok(!taskComplete(p, 9))
  p.slots[3]!.level = 5
  assert.ok(tasks.every((_, i) => taskComplete(p, i)))
  assert.equal(new Session('4', 1, gameConfig, {}, 3).mission, undefined)
  let user = newProfile()
  for (let step = 1; step < tasks.length; step++)
    user = applyCommand(user, { type: 'task', id: 't' + step, step }).profile
  assert.equal(user.ghostCoin, 50)
  assert.throws(() => applyCommand(user, { type: 'task', id: 'again', step: 1 }))
})

test('六角色领取受局数约束，换肤不能绕过，重复装备不重复扣费', () => {
  let p = newProfile()
  for (let n = 0; n <= 5; n++) {
    for (const [i, min] of [0, 1, 2, 5].entries()) {
      if (!i) continue
      const equip = { type: 'equip', id: 'e' + i, character: i, skin: 0 } as const
      if (n < min) {
        assert.throws(() => applyCommand(p, equip))
        assert.equal(characterState(p, i), '第' + min + '局解锁')
      } else if (n === min) {
        assert.equal(characterState(p, i), '领取')
        p = applyCommand(p, equip).profile
        assert.equal(characterState(p, i), '使用中')
        assert.deepEqual(applyCommand(p, equip).profile.claimed, p.claimed)
      }
    }
    p = applyCommand(p, { type: 'match', matchId: 'm' + n, win: false, durationSec: 30 }).profile
  }
  assert.equal(p.ghostCoin, 60)
  assert.equal(characterState(p, 4), '未开放')
  assert.equal(metaConfig.shop.length, 16)
  assert.equal(p.inventory.repair, 10)
  assert.equal(p.inventory.dice, 3)
})
test('修勾魔盒 37 项公示权重合计 10000，每件可落格，四档逐次扣费且失败不耗库存', () => {
  const { g, p } = ready()
  const seen = new Set()
  assert.equal(
    drops.reduce((n, d) => n + d.weight, 0),
    10000,
  )
  for (const d of drops) assert.ok(g.config.buildings[d.kind as keyof typeof g.config.buildings][d.level - 1])
  const cmd = { action: 'build', kind: 'dice', slot: 1 } as const
  p.gold = 9
  assert.match(act(g, cmd), /金币不足/)
  assert.equal(p.inventory.dice, 3)
  p.gold = 350
  p.power = 35
  p.inventory.dice = 5
  for (let seed = 0; seed < 2000 && seen.size < 37; seed++) {
    g.rng = seed
    let n = Math.floor(random(g) * 10000)
    const expected = drops.find((d) => (n -= d.weight) < 0)!
    if (seen.has(expected)) continue
    seen.add(expected)
    g.rng = seed
    const copy = structuredClone(g)
    assert.equal(act(copy, cmd), '')
    const b = copy.players[0].slots[1]!
    assert.deepEqual([b.kind, b.level], [expected.kind, expected.level])
  }
  assert.equal(seen.size, 37)
  for (const [i, cost] of [
    [10, 0],
    [40, 5],
    [100, 10],
    [200, 20],
  ].entries()) {
    const c = { ...cmd, slot: i + 1 }
    const row = quote(g, c).next!
    assert.deepEqual([row.gold, row.power], cost)
    assert.equal(act(g, c), '')
  }
  assert.deepEqual([p.gold, p.power, p.inventory.dice], [0, 0, 1])
  assert.match(act(g, { ...cmd, slot: 5 }), /上限/)
})
test('连挠加速和狂暴、能量罩、诱捕及撤退时追击', () => {
  const { g, p, h } = ready()
  tick(g, 300)
  Object.assign(h, doorPos(g.config, p), {
    phase: 'attack',
    target: 0,
    phaseStartMs: g.elapsedMs,
    rageReady: 31000,
    nextThinkMs: 90000,
  })
  p.doorHp = 16
  assert.equal(act(g, { action: 'build', kind: 'energyhood', slot: 1 }), '')
  assert.equal(act(g, { action: 'build', kind: 'entrapment', slot: 2 }), '')
  tick(g, 10)
  assert.equal(p.shieldUntil, 34000)
  assert.ok(Math.abs(h.attackScale - 0.65) < 0.001)
  tick(g, 7)
  assert.equal(h.xp, 2)
  assert.equal(p.doorHp, 14)
  h.hp = 90
  tick(g)
  assert.equal(h.phase, 'retreat')
  const at = [h.x, h.y]
  assert.equal(act(g, { action: 'build', kind: 'at', slot: 14 }), '')
  tick(g, 20)
  assert.deepEqual([h.x, h.y], at)
  assert.equal(h.hp, 74)
})

test('跨房射击、粒子每秒三发与电磁圈距离加速', () => {
  const { g, p, h } = ready()
  tick(g, 300)
  Object.assign(h, doorPos(g.config, p), {
    phase: 'attack',
    target: 1,
    phaseStartMs: g.elapsedMs,
    nextThinkMs: 90000,
  })
  assert.equal(act(g, { action: 'build', kind: 'at', slot: 14 }), '')
  assert.equal(act(g, { action: 'build', kind: 'particlea', slot: 1 }), '')
  tick(g, 10)
  assert.equal(h.hp, 288)
  assert.equal(act(g, { action: 'build', kind: 'solenoid', slot: 2 }), '')
  tick(g, 10)
  assert.ok(h.hp <= 272)
})
test('胜局开盒库存封顶，库存不能扣到负数', () => {
  let profile = newProfile()
  profile.inventory.dice = 19
  profile = applyCommand(profile, { type: 'match', matchId: 'full', win: true, durationSec: 600 }).profile
  assert.equal(profile.ghostCoin, 20)
  assert.equal(profile.inventory.dice, 20)
  for (let i = 0; i < 20; i++)
    profile = applyCommand(profile, { type: 'consume', id: 'u' + i, sku: 'dice' }).profile
  assert.throws(() => applyCommand(profile, { type: 'consume', id: 'empty', sku: 'dice' }))
  assert.equal(profile.inventory.dice, 0)
})

test('首盘真人手动修复与维修台翻倍，次盘按基础值，均不超过门血上限', () => {
  for (const games of [0, 1]) {
    const s = new Session('test', 51, gameConfig, { repair: 1 }, games)
    const p = s.me
    chooseRoom(s.game, '17_27')
    p.power = 65
    p.doorHp = 10
    assert.equal(act(s.game, { action: 'build', kind: 'repair', slot: 1 }), '')
    assert.equal(act(s.game, { action: 'repair', slot: -1 }), '')
    tick(s.game, 10)
    assert.equal(p.doorHp, games === 0 ? 22 : 16)
    tick(s.game, 40)
    assert.equal(p.doorHp, games === 0 ? 50 : 40)
  }
})

test('两种狗尾巴草按攻击目标和秒数赔款，能量罩同次攻门只触发一次', () => {
  const { g, h, p } = ready()
  tick(g, 300)
  Object.assign(h, doorPos(g.config, p), {
    phase: 'attack', target: 0, phaseStartMs: g.elapsedMs, nextThinkMs: 90000,
  })
  assert.equal(act(g, { action: 'build', kind: 'energyhood', slot: 1 }), '')
  for (const kind of ['dogtailgrass', 'bigdogtailgrass'] as const)
    p.slots.push({ ...p.slots[1]!, kind })
  p.doorHp = 17
  const gold = p.gold
  tick(g, 10)
  assert.equal(p.shieldUntil, 34000)
  assert.equal(p.gold - gold, 2)
  tick(g, 40)
  assert.equal(p.shieldUntil, 34000)
  assert.equal(p.gold - gold, 10)
})
