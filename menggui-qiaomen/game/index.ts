import { layout, route, pathLength, pointOnPath } from './layout'
import { gameConfig } from './config'
import { execute, moveIn, newPlayer, produce } from './economy'
import { combat, newGhost, random } from './combat'
import type { Game, GameConfig, Player } from './types'

export * from './classic'
export * from './types'
export * from './layout'
export { gameConfig }
export { act, quote, repairScale } from './economy'
export { xpNeeded, doorPos } from './combat'

export function createGame(seed = 1, config: GameConfig = gameConfig): Game {
  const c = structuredClone(config)
  return {
    config: c,
    seed,
    rng: seed >>> 0,
    elapsedMs: 0,
    paused: false,
    result: null,
    reason: null,
    players: c.floor.players.map(() => newPlayer(c)),
    furniture: {},
    walkers: layout(c.floor).starts.map((pos) => ({ pos, path: [], target: '', since: 0 })),
    ghost: newGhost(c),
  }
}

export function chooseRoom(g: Game, id: string): string {
  if (g.paused) return '游戏已暂停'
  if (g.result || g.elapsedMs >= g.config.prepareMs) return '选房已结束'
  if (g.players[0].room) return '已上床'
  if (!g.config.roomIds.includes(id)) return '房间不存在'
  if (g.players.some((p) => p.room === id)) return '房间已被占用'
  moveIn(g, g.players[0], id)
  return ''
}

function autoChoose(g: Game, p: Player) {
  const free = g.config.roomIds.filter((id) => !g.players.some((x) => x.room === id))
  if (free.length) moveIn(g, p, free[Math.floor(random(g) * free.length)])
}

// 沿真实格子走到床才入住。预定目标不占房，真人抢先上床时队友改道。
function walkBot(g: Game, i: number) {
  const w = g.walkers[i]
  const map = layout(g.config.floor)
  const locked = (id: string) => g.players.some((p) => p.room === id)
  const blocked = (id: string) => {
    while (id) {
      if (locked(id)) return true
      id = map.rooms.find((r) => r.id === id)?.parent ?? ''
    }
    return false
  }
  if (!w.target || blocked(w.target)) {
    const free = map.rooms.filter((r) => !blocked(r.id))
    const room = free[Math.floor(random(g) * free.length)]
    if (!room) return
    let inside = map.owner[Math.floor(w.pos.y)][Math.floor(w.pos.x)]
    while (inside && blocked(inside)) {
      const old = map.rooms.find((r) => r.id === inside)!
      w.pos = old.outside
      inside = old.parent
    }
    w.since = w.target ? g.elapsedMs : 0
    w.target = room.id
    w.path = route(map, w.pos, room.bed, room.id)
  }
  const arrival = Math.min(
    g.config.prepareMs,
    Math.max(g.config.ai.chooseMs[i - 1], w.since + (pathLength(w.path) * 1000) / g.config.ai.walkSpeed),
  )
  const progress = (g.elapsedMs - w.since) / Math.max(1, arrival - w.since)
  const next = pointOnPath(w.path, progress * pathLength(w.path))
  // 同向经过狭窄门洞时后到者让行，重合的出生点允许离开。
  if (
    g.elapsedMs < arrival &&
    g.walkers.some(
      (other, j) =>
        j > 0 &&
        j < i &&
        !g.players[j].room &&
        Math.hypot(other.pos.x - next.x, other.pos.y - next.y) < 0.44 &&
        Math.hypot(other.pos.x - w.pos.x, other.pos.y - w.pos.y) >= 0.44,
    )
  ) {
    w.since += g.config.tickMs
    return
  }
  w.pos = next
  if (g.elapsedMs >= arrival) moveIn(g, g.players[i], w.target)
}

// 队友和真人走同一校验与扣费函数，每轮决策最多执行一次动作。
function bot(g: Game, p: Player) {
  const ai = g.config.ai
  const upgrade = (slot: number) => !execute(g, p, { action: 'upgrade', slot })
  const available = (kind: 'at' | 'game', preferred: number) => {
    const existing = p.slots.findIndex((b) => b?.kind === kind)
    if (existing >= 0) return existing
    return p.slots[preferred] === null ? preferred : p.slots.indexOf(null)
  }
  const towerSlot = available('at', ai.towerSlot),
    gameSlot = available('game', ai.gameSlot)
  const tower = p.slots[towerSlot]
  const bed = p.slots[0]!
  if (bed.level < 2) {
    upgrade(0)
    return
  }
  if (
    p.doorHp < g.config.buildings.door[p.door.level - 1].hp &&
    !execute(g, p, { action: 'repair', slot: -1 })
  )
    return
  if (p.door.level < 2 && upgrade(-1)) return
  if (!tower && bed.level < Math.min(ai.bedBeforeTower, ai.maxBed)) {
    upgrade(0)
    return
  }
  if (!tower) {
    execute(g, p, { action: 'build', slot: towerSlot, kind: 'at' })
    return
  }
  if (bed.level < ai.maxBed && upgrade(0)) return
  if (tower.level < ai.maxTower && upgrade(towerSlot)) return
  if (p.door.level < ai.maxDoor && upgrade(-1)) return
  if (gameSlot > 0 && !p.slots[gameSlot]) execute(g, p, { action: 'build', slot: gameSlot, kind: 'game' })
}

function step(g: Game) {
  const { config: c, players } = g
  g.elapsedMs += c.tickMs
  const now = g.elapsedMs
  for (const [i, p] of players.entries()) {
    if (!p.alive) continue
    if (i && !p.room) walkBot(g, i)
    if (!p.room) continue
    produce(g, p)
    if (i && now % c.ai.decisionMs === 0) bot(g, p)
  }
  if (now < c.prepareMs) return
  if (!players[0].room && c.autoAssignOnTimeout) autoChoose(g, players[0])
  combat(g)
  if (!players[0].room) {
    players[0].alive = false
    g.result = 'loss'
    g.reason = 'timeout'
  } else if (!g.result && now >= c.dawnMs) {
    g.result = 'win'
    g.reason = 'dawn'
  }
}

export function tick(g: Game, steps = 1): void {
  if (g.paused || !Number.isSafeInteger(steps)) return
  for (let i = 0; i < steps && !g.result; i++) step(g)
}
