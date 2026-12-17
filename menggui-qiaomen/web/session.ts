import { act, chooseRoom, createGame, tick, type Command, type GameConfig, type Kind } from '../game'
import { BattleClock } from './clock'
import { roomIndexAt, SPAWN, stepAvatar } from './world'

export type Site = { slot: number; kind: Kind; selling?: boolean }
// prepare: 开局准备阶段（等所有玩家准备）；select: 大地图选房倒计时；battle: 猎梦者出没后的夜战。
export type Stage = 'prepare' | 'select' | 'battle'

export class Session {
  readonly game
  readonly clock
  stage: Stage = 'prepare'
  ready: boolean[]
  // 玩家角色在大地图上的位置（格），上床后不再移动。
  avatar = { ...SPAWN }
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
  }

  get me() {
    return this.game.players[0]
  }

  // 当前角色站着且还没人入住的空房；只有站在房里才能上床。
  get insideRoom(): string | null {
    if (this.stage !== 'select' || this.me.room) return null
    const i = roomIndexAt(this.game.config.roomIds, this.avatar.x, this.avatar.y)
    if (i == null) return null
    const id = this.game.config.roomIds[i]
    return this.game.players.some((p) => p.room === id) ? null : id
  }

  readyUp() {
    if (this.stage === 'prepare') this.ready[0] = true
  }

  move(vx: number, vy: number, ms: number) {
    const { config, players } = this.game
    if (this.game.paused || this.game.result || this.stage !== 'select' || this.me.room) return
    this.avatar = stepAvatar(config.roomIds, this.avatar, vx, vy, ms, (i) =>
      players.some((p) => p.room === config.roomIds[i]),
    )
  }

  // 在空房上床：占房并自动锁门，之后才能建造。必须先让角色走进这间房。
  enter(id: string) {
    const { config } = this.game
    if (this.game.paused || this.game.result) return '对局已暂停或结束'
    if (this.stage === 'prepare') return '还在准备阶段'
    if (!this.me.room) {
      const i = roomIndexAt(config.roomIds, this.avatar.x, this.avatar.y)
      if (i == null || config.roomIds[i] !== id) return '请先走进空房再上床'
    }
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
