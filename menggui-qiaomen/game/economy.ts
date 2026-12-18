import type { Building, Command, Game, GameConfig, Kind, Level, Player, Quote } from './types'
import { drops, menu } from './classic'
import { random } from './combat'
import { layout } from './layout'

function building(kind: Kind, level: number, now: number): Building {
  return { kind, level, cycleStartMs: now, lastShotMs: -1, lastYieldMs: -1 }
}

export function newPlayer(c: GameConfig): Player {
  return {
    room: null,
    locked: false,
    alive: true,
    gold: c.initialGold,
    power: c.initialPower,
    doorHp: c.buildings.door[0].hp,
    door: building('door', 1, 0),
    slots: Array(Math.max(...layout(c.floor).rooms.map((r) => r.slotCount))).fill(null),
    pendingGold: 0,
    boxes: 0,
    shieldUntil: 0,
    shieldUsed: false,
    firstMatch: false,
    repairReadyMs: 0,
    repairEndMs: 0,
    cooldowns: {},
    inventory: {},
  }
}

// 上床即占房并自动锁门（原版：躺床后房门自动上锁，游戏正式开始）。
export function moveIn(g: Game, p: Player, room: string) {
  p.room = room
  p.locked = true
  // 每间房按原版房型有不同格数：入住时分配该房自己的槽位，0 号格放床。
  p.slots = Array(layout(g.config.floor).rooms.find((r) => r.id === room)!.slotCount).fill(null)
  p.slots[0] = building('bed', 1, g.elapsedMs)
  const prop = g.furniture[room]
  if (prop) p.slots[prop.slot] = building(prop.kind.split('_')[0] as Kind, 1, g.elapsedMs)
}

function allowed(g: Game, p: Player, kind: Kind, next: Level): string {
  const { prereq, level, cap } = next

  if (prereq) {
    const [line, min] = prereq.split('_')
    if (line === 'door' && p.door.level < Number(min)) return '需要：门 Lv.' + min
    if (line === 'game' && !p.slots.some((b) => b?.kind === 'game' && b.level >= Number(min))) {
      return '需要：游戏机 Lv.' + min
    }
  }
  if (kind !== 'door' && p.slots.filter((b) => b?.kind === kind && b.level === level).length >= cap) {
    return next.name + '已达上限'
  }
  if (next.blueprint && !(p.inventory[kind] > 0)) return next.name + '库存不足'
  const wait = p.cooldowns[kind + level] - g.elapsedMs
  if (wait > 0) return '冷却中 · ' + Math.ceil(wait / 1000) + '秒'
  if (next.gold > p.gold) return '金币不足'
  if (next.power > p.power) return '闪电不足'
  return ''
}

// 菜单和提交共用这一步检查，避免显示费用、前置和扣款漂移。
export function preview(g: Game, p: Player, { action, slot, kind, level = 1 }: Command): Quote {
  if (!Number.isInteger(slot) || slot < -1 || slot >= p.slots.length) {
    return { current: null, next: null, error: '位置无效' }
  }
  const b = slot === -1 ? p.door : p.slots[slot]
  const levels = g.config.buildings
  const current = b ? levels[b.kind][b.level - 1] : null
  const next =
    action === 'build' && kind && kind !== 'bed' && kind !== 'door' && Object.hasOwn(levels, kind)
      ? (levels[kind][kind === 'dice' ? p.boxes : level - 1] ?? null)
      : action === 'upgrade' && b
        ? (levels[b.kind][b.level] ?? null)
        : null
  const reply = (error: string): Quote => ({ current, next, error })

  if (g.result) return reply('对局已结束')
  if (g.paused) return reply('游戏已暂停')
  if (!p.room) return reply('请先进入房间并上床')
  if (!p.locked) return reply('请先锁门，再建造')
  if (!p.alive || p.doorHp <= 0) return reply('门已被摧毁！！！')
  if (action === 'build') {
    if (b) return reply('此处已有建筑')
    if (kind === 'dice' && !next) return reply('本局开盒已达上限')
    if (!Number.isInteger(level) || !menu.flat().includes(kind + '_' + level)) return reply('不可建造')
    if (!kind || !next) return reply('不可建造')
    return reply(allowed(g, p, kind, next))
  }
  if (!current || !b) return reply('此处没有建筑')
  if (action === 'upgrade') return reply(next ? allowed(g, p, b.kind, next) : '已满级')
  if (action === 'sell') return reply(current.dismantle ? '' : '不可拆除')
  if (action !== 'repair' || b.kind !== 'door') return reply('只能修复门')
  if (p.repairEndMs) return reply('修复中 · ' + Math.ceil((p.repairEndMs - g.elapsedMs) / 1000) + '秒')
  if (p.repairReadyMs > g.elapsedMs)
    return reply('冷却中 · ' + Math.ceil((p.repairReadyMs - g.elapsedMs) / 1000) + '秒')
  return reply(p.doorHp >= current.hp ? '门已满血' : '')
}

