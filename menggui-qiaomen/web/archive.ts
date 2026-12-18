import {
  applyCommand,
  migrate,
  metaConfig,
  newProfile,
  parseCommand,
  validId,
  type Command,
  type Profile,
} from '../shared'
import { gameConfig, type GameConfig } from '../game'

const key = 'menggui-qiaomen.archive.v1'
interface Save {
  device: string
  profile: Profile
  firstDay?: string
  pending: Command[]
}
type Network = typeof fetch
type Store = Pick<Storage, 'getItem' | 'setItem'>
type Checkout = Extract<Command, { type: 'shop' | 'payment' }>
type Snapshot = typeof metaConfig & { game: GameConfig }
type WriteResult = { profile: Profile; repeated?: boolean }

export function uid() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join(
    '',
  )
}

class Rejected extends Error {}
function validProfile(p: Profile) {
  const { characters } = metaConfig
  return (
    p &&
    p.stats &&
    p.inventory &&
    p.settings &&
    [p.ghostCoin, p.skinFragments, p.stats.games, p.stats.wins, p.revision].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    ) &&
    !!characters[p.selectedCharacter] &&
    characters.every(
      (c, i) =>
        !!c.skins[p.selectedSkins?.[i]] &&
        Array.isArray(p.ownedSkins?.[i]) &&
        p.ownedSkins[i].includes(p.selectedSkins[i]),
    )
  )
}

function restore(store: Store): Save {
  const fresh = { device: uid(), profile: newProfile(), pending: [] }
  const raw = store.getItem(key)
  if (!raw) return fresh
  const saved = JSON.parse(raw)
  if (!validId(saved?.device)) throw new Error()
  if (!validProfile(saved.profile) || !Array.isArray(saved.pending)) return { ...fresh, device: saved.device }
  return { ...saved, profile: migrate(saved.profile), pending: saved.pending.map(parseCommand) }
}

function pathFor(c: Command) {
  if (c.type === 'match') return 'matches'
  if (c.type === 'shop') return 'shop/purchase'
  if (c.type === 'payment') return 'coins/purchase'
  return 'profile'
}

// 允许即刻结算。一个持久化对象同时保存乐观档案和未确认命令，避免断网或刷新丢失前后依赖。
export class Archive {
  private data: Save
  private flight?: Promise<void>
  config: Snapshot = { ...metaConfig, game: gameConfig }
  offline = false
  storageError = false
  message = ''
  private revision = 0
  private listeners = new Set<() => void>()
  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }
  version = () => this.revision

  constructor(
    private store: Store,
    private send: Network = fetch.bind(globalThis),
  ) {
    try {
      this.data = restore(store)
    } catch {
      this.data = { device: uid(), profile: newProfile(), pending: [] }
      this.message = '存档无法读取，已启用新档案'
    }
    this.data.firstDay ??= new Date().toDateString()
    this.save()
  }
  get firstDay() {
    return this.data.firstDay === new Date().toDateString()
  }
  get profile() {
    return this.data.profile
  }
  get count() {
    return this.data.pending.length
  }
  get waiting() {
    return this.data.pending.some((c) => c.type === 'payment' || c.type === 'shop')
  }

  private save() {
    try {
      this.store.setItem(key, JSON.stringify(this.data))
      this.storageError = false
    } catch {
      this.storageError = true
    }
    this.revision++
    this.listeners.forEach((fn) => fn())
  }

  async request<T>(path: string, command?: Command): Promise<T> {
    const method = command ? (path === 'profile' ? 'PUT' : 'POST') : 'GET'
    const res = await this.send('/api/v1/' + path, {
      headers: { 'X-Device-Id': this.data.device, 'Content-Type': 'application/json' },
      method,
      body: command && JSON.stringify(command),
      cache: 'no-store',
      signal: AbortSignal.timeout(3200),
    })
    const body = await res.json()
    if (!res.ok && !(res.status === 409 && body.repeated && body.profile)) {
      if (res.status >= 400 && res.status < 500 && body.code) throw new Rejected(body.message)
      throw new Error('服务暂不可用')
    }
    return body as T
  }

  async start() {
    const boot = this.request<Snapshot>('bootstrap')
      .then((b) => {
        // 客户端有同源构建快照可直接开局。活动对局持有自己的快照，不会热切换。
        if (b.version === metaConfig.version && b.game?.buildings && b.packs && b.shop) this.config = b
      })
      .catch(() => {})
    await Promise.all([boot, this.sync()])
    this.save()
  }

  commit(cmd: Exclude<Command, Checkout>) {
    const result = applyCommand(this.profile, cmd)
    this.data.profile = result.profile
    this.data.pending.push(cmd)
    this.save()
    void this.sync()
    return result.reward
  }

  // 商店交易仅采用服务端回执。响应丢失时保留原单号，禁用第二笔购买，等待重试。
  async checkout(cmd: Checkout) {
    if (this.waiting) throw new Error('上一笔订单待确认，请重试同步')
    applyCommand(this.profile, cmd)
    this.message = ''
    this.data.pending.push(cmd)
    this.save()
    await this.sync()
    if (this.waiting) throw new Error('订单待确认，连接恢复后自动核对')
    if (this.message) throw new Error(this.message)
  }

  sync(): Promise<void> {
    if (!this.flight)
      this.flight = this.flush().finally(() => {
        this.flight = undefined
        this.save()
      })
    return this.flight
  }

  private async flush() {
    try {
      // GET 期间也可能有新写入。先排空队列，在没有在途本地操作时才替换档案。
      let remote: Profile | undefined
      do {
        while (this.count) {
          const cmd = this.data.pending[0]
          try {
            remote = (await this.request<WriteResult>(pathFor(cmd), cmd)).profile
            if (!validProfile(remote)) throw new Error('回执无效')
          } catch (e) {
            if (!(e instanceof Rejected)) throw e
            this.message = e.message
            remote = undefined
          }
          this.data.pending.shift()
          if (!this.count && remote) this.data.profile = remote
          this.save()
        }
        if (!remote) remote = (await this.request<WriteResult>('profile')).profile
      } while (this.count)
      if (!validProfile(remote)) throw new Error('档案无效')
      this.data.profile = remote
      this.offline = false
    } catch {
      this.offline = true
    }
  }
}
