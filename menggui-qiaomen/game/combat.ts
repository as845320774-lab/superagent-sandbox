import type { Game, GameConfig, Ghost, Player } from './types'
import { ghostRoute, layout, pathLength, pointOnPath, type Point } from './layout'

// Mulberry32，房间分配、目标和换目标决策共用种子，便于按输入复现。
export function random(g: Game): number {
  g.rng = (g.rng + 0x6d2b79f5) >>> 0
  let x = g.rng
  x = Math.imul(x ^ (x >>> 15), x | 1)
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296
}

// 门在宿舍楼平面图上的坐标（格）。阵容与位置来自 game/layout.ts：3 列 × 4 行，门开向上/下走廊。
export function doorPos(c: GameConfig, p: Player) {
  const room = layout(c.rooms).rooms.find((r) => r.id === p.room)
  return room ? { x: room.doorX, y: room.doorY } : { ...layout(c.rooms).spawn }
}

// 房间内第 slot 格的中心坐标（格），用于炮台射程判定。
export function slotPos(c: GameConfig, roomId: string, slot: number): Point {
  const room = layout(c.rooms).rooms.find((r) => r.id === roomId)
  const cell = room?.cells[slot]
  if (!room || !cell) return { x: 0, y: 0 }
  return { x: room.x + cell.col + 0.5, y: room.y + cell.row + 0.5 }
}

// 猎梦者沿走廊走到目标房门前的折线。
function routeOf(g: Game, phase: 'approach' | 'retreat'): Point[] {
  const h = g.ghost
  const target = h.target != null ? g.players[h.target] : null
  if (!target?.room) return [{ x: h.x, y: h.y }]
  const home = layout(g.config.rooms).spawns[h.home] ?? layout(g.config.rooms).spawn
  return ghostRoute(g.config.rooms, { x: h.x, y: h.y }, target.room, phase, home)
}

export function newGhost(c: GameConfig): Ghost {
  const hp = c.ghostLevels[0].hp
  const spawn = layout(c.rooms).spawns[0]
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
    slowDelayMs: 0,
    home: 0,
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
  const row = c.ghostLevels[h.level - 1]
  h.maxHp = c.indexedStats ? row.hp : row.tableHp
  if (c.fillHpOnLevelUp) h.hp = h.maxHp
}

function startTravel(g: Game, phase: 'retreat' | 'approach') {
  const h = g.ghost
  if (phase === 'approach') {
    const targets = g.players.map((p, i) => (p.alive && p.room ? i : -1)).filter((i) => i >= 0)
    if (!targets.length) return
    h.target = targets[Math.floor(random(g) * targets.length)]
  }
  h.slowDelayMs = 0
  h.barbAtMs = -1
  // 首次出没时在四个出生点里随机选一个；之后回血、换目标都从同一个出生点出发。
  if (phase === 'approach' && h.phase === 'waiting') h.home = Math.floor(random(g) * layout(g.config.rooms).spawns.length)
  h.phase = phase
  h.phaseStartMs = g.elapsedMs
  const path = routeOf(g, phase)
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
  const path = routeOf(g, h.phase === 'retreat' ? 'retreat' : 'approach')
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
    h.nextThinkMs = g.elapsedMs + thinkMs(g)
  }
}

function advanceGhost(g: Game) {
  const { ghost: h, config: c, elapsedMs: now } = g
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
  const due = Math.max(h.lastAttackMs, h.phaseStartMs) + c.attackMs + h.slowDelayMs
  if (now >= due) {
    h.slowDelayMs = due - now
    h.lastAttackMs = now
    const row = c.ghostLevels[h.level - 1]
    target.doorHp = Math.max(0, target.doorHp - (c.indexedStats ? row.attack : row.tableAttack))
  }
  // AC-IN-20：首次挠中装有倒刺的门后，按独立的整秒结算，不能随攻击频率增减。
  const barb = target.slots.find((b) => b?.kind === 'barb')
  if (!barb || h.barbAtMs - 1000 < barb.cycleStartMs) h.barbAtMs = -1
  if (barb && h.lastAttackMs === now && h.barbAtMs < 0) h.barbAtMs = now + 1000
  if (h.barbAtMs >= 0 && now >= h.barbAtMs) {
    h.barbAtMs += 1000
    const factor = ice ? 1 + c.devices.iceBonusPct / 100 : 1
    h.hp = Math.max(0, h.hp - (h.maxHp * c.devices.reflectPct * factor) / 100)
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

// 同一拍的全部炮台先齐射，再统一判死亡、升级和逃跑，避免建筑遍历顺序决定结果。
function volley(g: Game) {
  const { ghost: h, config: c, elapsedMs: now } = g
  if (h.phase !== 'approach' && h.phase !== 'attack') return
  let shots = 0,
    damage = 0
  for (const p of g.players) {
    if (!p.alive || !p.room || (!c.crossRoom && p !== g.players[h.target!])) continue
    const earn = p.slots.some((b) => b?.kind === 'smoney')
    for (const [i, b] of p.slots.entries()) {
      if (b?.kind !== 'at' || now - b.cycleStartMs < c.shotMs || now - b.lastShotMs < c.shotMs) continue
      const level = c.buildings.at[b.level - 1]
      const tower = slotPos(c, p.room, i)
      const dx = tower.x - h.x
      const dy = tower.y - h.y
      if (dx * dx + dy * dy > level.range ** 2) continue
      b.lastShotMs = now
      shots++
      damage += level.attack
      // FR-IN-21：取款机按同房每座命中的炮台分别取整，不按齐射总伤害封顶。
      if (earn) p.gold += Math.min(c.devices.moneyCap, Math.round(level.attack * c.devices.moneyFactor))
    }
  }
  if (shots) {
    h.lastHitMs = now
    h.hp = Math.max(0, h.hp - damage)
    if (h.hp > 0) {
      for (let i = 0; i < shots; i++) gain(g, c.xpPerHit)
    }
  }
}

export function combat(g: Game) {
  const { ghost: h, config: c } = g
  advanceGhost(g)
  volley(g)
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
