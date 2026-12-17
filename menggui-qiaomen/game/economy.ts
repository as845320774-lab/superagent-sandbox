import type { Building, Command, Game, GameConfig, Kind, Level, Player, Quote } from './types'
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
}

function allowed(g: Game, p: Player, kind: Kind, next: Level): string {
  const { prereq, level, cap } = next
  if (next.blueprint && !(p.inventory[kind] > 0)) return '需在楼内商店购买' + next.name + '蓝图'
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
  const wait = p.cooldowns[kind + level] - g.elapsedMs
  if (wait > 0) return '冷却中 · ' + Math.ceil(wait / 1000) + '秒'
  if (next.gold > p.gold) return '金币不足'
  if (next.power > p.power) return '闪电不足'
  return ''
}

// 菜单和提交共用这一步检查，避免显示费用、前置和扣款漂移。
export function preview(g: Game, p: Player, { action, slot, kind }: Command): Quote {
  if (!Number.isInteger(slot) || slot < -1 || slot >= p.slots.length) {
    return { current: null, next: null, error: '位置无效' }
  }
  const b = slot === -1 ? p.door : p.slots[slot]
  const levels = g.config.buildings
  const current = b ? levels[b.kind][b.level - 1] : null
  const next =
    action === 'build' && kind && kind !== 'bed' && kind !== 'door' && Object.hasOwn(levels, kind)
      ? levels[kind][0]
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
    if (!kind || !next) return reply('不可建造')
    return reply(allowed(g, p, kind, next))
  }
  if (!current || !b) return reply('此处没有建筑')
  if (action === 'upgrade') return reply(next ? allowed(g, p, b.kind, next) : '已满级')
  if (action === 'sell') return reply(current.dismantle ? '' : '不可拆除')
  if (action !== 'repair' || b.kind !== 'door') return reply('只能修复门')
  if (p.repairEndMs) return reply('修复中 · ' + Math.ceil((p.repairEndMs - g.elapsedMs) / 1000) + '秒')
  return reply(p.doorHp >= current.hp ? '门已满血' : '')
}

export function execute(g: Game, p: Player, command: Command): string {
  const { action, slot } = command
  const { error, current, next } = preview(g, p, command)
  if (error) return error

  if (action === 'repair') {
    p.repairEndMs = g.elapsedMs + g.config.repairMs
  } else if (action === 'sell' && current) {
    // 第 8 章 doResale：逐币种 floor(本级成本 / 2)，64 特判为 65，直接读取投影列。
    p.gold += current.refundGold
    p.power += current.refundPower
    p.slots[slot] = null
  } else if (next) {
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
      p.repairEndMs = 0
    }
    // 节拍变更从升级时重算，避免同一时段结算两种电量。
    if (b.kind === 'game' && next.level === 2) b.cycleStartMs = g.elapsedMs
    b.lastYieldMs = -1 // 升级时结束旧产量浮字，未到周期不得提前提示产出
    if (next.cooldownMs) p.cooldowns[b.kind + next.level] = g.elapsedMs + next.cooldownMs
  }
  return ''
}

export function produce(g: Game, p: Player) {
  const { buildings, repairFraction } = g.config
  if (p.repairEndMs && g.elapsedMs >= p.repairEndMs) {
    const max = buildings.door[p.door.level - 1].hp
    p.doorHp = Math.min(max, p.doorHp + max * repairFraction)
    p.repairEndMs = 0
  }
  for (const b of p.slots) {
    if (!b || b.kind === 'at') continue
    const level = buildings[b.kind][b.level - 1]
    if (level.blueprint) {
      // R9-16：各台从各自的放置时刻计秒，按最大耐久计算，不超过上限。
      if (b.kind === 'repair' && g.elapsedMs - b.cycleStartMs >= 1000 && p.doorHp > 0) {
        b.cycleStartMs += 1000
        const max = buildings.door[p.door.level - 1].hp
        p.doorHp = Math.min(max, (Math.round(p.doorHp * 100) + max * g.config.devices.healPct) / 100)
      }
      continue
    }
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
