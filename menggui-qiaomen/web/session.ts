import { act, chooseRoom, createGame, tick, type Command, type GameConfig, type Kind } from '../game'
import { BattleClock } from './clock'
import { advancePath, centerOf, findPath, getMap, insideRoomAt, stepAvatar, type Point } from './world'

export type Site = { slot: number; kind: Kind; selling?: boolean }
// prepare: 开局准备阶段（等所有玩家准备）；select: 大地图选房倒计时；battle: 猎梦者出没后的夜战。
export type Stage = 'prepare' | 'select' | 'battle'

export class Session {
  readonly game
  readonly clock
  stage: Stage = 'prepare'
  ready: boolean[]
  // 玩家角色在大地图上的位置（格），上床后不再移动。
  avatar: Point
  // 点击空房后的自动寻路折线；摇杆/键盘输入会取消它。
  auto: Point[] | null = null
  autoRoom: string | null = null
  site: Site | null = null
  private prepMs = 0
  private lastNow: number | undefined
  private lastAction = -Infinity
  private previous = ''

  constructor(
    readonly id: string,
    seed: number,
    config: GameConfig,
    inventory: Record<string, number> = {},
  ) {
    this.game = createGame(seed, config)
    this.me.inventory = { ...inventory }
    this.clock = new BattleClock(config.tickMs)
    this.ready = this.game.players.map(() => false)
    this.avatar = { ...getMap(this.game.config.rooms).spawn }
  }

  get me() {
    return this.game.players[0]
  }

  // 当前角色站着且还没人入住的空房；只有站在房里才能上床。
  get insideRoom(): string | null {
    if (this.stage !== 'select' || this.me.room) return null
    const map = getMap(this.game.config.rooms)
    const room = insideRoomAt(map, this.avatar.x, this.avatar.y)
    if (!room) return null
    return this.game.players.some((p) => p.room === room.id) ? null : room.id
  }

  readyUp() {
    if (this.stage === 'prepare') this.ready[0] = true
  }

  private occupied = (id: string) => this.game.players.some((p) => p.room === id)

  move(vx: number, vy: number, ms: number) {
    const { config } = this.game
    if (this.game.paused || this.game.result || this.stage !== 'select' || this.me.room) return
    this.auto = null
    this.autoRoom = null
    this.avatar = stepAvatar(getMap(config.rooms), this.avatar, vx, vy, ms, this.occupied)
  }

  // 点击空房：沿走廊自动走到房间中心。已占用/不存在的房间返回原因。
  walkTo(id: string) {
    const { config } = this.game
    if (this.game.paused || this.game.result) return '对局已暂停或结束'
    if (this.stage !== 'select' || this.me.room) return ''
    const map = getMap(config.rooms)
    const room = map.rooms.find((r) => r.id === id)
    if (!room) return '房间不存在'
    if (this.occupied(id)) return '房间已被占用'
    const path = findPath(map, this.avatar, centerOf(room), this.occupied)
    if (!path.length) return '走不到这间房'
    this.auto = path
    this.autoRoom = id
    return ''
  }

  // 自动寻路前进一帧；到达房间中心后停住，等待玩家点「上床并锁门」。
  // 半路被 AI 抢先入住时立刻停下并返回提示，由界面告知玩家重新选房。
  stepAuto(ms: number): string {
    if (!this.auto || this.game.paused || this.game.result || this.stage !== 'select' || this.me.room) return ''
    if (this.autoRoom && this.occupied(this.autoRoom)) {
      this.auto = null
      this.autoRoom = null
      return this.autoRoom + ' 已被队友抢先入住，请另选一间空房'
    }
    const { pos, done } = advancePath(this.auto, this.avatar, ms)
    this.avatar = pos
    if (done) {
      this.auto = null
      this.autoRoom = null
    }
    return ''
  }

  // 在空房上床：占房并自动锁门，之后才能建造。必须先让角色走进这间房。
  enter(id: string) {
    if (this.game.paused || this.game.result) return '对局已暂停或结束'
    if (this.stage === 'prepare') return '还在准备阶段'
    if (!this.me.room) {
      if (this.insideRoom !== id) return '请先走进空房再上床'
    } else if (this.me.room !== id) return '已上床'
    this.auto = null
    this.autoRoom = null
    return chooseRoom(this.game, id)
  }

  open(slot: number, kind: Kind = 'at') {
    if (!this.me.room || !this.me.locked || this.game.paused || this.game.result) return
    if (slot < -1 || slot >= this.me.slots.length) return
    this.site = { slot, kind: slot === -1 ? 'door' : this.me.slots[slot]?.kind || kind }
  }

  shortcut(kind: Kind) {
    if (!this.me.locked) return '锁门后才能建造'
    const slot = kind === 'bed' ? 0 : kind === 'door' ? -1 : this.me.slots.findLastIndex((x) => !x)
    if (slot === -1 && kind !== 'door') return '已无空地，请点选建筑升级或拆除'
    this.open(slot, kind)
    return ''
  }

  order(command: Command) {
    const { game, site } = this
    if (!site || site.slot !== command.slot || (command.action === 'sell' && !site.selling))
      return '请先选中自己的建筑'
    const key = command.slot + command.action
    if (this.previous === key && game.elapsedMs - this.lastAction < 1500) return '请稍后再试'
    const reason = act(game, command)
    if (!reason) {
      this.previous = key
      this.lastAction = game.elapsedMs
      this.site = null
    }
    return reason
  }

  pause(on: boolean) {
    if (this.game.result) return
    this.game.paused = on
    this.clock.freeze()
    this.lastNow = undefined
  }

  advance(now: number) {
    if (this.game.paused || this.game.result) return 0
    if (this.stage === 'prepare') {
      const dt = this.lastNow === undefined ? 0 : Math.max(0, Math.min(1000, now - this.lastNow))
      this.lastNow = now
      this.prepMs += dt
      const { readyMs } = this.game.config.ai
      this.ready = this.ready.map((r, i) => r || (i > 0 && this.prepMs >= readyMs[i - 1]))
      // 所有玩家都准备后，准备阶段不计入对局时间，选房倒计时从 0 开始。
      if (this.ready.every(Boolean)) {
        this.stage = 'select'
        this.clock.freeze()
        this.lastNow = undefined
      }
      return 0
    }
    return this.clock.advance(now, () => {
      tick(this.game)
      if (!this.game.result)
        this.stage = this.game.elapsedMs < this.game.config.prepareMs ? 'select' : 'battle'
      return !this.game.result
    })
  }
}
