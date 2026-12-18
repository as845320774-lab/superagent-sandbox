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
  parent: string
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
  const tiles = source.tiles.map((line) => line.map((code) => (code === 11 || code === 12 ? 0 : code)))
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
      // 套间的公共墙上可能有两扇门。优先外门，否则按旋转方向判断归属。
      if (!doors.size) throw Error('房门数据异常 ' + id)
      const key =
        [...doors].find((k) => {
          const r = Math.floor(k / line.length),
            c = k % line.length
          return dirs.some(([dx, dy]) => tiles[r + dy][c + dx] === 0)
        }) ??
        [...doors].find((k) => {
          const r = Math.floor(k / line.length),
            c = k % line.length
          const [dx, dy] = dirs[tiles[r][c] - 15]
          return owner[r - dy][c - dx] === id
        }) ??
        [...doors][0]
      const dc = key % line.length,
        dr = Math.floor(key / line.length)
      owner[dr][dc] = id
      const exit =
        dirs.find(([dx, dy]) => tiles[dr + dy][dc + dx] === 0) ??
        dirs.find(([dx, dy]) => tiles[dr + dy][dc + dx] === 1 && owner[dr + dy][dc + dx] !== id)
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
        parent: '',
        outside: center([dr + exit[1], dc + exit[0]]),
      })
    }),
  )
  for (const r of rooms) r.parent = owner[Math.floor(r.outside.y)][Math.floor(r.outside.x)]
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

// 队友与猎梦者经走廊、起止房及其外间寻路。
export function route(map: MapGeo, from: Point, to: Point, room?: string): Point[] {
  const key = (p: Point) => Math.floor(p.y) * map.width + Math.floor(p.x)
  const start = key(from),
    goal = key(to)
  const allowed = new Set<string>()
  for (let id of [
    room,
    map.owner[Math.floor(from.y)]?.[Math.floor(from.x)],
    map.owner[Math.floor(to.y)]?.[Math.floor(to.x)],
  ]) {
    while (id && !allowed.has(id)) {
      allowed.add(id)
      id = map.rooms.find((r) => r.id === id)?.parent
    }
  }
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
      if (prev.has(n) || (n !== goal && map.tiles[y]?.[x] !== 0 && !allowed.has(map.owner[y]?.[x]))) continue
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
