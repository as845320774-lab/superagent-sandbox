// 宿舍楼平面图的行走、碰撞与点击自动寻路。房间几何来自 game/layout.ts，
// 与引擎的 doorPos / slotPos 使用同一套坐标（单位：格），保证画面和规则一致。
import {
  CORRIDOR,
  DOOR_HALF,
  layout,
  pathLength,
  pointOnPath,
  type MapGeo,
  type Point,
  type RoomGeo,
  type RoomSpec,
} from '../game/layout'

export type { MapGeo, Point, RoomGeo }
export { CORRIDOR, layout }

export const TILE = 48 // 夜战/房间视图下每格像素
export const RADIUS = 0.34 // 角色半径（格）
export const SPEED = 6.5 // 格 / 秒，摇杆/键盘手动移动速度
export const AUTO_SPEED = 8.5 // 格 / 秒，点击空房后的自动前往速度（略快，减少被 AI 抢先）

// 同一份房间配置只推导一次几何。
const cache = new WeakMap<RoomSpec[], MapGeo>()
export function getMap(specs: RoomSpec[]): MapGeo {
  let map = cache.get(specs)
  if (!map) {
    map = layout(specs)
    cache.set(specs, map)
  }
  return map
}

export function rooms(specs: RoomSpec[]): RoomGeo[] {
  return getMap(specs).rooms
}

// 房门与房间中心（格）。centerOf 同时是点击寻路的终点，站在这里就算进了房。
export function doorOf(room: Pick<RoomGeo, 'doorX' | 'doorY'>): Point {
  return { x: room.doorX, y: room.doorY }
}
export function centerOf(room: Pick<RoomGeo, 'x' | 'y' | 'cols' | 'rows'>): Point {
  return { x: room.x + room.cols / 2, y: room.y + room.rows / 2 }
}

// 角色站在哪间房内部（只看房间内部，不含门口走廊）。
export function insideRoomAt(map: MapGeo, x: number, y: number): RoomGeo | null {
  for (const r of map.rooms) {
    if (x >= r.x + RADIUS && x <= r.x + r.cols - RADIUS && y >= r.y + RADIUS && y <= r.y + r.rows - RADIUS) return r
  }
  return null
}

// 角色是半径 RADIUS 的圆：走廊和空房内部可走；房间墙体只在门洞处可穿过；
// 已被占用的房间（blocked）整个不可进入。
export function walkable(map: MapGeo, x: number, y: number, blocked: (id: string) => boolean): boolean {
  if (x < RADIUS || y < RADIUS || x > map.width - RADIUS || y > map.height - RADIUS) return false
  for (const r of map.rooms) {
    if (x < r.x - RADIUS || x > r.x + r.cols + RADIUS || y < r.y - RADIUS || y > r.y + r.rows + RADIUS) continue
    if (blocked(r.id)) return false
    const interior = x >= r.x + RADIUS && x <= r.x + r.cols - RADIUS && y >= r.y + RADIUS && y <= r.y + r.rows - RADIUS
    const centred = Math.abs(x - r.doorX) <= DOOR_HALF
    const doorway =
      r.door === 'bottom'
        ? centred && y >= r.y + r.rows - RADIUS && y <= r.y + r.rows + RADIUS + 0.08
        : centred && y <= r.y + RADIUS && y >= r.y - RADIUS - 0.08
    return interior || doorway
  }
  return true
}

// 按轴分别尝试移动，贴墙时可以沿墙滑动；细小步进避免一帧跨墙。
export function stepAvatar(
  map: MapGeo,
  pos: Point,
  dx: number,
  dy: number,
  ms: number,
  blocked: (id: string) => boolean,
): Point {
  const length = Math.hypot(dx, dy)
  if (!length || ms <= 0) return pos
  const total = Math.min(1, length) * SPEED * (ms / 1000)
  const ux = dx / length,
    uy = dy / length
  const steps = Math.max(1, Math.ceil(total / 0.06))
  const step = total / steps
  let x = pos.x,
    y = pos.y
  for (let k = 0; k < steps; k++) {
    if (walkable(map, x + ux * step, y, blocked)) x += ux * step
    if (walkable(map, x, y + uy * step, blocked)) y += uy * step
  }
  return { x, y }
}

