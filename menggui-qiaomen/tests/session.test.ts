import test from 'node:test'
import assert from 'node:assert/strict'
import { gameConfig, layout, route } from '../game'
import { Session } from '../web/session'
import { walkable, insideRoomAt, SPEED } from '../web/world'
import { started, walk } from './walk'

test('按秒补位，自己未准备不开始，准备不消耗对局时钟', () => {
  const s = new Session('prep', 1217, gameConfig)
  assert.match(s.enter('17_27'), /准备/)
  s.advance(0)
  s.advance(999)
  assert.equal(s.seconds, 0)
  for (let n = 1; n <= 30; n++) {
    const before = s.ready.filter(Boolean).length
    s.advance(n * 1000)
    assert.equal(s.seconds, n)
    assert.ok(s.ready.filter(Boolean).length - before <= 1)
  }
  assert.equal(s.ready.filter(Boolean).length, 5)
  assert.equal(s.stage, 'prepare')
  s.readyUp()
  s.advance(30100)
  assert.equal(s.stage, 'select')
  assert.equal(s.game.elapsedMs, 0)
})

test('map26 实际床位与门位、非矩形房型、出生点和走廊全部连通', () => {
  const m = layout(gameConfig.floor)
  assert.deepEqual([m.height, m.width, m.starts.length, m.spawns.length], [43, 37, 6, 4])
  assert.deepEqual(
    m.rooms.map((r) => r.slotCount),
    [20, 21, 16, 19, 26, 20, 20, 20, 25, 16, 20, 18],
  )
  assert.deepEqual(
    m.rooms.map((r) => [r.doorY - 0.5, r.doorX - 0.5]),
    [
      [11, 9],
      [9, 18],
      [11, 25],
      [15, 24],
      [17, 9],
      [14, 18],
      [23, 25],
      [23, 11],
      [25, 15],
      [37, 15],
      [38, 9],
      [34, 25],
    ],
  )
  for (const r of m.rooms) {
    assert.equal(m.tiles[r.y + r.cells[0].row][r.x + r.cells[0].col], 14)
    for (const spawn of m.starts) {
      const path = route(m, spawn, r.bed, r.id)
      assert.ok(path.some((p) => p.x === r.doorX && p.y === r.doorY))
      assert.ok(path.every((p) => walkable(m, p.x, p.y, () => false)))
    }
    for (const home of m.spawns) {
      const path = route(m, home, { x: r.doorX, y: r.doorY })
      assert.ok(path.length > 1)
      assert.ok(path.slice(0, -1).every((p) => m.tiles[Math.floor(p.y)][Math.floor(p.x)] === 0))
    }
  }
})

test('摇杆不能穿墙，进入门内仍需靠床，锁门后不能走动，队友同步移动', () => {
  const s = new Session('walk', 1217, gameConfig)
  const ms = started(s)
  const m = layout(s.game.config.floor)
  s.advance(ms + 500)
  assert.ok(
    s.game.walkers
      .slice(1)
      .every((w, i) => Math.hypot(w.pos.x - m.starts[i + 1].x, w.pos.y - m.starts[i + 1].y) > 0),
  )
  assert.equal(new Set(s.titles.map((t) => t.name)).size, 6)
  s.move(0, -1, 5000 / SPEED)
  s.move(1, 0, 1000)
  assert.ok(s.avatar.x < 24)
  assert.equal(s.insideRoom, null)
  s.avatar = { ...m.spawn }
  s.move(0, -1, 6000 / SPEED)
  s.move(1, 0, 3000 / SPEED)
  assert.equal(insideRoomAt(m, s.avatar.x, s.avatar.y)?.id, '17_27')
  assert.match(s.enter('17_27'), /靠近/)
  s.move(0, 1, 2000 / SPEED)
  s.move(1, 0, 2000 / SPEED)
  assert.equal(s.enter('17_27'), '')
  assert.equal(s.me.locked, true)
  assert.equal(s.me.slots.length, 19)
  const at = { ...s.avatar }
  s.move(-1, 0, 1000)
  assert.deepEqual(at, s.avatar)
  assert.equal(
    walkable(m, 24.5, 15.5, (id) => id === s.me.room),
    false,
  )
})

test('每间房随机设施仅落在床的四邻地板，固定种子可复现', () => {
  const s = new Session('a', 6, gameConfig)
  assert.deepEqual(s.furniture, new Session('b', 6, gameConfig).furniture)
  layout(gameConfig.floor).rooms.forEach((r, i) => {
    const cell = r.cells[s.furniture[i].slot]
    assert.equal(Math.abs(cell.col - r.cells[0].col) + Math.abs(cell.row - r.cells[0].row), 1)
  })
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
  walk(s)
  assert.equal(s.enter('17_27'), '')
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

test('队友关门时门槛退回走廊，不会卡在墙中', () => {
  const s = new Session('race', 51, gameConfig)
  let now = started(s)
  s.advance((now += 100))
  const map = layout(s.game.config.floor)
  const room = map.rooms.find((r) => r.id === s.game.walkers[1].target)!
  s.avatar = { x: room.outside.x * 0.6 + room.doorX * 0.4, y: room.outside.y * 0.6 + room.doorY * 0.4 }
  while (!s.game.players[1].room && now < 60000) s.advance((now += 100))
  assert.equal(s.game.players[1].room, room.id)
  assert.deepEqual(s.avatar, room.outside)
  assert.ok(walkable(map, s.avatar.x, s.avatar.y, (id) => id === room.id))
})
