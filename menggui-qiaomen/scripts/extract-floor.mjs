// 离线投影 2.5.21 普通模式实拍对应的 map26。仅读取数据，不执行客户端脚本。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [, , folder, decoded] = process.argv
const read = (name) => JSON.parse(readFileSync(join(folder, name + '.json'), 'utf8'))
const script = readFileSync(decoded, 'utf8')
const tiles = read('config_mapsData').map26
const { gon, tim } = read('ys_tables')
const guide = JSON.parse(script.match(/this\.qfx=\{0:.*?,26:(\[\[.*?\]\])\}/)[1])
const props = JSON.parse(script.match(/this\.tec=(\["grave_1".*?\])/)[1])
const weights = [...script.matchAll(/h<=([.\d]+)\*n\?this\.tec\[\d+\]/g)].map((m) =>
  Math.round(Number(m[1]) * 100),
)
assert.equal(weights.length + 1, props.length)
assert.match(script, /100\/95/)
assert.match(script, /14:"1010",15:"1020",16:"1021",17:"1022",18:"1023"/)
const data = {
  id: 'map26',
  tiles,
  players: gon[26],
  hunters: tim[26],
  guide,
  props: props.map((kind, i) => ({ kind, threshold: weights[i] ?? 95 })),
  titles: read('config_gameLevData').map(({ levTitle: name, color }) => ({ name, color })),
}
writeFileSync(
  new URL('../game/floor.json', import.meta.url),
  JSON.stringify(data, null, 2).replace(/\[\s*\d+(?:,\s*\d+)+\s*\]/g, (row) =>
    JSON.stringify(JSON.parse(row)),
  ) + '\n',
)
