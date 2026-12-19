import type { Game, GameConfig, Ghost, Player } from './types'
import { route, layout, pathLength, pointOnPath, type Point } from './layout'

// Mulberry32，房间分配、目标和换目标决策共用种子，便于按输入复现。
export function random(g: Game): number {
  g.rng = (g.rng + 0x6d2b79f5) >>> 0
  let x = g.rng
  x = Math.imul(x ^ (x >>> 15), x | 1)
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}

// 门在宿舍楼平面图上的坐标（格）。
export function doorPos(c: GameConfig, p: Player) {
  const room = layout(c.floor).rooms.find((r) => r.id === p.room)
  return room ? { x: room.doorX, y: room.doorY } : { ...layout(c.floor).spawn }
}

// 房间内第 slot 格的中心坐标（格），用于炮台射程判定。
export function slotPos(c: GameConfig, roomId: string, slot: number): Point {
  const room = layout(c.floor).rooms.find((r) => r.id === roomId)
  const cell = room?.cells[slot]
  if (!room || !cell) return { x: 0, y: 0 }
  return { x: room.x + cell.col + 0.5, y: room.y + cell.row + 0.5 }
}

// 猎梦者沿走廊走到目标房门前的折线。
function routeOf(g: Game, phase: 'approach' | 'retreat'): Point[] {
  const h = g.ghost
  const target = h.target != null ? g.players[h.target] : null
  if (!target?.room) return [{ x: h.x, y: h.y }]
  const map = layout(g.config.floor)
  // 到门前挠门：站在门外一格（套间则站到内门外的外间），不踩在门格上挡住门。
  const room = map.rooms.find((r) => r.id === target.room)
  const dest = phase === 'approach' ? (room ? room.outside : doorPos(g.config, target)) : map.spawns[h.home]
  return route(map, { x: h.x, y: h.y }, dest)
}

export function newGhost(c: GameConfig): Ghost {
  const hp = c.ghostLevels[0].hp
  const spawn = layout(c.floor).spawns[0]
  return {
    phase: 'waiting',
    target: null,
    phaseStartMs: 0,
    travelMs: 0,
    level: 1,
    hp,
    maxHp: hp,
    xp: 0,
    kills: 0,
    lastAttackMs: -1,
    lastHitMs: -1,
    lastHealMs: -1,
    nextThinkMs: 0,
    attackScale: 1,
    rageUntil: 0,
    rageReady: c.prepareMs + c.ragePeriod,
    beforeRage: 1,
    frozenUntil: 0,
    slowUntil: 0,
    slowDelayMs: 0,
    home: 0,
    path: [],
    barbAtMs: -1,
    x: spawn.x,
    y: spawn.y,
  }
}

export function xpNeeded({ config: c, ghost: h }: Game) {
  if (h.level >= c.ghostLevels.length) return 0
  return Math.floor(c.ghostLevels[h.level - 1].baseXp * (1 + c.expRate)) + 1
}

function gain(g: Game, amount: number) {
  const { config: c, ghost: h } = g
  const need = xpNeeded(g)
  if (!need) return
  h.xp += amount
  if (h.xp < need) return
  h.xp = 0
  h.level++
  h.attackScale = 1
  const row = c.ghostLevels[h.level - 1]
  const previous = h.maxHp
  h.maxHp = c.indexedStats ? row.hp : row.tableHp
  h.hp += h.maxHp - previous
  if (c.fillHpOnLevelUp) h.hp = h.maxHp
}

function startTravel(g: Game, phase: 'retreat' | 'approach') {
  const h = g.ghost
  if (phase === 'approach') {
    const targets = g.players.map((p, i) => (p.alive && p.room ? i : -1)).filter((i) => i >= 0)
    if (!targets.length) return
    h.target = targets[Math.floor(random(g) * targets.length)]
    // 套间的外门若有人防守，先攻击路径上最外侧的锁门。
    const rooms = layout(g.config.floor).rooms
    let outer = rooms.find((r) => r.id === g.players[h.target!].room)?.parent
    while (outer) {
      const occupant = g.players.findIndex((p) => p.alive && p.room === outer)
      if (occupant >= 0) h.target = occupant
      outer = rooms.find((r) => r.id === outer)?.parent
    }
  }
  h.slowDelayMs = 0
  h.barbAtMs = -1
  // 首次出没时在四个出生点里随机选一个；之后回血、换目标都从同一个出生点出发。
  if (phase === 'approach' && h.phase === 'waiting') {
    const homes = layout(g.config.floor).spawns
    h.home = Math.floor(random(g) * homes.length)
    Object.assign(h, homes[h.home])
  }
  h.phase = phase
  h.phaseStartMs = g.elapsedMs
  const path = (h.path = routeOf(g, phase))
  if (phase === 'retreat' && h.target !== null) {
    const p = g.players[h.target]
    if (has(p, 'entrapment')) h.frozenUntil = Math.max(h.frozenUntil, g.elapsedMs + 2000)
    if (has(p, 'trap')) h.slowUntil = g.elapsedMs + 8000
  }
  h.x = path[0].x
  h.y = path[0].y
  const steps = Math.ceil((pathLength(path) * 1000) / g.config.speed / g.config.tickMs)
  h.travelMs = Math.max(1, steps) * g.config.tickMs
}