export function execute(g: Game, p: Player, command: Command): string {
  const { action, slot } = command
  const { error, current, next } = preview(g, p, command)
  if (error) return error

  if (action === 'repair') {
    p.repairEndMs = g.elapsedMs + g.config.repairMs
    p.repairReadyMs = g.elapsedMs + g.config.repairCooldownMs
  } else if (action === 'sell' && current) {
    // 第 8 章 doResale：逐币种 floor(本级成本 / 2)，64 特判为 65，直接读取投影列。
    p.gold += current.refundGold
    p.power += current.refundPower
    if (p.slots[slot]?.kind === 'smoney') p.pendingGold = 0
    p.slots[slot] = null
  } else if (next) {
    if (action === 'build' && next.blueprint) p.inventory[command.kind!]--
    if (command.kind === 'dice' && action === 'build') {
      let roll = Math.floor(random(g) * 10000)
      const pool = drops.filter((d) => {
        const row = g.config.buildings[d.kind as Kind][d.level - 1]
        return (
          !(p.cooldowns[d.kind + d.level] > g.elapsedMs) &&
          p.slots.filter((b) => b?.kind === d.kind && b.level === d.level).length < row.cap
        )
      })
      roll = (roll * pool.reduce((total, d) => total + d.weight, 0)) / 10000
      const drop = pool.find((d) => (roll -= d.weight) < 0)!
      const item = g.config.buildings[drop.kind as Kind][drop.level - 1]
      if (item.cooldownMs) p.cooldowns[drop.kind + drop.level] = g.elapsedMs + item.cooldownMs
      p.slots[slot] = building(drop.kind as Kind, drop.level, g.elapsedMs)
      if (drop.kind === 'boulder') p.slots[slot]!.shieldHp = g.config.buildings.door[p.door.level - 1].hp
      p.boxes++
      p.gold -= next.gold
      p.power -= next.power
      return ''
    }
    const b =
      action === 'build'
        ? (p.slots[slot] = building(command.kind!, 1, g.elapsedMs))
        : slot === -1
          ? p.door
          : p.slots[slot]!
    p.gold -= next.gold
    p.power -= next.power
    b.level = next.level
    if (b.kind === 'door') {
      p.doorHp = next.hp
      for (const stone of p.slots) if (stone?.kind === 'boulder') stone.shieldHp = next.hp
      p.repairEndMs = 0
    }
    // 节拍变更从升级时重算，避免同一时段结算两种电量。
    if (b.kind === 'game' && next.level === 2) b.cycleStartMs = g.elapsedMs
    b.lastYieldMs = -1 // 升级时结束旧产量浮字，未到周期不得提前提示产出
    if (next.cooldownMs) p.cooldowns[b.kind + next.level] = g.elapsedMs + next.cooldownMs
  }
  return ''
}

// 普通模式首盘、开局前 600 秒，真人房主的维修效果翻倍。
export function repairScale(g: Game, p: Player) {
  return p.firstMatch && g.elapsedMs < 600000 ? 2 : 1
}

export function produce(g: Game, p: Player) {
  const { buildings, repairFraction } = g.config
  if (p.doorHp > 0 && p.repairEndMs) {
    const max = buildings.door[p.door.level - 1].hp
    const elapsed = g.config.repairMs - p.repairEndMs + g.elapsedMs
    const pulses = Math.floor(elapsed / 250) - Math.floor((elapsed - g.config.tickMs) / 250)
    const amount = (pulses * max * repairFraction * repairScale(g, p)) / 20
    p.doorHp = Math.min(max, p.doorHp + amount)
    if (g.elapsedMs >= p.repairEndMs) p.repairEndMs = 0
  }
  for (const b of p.slots) {
    if (!b || b.kind === 'at') continue
    const level = buildings[b.kind][b.level - 1]
    // Fs / Ps 在产出时钟上检查目标，连挠与狂暴不会额外结算赔款。
    if (b.kind === 'dogtailgrass' || b.kind === 'bigdogtailgrass') {
      if (g.elapsedMs - b.cycleStartMs < 1000) continue
      b.cycleStartMs += 1000
      const h = g.ghost
      if (h.phase !== 'attack' || h.target === null || g.players[h.target] !== p) continue
      const row = g.config.ghostLevels[h.level - 1]
      const atk = g.config.indexedStats ? row.attack : row.tableAttack
      p.gold +=
        b.kind === 'dogtailgrass'
          ? Math.min(64, Math.round(atk * 0.1))
          : Math.min(512, Math.round(atk * 0.5))
      b.lastYieldMs = g.elapsedMs
      continue
    }
    if (level.blueprint) {
      if (b.kind === 'smoney' && g.elapsedMs - b.cycleStartMs >= 1000) {
        b.cycleStartMs += 1000
        p.gold += p.pendingGold
        p.pendingGold = 0
      }
      // R9-16：各台从各自的放置时刻计秒，按最大耐久计算，不超过上限。
      if (b.kind === 'repair' && g.elapsedMs - b.cycleStartMs >= 1000 && p.doorHp > 0) {
        b.cycleStartMs += 1000
        const max = buildings.door[p.door.level - 1].hp
        p.doorHp = Math.min(max, (Math.round(p.doorHp * 100) + max * g.config.devices.healPct * repairScale(g, p)) / 100)
      }
      continue
    }
    if (!level.goldPerSec && !level.powerPerSec) continue
    const seconds = b.kind === 'game' && b.level === 1 ? 2 : 1
    if (g.elapsedMs - b.cycleStartMs < seconds * 1000) continue
    b.cycleStartMs += seconds * 1000
    b.lastYieldMs = g.elapsedMs
    p.gold += level.goldPerSec * seconds
    p.power += level.powerPerSec * seconds
  }
}

export const act = (g: Game, c: Command) => execute(g, g.players[0], c)
export const quote = (g: Game, c: Command) => preview(g, g.players[0], c)
