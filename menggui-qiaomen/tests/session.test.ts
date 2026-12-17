import test from 'node:test'
import assert from 'node:assert/strict'
import { gameConfig } from '../game'
import { Session } from '../web/session'
import { SPAWN, walkable, rooms } from '../web/world'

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

test('大地图移动：走廊可走、房间墙体阻挡、只能从房门进入，站进空房才能上床并自动锁门', () => {
  const s = new Session('walk', 1217, gameConfig)
  const g = s.game
  let ms = started(s)
  const blocked = () => g.players.some((p) => p.room === 'B2')
  assert.equal(walkable(g.config.roomIds, SPAWN.x, SPAWN.y, blocked), true)
  // 出生点在 B2 与 B3 之间的走廊，直接向左会撞上 B2 的墙。
  s.move(-1, 0, 800)
  assert.ok(s.avatar.x > 12.3, '撞墙后贴墙停下，不能穿墙进房')
  assert.equal(s.insideRoom, null)
  assert.match(s.enter('B2'), /走进空房/)
  // 绕到 B2 门口再进去：下 → 左 → 上。
  s.move(0, 1, 500)
  s.move(-1, 0, 500)
  s.move(0, -1, 500)
  const b2 = rooms(g.config.roomIds).find((r) => r.id === 'B2')!
  assert.ok(s.avatar.x >= b2.x && s.avatar.x <= b2.x + 4 && s.avatar.y >= b2.y && s.avatar.y <= b2.y + 4)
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
  // 上床后角色不再移动。
  const at = { ...s.avatar }
  s.move(1, 0, 1000)
  assert.deepEqual(s.avatar, at)
  g.players[0].gold = 100
  s.open(14)
  assert.equal(s.order({ slot: 14, action: 'build', kind: 'at' }), '')
  assert.equal(s.me.slots[14]?.level, 1)
  assert.ok(ms > 0)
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
  s.move(0, 1, 500)
  s.move(-1, 0, 500)
  s.move(0, -1, 500)
  const available = s.insideRoom!
  assert.equal(available, 'B2')
  assert.equal(s.enter(available), '')
  play(90)
  s.open(14)
  assert.equal(s.order({ slot: 14, action: 'build', kind: 'at' }), '')
  assert.equal(s.me.slots[14]?.level, 1)
  s.pause(true)
  const state = JSON.stringify(g)
  play(90)
  assert.equal(JSON.stringify(g), state)
  s.pause(false)
  s.advance(ms)
  play(160)
  assert.equal(g.elapsedMs, 25000)
  s.open(14)
  assert.ok(s.order({ slot: 14, action: 'sell' }))
  s.site = { slot: 14, kind: 'at', selling: true }
  assert.equal(s.order({ slot: 14, action: 'sell' }), '')
  assert.equal(s.me.slots[14], null)
  play(55)
  assert.equal(s.stage, 'battle')
  assert.equal(new Set(g.players.map((p) => p.room)).size, 6)
  play(Math.ceil(gameConfig.dawnMs / 100))
  assert.ok(g.result)
  assert.equal(s.advance(ms + 500), 0)
  assert.ok(g.elapsedMs <= g.config.dawnMs)
})
