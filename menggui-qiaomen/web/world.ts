// 宿舍楼大地图的布局与碰撞，单位是格。与 game/combat.ts 的 doorPos 对齐：
// world = engine + (13, 10)。4 列 × 3 行房间，房间 4×4 格，走廊 2 格宽。
export const ROOM_W = 4
export const ROOM_H = 4
export const GAP = 2
export const MARGIN = 2
export const COLS = 4
export const ROWS = 3
export const WORLD_W = MARGIN * 2 + COLS * ROOM_W + (COLS - 1) * GAP // 26
export const WORLD_H = MARGIN * 2 + ROWS * ROOM_H + (ROWS - 1) * GAP // 20
export const TILE = 48
// 走廊中央出生点，对应引擎坐标 (0, 0)。
export const SPAWN = { x: 13, y: 10 }
export const RADIUS = 0.34
export const SPEED = 5.5 // 格 / 秒

export const offsetX = MARGIN + ROOM_W / 2 + ((COLS - 1) * (ROOM_W + GAP)) / 2 // 13
export const offsetY = MARGIN + ROOM_H / 2 + ((ROWS - 1) * (ROOM_H + GAP)) / 2 // 10

export type RoomRect = { index: number; id: string; col: number; row: number; x: number; y: number }

export function rooms(roomIds: string[]): RoomRect[] {
  return roomIds.map((id, index) => {
    const col = index % COLS
    const row = Math.floor(index / COLS)
    return { index, id, col, row, x: MARGIN + col * (ROOM_W + GAP), y: MARGIN + row * (ROOM_H + GAP) }
  })
}

// 房门在房间下墙中央，门外就是走廊。
export function doorOf(room: Pick<RoomRect, 'x' | 'y'>) {
  return { x: room.x + ROOM_W / 2, y: room.y + ROOM_H }
}
export function centerOf(room: Pick<RoomRect, 'x' | 'y'>) {
  return { x: room.x + ROOM_W / 2, y: room.y + ROOM_H / 2 }
}

// 返回坐标落在哪个房间的墙体范围内（用于判断角色是否已进入房间）。
export function roomIndexAt(roomIds: string[], x: number, y: number): number | null {
  for (const r of rooms(roomIds)) {
    if (x >= r.x && x <= r.x + ROOM_W && y >= r.y && y <= r.y + ROOM_H) return r.index
  }
  return null
}

// 角色是半径 RADIUS 的圆：走廊和空房内部可行走；房间四壁只在门洞处可穿过；
// 已被别人占用的房间（blocked）门洞和内部都不可进入。
export function walkable(roomIds: string[], x: number, y: number, blocked: (index: number) => boolean): boolean {
  for (const r of rooms(roomIds)) {
    if (x < r.x - RADIUS || x > r.x + ROOM_W + RADIUS || y < r.y - RADIUS || y > r.y + ROOM_H + RADIUS) continue
    const closed = blocked(r.index)
    const interior = x >= r.x + RADIUS && x <= r.x + ROOM_W - RADIUS && y >= r.y + RADIUS && y <= r.y + ROOM_H - RADIUS
    const doorway = Math.abs(x - (r.x + ROOM_W / 2)) <= 0.62 && Math.abs(y - (r.y + ROOM_H)) <= RADIUS + 0.08
    if (!closed && (interior || doorway)) return true
    return false
  }
  return true
}

// 按轴分别尝试移动，贴墙时可以沿墙滑动。
export function stepAvatar(
  roomIds: string[],
  pos: { x: number; y: number },
  dx: number,
  dy: number,
  ms: number,
  blocked: (index: number) => boolean,
): { x: number; y: number } {
  const length = Math.hypot(dx, dy)
  if (!length || ms <= 0) return pos
  const total = Math.min(1, length) * SPEED * (ms / 1000)
  const ux = dx / length,
    uy = dy / length
  // 细小步进，避免一帧走太远直接穿墙落到房间内部。
  const steps = Math.max(1, Math.ceil(total / 0.08))
  const step = total / steps
  let x = pos.x,
    y = pos.y
  for (let k = 0; k < steps; k++) {
    if (walkable(roomIds, x + ux * step, y, blocked)) x += ux * step
    if (walkable(roomIds, x, y + uy * step, blocked)) y += uy * step
  }
  return { x, y }
}
