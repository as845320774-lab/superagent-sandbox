import type floor from './floor.json'

type Floor = typeof floor
export type Point = { x: number; y: number }
export type RoomGeo = {
  id: string
  x: number
  y: number
  cols: number
  rows: number
  cells: { col: number; row: number }[]
  slotCount: number
  bed: Point
  doorX: number
  doorY: number
  rotation: number
  outside: Point
}
export type MapGeo = {
  tiles: number[][]
  rooms: RoomGeo[]
  owner: string[][]
  width: number
  height: number
  spawn: Point
  starts: Point[]
  spawns: Point[]
}

const dirs = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
]
const center = ([row, col]: number[]) => ({ x: col + 0.5, y: row + 0.5 })
const cache = new WeakMap<Floor, MapGeo>()

// 客户端 wjw / tnf / avp：以每张床为起点四向展开，遇门停止。
// 14 为床，15–18 为旋转的门。0 为走廊，1 为房内地板，其余 map26 瓦片不可通行。
export function layout(source: Floor): MapGeo {
  const known = cache.get(source)
  if (known) return known
  const { tiles } = source
  const owner = tiles.map((row) => row.map(() => ''))
  const rooms: RoomGeo[] = []
  tiles.forEach((line, row) =>
    line.forEach((code, col) => {
      if (code !== 14) return
      const id = row + '_' + col
      const cells = [{ row, col }]
      owner[row][col] = id
      const doors = new Set<number>()
      for (const cell of cells) {
        for (const [dx, dy] of dirs) {
          const x = cell.col + dx,
            y = cell.row + dy
          const tile = tiles[y]?.[x]
          if (tile >= 15 && tile <= 18) doors.add(y * line.length + x)
          if (tile !== 1 || owner[y][x]) continue
          owner[y][x] = id
          cells.push({ row: y, col: x })
        }
      }
      if (doors.size !== 1) throw Error('房门数据异常 ' + id)
      const [key] = doors
      const dc = key % line.length,
        dr = Math.floor(key / line.length)
      owner[dr][dc] = id
      const exit = dirs.find(([dx, dy]) => tiles[dr + dy][dc + dx] === 0)
      if (!exit) throw Error('门外没有走廊 ' + id)
      const xs = cells.map((c) => c.col),
        ys = cells.map((c) => c.row)
      const x = Math.min(...xs),
        y = Math.min(...ys)
      const bed = center([row, col])
      const rest = cells.slice(1).sort((a, b) => a.row - b.row || a.col - b.col)
      rooms.push({
        id,
        x,
        y,
        cols: Math.max(...xs) - x + 1,
        rows: Math.max(...ys) - y + 1,
        cells: [cells[0], ...rest].map((c) => ({ col: c.col - x, row: c.row - y })),
        slotCount: cells.length,
        bed,
        doorX: dc + 0.5,
        doorY: dr + 0.5,
        rotation: (tiles[dr][dc] - 15) * 90,
        outside: center([dr + exit[1], dc + exit[0]]),
      })
    }),
  )
  const starts = source.players.map(center)
  const map = {
    tiles,
    rooms,
    owner,
    width: tiles[0].length,
    height: tiles.length,
    starts,
    spawn: starts[0],
    spawns: source.hunters.map(center),
  }
  cache.set(source, map)
  return map
}

// 队友可经过自己目标房间，猎梦者只经过走廊与起止门格。
export function route(map: MapGeo, from: Point, to: Point, room?: string): Point[] {
  const key = (p: Point) => Math.floor(p.y) * map.width + Math.floor(p.x)
  const start = key(from),
    goal = key(to)
  const prev = new Map([[start, -1]])
  const queue = [start]
  for (const k of queue) {
    if (k === goal) break
    const row = Math.floor(k / map.width),
      col = k % map.width
    for (const [dx, dy] of dirs) {
      const x = col + dx,
        y = row + dy,
        n = y * map.width + x
      if (prev.has(n) || (n !== goal && map.tiles[y]?.[x] !== 0 && map.owner[y]?.[x] !== room)) continue
      if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue
      queue.push(n)
      prev.set(n, k)
    }
  }
  if (!prev.has(goal)) return []
  const path = [to]
  for (let k = prev.get(goal)!; k !== start && k !== -1; k = prev.get(k)!)
    path.push(center([Math.floor(k / map.width), k % map.width]))
  return [from, ...path.reverse()]
}

export function pathLength(path: Point[]): number {
  let len = 0
  for (let i = 1; i < path.length; i++)
    len += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y)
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
