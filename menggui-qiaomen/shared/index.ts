import catalog from './catalog.json'

/** 同一配置打进离线客户端和启动配置包。数据投影见 scripts/extract-meta.mjs。 */
export const metaConfig = {
  ...catalog,
  version: '2.5.21-classic.3',
  // ORDER §0.0：模拟支付（演示），人民币价格单位为分，均待产品确认。
  packs: [
    { id: 'small', coins: 60, priceFen: 600 },
    { id: 'medium', coins: 180, priceFen: 1800 },
    { id: 'large', coins: 300, priceFen: 3000 },
  ],
  consolation: 10,
  welcome: [
    '如果出现红色倒计时，请马上离开走廊否则我们无法保证你的安全。',
    '请不要尾随其他人进入房间内。如果你进入房间后发现床上有人，请尽快远离房间。如果你无法走出房间，请重新开始游戏。',
    '进入房间后直接上床，通过睡觉涨金币，建造装备，无论发生什么事千万不能下床，如果有怪人破门而入，也不要下床。',
    '如果有人在破坏门，按下维修按钮修复。',
    '如果你发现有别人的房间的灯熄灭了，请不要去查看他的房间，也不要拆除他房间里的任何遗物。',
    '大楼里有一个猛鬼商店，如果你进入了....请马上离开，不要购买任何道具。如果你购买了道具，我们将无法继续向你提供任何保护措施。',
    '如果你手头有猛鬼币，请一定不要花掉，留在手里可以升值。',
    '禁止在大楼内拍照，录制视频。禁止视频流出。一经发现将无法再次进入大楼。',
  ],
  announcements: [
    '1、修勾魔盒新道具：机甲。',
    '2、经典模式和猎梦者模式关卡难度每日0时重置。称号会按最高段位保持一周时间，每周一0时重置。',
    '3、每五局存一次数据，每五分钟更新一次排行榜。切换账号容易引起数据丢失，如遇账号数据丢失可尝试切换账号，或者重启游戏。',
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
  if (!win) return metaConfig.consolation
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
