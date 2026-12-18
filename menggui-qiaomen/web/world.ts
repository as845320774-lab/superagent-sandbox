import { layout, type MapGeo, type Point, type RoomGeo } from '../game/layout'

export type { MapGeo, Point, RoomGeo }
export { layout as getMap }
export const TILE = 48
export const RADIUS = 0.22
export const SPEED = 6.5

export function centerOf(room: RoomGeo) {
  return { x: room.x + room.cols / 2, y: room.y + room.rows / 2 }
}

export function insideRoomAt(map: MapGeo, x: number, y: number) {
  const col = Math.floor(x),
    row = Math.floor(y)
  const tile = map.tiles[row]?.[col]
  if (tile !== 1 && tile !== 14) return null
  return map.rooms.find((r) => r.id === map.owner[row][col]) ?? null
}

export function walkable(map: MapGeo, x: number, y: number, blocked: (id: string) => boolean) {
  for (const dx of [-RADIUS, RADIUS])
    for (const dy of [-RADIUS, RADIUS]) {
      const col = Math.floor(x + dx),
        row = Math.floor(y + dy)
      if (map.tiles[row]?.[col] === 0) continue
      const id = map.owner[row]?.[col]
      if (!id || blocked(id)) return false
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
