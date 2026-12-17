import data from './numbers.json'
import type { Kind, Level } from './types'

// 数值来自 scripts/extract-game.mjs 对 full_numbers.json 的投影。
// 以下为 PRD 章节补充的规则与 U 项选择，详见 docs/engine.md。
export const gameConfig = {
  buildings: data.buildings as Record<Kind, Level[]>,
  ghostLevels: data.levels,
  devices: data.devices,
  ...data.combat,
  tickMs: 100,
  prepareMs: 30_000, // FR-IN-02
  dawnMs: 300_000, // U-CORE-02，含选房的总局长
  initialGold: 0,
  initialPower: 0,
  autoAssignOnTimeout: false,
  roomIds: ['A', 'B', 'C'].flatMap((c) => [1, 2, 3, 4].map((i) => c + i)),
  columns: 4,
  rows: 4,
  roomSpacing: 2,
  crossRoom: false,
  repairMs: 3000, // FR-IN-19，U：每次恢复 1/5
  repairFraction: 0.2,
  indexedStats: true, // R9-13
  expRate: 0, // 经典第 1 格
  fillHpOnLevelUp: false,
  rethinkMs: 10_000, // FR-IN-24
  holdRatio: 0.8, // §9.4.4
  rethinkRatio: 0.5,
  rethinkAfterLevel: 5,
  lateRethinkMs: 20_000,
  ai: {
    // 准备阶段 5 名 AI 队友依次准备完毕的耗时（毫秒）；全部准备后进入选房大地图。
    readyMs: [800, 1600, 2400, 3200, 4000],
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
