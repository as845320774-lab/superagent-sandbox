import test from 'node:test'
import assert from 'node:assert/strict'
import { gameConfig } from '../game'
import { Session } from '../web/session'

test('从选房到结算：模拟时间、邻房权限、暂停、建造、拆除确认与终局锁定', () => {
  const s = new Session('full-run', 1217, gameConfig)
  const g = s.game
  let ms = 0
  const play = (n: number) => {
    for (let i = 0; i < n; i++) s.advance((ms += 100))
  }
  s.advance(ms)
  s.open(0)
  assert.equal(s.site, null)
  const available = g.config.roomIds.find((id) => !g.players.some((p) => p.room === id))!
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
  s.look(1)
  assert.equal(s.camera, 1)
  s.open(0)
  assert.equal(s.site, null)
  s.look(0)
  assert.equal(new Set(g.players.map((p) => p.room)).size, 6)
  play(Math.ceil(gameConfig.dawnMs / 100))
  assert.ok(g.result)
  assert.equal(s.advance(ms + 500), 0)
  assert.ok(g.elapsedMs <= g.config.dawnMs)
})
