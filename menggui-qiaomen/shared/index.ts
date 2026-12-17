import catalog from './catalog.json'

/** 同一配置打进离线客户端和启动配置包。数据投影见 scripts/extract-meta.mjs。 */
export const metaConfig = {
  ...catalog,
  version: '2.5.21-classic.2',
  // ORDER §0.0：模拟支付（演示），人民币价格单位为分，均待产品确认。
  packs: [
    { id: 'small', coins: 60, priceFen: 600 },
    { id: 'medium', coins: 180, priceFen: 1800 },
    { id: 'large', coins: 300, priceFen: 3000 },
  ],
  announcements: [
    '《猛鬼敲门》经典地图已开放，可不限次数游玩。其他模式敬请期待。',
    '倒计时结束前选一间空房。上床后升级床、加固门，再布置炮台迎击猎梦者。',
    '胜利可获得猛鬼币，用于在商店购买道具。购买猛鬼币采用模拟支付（演示），不会实际扣费。',
  ],
}

export interface Profile {
  ghostCoin: number
  skinFragments: number
  hunterFragments: number
  inventory: Record<string, number>
  selectedCharacter: number
  selectedSkins: number[]
  ownedSkins: number[][]
  settings: { music: boolean; sound: boolean }
  stats: { games: number; wins: number }
  revision: number
}

export type Command =
  | { type: 'settings'; id: string; music: boolean; sound: boolean }
  | { type: 'buy' | 'equip'; id: string; character: number; skin: number }
  | { type: 'match'; matchId: string; win: boolean; durationSec: number }
  | { type: 'shop'; id: string; sku: string }
  | { type: 'payment'; id: string; packId: string; confirmed: true }

export interface CommandResult {
  profile: Profile
  reward: number
}
export interface Purchase {
  id: string
  type: 'payment' | 'shop'
  productId: string
  priceFen: number
  coins: number
  createdAt: string
}

const { characters, economy, shop, packs } = metaConfig

export function newProfile(): Profile {
  return {
    ghostCoin: 0,
    skinFragments: economy.initialSkinFragments,
    hunterFragments: 0,
    inventory: Object.fromEntries(shop.map((item) => [item.id, 0])),
    selectedCharacter: 0,
    selectedSkins: characters.map(() => 0),
    ownedSkins: characters.map(() => [0]),
    settings: { music: true, sound: true },
    stats: { games: 0, wins: 0 },
    revision: 0,
  }
}

// §7 表 7-9 + §8.14.2。局内金币和未证实的模式加成不参与经典地图结算。
export function rewardFor(win: boolean, durationSec: number): number {
  if (!win) return 0
  const bonus =
    durationSec < economy.bonusStartSec
      ? 0
      : Math.floor(Math.min(durationSec / economy.bonusCapSec, 1) * economy.bonusMax)
  return economy.base + bonus
}

export class RuleError extends Error {
  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(value)
}

function invalid(): never {
  throw new RuleError(400, 'INVALID_COMMAND', '操作类型或参数不正确')
}

// 仅接收动作，不接收余额、成本、奖励、解锁列表或自定义商品数量。
// 返回的键序固定，服务端重试时可区分相同操作与同键不同内容。
export function parseCommand(input: unknown): Command {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return invalid()
  const c = input as Record<string, unknown>
  const keys = Object.keys(c).length
  const { id, type, matchId, music, sound, character, skin, win, durationSec, sku, packId, confirmed } = c
  switch (type) {
    case 'settings':
      if (keys !== 4 || !validId(id) || typeof music !== 'boolean' || typeof sound !== 'boolean') return invalid()
      return { type, id, music, sound }
    case 'buy':
    case 'equip':
      if (
        keys !== 4 ||
        !validId(id) ||
        typeof character !== 'number' ||
        !Number.isInteger(character) ||
        typeof skin !== 'number' ||
        !Number.isInteger(skin) ||
        !characters[character]?.skins[skin]
      )
        return invalid()
      return { type, id, character, skin }
    case 'match':
      if (
        keys !== 4 ||
        !validId(matchId) ||
        typeof win !== 'boolean' ||
        typeof durationSec !== 'number' ||
        !Number.isInteger(durationSec) ||
        durationSec < 0 ||
        durationSec > 86400
      )
        return invalid()
      return { type, matchId, win, durationSec }
    case 'shop':
      if (keys !== 3 || !validId(id) || !validId(sku)) return invalid()
      if (!shop.some((s) => s.id === sku)) throw new RuleError(404, 'UNKNOWN_SKU', '商品不存在')
      return { type, id, sku }
    case 'payment':
      if (keys !== 4 || !validId(id) || !validId(packId) || confirmed !== true) return invalid()
      if (!packs.some((p) => p.id === packId)) throw new RuleError(404, 'UNKNOWN_PACK', '猛鬼币档位不存在')
      return { type, id, packId, confirmed }
    default:
      return invalid()
  }
}

/** 对单次已去重动作做纯计算。只在全部校验通过后返回新档案。 */
export function applyCommand(current: Profile, cmd: Command): CommandResult {
  const action = parseCommand(cmd)
  const profile = structuredClone(current)
  let reward = 0
  switch (action.type) {
    case 'settings':
      profile.settings = { music: action.music, sound: action.sound }
      break
    case 'buy':
    case 'equip': {
      const { character, skin } = action
      const owned = profile.ownedSkins[character]
      if (action.type === 'buy') {
        if (owned.includes(skin)) throw new RuleError(409, 'ALREADY_OWNED', '已拥有该皮肤')
        const price = characters[character].skins[skin].price
        if (price > profile.skinFragments) throw new RuleError(409, 'NOT_ENOUGH', '皮肤碎片不足')
        profile.skinFragments -= price
        owned.push(skin)
      } else if (!owned.includes(skin)) {
        throw new RuleError(409, 'SKIN_LOCKED', '请先获取该皮肤')
      }
      profile.selectedCharacter = character
      profile.selectedSkins[character] = skin
      break
    }
    case 'match':
      reward = rewardFor(action.win, action.durationSec)
      profile.stats.games++
      if (action.win) profile.stats.wins++
      profile.ghostCoin += reward
      break
    case 'shop': {
      const item = shop.find((s) => s.id === action.sku)!
      if (profile.inventory[item.id] >= item.cap) throw new RuleError(409, 'ALREADY_OWNED', '已拥有该道具')
      if (profile.ghostCoin < item.price) throw new RuleError(409, 'NOT_ENOUGH', '猛鬼币不足')
      profile.ghostCoin -= item.price
      profile.inventory[item.id]++
      break
    }
    case 'payment':
      profile.ghostCoin += packs.find((p) => p.id === action.packId)!.coins
      break
  }
  profile.revision++
  const counts = [
    profile.ghostCoin,
    profile.skinFragments,
    profile.hunterFragments,
    profile.stats.games,
    profile.stats.wins,
    profile.revision,
  ]
  if (counts.some((n) => !Number.isSafeInteger(n) || n < 0 || n > 2_147_483_647)) {
    throw new RuleError(409, 'LIMIT_EXCEEDED', '存档数值超出范围')
  }
  return { profile, reward }
}
