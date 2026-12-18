// Read data literals only. Never import or execute the client bundle.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const [, , dir, path] = process.argv
const read = (k) => JSON.parse(readFileSync(dir + '/' + k + '.json', 'utf8'))
const src = readFileSync(path, 'utf8')
const { dbb, xsq, abr, gbs, ull, ila, bah, gon, tim, prg, zbm } = read('ys_tables')
const maps = read('config_mapsData')
const rhs = read('rhs_limits')
const { tables } = read('normal_mode_tables_clean')
const old = JSON.parse(readFileSync('game/numbers.json'))
for (const kind of ['at', 'door', 'bed', 'mine', 'game']) {
  const rows = old.buildings[kind]
  assert.deepEqual(
    rows.map((r) => [
      r.name,
      r.gold,
      r.power,
      r.attack || r.hp || r.goldPerSec || r.powerPerSec * (r.level === 1 ? 2 : 1),
      r.range,
      r.prereq,
    ]),
    tables[kind].map((x) => x.row),
  )
}
const { yna, zug, yst } = read('troll_tables_zs')
for (const [i, row] of old.levels.entries()) {
  const idx = i === 0 ? 0 : i + 1
  assert.deepEqual([row.hp, row.attack, row.tableHp, row.tableAttack], [zug[idx], yna[idx], zug[i], yna[i]])
  if (i + 1 < old.levels.length) assert.equal(row.baseXp, yst[i])
}
const { nzu, wpb } = read('characters_ws')
for (const [i, c] of JSON.parse(readFileSync('shared/catalog.json')).characters.entries()) {
  assert.deepEqual(
    c.skins.map((s) => s.name),
    nzu[i],
  )
  assert.deepEqual(
    c.skins.map((s) => s.price),
    wpb[i].slice(1),
  )
}
for (const kind of ['bed', 'door', 'game', 'mine']) assert.deepEqual(dbb[kind], zbm[kind])
const limits = JSON.parse(src.match(/xh\.ius=(\{spell:.*?\})/)[1].replace(/(\w+):/g, '"$1":'))
const rotation = JSON.parse(src.match(/\.zai=(\[.*?\])/)[1])
const guides = JSON.parse(src.match(/this\.qfx=(\{0:.*?\})/)[1].replace(/(\d+):/g, '"$1":'))
const floors = [...rotation, 0].map((i) => ({
  id: 'map' + i,
  players: gon[i],
  hunters: tim[i],
  tiles: maps['map' + i],
  guide: guides[i] || [],
}))
const initial = JSON.parse(src.match(/_blueprint:(\{spell:.*?\})/)[1].replace(/(\w+):/g, '"$1":'))
const shop = xsq.flatMap((ids, tab) =>
  ids.map((key) => {
    const [id, type] = key.split('_'),
      [name, cost] = abr[id]
    return {
      id,
      name,
      tab,
      initial: initial[id],
      price: type === '1' ? cost : 0,
      cap: ['meow', 'dice', 'diceCP'].includes(id) ? 20 : 0,
      description: gbs[id],
      plot: ull[id] || '',
    }
  }),
)
const tasks = JSON.parse(src.match(/this\.ngq=(\["1\.猎梦者.*?\])/)[1])
const odds = JSON.parse(readFileSync('shared/odds.json'))
assert.deepEqual(
  readFileSync(dir + '/probability_disclosure.txt', 'utf8')
    .match(/修勾魔盒概率公示:(.*?)；/)[1]
    .replaceAll('％', '%')
    .split('，'),
  odds,
)
const keys =
  'splitbed frogbed mine mine mine mine game game game game game extinctionfist princessmirror watchtower garlic fishingnet frogmoney hornedFrog poisonFrog boxgod quirkyGunAt gatling pigKillKnife toycrane boulder moneystone popsicle popsicle popsicle popsicle doubleAt icehockey trap loanMachine wellayi millstone mechlhxq'.split(
    ' ',
  )
const extras = {}
for (const key of new Set([
  ...keys,
  'grave',
  'dogtailgrass',
  'bigdogtailgrass',
  'frogAt',
  ...bah.flat().map((x) => x.split('_')[0]),
])) {
  if (['bed', 'door', 'at', 'mine', 'game'].includes(key)) continue
  let rows = dbb[key] || ila[key]
  assert.ok(rows, key)
  if (!Array.isArray(rows[0])) rows = [rows]
  extras[key] = rows.map((row, i) => {
    const limit = rhs[key + '_' + (i + 1)]
    return {
      row,
      description: gbs[key] || prg[key]?.[i]?.[0] || '',
      cap: limit?.bcount ?? limits[key] ?? 1,
      cd: limit?.cd ?? 0,
      removable: limit?.dismantle !== 2 && key !== 'grave' && key !== 'boulder' && key !== 'moneystone',
    }
  })
}
const drops = keys.map((kind, i) => {
  const name = odds[i].replace(/[\d.]+%$/, '')
  const level =
    kind === 'watchtower'
      ? 1
      : (zbm[kind] || extras[kind].map((x) => x.row)).findIndex((x) => x[0] === name) + 1
  assert(level, name)
  return { kind, level, weight: Math.round(parseFloat(odds[i].slice(name.length)) * 100) }
})
const save = (path, data) =>
  writeFileSync(
    path,
    JSON.stringify(data, null, 2).replace(/\[\s*\d+(?:,\s*\d+)+\s*\]/g, (s) =>
      JSON.stringify(JSON.parse(s)),
    ) + '\n',
  )
save('game/floors.json', floors)
save('shared/classic.json', {
  classicAt: dbb.at,
  tasks,
  taskGames: read('game_constants_kcm').ebi,
  unlock: JSON.parse(src.match(/this\.egp=(\[.*?\])/)[1]),
  shop,
  menu: bah,
  drops,
  extras,
})
console.log('51 rows checked, maps', floors.length, 'shop', shop.length, 'drops', drops.length)
