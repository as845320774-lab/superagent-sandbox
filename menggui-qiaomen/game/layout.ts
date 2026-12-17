// 宿舍楼平面图（与原版《猛鬼宿舍/躺平发育》一致的 3 列 × 4 行布局）。
// 列从左到右为 A/B/C，行从上到下为 1–4，共 12 间：A1–A4、B1–B4、C1–C4。
// 门只开在房间上墙或下墙的中央：1、3 行门朝下，2、4 行门朝上，分别开向两条横向走廊。
// 两条横向走廊在左右两端由纵向走廊连通；角色、猎梦者都只能走走廊和空房。
// 坐标单位是“格”，与 UI 的 TILE 像素换算相乘即可。

export type DoorSide = 'top' | 'bottom'

export type RoomSpec = {
  id: string
  col: number // 0=A, 1=B, 2=C
  row: number // 0..3 对应 1..4
  door: DoorSide
  cols: number // 房内格子的列数（也是房间宽度，格）
  rows: number // 房内格子的行数（也是房间高度，格）
  skip?: number[] // 被墙体占掉的整格下标（row * cols + col），不计入可建造槽位
}

export type Cell = { row: number; col: number }
export type Point = { x: number; y: number }
export type RoomGeo = RoomSpec & {
  x: number
  y: number
  doorX: number
  doorY: number
  corridorY: number
  cells: Cell[]
  slotCount: number
}
export type MapGeo = {
  rooms: RoomGeo[]
  width: number
  height: number
  upperY: number
  lowerY: number
  spawn: Point
  spawns: Point[] // 原版四个出生点：北、东、南、西，都在纵向走廊上
}

export const GRID_COLS = 3
export const GRID_ROWS = 4
export const CORRIDOR = 2 // 走廊宽度（格），也是左右两端纵向走廊的宽度
export const DOOR_HALF = 0.62 // 门洞半宽（格）

export function roomCells(spec: RoomSpec): Cell[] {
  const skip = new Set(spec.skip ?? [])
  const cells: Cell[] = []
  for (let row = 0; row < spec.rows; row++)
    for (let col = 0; col < spec.cols; col++) if (!skip.has(row * spec.cols + col)) cells.push({ row, col })
  return cells
}

export function slotsOf(rooms: RoomSpec[], id: string): number {
  const spec = rooms.find((r) => r.id === id)
  return spec ? roomCells(spec).length : 0
}

export function maxSlots(rooms: RoomSpec[]): number {
  return rooms.reduce((m, r) => Math.max(m, roomCells(r).length), 0)
}

// 由房间定义推导整栋楼的几何：列宽取该列最宽房间，行高取该行最高房间；
// 门朝下的房间贴着所在行的下沿，门朝上的房间贴着上沿，保证门总是开向走廊。
export function layout(rooms: RoomSpec[]): MapGeo {
  const colW = Array.from({ length: GRID_COLS }, (_, c) => 0)
  const rowH = Array.from({ length: GRID_ROWS }, (_, r) => 0)
  for (const r of rooms) {
    colW[r.col] = Math.max(colW[r.col], r.cols)
    rowH[r.row] = Math.max(rowH[r.row], r.rows)
  }
  const colX: number[] = []
  let x = CORRIDOR
  for (let c = 0; c < GRID_COLS; c++) {
    colX[c] = x
    x += colW[c]
  }
  const width = x + CORRIDOR
  // 行 0 贴顶；行 1 与行 0 之间是上走廊；行 2 与行 1 背靠背；行 3 与行 2 之间是下走廊。
  const gapAfter = [true, false, true, false]
  const rowY: number[] = []
  let y = 0
  for (let r = 0; r < GRID_ROWS; r++) {
    rowY[r] = y
    y += rowH[r] + (gapAfter[r] ? CORRIDOR : 0)
  }
  const height = y
  const upperY = rowY[1] - CORRIDOR / 2
  const lowerY = rowY[3] - CORRIDOR / 2
  const west = { x: CORRIDOR / 2, y: (upperY + lowerY) / 2 }
  // 北/南在左侧纵向走廊两端，东在右侧纵向走廊中部，西在左侧纵向走廊中部。
  const spawns = [
    { x: CORRIDOR / 2, y: 0.8 },
    { x: width - CORRIDOR / 2, y: (upperY + lowerY) / 2 },
    { x: CORRIDOR / 2, y: height - 0.8 },
    { ...west },
  ]
  const spawn = { ...west }
  const geo = rooms.map((r): RoomGeo => {
    const rx = colX[r.col]
    const ry = r.door === 'bottom' ? rowY[r.row] + rowH[r.row] - r.rows : rowY[r.row]
    const corridorY = r.door === 'bottom' ? rowY[r.row] + rowH[r.row] + CORRIDOR / 2 : rowY[r.row] - CORRIDOR / 2
    const cells = roomCells(r)
    return {
      ...r,
      x: rx,
      y: ry,
      doorX: rx + r.cols / 2,
      doorY: r.door === 'bottom' ? ry + r.rows : ry,
      corridorY,
      cells,
      slotCount: cells.length,
    }
  })
  return { rooms: geo, width, height, upperY, lowerY, spawn, spawns }
}

// 走廊折线：从当前位置先到目标房间所在的横向走廊，再沿走廊到门口；撤退时原路返回自己的出生点。
export function ghostRoute(
  rooms: RoomSpec[],
  from: Point,
  roomId: string,
  phase: 'approach' | 'retreat',
  home: Point,
): Point[] {
  const map = layout(rooms)
  const target = map.rooms.find((r) => r.id === roomId)
  if (!target) return [from]
  const door = { x: target.doorX, y: target.doorY }
  const lane = target.corridorY
  const pts: Point[] =
    phase === 'approach'
      ? [from, { x: from.x, y: lane }, { x: target.doorX, y: lane }, door]
      : [from, { x: from.x, y: lane }, { x: home.x, y: lane }, home]
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 1e-6)
}

export function pathLength(path: Point[]): number {
  let len = 0
  for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
  return len
}

export function pointOnPath(path: Point[], distance: number): Point {
  let left = Math.max(0, distance)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (left <= seg || i === path.length - 1) {
      const t = seg === 0 ? 1 : Math.min(1, left / seg)
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    }
    left -= seg
  }
  return path[0] ?? { x: 0, y: 0 }
}
