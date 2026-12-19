import { extraLevels } from './classic'
import data from './numbers.json'
import type { Kind, Level } from './types'
import floor from './floor.json'
import { layout } from './layout'

// 数值来自 scripts/extract-game.mjs 对 full_numbers.json 的投影。
// 以下为 PRD 章节补充的规则与 U 项选择，详见 docs/engine.md。
export const gameConfig = {
  buildings: { ...data.buildings, ...extraLevels() } as Record<Kind, Level[]>,
  ghostLevels: data.levels,
  devices: {
    healPct: data.devices.healPct,
    slowPct: data.devices.slowPct,
    reflectPct: data.devices.reflectPct,
  },
  ...data.combat,
  tickMs: 100,
  prepareMs: 30_000, // FR-IN-02
  dawnMs: 600_000, // U9-01，含选房的总局长
  initialGold: 0,
  initialPower: 0,
  autoAssignOnTimeout: false,
  floor,
  roomIds: layout(floor).rooms.map((r) => r.id),
  // 兼容旧版缓存页面（service worker 仍缓存着旧 app.js 时，会用这三个字段分配房间槽位和算门位）。
  // 新代码不再读取它们，仅用于旧页面在新服务端配置下不崩溃；待旧缓存清空后可删除。
  columns: 4,
  rows: 4,
  roomSpacing: 2,
  crossRoom: true,
  // R9-03：原版内部按 2×面板射程（格）判定，面板仍显示表列 r；可跨墙、跨房。
  rangeScale: 2,
  attackStep: 0.05,
  ragePeriod: 20000,
  rageDuration: 8000,
  repairMs: 5000, // quq / iyv / ioz / rrn，五轮，每轮四次
  repairCooldownMs: 20000, // SkillUI.jdf
  repairFraction: 0.5,
  indexedStats: true, // R9-13
  expRate: 0, // 经典第 1 格
  fillHpOnLevelUp: false,
  rethinkMs: 10_000, // FR-IN-24
  holdRatio: 0.8, // §9.4.4
  rethinkRatio: 0.5,
  rethinkAfterLevel: 5,
  lateRethinkMs: 20_000,
  ai: {
    matchChance: 0.7, // PRD §10 P-09，每秒尝试补一名队友
    walkSpeed: 6.5,
    chooseMs: [3000, 6000, 9000, 12_000, 15_000],
    decisionMs: 1000,
    bedBeforeTower: 4,
    maxBed: 5,
    maxDoor: 6,
    maxTower: 4,
    towerSlot: 13,
    gameSlot: 2,
  },
}