function thinkMs(g: Game) {
  const c = g.config
  return g.ghost.level >= c.rethinkAfterLevel ? c.lateRethinkMs : c.rethinkMs
}

// 沿走廊折线匀速前进；到达门前才开始挠门，撤退时原路返回出生点。
function move(g: Game) {
  const h = g.ghost
  if (g.elapsedMs <= h.slowUntil) h.phaseStartMs += g.config.tickMs / 2
  const path = h.path
  const t = Math.min(1, Math.max(0, (g.elapsedMs - h.phaseStartMs) / Math.max(1, h.travelMs)))
  const at = pointOnPath(path, t * pathLength(path))
  h.x = at.x
  h.y = at.y
  if (t < 1) return
  h.phaseStartMs = g.elapsedMs
  if (h.phase === 'retreat') {
    h.phase = 'heal'
    h.target = null
    h.lastHealMs = g.elapsedMs
  } else {
    h.phase = 'attack'
    if (h.target !== null) g.players[h.target].shieldUsed = false // zpx
    h.nextThinkMs = g.elapsedMs + thinkMs(g)
  }
}

function advanceGhost(g: Game) {
  const { ghost: h, config: c, elapsedMs: now } = g
  if (h.rageUntil && now >= h.rageUntil) {
    h.attackScale = h.beforeRage
    h.rageUntil = 0
  }
  if (now <= h.frozenUntil) {
    h.phaseStartMs += c.tickMs
    if (h.phase === 'attack') h.slowDelayMs += c.tickMs
    return
  }
  if (h.phase === 'waiting') return startTravel(g, 'approach')
  if (h.phase === 'heal') {
    if (now - h.lastHealMs >= 1000) {
      h.lastHealMs = now
      h.hp = Math.min(h.maxHp, h.hp + h.maxHp * c.healRatio)
      if (h.hp >= h.maxHp) startTravel(g, 'approach')
    }
    return
  }
  if (h.phase === 'approach' || h.phase === 'retreat') return move(g)
  if (h.phase !== 'attack') return
  const target = g.players[h.target!]
  if (!target?.alive) return startTravel(g, 'approach')
  // FR-IN-22，冰箱削减每拍积累的攻击进度，保留跨拍余量。
  // 100 ms 步长下 1250 ms 间隔会交替落在第 13、12 拍，避免累计误差。
  const ice = target.slots.some((b) => b?.kind === 'ice')
  if (ice) h.slowDelayMs += (c.tickMs * c.devices.slowPct) / 100
  const due =
    Math.max(h.lastAttackMs, h.phaseStartMs) + Math.round(c.attackMs * h.attackScale) + h.slowDelayMs
  if (now >= due) {
    h.slowDelayMs = due - now
    h.lastAttackMs = now
    const row = c.ghostLevels[h.level - 1]
    const hit = c.indexedStats ? row.attack : row.tableAttack
    const stone = target.slots.findIndex((b) => b?.kind === 'boulder')
    if (stone >= 0) {
      const b = target.slots[stone]!
      b.shieldHp = (b.shieldHp ?? 0) - hit
      if (b.shieldHp <= 0) target.slots[stone] = null
    } else if (now >= target.shieldUntil) target.doorHp = Math.max(0, target.doorHp - hit)
    // rs.yuf / fkh / odk: 挠门加快攻击，越过半秒下限后重置。
    h.attackScale =
      h.attackScale > 0.5
        ? Math.round((h.attackScale - c.attackStep) * 100) / 100
        : h.rageUntil
          ? h.beforeRage
          : 1
    gain(g, c.xpPerHit)
    if (now >= h.rageReady) {
      h.rageReady = now + c.ragePeriod
      h.rageUntil = now + c.rageDuration
      h.beforeRage = h.attackScale
      h.attackScale = Math.max(0.2, h.attackScale - 0.3)
      if (has(target, 'spell') && random(g) < 0.3) h.frozenUntil = now + 3000
    }
    const ratio = target.doorHp / c.buildings.door[target.door.level - 1].hp
    if (ratio > 0 && ratio <= 0.3 && has(target, 'energyhood') && !target.shieldUsed) {
      target.shieldUntil = now + 3000
      target.shieldUsed = true
    }
    if (ratio > 0 && ratio <= 0.3 && consume(target, 'garlic')) return startTravel(g, 'retreat')
    if (ratio > 0 && ratio < 0.5 && consume(target, 'fishingnet')) h.frozenUntil = now + 2000
  }
  // AC-IN-20：首次挠中装有倒刺的门后，按独立的整秒结算，不能随攻击频率增减。
  const barb = target.slots.find((b) => b?.kind === 'barb')
  if (!barb || h.barbAtMs - 1000 < barb.cycleStartMs) h.barbAtMs = -1
  if (barb && h.lastAttackMs === now && h.barbAtMs < 0) h.barbAtMs = now + 1000
  if (h.barbAtMs >= 0 && now >= h.barbAtMs) {
    h.barbAtMs += 1000
    h.hp = Math.max(0, h.hp - (h.maxHp * c.devices.reflectPct) / 100)
    h.lastHitMs = now
  }
  if (target.doorHp === 0 || h.hp <= h.maxHp * c.fleeRatio) return
  if (now >= h.nextThinkMs) {
    h.nextThinkMs = now + thinkMs(g)
    if (h.hp < h.maxHp * c.holdRatio && random(g) < c.rethinkChance) {
      startTravel(g, h.hp > h.maxHp * c.rethinkRatio ? 'approach' : 'retreat')
    }
  }
}

