import test from 'node:test'
import assert from 'node:assert/strict'
import { gameConfig, layout } from '../game'
import { Session } from '../web/session'
import { getMap, insideRoomAt, walkable, findPath, centerOf } from '../web/world'

// 准备阶段结束（5 名 AI 在 readyMs 内依次准备），进入选房倒计时；游戏时钟从 0 开始。
function started(s: Session, t0 = 0) {
  s.readyUp()
  let t = t0
  for (let i = 0; i <= 4; i++) s.advance((t = t0 + i * 1000))
  return t
}

test('准备阶段：所有人准备后才进入选房地图，准备时间不计入对局时钟', () => {
  const s = new Session('prep', 1217, gameConfig)
  const g = s.game
  assert.equal(s.stage, 'prepare')
  assert.equal(s.ready.filter(Boolean).length, 0)
  assert.match(s.enter('B2'), /准备/)
  let ms = 100
  s.advance(ms) // 第一帧只记时，不推进
  s.advance((ms += 1000)) // 准备 1 秒：第 1 名 AI 已准备
  assert.equal(s.ready[1], true)
  assert.equal(s.ready[2], false)
  assert.equal(s.ready[0], false)
  assert.equal(s.stage, 'prepare', '自己没点准备时队友会一直等')
  s.advance((ms += 1000)) // 准备 2 秒
  assert.equal(s.ready[2], true)
  assert.equal(s.ready[3], false)
  s.advance((ms += 1000)) // 准备 3 秒
  s.advance((ms += 1000)) // 准备 4 秒：5 名 AI 全部准备好
  assert.equal(s.ready.filter(Boolean).length, 5)
  assert.equal(s.stage, 'prepare')
  s.readyUp()
  s.advance((ms += 400))
  assert.equal(s.stage, 'select')
  assert.equal(g.elapsedMs, 0, '准备阶段不消耗 30 秒选房时间')
  assert.equal(s.ready.every(Boolean), true)
  s.advance((ms += 100))
  s.advance((ms += 1000))
  assert.equal(g.elapsedMs, 1000)
})

const settle = (s: Session) => {
  let guard = 0
  while (s.auto && guard++ < 4000) s.stepAuto(50)
  assert.ok(guard < 4000, '自动寻路必须到达终点')
}

test('原版平面图：3 列×4 行、门朝上/下开向走廊，格子数按房型不同', () => {
  const map = getMap(gameConfig.rooms)
  assert.deepEqual(
    map.rooms.map((r) => r.id),
    ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4', 'C1', 'C2', 'C3', 'C4'],
  )
  // 列 A/B/C 从左到右，行 1–4 从上到下。
  for (const r of map.rooms) {
    assert.equal(r.col, 'ABC'.indexOf(r.id[0]))
    assert.equal(r.row, Number(r.id[1]) - 1)
    if (r.col < 2) assert.ok(map.rooms.find((x) => x.id === 'ABC'[r.col + 1] + r.id[1])!.x > r.x)
    if (r.row < 3) assert.ok(map.rooms.find((x) => x.id === r.id[0] + (r.row + 2))!.y > r.y)
  }
  // PRD 表 3-5 的已知格数样本。
  const count = (id: string) => map.rooms.find((r) => r.id === id)!.slotCount
  assert.deepEqual([count('A2'), count('B3'), count('A4'), count('B1')], [26, 25, 24, 22])
  for (const r of map.rooms) assert.ok(r.slotCount >= 15 && r.slotCount <= 26, r.id + ' 格数应在 15–26')
  // 1、3 行门朝下，2、4 行门朝上；上/下两条横向走廊都可由左右纵向走廊到达。
  for (const r of map.rooms) assert.equal(r.door, r.row % 2 === 0 ? 'bottom' : 'top')
  assert.equal(map.spawn.x, 1)
  assert.ok(map.upperY < map.spawn.y && map.spawn.y < map.lowerY)
})

