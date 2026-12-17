import data from './numbers.json'
import type { Kind, Level } from './types'
import type { RoomSpec } from './layout'

export const roomSpecs: RoomSpec[] = [
  // 列 A/B/C 从左到右，行 1–4 从上到下。1、3 行门朝下，2、4 行门朝上。
  // 格数取自 PRD 表 3-5 的已知样本：A2=26、B3=25、A4=24、B1=22；C 列按原版整体偏小，其余房间格数在 15–26 区间内取值（U-CORE-10 待逐房复核）。
  { id: 'A1', col: 0, row: 0, door: 'bottom', cols: 6, rows: 4, skip: [0, 1, 4, 5] },
  { id: 'A2', col: 0, row: 1, door: 'top', cols: 6, rows: 5, skip: [26, 27, 28, 29] },
  { id: 'A3', col: 0, row: 2, door: 'bottom', cols: 6, rows: 4, skip: [0, 1, 4, 5] },
  { id: 'A4', col: 0, row: 3, door: 'top', cols: 6, rows: 4, skip: [] },
  { id: 'B1', col: 1, row: 0, door: 'bottom', cols: 5, rows: 5, skip: [0, 1, 4] },
  { id: 'B2', col: 1, row: 1, door: 'top', cols: 5, rows: 4, skip: [] },
  { id: 'B3', col: 1, row: 2, door: 'bottom', cols: 5, rows: 5, skip: [] },
  { id: 'B4', col: 1, row: 3, door: 'top', cols: 5, rows: 4, skip: [19] },
  { id: 'C1', col: 2, row: 0, door: 'bottom', cols: 4, rows: 4, skip: [0] },
  { id: 'C2', col: 2, row: 1, door: 'top', cols: 4, rows: 4, skip: [] },
  { id: 'C3', col: 2, row: 2, door: 'bottom', cols: 4, rows: 4, skip: [0] },
  { id: 'C4', col: 2, row: 3, door: 'top', cols: 4, rows: 4, skip: [] },
]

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
  rooms: roomSpecs,
  roomIds: roomSpecs.map((r) => r.id),
  // 兼容旧版缓存页面（service worker 仍缓存着旧 app.js 时，会用这三个字段分配房间槽位和算门位）。
  // 新代码不再读取它们，仅用于旧页面在新服务端配置下不崩溃；待旧缓存清空后可删除。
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
