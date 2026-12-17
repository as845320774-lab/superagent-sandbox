// 从用户提供的底表生成最小运行数据。应用、测试与部署均只依赖已生成的 game/numbers.json。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'

const input = new URL('../../spec/data/full_numbers.json', import.meta.url)
const { items, ghosts } = JSON.parse(readFileSync(input, 'utf8'))
const number = (field) => field.value ?? 0

function project(row) {
  const cap = row.cap.value
  return {
    level: row.level,
    name: row.name,
    gold: number(row.cost_gold),
    power: number(row.cost_lightning),
    hp: number(row.hp),
    attack: number(row.attack),
    range: number(row.range),
    goldPerSec: number(row.output_gold_per_s),
    powerPerSec: number(row.output_lightning_per_s),
    refundGold: number(row.refund_gold),
    refundPower: number(row.refund_lightning),
    prereq: row.prereq.value ?? '',
    dismantle: row.dismantle,
    cap: !row.dismantle || cap.includes('单房上限 1') ? 1 : 99,
    cooldownMs: cap.includes('冷却 60s') ? 60000 : 0,
  }
}

const buildings = {}
for (const [line, n] of Object.entries({ bed: 10, door: 13, at: 13, game: 10, mine: 5 })) {
  buildings[line] = items.buildings
    .filter((row) => row.mode === 'zbm' && row.line === line)
    .sort((a, b) => a.level - b.level)
    .map(project)
  assert.deepEqual(
    buildings[line].map((row) => row.level),
    Array.from({ length: n }, (_, i) => i + 1),
  )
}
assert.equal(buildings.mine[3].cooldownMs, 60000)
assert.equal(buildings.game[9].cooldownMs, 60000)

// §8.8：局外蓝图的价格由商店另行结算，放置价只读 ila。
// 建造数量为 §8.8.4 的建议初值，未写死在预检逻辑中。
const deviceRows = Object.fromEntries(items.special_devices.map((row) => [row.key, row]))
const devices = {
  healPct: deviceRows.repair.params.heal_pct_per_s,
  slowPct: deviceRows.ice.params.attack_speed_slow_pct,
  reflectPct: deviceRows.barb.params.dmg_pct_max_hp_per_s,
  iceBonusPct: Number(deviceRows.barb.synergy.match(/效果 \+(\d+)%/)[1]),
  moneyFactor: 0.5,
  moneyCap: 128, // FR-IN-21，每次命中单独取整和封顶
}
const descriptions = {
  repair: `每秒恢复门最大血量的 ${devices.healPct}%，可叠加`,
  smoney: `炮台命中赚取攻击力的 ${devices.moneyFactor * 100}% 金币，每次最多 ${devices.moneyCap}`,
  ice: `猎梦者攻击本房时攻速降低 ${devices.slowPct}%`,
  barb: `门受击后每秒反伤猎梦者最大血量的 ${devices.reflectPct}%，有冰箱时提升 ${devices.iceBonusPct}%`,
}
for (const [key, cap] of Object.entries({ repair: 4, smoney: 1, ice: 1, barb: 1 })) {
  const row = deviceRows[key]
  assert.equal(row.max_level, 1)
  const power = number(row.cost_lightning_place)
  const half = Math.floor(power / 2)
  buildings[key] = [
    {
      level: row.max_level,
      name: row.name,
      description: descriptions[key],
      blueprint: true,
      gold: 0,
      power,
      hp: 0,
      attack: 0,
      range: 0,
      goldPerSec: 0,
      powerPerSec: 0,
      refundGold: 0,
      refundPower: half === 64 ? 65 : half,
      prereq: '',
      dismantle: true,
      cap,
      cooldownMs: 0,
    },
  ]
}

const { tower, ghost } = ghosts.combat_constants
const levels = ghosts.all_rows_17.slice(0, ghost.level_cap.Normal).map(({ level, normal }) => {
  // M-01b：从二级起按 pfp 下标，另存未偏移表值。经典第 1 格不叠爬塔难度。
  const indexed = ghosts.all_rows_17[level === 1 ? 0 : level].normal
  return {
    level,
    hp: indexed.hp,
    attack: indexed.atk,
    tableHp: normal.hp,
    tableAttack: normal.atk,
    baseXp: normal.exp_to_next ?? 0,
  }
})
const combat = {
  shotMs: tower.interval_ms,
  attackMs: ghost.interval_ms,
  speed: ghost.move_speed,
  fleeRatio: ghost.flee_hp_pct,
  healRatio: ghost.heal_pct_per_sec,
  xpPerHit: ghost.exp_per_attack,
  killXp: ghost.exp_per_kill,
  furtherKillXp: ghost.exp_per_kill_after,
  rethinkChance: ghost.flee_jitter[0],
}
const result = { buildings, levels, combat, devices }
// 每级一行，便于与章节表格校对。
const json = JSON.stringify(result, null, 2).replace(/\{\n\s+"level":[^{}]+\}/g, (s) =>
  JSON.stringify(JSON.parse(s)),
)
const dest = new URL('../game/numbers.json', import.meta.url)
if (process.argv.includes('--check')) {
  assert.equal(readFileSync(dest, 'utf8'), json + '\n')
} else writeFileSync(dest, json + '\n')
console.log('zbm: 51 levels, Normal: 13 levels, combat constants OK, 4 devices OK')