// 在 0.25 格网格上做 BFS：从当前位置走到目标房间中心，路径只穿过走廊、门洞和空房。
// 这样玩家点一下空房就能自动走过去，不必和小摇杆较劲。
const GRID_STEP = 0.25
export function findPath(map: MapGeo, from: Point, to: Point, blocked: (id: string) => boolean): Point[] {
  const nx = Math.ceil(map.width / GRID_STEP),
    ny = Math.ceil(map.height / GRID_STEP)
  const node = (i: number, j: number): Point => ({ x: (i + 0.5) * GRID_STEP, y: (j + 0.5) * GRID_STEP })
  const clampI = (v: number) => Math.min(nx - 1, Math.max(0, Math.floor(v / GRID_STEP)))
  const clampJ = (v: number) => Math.min(ny - 1, Math.max(0, Math.floor(v / GRID_STEP)))
  const start: [number, number] = [clampI(from.x), clampJ(from.y)]
  const goal: [number, number] = [clampI(to.x), clampJ(to.y)]
  // 起点/终点所在节点必须可走；若恰好不可走（贴墙），尝试直接返回直线。
  const open = (i: number, j: number) => walkable(map, (i + 0.5) * GRID_STEP, (j + 0.5) * GRID_STEP, blocked)
  if (!open(goal[0], goal[1])) return []
  const key = (i: number, j: number) => j * nx + i
  const prev = new Int32Array(nx * ny).fill(-1)
  const seen = new Uint8Array(nx * ny)
  const queue = new Int32Array(nx * ny)
  let head = 0,
    tail = 0
  // 起点不可走时，找它附近最近的可走节点（例如角色贴墙）。
  let s = key(start[0], start[1])
  if (!open(start[0], start[1])) {
    let found = false
    for (let rad = 1; rad <= 4 && !found; rad++) {
      for (let dj = -rad; dj <= rad && !found; dj++)
        for (let di = -rad; di <= rad && !found; di++) {
          const i = start[0] + di,
            j = start[1] + dj
          if (i >= 0 && j >= 0 && i < nx && j < ny && open(i, j)) {
            s = key(i, j)
            found = true
          }
        }
    }
    if (!found) return []
  }
  seen[s] = 1
  queue[tail++] = s
  const target = key(goal[0], goal[1])
  while (head < tail) {
    const cur = queue[head++]
    if (cur === target) break
    const ci = cur % nx,
      cj = (cur - ci) / nx
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const i = ci + di,
        j = cj + dj
      if (i < 0 || j < 0 || i >= nx || j >= ny) continue
      const k = key(i, j)
      if (seen[k] || !open(i, j)) continue
      seen[k] = 1
      prev[k] = cur
      queue[tail++] = k
    }
  }
  if (!seen[target]) return []
  const cells: [number, number][] = []
  for (let cur = target; cur >= 0; cur = prev[cur]) cells.push([cur % nx, Math.floor(cur / nx)])
  cells.reverse()
  const raw = cells.map(([i, j]) => node(i, j))
  // 去掉同一直线上的中间点，让角色走直线段。
  const pts: Point[] = []
  for (const p of raw) {
    while (pts.length >= 2) {
      const a = pts[pts.length - 2],
        b = pts[pts.length - 1]
      const cross = (b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x)
      if (Math.abs(cross) > 1e-9) break
      pts.pop()
    }
    pts.push(p)
  }
  // 终点精确落在房间中心。
  pts.push(to)
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 1e-6)
}

// 沿寻路折线前进，返回新位置与是否到达终点。
export function advancePath(path: Point[], from: Point, ms: number): { pos: Point; done: boolean } {
  // from 始终在折线上：找到离 from 最近的线段位置，再向前推进。
  const total = pathLength(path)
  if (!path.length || total === 0) return { pos: from, done: true }
  let best = 0,
    bestDist = Infinity
  for (let i = 0; i <= 40; i++) {
    const p = pointOnPath(path, (total * i) / 40)
    const d = Math.hypot(p.x - from.x, p.y - from.y)
    if (d < bestDist) {
      bestDist = d
      best = (total * i) / 40
    }
  }
  const next = Math.min(total, best + AUTO_SPEED * (ms / 1000))
  return { pos: pointOnPath(path, next), done: next >= total - 1e-6 }
}

export { SPEED as WALK_SPEED }
