import test from 'node:test'
import assert from 'node:assert/strict'
import { gameConfig, quote, type Command } from '../game'
import { Session } from '../web/session'

// 走和触控同一条命令通道：准备 → 走进 B2 上床锁门 → 建造。只读取可见数据，不发钱、不改怪物、不改时钟参数。
function play(seed: number, defend: boolean) {
  const s = new Session('play-' + seed, seed, gameConfig)
  const g = s.game,
    me = s.me
  s.readyUp()
  for (let t = 0; t <= 4000; t += 1000) s.advance(t)
  s.advance(5000)
  assert.equal(s.stage, 'select')
  assert.equal(s.walkTo('B2'), '')
  while (s.auto) s.stepAuto(50)
  assert.equal(s.insideRoom, 'B2')
  assert.equal(s.enter('B2'), '')
  assert.equal(me.locked, true)
  const log: string[] = []
  for (let now = 6000; now <= gameConfig.dawnMs + 6000 && !g.result; now += 1000) {
    s.advance(now)
    if (!defend || g.result) continue
    const order = (cmd: Command) => {
      if (quote(g, cmd).error) return false
      s.open(cmd.slot, cmd.kind)
      if (s.order(cmd)) return false
      log.push(now + '/' + cmd.slot + '/' + cmd.action)
      return true
    }
    const grow = (slot: number) => order({ action: 'upgrade', slot })
    const gun = (slot: number) => (me.slots[slot] ? grow(slot) : order({ action: 'build', slot, kind: 'at' }))
    const bed = me.slots[0]!.level
    const danger = g.ghost.target === 0
    const door = g.config.buildings.door[me.door.level - 1]
    if (danger && me.doorHp < door.hp * 0.85 && order({ action: 'repair', slot: -1 })) continue
    if (bed < 2) {
      grow(0)
      continue
    }
    if (!me.slots[14] && gun(14)) continue
    if (danger && me.doorHp < door.hp * 0.65 && grow(-1)) continue
    if (bed < 6 && grow(0)) continue
    if (me.door.level < 5 && grow(-1)) continue
    if (danger && me.slots[14]!.level < 4 && gun(14)) continue
    if (bed < 4) continue
    if (bed >= 5 && !me.slots[1]) {
      order({ action: 'build', slot: 1, kind: 'game' })
      continue
    }
    if (me.slots[1] && me.slots[1].level < 3 && grow(1)) continue
    if (me.slots[1] && grow(0)) continue
    if (me.door.level < 9 && grow(-1)) continue
    if (gun(14)) continue
    if (gun(13)) continue
    if (gun(15)) continue
  }
  assert.ok(g.result)
  return { result: g.result, reason: g.reason, elapsed: g.elapsedMs, log }
}

test('经典默认参数无外部干预可玩完整一局，同种子输入重现结果和每次操作', () => {
  const runs = Array.from({ length: 12 }, (_, i) => play(i + 1, true))
  const wins = runs.filter((r) => r.result === 'win')
  const defeats = Array.from({ length: 12 }, (_, i) => play(i + 1, false)).filter((r) => r.reason === 'breach')
  assert.ok(wins.length, '主动防守至少可胜一局')
  assert.ok(defeats.length, '空守至少会被破门一次')
  assert.deepEqual(play(1, true), runs[0])
  console.log('主动防守胜局', wins.length, '/ 12，空守破门', defeats.length, '/ 12')
})