function has(p: Player, kind: string) {
  return p.slots.some((b) => b?.kind === kind)
}
function consume(p: Player, kind: string) {
  const slot = p.slots.findIndex((b) => b?.kind === kind)
  if (slot < 0) return false
  p.slots[slot] = null
  return true
}
// 同一拍的全部炮台先齐射，再统一判死亡、升级和逃跑，避免建筑遍历顺序决定结果。
function volley(g: Game) {
  const { ghost: h, config: c, elapsedMs: now } = g
  if (h.phase !== 'approach' && h.phase !== 'attack' && h.phase !== 'retreat') return
  let shots = 0,
    damage = 0
  for (const p of g.players) {
    if (!p.alive || !p.room || (!c.crossRoom && p !== g.players[h.target!])) continue
    const earn = p.slots.some((b) => b?.kind === 'smoney')
    const watch = p.slots.find((b) => b?.kind === 'watchtower')
    const boost = (watch ? 1 + watch.level * 0.2 : 1) * (has(p, 'longrange') ? 1.3 : 1)
    const particle = has(p, 'particlea'),
      coil = has(p, 'solenoid')
    for (const [i, b] of p.slots.entries()) {
      if (!b) continue
      const level = c.buildings[b.kind][b.level - 1]
      if (!level.attack) continue
      const tower = slotPos(c, p.room, i)
      const dx = tower.x - h.x
      const dy = tower.y - h.y
      const distance = dx * dx + dy * dy,
        rangeSq = (level.range * c.rangeScale * boost) ** 2
      if (distance > rangeSq) continue
      const rate = 1000 / c.shotMs + (particle ? 1 : 0) + (coil ? 2 * (1 - distance / rangeSq) : 0)
      const interval = 1000 / rate
      const elapsed = now - Math.max(b.cycleStartMs, b.lastShotMs) + (b.shotCarry ?? 0)
      if (elapsed + 1e-8 < interval) continue
      b.shotCarry = elapsed - interval < c.tickMs ? Math.max(0, elapsed - interval) : 0
      b.lastShotMs = now
      shots++
      const attack = ['hornedFrog', 'poisonFrog'].includes(b.kind)
        ? Math.max(1, Math.round(level.attack * h.maxHp))
        : level.attack
      damage += attack * (b.kind === 'doubleAt' ? 2 : 1)
      // xh.zcm / mha 按炮级与床产量累计，每秒转入钱包。
      if (earn)
        p.pendingGold += Math.ceil((c.buildings.bed[p.slots[0]!.level - 1].goldPerSec * b.level) / 200)
    }
  }
  if (shots) {
    h.lastHitMs = now
    h.hp = Math.max(0, h.hp - damage)
  }
}

export function combat(g: Game) {
  const { ghost: h, config: c } = g
  volley(g)
  if (h.hp > 0 && h.target !== null && h.phase !== 'retreat') {
    const p = g.players[h.target]
    if (h.hp < h.maxHp * 0.5 && consume(p, 'icehockey')) h.frozenUntil = g.elapsedMs + 3000
    if (h.hp < h.maxHp * 0.3 && has(p, 'guillotine') && h.phase === 'attack')
      h.hp = Math.max(0, h.hp - h.maxHp * 0.1)
  }
  if (h.hp > 0) advanceGhost(g)
  if (h.hp <= 0) {
    h.phase = 'dead'
    g.result = 'win'
    g.reason = 'kill'
    return
  }
  if (h.target === null) return
  const p = g.players[h.target]
  if (p.alive && p.doorHp <= 0) {
    p.alive = false
    p.repairEndMs = 0
    gain(g, c.killXp[h.kills] ?? c.furtherKillXp)
    h.kills++
    if (p === g.players[0]) {
      g.result = 'loss'
      g.reason = 'breach'
      return
    }
  }
  if (h.phase !== 'attack' && h.phase !== 'approach') return
  if (h.hp <= h.maxHp * c.fleeRatio) startTravel(g, 'retreat')
  else if (!p.alive) startTravel(g, 'approach')
}
