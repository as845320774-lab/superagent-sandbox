// 从用户提供的只读底表投影到运行时要用的字段。无需在安装或构建时运行。
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const source = (file) => JSON.parse(readFileSync(new URL('../../spec/data/' + file + '.json', import.meta.url)))
const {
  rewards,
  modes: { mode_matrix },
} = source('full_numbers')
const { skins } = source('characters').characters
const characters = skins.per_character.map(({ internal_key, character, skins, fragment_cost_wpb }) => ({
  id: internal_key,
  name: character,
  skins: skins.map((name, i) => ({ name, price: fragment_cost_wpb[i] })),
}))
assert.equal(characters.length, 6)
for (const { skins } of characters) {
  assert.equal(skins.length, 7)
  assert.equal(skins[0].price, 0)
  assert(skins.slice(1).every((s) => Number.isSafeInteger(s.price) && s.price > 0))
}

// §7 表 7-1 / 任务单 P-04 和 P-07 的入口名。只开放经典地图。
const modes = [
  '经典地图',
  '爬塔',
  '猎梦者',
  '双人',
  '孙小美不能死',
  '伥鬼与天使',
  '剧情模式',
  '七怪夜谈',
  '森林有鬼',
].map((name, i) => {
  const prefix = name.replace(/地图|模式/g, '')
  assert(mode_matrix.some((row) => row.mode.startsWith(prefix)))
  return { name, open: i === 0 }
})

// §8.14.2 Pi 基础值、存活阈值与封顶秒。加成上限取自公式。
const { base, duration_bonus } = rewards.settlement
const extract = (text, pattern) => {
  const value = Number(text.match(pattern)?.[1])
  assert(Number.isSafeInteger(value) && value > 0, text)
  return value
}
const economy = {
  base: base.vbc_base.value,
  bonusStartSec: base.wco,
  bonusCapSec: base.txj,
  bonusMax: extract(duration_bonus, /最高\s*\+(\d+)/),
  // U-META-03 碎片来源未定。初始给足体验任意一款皮肤，非每局奖励。
  initialSkinFragments: Math.max(...characters.flatMap((c) => c.skins.map((s) => s.price))),
}
// §7 表 7-11 的单件货架；局外猛鬼币价格只取 shop.items，局内闪电另计。
// 经典版蓝图只需购买一次。持有上限为本次实现选择，非底表硬上限。
const items = source('shop').shop.items
const shop = ['repair', 'smoney', 'ice', 'barb'].map((sku) => {
  const { id, name, price } = items.find((item) => item.id === sku)
  assert(Number.isSafeInteger(price) && price > 0 && price !== 999)
  return { id, name, price, cap: 1 }
})

const dest = new URL('../shared/catalog.json', import.meta.url)
const json = JSON.stringify({ characters, modes, economy, shop }, null, 2) + '\n'
if (process.argv.includes('--check')) assert.equal(readFileSync(dest, 'utf8'), json)
else writeFileSync(dest, json)
console.log('6 characters, 42 skins, 9 map/mode entries, 4 shop items and economy OK')
