import { started, walk } from './walk'
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyCommand, newProfile } from '../shared'
import { Session } from '../web/session'
import {
  act,
  chooseRoom,
  createGame,
  doorPos,
  gameConfig,
  quote,
  tick,
  type Command,
  type Device,
  type Game,
} from '../game'

function room() {
  const g = createGame(42)
  assert.equal(chooseRoom(g, '10_11'), '')
  Object.assign(g.players[0], {
    inventory: { repair: 1, smoney: 1, ice: 1, barb: 1 },
    power: 1000,
  })
  return g
}

function siege() {
  const g = room()
  tick(g, 300)
  g.config.attackStep = 0
  g.ghost.rageReady = Infinity
  Object.assign(g.ghost, doorPos(g.config, g.players[0]), {
    phase: 'attack',
    phaseStartMs: g.elapsedMs,
    target: 0,
    nextThinkMs: g.elapsedMs + 10000,
  })
  return g
}

function place(g: Game, kind: Device, slot = 1) {
  assert.equal(act(g, { action: 'build', kind, slot }), '')
}

test('局内扣库存与电，不足或超限无副作用；拆除退电不退局外货币', () => {
  for (const [kind, cost, refund] of [
    ['repair', 65, 32],
    ['smoney', 32, 16],
    ['ice', 256, 128],
    ['barb', 512, 256],
  ] as const) {
    const g = room(),
      p = g.players[0]
    const cmd = { action: 'build', kind, slot: 1 } as const
    delete p.inventory[kind]
    assert.match(quote(g, cmd).error, /库存/)
    assert.match(act(g, cmd), /库存/)
    assert.deepEqual([p.power, p.slots[1]], [1000, null])
    p.inventory[kind] = 1
    p.power = cost - 1
    assert.match(act(g, cmd), /闪电不足/)
    assert.deepEqual([p.power, p.slots[1]], [cost - 1, null])
    p.power = cost
    place(g, kind)
    assert.deepEqual([p.gold, p.power, p.inventory[kind]], [0, 0, 0])
    assert.match(act(g, { action: 'upgrade', slot: 1 }), /满级/)
    if (kind !== 'repair') assert.match(act(g, { ...cmd, slot: 2 }), /上限/)
    assert.equal(act(g, { action: 'sell', slot: 1 }), '')
    assert.deepEqual([p.gold, p.power, p.inventory[kind]], [0, refund, 0])
  }
})

test('维修台以各自建造时刻计秒，最多 4 座、同房线性叠加，不溢出不修破门', () => {
  const g = room(),
    p = g.players[0]
  p.inventory.repair = 10
  p.doorHp = 30
  place(g, 'repair')
  tick(g, 5)
  for (const i of [2, 3, 4]) place(g, 'repair', i)
  assert.match(act(g, { action: 'build', slot: 5, kind: 'repair' }), /上限/)
  tick(g, 5)
  assert.equal(p.doorHp, 31)
  tick(g, 5)
  assert.equal(p.doorHp, 34)
  tick(g, 10)
  assert.equal(p.doorHp, 38)
  assert.equal(act(g, { action: 'sell', slot: 1 }), '')
  tick(g, 10)
  assert.equal(p.doorHp, 41)
  tick(g, 60)
  assert.equal(p.doorHp, 50)
  p.doorHp = 0
  tick(g, 10)
  assert.equal(p.doorHp, 0)
})

test('取款机按床产量和炮等级向上取整，每秒转入，拆除后停止', () => {
  const g = siege(),
    p = g.players[0]
  place(g, 'smoney')
  p.gold = 20000
  assert.equal(act(g, { action: 'build', slot: 14, kind: 'at' }), '')
  const before = p.gold
  tick(g, 5)
  assert.deepEqual([p.gold, p.pendingGold], [before, 1])
  tick(g, 5)
  assert.deepEqual([p.gold, p.pendingGold], [before + 2, 1])
  p.slots[0]!.level = 10
  p.slots[14]!.level = 4
  tick(g, 5)
  assert.equal(p.pendingGold, 1 + Math.ceil((g.config.buildings.bed[9].goldPerSec * 4) / 200))
  assert.equal(act(g, { action: 'sell', slot: 1 }), '')
  tick(g, 10)
  assert.equal(p.pendingGold, 0)
})

test('冰箱使同房挠门攻速下降 20%，5 秒 4 击，拆除后恢复基础间隔', () => {
  const g = siege(),
    p = g.players[0]
  place(g, 'ice')
  tick(g, 12)
  assert.equal(p.doorHp, 50)
  tick(g)
  assert.equal(p.doorHp, 48)
  tick(g, 12)
  assert.equal(p.doorHp, 46)
  tick(g, 25)
  assert.equal(p.doorHp, 42)
  assert.equal(act(g, { action: 'sell', slot: 1 }), '')
  tick(g, 10)
  assert.equal(p.doorHp, 40)
})

test('倒刺从门受击后一秒起独立反伤，经典冰箱不触发剧情翻倍，仅挠门涨经验，拆除即停', () => {
  const g = siege(),
    h = g.ghost
  place(g, 'barb')
  tick(g, 19)
  assert.equal(h.hp, 300)
  tick(g)
  assert.equal(h.hp, 297)
  place(g, 'ice', 2)
  tick(g, 10)
  assert.equal(h.hp, 294)
  assert.equal(h.lastAttackMs, 32_000)
  tick(g, 10)
  assert.equal(h.hp, 291)
  assert.equal(h.xp, 3)
  assert.equal(act(g, { action: 'sell', slot: 1 }), '')
  tick(g, 20)
  assert.equal(h.hp, 291)
})

test('完整路径：胜局入账后购买取款机，下一局家具产电放置，再开局保留剩余库存', () => {
  const win = applyCommand(newProfile(), { type: 'match', matchId: 'win1', win: true, durationSec: 300 })
  const { profile } = applyCommand(win.profile, { type: 'shop', id: 'order1', sku: 'smoney' })
  assert.equal(profile.ghostCoin, win.reward - 10)
  let updated = profile
  const s = new Session('new', 342, gameConfig, profile.inventory, 1, (sku) => {
    updated = applyCommand(updated, { type: 'consume', id: 'use', sku }).profile
  })
  const base = started(s)
  walk(s)
  assert.equal(s.enter('17_27'), '')
  const order = (cmd: Command) => {
    s.open(cmd.slot, cmd.kind)
    assert.equal(s.order(cmd), '')
  }
  assert.ok(s.me.slots.some((b) => b?.kind === 'game'))
  for (let t = 1; t <= 68; t++) s.advance(base + t * 1000)
  assert.equal(s.me.power, 34)
  order({ slot: 2, action: 'build', kind: 'smoney' })
  assert.equal(s.me.power, 2)
  assert.equal(s.me.slots[2]?.kind, 'smoney')
  const later = new Session('later', 7, gameConfig, updated.inventory)
  assert.equal(later.me.inventory.smoney, 1)
  assert.equal(later.me.power, 0)
  assert.equal(later.me.slots[2], null)
})
