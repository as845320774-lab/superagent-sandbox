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
  assert.equal(chooseRoom(g, 'A1'), '')
  Object.assign(g.players[0], {
    inventory: { repair: 1, smoney: 1, ice: 1, barb: 1 },
    power: 1000,
  })
  return g
}

function siege() {
  const g = room()
  tick(g, 300)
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

test('商店蓝图是永久建造资格，局内仅扣电，不足或超限无副作用；拆除退电不退局外货币', () => {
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
    assert.match(quote(g, cmd).error, /主界面商店/)
    assert.match(act(g, cmd), /购买/)
    assert.deepEqual([p.power, p.slots[1]], [1000, null])
    p.inventory[kind] = 1
    p.power = cost - 1
    assert.match(act(g, cmd), /闪电不足/)
    assert.deepEqual([p.power, p.slots[1]], [cost - 1, null])
    p.power = cost
    place(g, kind)
    assert.deepEqual([p.gold, p.power, p.inventory[kind]], [0, 0, 1])
    assert.match(act(g, { action: 'upgrade', slot: 1 }), /满级/)
    if (kind !== 'repair') assert.match(act(g, { ...cmd, slot: 2 }), /上限/)
    assert.equal(act(g, { action: 'sell', slot: 1 }), '')
    assert.deepEqual([p.gold, p.power, p.inventory[kind]], [0, refund, 1])
  }
})

test('维修台以各自建造时刻计秒，最多 4 座、同房线性叠加，不溢出不修破门', () => {
  const g = room(),
    p = g.players[0]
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

test('取款机依每发命中结算，4 攻产 2 金，65 攻产 33，单发 128 封顶，拆除即停', () => {
  const g = siege(),
    p = g.players[0]
  place(g, 'smoney')
  p.gold = 20000
  assert.equal(act(g, { action: 'build', slot: 14, kind: 'at' }), '')
  let before = p.gold
  tick(g, 4)
  assert.equal(p.gold, before)
  tick(g)
  assert.equal(p.gold - before, 2)
  assert.equal(act(g, { action: 'build', slot: 2, kind: 'game' }), '')
  assert.equal(act(g, { action: 'upgrade', slot: 2 }), '')
  for (let i = 1; i < 5; i++) assert.equal(act(g, { action: 'upgrade', slot: 14 }), '')
  before = p.gold
  tick(g, 5)
  assert.equal(p.gold - before, 33 + 1) // 床每秒 1 金
  for (let i = 5; i < 8; i++) assert.equal(act(g, { action: 'upgrade', slot: 14 }), '')
  g.ghost.hp = g.ghost.maxHp = 6400
  before = p.gold
  tick(g, 5)
  assert.equal(p.gold - before, 128)
  assert.equal(act(g, { action: 'sell', slot: 1 }), '')
  tick(g, 5)
  assert.equal(p.gold - before, 129)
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

test('倒刺从门受击后一秒起独立反伤，冰箱令反伤翻倍，不产生炮台经验，拆除即停', () => {
  const g = siege(),
    h = g.ghost
  place(g, 'barb')
  tick(g, 19)
  assert.equal(h.hp, 300)
  tick(g)
  assert.equal(h.hp, 297)
  place(g, 'ice', 2)
  tick(g, 10)
  assert.equal(h.hp, 291)
  assert.equal(h.lastAttackMs, 32_000)
  tick(g, 10)
  assert.equal(h.hp, 285)
  assert.equal(h.xp, 0)
  assert.equal(act(g, { action: 'sell', slot: 1 }), '')
  tick(g, 20)
  assert.equal(h.hp, 285)
})

test('完整路径：胜局入账后买蓝图，下一局自然发育产电放置，再开局仍有资格', () => {
  const win = applyCommand(newProfile(), { type: 'match', matchId: 'win1', win: true, durationSec: 300 })
  const { profile } = applyCommand(win.profile, { type: 'shop', id: 'order1', sku: 'smoney' })
  assert.equal(profile.ghostCoin, win.reward - 10)
  const s = new Session('new', 6, gameConfig, profile.inventory)
  s.readyUp()
  for (let t = 0; t <= 4000; t += 1000) s.advance(t)
  s.advance(5000)
  assert.equal(s.walkTo('B2'), '')
  while (s.auto) s.stepAuto(50)
  assert.equal(s.enter('B2'), '')
  const order = (cmd: Command) => {
    s.open(cmd.slot, cmd.kind)
    assert.equal(s.order(cmd), '')
  }
  for (let t = 2; t <= 197; t++) {
    s.advance(4000 + t * 1000)
    if ([26, 59, 84, 138, 163].includes(t)) order({ slot: 0, action: 'upgrade' })
    if ([34, 88, 97, 113].includes(t)) order({ slot: -1, action: 'upgrade' })
    if ([47, 55, 63, 71, 79, 87, 151].includes(t)) order({ slot: -1, action: 'repair' })
    if (t === 170) order({ slot: 1, action: 'build', kind: 'game' })
    if (t === 183) order({ slot: 1, action: 'upgrade' })
  }
  assert.equal(s.me.power, 34)
  order({ slot: 2, action: 'build', kind: 'smoney' })
  assert.equal(s.me.power, 2)
  assert.equal(s.me.slots[2]?.kind, 'smoney')
  const later = new Session('later', 7, gameConfig, profile.inventory)
  assert.equal(later.me.inventory.smoney, 1)
  assert.equal(later.me.power, 0)
  assert.equal(later.me.slots[2], null)
})
