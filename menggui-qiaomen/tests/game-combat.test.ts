import assert from 'node:assert/strict'
import test from 'node:test'
import { act, chooseRoom, createGame, doorPos, gameConfig, layout, tick, xpNeeded, type Game } from '../game'

// 间隔边界用已到达门口的固定状态做夹具；另用默认开局覆盖完整移动和目标抽取。
function siege(roomId = 'A1') {
  const g = createGame(42)
  assert.equal(chooseRoom(g, roomId), '')
  tick(g, 300)
  Object.assign(g.ghost, doorPos(g.config, g.players[0]), {
    phase: 'attack',
    phaseStartMs: g.elapsedMs,
    target: 0,
    nextThinkMs: g.elapsedMs + 10000,
  })
  g.players[0].gold = 10000
  return g
}

function gun(g: Game, slot = 14) {
  assert.equal(act(g, { action: 'build', kind: 'at', slot }), '')
}

test('选房倒计时精确到 30 秒，走廊超时立即失败，预留分房开关', () => {
  const g = createGame()
  tick(g, 299)
  assert.equal(g.result, null)
  assert.equal(g.ghost.phase, 'waiting')
  const alt = structuredClone(g)
  alt.config.autoAssignOnTimeout = true
  tick(g)
  assert.deepEqual([g.result, g.reason, g.players[0].room, g.players[0].alive], ['loss', 'timeout', null, false])
  assert.ok(chooseRoom(g, 'A1'))
  tick(alt)
  assert.equal(alt.result, null)
  assert.equal(alt.ghost.phase, 'approach')
  assert.ok(alt.players[0].room)
  assert.equal(new Set(alt.players.map((p) => p.room)).size, 6)
})

test('同种子可重放，队友独占选房、逐秒经营；猎梦者随机抽存活目标，到门口才倒数攻击', () => {
  const g = createGame(3)
  chooseRoom(g, 'B2')
  const other = structuredClone(g)
  tick(g, 300)
  for (let i = 0; i < 300; i++) tick(other)
  assert.deepEqual(g, other)
  assert.deepEqual(
    g.players.map((p) => p.gold),
    [30, 4, 24, 21, 18, 15],
  )
  const h = g.ghost
  assert.equal(h.phase, 'approach')
  const victim = g.players[h.target!]
  assert.equal(victim.doorHp, 50)
  tick(g, h.travelMs / g.config.tickMs)
  assert.equal(h.phase, 'attack')
  const door = doorPos(g.config, victim)
  assert.deepEqual([h.x, h.y], [door.x, door.y])
  tick(g, 9)
  assert.equal(victim.doorHp, 50)
  tick(g)
  assert.equal(victim.doorHp, 48)
  tick(g, 1100)
  assert.ok(g.players.slice(1).some((p) => p.slots.some((b) => b?.kind === 'at')))
})

test('床门和队友经营在暂停时完全冻结，恢复没有跳拍', () => {
  const g = siege()
  gun(g)
  tick(g, 4)
  g.paused = true
  const before = structuredClone(g)
  tick(g, 1000)
  assert.match(act(g, { action: 'upgrade', slot: 0 }), /暂停/)
  assert.deepEqual(g, before)
  g.paused = false
  tick(g)
  assert.equal(g.ghost.hp, 296)
})

test('炮台每 500ms 造成 4 伤害和 1 经验，猎梦者每 1000ms 造成 2 点门伤', () => {
  const g = siege()
  const h = g.ghost
  const read = () => [h.hp, h.xp, g.players[0].doorHp]
  gun(g)
  tick(g, 4)
  assert.deepEqual(read(), [300, 0, 50])
  tick(g)
  assert.deepEqual(read(), [296, 1, 50])
  tick(g, 4)
  assert.deepEqual(read(), [296, 1, 50])
  tick(g)
  assert.deepEqual(read(), [292, 2, 48])
  tick(g, 10)
  assert.deepEqual(read(), [284, 4, 46])
})

test('同房射程按欧氏格距，攻击距离 4 格之外不命中，升级为 4.5 格即可命中', () => {
  // A2 门在房间上墙中央：第 3 行最左格（槽 18）距门约 4.30 格，1 级射程 4 打不到，2 级 4.5 可命中。
  const g = siege('A2')
  gun(g, 18)
  tick(g, 10)
  assert.equal(g.ghost.hp, 300)
  assert.equal(act(g, { action: 'upgrade', slot: 18 }), '')
  tick(g)
  assert.equal(g.ghost.hp, 292)
})

