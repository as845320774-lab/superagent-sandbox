import { gameConfig, quote, type Command, type Game, type Kind, type Level } from '../game'
import type { Session } from './session'

export const lineNames = Object.fromEntries(
  Object.entries(gameConfig.buildings).map(([k, v]) => [k, v[0].name]),
) as Record<Kind, string>
Object.assign(lineNames, { bed: '床', door: '门', game: '游戏机', at: '炮台', mine: '矿场' })
export const builds = ['at', 'game', 'mine'] as const

export const shortcuts = ['bed', 'door', ...builds] as const

export function formatTime(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
}

export function getTime(g: Game) {
  if (g.elapsedMs < g.config.prepareMs)
    return {
      label: g.players[0].room ? '出没' : '选房',
      time: formatTime(g.config.prepareMs - g.elapsedMs),
    }
  return { label: '天亮', time: formatTime(g.config.dawnMs - g.elapsedMs) }
}

export function ghostStatus(g: Game) {
  const { phase, target } = g.ghost
  const place = target == null ? '' : g.players[target].room
  switch (phase) {
    case 'waiting':
      return '猎梦者尚未出现'
    case 'approach':
      return '正前往 ' + place
    case 'attack':
      return '正在攻击 ' + place
    case 'retreat':
      return '正在撤离 ' + place
    case 'heal':
      return '出生点回血中'
    case 'dead':
      return '猎梦者已被击败'
  }
}

export function effect(kind: Kind, row: Level) {
  switch (kind) {
    case 'bed':
    case 'mine':
      return '每秒 +' + row.goldPerSec + ' 金币'
    case 'door':
      return '门血量 ' + row.hp
    case 'game':
      return row.level === 1 ? '每 2 秒 +' + row.powerPerSec * 2 + ' 电' : '每秒 +' + row.powerPerSec + ' 电'
    case 'at':
      return '攻击 ' + row.attack + ' · 射程 ' + row.range + ' 格'
    default:
      return row.description
  }
}

// 所有预览均向引擎询价。提交时由引擎在同一个状态上复核，画面上的置灰不作为扣费依据。
export function details(s: Session) {
  const { slot, kind, level } = s.site!
  const placed = slot === -1 || !!s.me.slots[slot]
  const command: Command = placed ? { action: 'upgrade', slot } : { action: 'build', slot, kind, level }
  const { current, next, error } = quote(s.game, command)
  let hint = error
  if (error === '金币不足' && next) hint += '，还差 ' + (next.gold - s.me.gold) + ' 金币，等床或矿场产出'
  if (error === '闪电不足' && next) hint += '，还差 ' + (next.power - s.me.power) + ' 电，由游戏机产出'
  if (!error && next?.prereq) {
    const [dep, level] = next.prereq.split('_')
    hint = '已满足 ' + lineNames[dep as Kind] + ' Lv.' + level
  }
  if (!hint && kind === 'at') hint = '每 ' + s.game.config.shotMs / 1000 + ' 秒攻击一次，靠近走廊更容易命中'
  if (!hint && kind === 'door') hint = '升级后回满血量'
  if (!hint && kind === 'bed') hint = '升级床可加快金币产出'
  if (!hint && kind === 'game') hint = '闪电可用于建造矿场和高级升级'
  if (!hint && kind === 'mine') hint = '矿场只消耗电'
  if (!hint && next?.blueprint) hint = kind === 'dice' ? '随机变成一种道具' : '本房上限 ' + next.cap + ' 座'
  return { command, placed, current, next, error, hint }
}