test('点空房自动沿走廊走到房间中心：墙体阻挡、只能从房门进入，站进空房才能上床并自动锁门', () => {
  const s = new Session('walk', 1217, gameConfig)
  const g = s.game
  const map = getMap(g.config.rooms)
  let ms = started(s)
  assert.equal(walkable(map, map.spawn.x, map.spawn.y, () => false), true)
  assert.equal(insideRoomAt(map, map.spawn.x, map.spawn.y), null)
  // 把角色放在 B2 上方走廊、偏离门洞的位置，向下推：被上墙挡住，进不了房。
  const b2 = map.rooms.find((r) => r.id === 'B2')!
  s.avatar = { x: b2.x + 0.5, y: b2.y - 0.36 }
  s.move(0, 1, 600)
  assert.ok(s.avatar.y <= b2.y - 0.33, '撞墙后贴墙停下，不能穿墙进房')
  assert.equal(s.insideRoom, null)
  assert.match(s.enter('B2'), /走进空房/)
  // 不存在/已入住的房间点不进去。
  assert.equal(s.walkTo('X9'), '房间不存在')
  s.advance(ms) // 首帧只校准时钟
  for (let k = 0; k < 3; k++) s.advance((ms += 1000)) // 第一名 AI 队友在 3 秒时选房
  const occupied = g.players[1].room!
  assert.ok(occupied)
  assert.equal(s.walkTo(occupied), '房间已被占用')
  // 点击 B2：自动寻路绕过墙体、穿过门洞到达房间中心。
  const path = findPath(map, s.avatar, centerOf(b2), (id) => g.players.some((p) => p.room === id))
  assert.ok(path.length >= 2, '需要绕行的路径')
  assert.equal(s.walkTo('B2'), '')
  assert.ok(s.auto && s.auto.length >= 2)
  settle(s)
  assert.equal(insideRoomAt(map, s.avatar.x, s.avatar.y)?.id, 'B2')
  assert.equal(s.insideRoom, 'B2')
  assert.match(s.enter('B3'), /走进空房/)
  assert.equal(s.me.locked, false)
  assert.equal(s.me.slots[0], null, '上床前没有床')
  // 上床前不能打开建造菜单。
  s.open(0)
  assert.equal(s.site, null)
  assert.equal(s.enter('B2'), '')
  assert.equal(s.me.room, 'B2')
  assert.equal(s.me.locked, true, '上床即自动锁门')
  assert.equal(g.players[0].slots[0]?.kind, 'bed')
  assert.equal(s.me.slots.length, b2.slotCount, '入住后按该房型分配格数')
  // 上床后角色不再移动。
  const at = { ...s.avatar }
  s.move(1, 0, 1000)
  assert.deepEqual(s.avatar, at)
  g.players[0].gold = 100
  const slot = s.me.slots.findIndex((b, i) => i > 0 && !b)
  s.open(slot)
  assert.equal(s.order({ slot, action: 'build', kind: 'at' }), '')
  assert.equal(s.me.slots[slot]?.level, 1)
  assert.ok(ms > 0)
  assert.equal(s.auto, null)
})

test('从选房到结算：模拟时间、暂停冻结、建造/拆除确认、终局锁定', () => {
  const s = new Session('full-run', 1217, gameConfig)
  const g = s.game
  let ms = started(s)
  const play = (n: number) => {
    for (let i = 0; i < n; i++) s.advance((ms += 100))
  }
  s.advance(ms)
  assert.equal(s.stage, 'select')
  s.open(0)
  assert.equal(s.site, null)
  assert.equal(s.walkTo('B2'), '')
  settle(s)
  assert.equal(s.enter('B2'), '')
  play(90)
  const slot = s.me.slots.findIndex((b, i) => i > 0 && !b)
  assert.ok(slot > 0)
  s.open(slot)
  assert.equal(s.order({ slot, action: 'build', kind: 'at' }), '')
  assert.equal(s.me.slots[slot]?.level, 1)
  s.pause(true)
  const state = JSON.stringify(g)
  play(90)
  assert.equal(JSON.stringify(g), state)
  s.pause(false)
  s.advance(ms)
  play(160)
  assert.equal(g.elapsedMs, 25000)
  s.open(slot)
  assert.ok(s.order({ slot, action: 'sell' }))
  s.site = { slot, kind: 'at', selling: true }
  assert.equal(s.order({ slot, action: 'sell' }), '')
  assert.equal(s.me.slots[slot], null)
  play(55)
  assert.equal(s.stage, 'battle')
  assert.equal(new Set(g.players.map((p) => p.room)).size, 6)
  play(Math.ceil(gameConfig.dawnMs / 100))
  assert.ok(g.result)
  assert.equal(s.advance(ms + 500), 0)
  assert.ok(g.elapsedMs <= g.config.dawnMs)
})
