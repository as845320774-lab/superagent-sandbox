import classic from '../shared/classic.json'
import floors from './floors.json'
import { layout } from './layout'
import type { GameConfig, Kind, Level, Player } from './types'

export const menu = classic.menu
export const tasks = classic.tasks
export const taskGames = classic.taskGames
export const drops = classic.drops
export const classicFloors = floors

// 首日 zai 用经典胜场索引。未开启每日地图时 fhv 的默认值是 map0。
export function classicMap(config: GameConfig, wins: number, firstDay: boolean) {
  const floor = { ...config.floor, ...floors[firstDay ? wins % 7 : 7] }
  // 普通入口 xbq 设置 xiv，地图槽 0 的 pgu 取 dbb。其余四线与 zbm 相同。
  const at = config.buildings.at.map((r, i) => {
    const gold = Number(classic.classicAt[i][1])
    return { ...r, gold, refundGold: refund(gold) }
  })
  return {
    ...config,
    buildings: { ...config.buildings, at },
    floor,
    roomIds: layout(floor).rooms.map((r) => r.id),
  }
}

export function taskComplete(p: Player, step: number) {
  if (!p.room) return false
  const bed = p.slots[0]!.level
  const count = (k: Kind, min = 1) => p.slots.filter((b) => b?.kind === k && b.level >= min).length
  return (
    [
      true,
      bed >= 2,
      p.door.level >= 2,
      bed >= 3,
      bed >= 4,
      count('at') >= 2,
      bed >= 5,
      count('game') >= 2,
      bed >= 7,
      count('at', 5) > 0,
      count('mine') > 0,
    ][step] ?? false
  )
}

const production = ['splitbed', 'frogbed', 'grave', 'moneystone', 'popsicle']
const refund = (v: number) => (Math.floor(v / 2) === 64 ? 65 : Math.floor(v / 2))
export function extraLevels() {
  const result: Partial<Record<Kind, Level[]>> = {}
  for (const [key, rows] of Object.entries(classic.extras)) {
    const kind = key as Kind
    const blueprint = classic.shop.some((x) => x.id === kind)
    const levels = rows.map(({ row, description, cap, cd, removable }, i) => {
      const [name, gold, power, value, range, prereq] = row as [
        string,
        number,
        number,
        number,
        number,
        string,
      ]
      return {
        name,
        level: i + 1,
        gold,
        power,
        prereq,
        description,
        blueprint,
        range,
        attack: range ? value : 0,
        hp: 0,
        goldPerSec: production.includes(kind) ? value : 0,
        powerPerSec: 0,
        refundGold: kind === 'frogAt' ? 1 : refund(gold),
        refundPower: kind === 'frogAt' ? 0 : refund(power),
        cap,
        cooldownMs: cd * 1000,
        dismantle: removable,
      }
    })
    result[kind] = levels
  }
  return result
}