test('普通 L1 严格超过 30 次命中才升级，按索引取二级属性，满级停止涨经验', () => {
  const g = siege()
  g.ghost.nextThinkMs = 90000
  const h = g.ghost
  gun(g)
  assert.equal(xpNeeded(g), 31)
  tick(g, 150)
  assert.deepEqual([h.level, h.xp, h.hp], [1, 30, 180])
  const alt = structuredClone(g)
  alt.config.indexedStats = false
  tick(g, 5)
  tick(alt, 5)
  assert.deepEqual([h.level, h.xp, h.maxHp, h.hp, xpNeeded(g)], [2, 0, 800, 176, 51])
  assert.equal(alt.ghost.maxHp, 400)
  assert.equal(h.phase, 'retreat')
  const high = siege()
  high.ghost.level = 2
  high.ghost.maxHp = high.ghost.hp = 800
  tick(high, 10)
  assert.equal(high.players[0].doorHp, 42)
  high.ghost.level = 13
  high.ghost.hp = high.ghost.maxHp = 819200
  gun(high)
  tick(high, 5)
  assert.equal(xpNeeded(high), 0)
  assert.equal(high.ghost.xp, 0)
})

test('打到 30% 即撤退，撤退与回血时免疫，抵达出生点后整秒恢复 10%，满血重选目标', () => {
  const g = siege()
  const h = g.ghost
  h.hp = 94
  gun(g)
  tick(g, 4)
  assert.equal(h.phase, 'attack')
  tick(g)
  assert.deepEqual([h.phase, h.hp], ['retreat', 90])
  tick(g, h.travelMs / g.config.tickMs)
  const spawn = layout(gameConfig.rooms).spawns[h.home]
  assert.deepEqual([h.phase, h.hp, h.x, h.y, h.target], ['heal', 90, spawn.x, spawn.y, null])
  assert.ok(h.home >= 0 && h.home < 4)
  tick(g, 9)
  assert.equal(h.hp, 90)
  tick(g)
  assert.equal(h.hp, 120)
  tick(g, 59)
  assert.equal(h.hp, 270)
  tick(g)
  assert.equal(h.phase, 'approach')
  assert.ok(g.players[h.target!].alive)
  assert.equal(h.hp, 300)
})

test('击杀 AI 时淘汰该队友，保留真人对局，发击杀经验并换目标', () => {
  const g = siege()
  g.ghost.target = 2
  g.players[2].doorHp = 1
  tick(g, 10)
  assert.equal(g.players[2].alive, false)
  assert.equal(g.result, null)
  assert.equal(g.ghost.xp, 5)
  assert.notEqual(g.ghost.target, 2)
  const before = structuredClone(g.players[2])
  tick(g, 20)
  assert.deepEqual(g.players[2], before)
})

test('第 25 次基础挠门即淘汰真人，终局锁定，无法继续发指令', () => {
  const g = siege()
  tick(g, 249)
  assert.equal(g.players[0].doorHp, 2)
  tick(g)
  assert.deepEqual([g.players[0].alive, g.players[0].doorHp, g.result, g.reason], [false, 0, 'loss', 'breach'])
  const before = structuredClone(g)
  tick(g, 10000)
  assert.match(act(g, { action: 'repair', slot: -1 }), /已结束/)
  assert.deepEqual(g, before)
})

test('同拍致死齐射优先于破门，天亮亦可独立获胜', () => {
  const g = siege()
  const alt = structuredClone(g)
  g.players[0].doorHp = 2
  g.ghost.hp = 94
  for (const slot of [4, 5, 6]) {
    gun(g, slot)
    for (let i = 0; i < 3; i++) assert.equal(act(g, { action: 'upgrade', slot }), '')
  }
  g.ghost.phaseStartMs -= 500
  tick(g, 5)
  assert.deepEqual([g.ghost.hp, g.ghost.phase, g.result, g.reason], [0, 'dead', 'win', 'kill'])
  alt.config.dawnMs = 31_000
  tick(alt, 9)
  assert.equal(alt.result, null)
  tick(alt)
  assert.deepEqual([alt.result, alt.reason], ['win', 'dawn'])
})

test('默认参数完整实战可打完一局：先升床门与修复，再分批布置炮台，全程只发合法指令', () => {
  const g = createGame(6)
  tick(g, 10)
  assert.equal(chooseRoom(g, 'B2'), '')
  const towers = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
  for (let t = 2; t <= 300 && !g.result; t++) {
    tick(g, 10)
    if (g.result) break
    if ([26, 59, 84, 138, 163].includes(t)) assert.equal(act(g, { slot: 0, action: 'upgrade' }), '')
    if ([34, 88, 97, 113].includes(t)) assert.equal(act(g, { slot: -1, action: 'upgrade' }), '')
    if ([47, 55, 63, 71, 79, 87, 151].includes(t)) assert.equal(act(g, { slot: -1, action: 'repair' }), '')
    // 从第 164 秒起，每 6 秒建一座，建好后第 1、3、5 秒升级。
    const since = t - 164
    const slot = towers[Math.floor(since / 6)]
    if (slot && since % 6 === 0) gun(g, slot)
    if (slot && since % 2 === 1) assert.equal(act(g, { slot, action: 'upgrade' }), '')
  }
  // PRD 默认胜利口径为守到天亮（kill_ghost 基线关闭）；击杀路径由上面的齐射测试覆盖。
  assert.equal(g.result, 'win')
  assert.ok(['dawn', 'kill'].includes(g.reason!))
  assert.ok(g.elapsedMs <= g.config.dawnMs)
})
