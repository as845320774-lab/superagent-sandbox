import {
  taskComplete,
  tasks,
  taskGames,
  act,
  chooseRoom,
  createGame,
  tick,
  type Command,
  type GameConfig,
  type Kind,
} from '../game'
import { BattleClock } from './clock'
import { getMap, insideRoomAt, stepAvatar, walkable, type Point } from './world'

export type Site = { slot: number; kind: Kind; level?: number; selling?: boolean }
// prepare: 开局准备阶段（等所有玩家准备）；select: 大地图选房倒计时；battle: 猎梦者出没后的夜战。
export type Stage = 'prepare' | 'select' | 'battle'

export class Session {
  readonly game
  readonly clock
  stage: Stage = 'prepare'
  ready: boolean[]
  // 玩家角色在大地图上的位置（格），上床后不再移动。
  avatar: Point
  titles: GameConfig['floor']['titles']
  furniture: { kind: string; slot: number }[]
  private matchRandom: () => number
  boxReward = 0
  task = 0
  get mission() {
    return this.games < taskGames ? tasks[this.task] : undefined
  }
  get canClaim() {
    return !!this.mission && taskComplete(this.me, this.task)
  }
  claim() {
    if (!this.canClaim || this.game.paused || this.game.result) return
    this.task++
    if (this.task < tasks.length) this.onTask?.(this.task)
  }
  get seconds() {
    return Math.floor(this.prepMs / 1000)
  }
  site: Site | null = null
  private prepMs = 0
  private lastNow: number | undefined

  constructor(
    readonly id: string,
    seed: number,
    config: GameConfig,
    inventory: Record<string, number> = {},
    readonly games = 0,
    private onSpend?: (kind: string) => void,
    private onTask?: (step: number) => void,
  ) {
    this.game = createGame(seed, config)
    // 视觉与匹配使用独立随机序列，不改变战斗重放。
    const roll = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    const { titles, props } = this.game.config.floor
    const pool = titles.slice(1)
    this.titles = [
      titles[0],
      ...this.game.players.slice(1).map(() => pool.splice(Math.floor(roll() * pool.length), 1)[0]),
    ]
    // Normal 的 cxr / ddh：每间从床的四邻地板抽一个位置，按 tec 累积权重摆放。
    this.furniture = getMap(this.game.config.floor).rooms.map((room) => {
      const n = roll() * props.at(-1)!.threshold
      const neighbors = room.cells
        .map((_, i) => i)
        .filter((i) => {
          const { col, row } = room.cells[i]
          return Math.abs(room.x + col + 0.5 - room.bed.x) + Math.abs(room.y + row + 0.5 - room.bed.y) === 1
        })
      return {
        kind: props.find((p) => n < p.threshold)!.kind,
        slot: neighbors[Math.floor(roll() * neighbors.length)],
      }
    })
    getMap(this.game.config.floor).rooms.forEach((r, i) => (this.game.furniture[r.id] = this.furniture[i]))
    this.matchRandom = roll
    this.me.inventory = { ...inventory }
    this.me.firstMatch = games === 0
    this.clock = new BattleClock(config.tickMs)
    this.ready = this.game.players.map(() => false)
    this.avatar = { ...getMap(this.game.config.floor).spawn }
  }

  get me() {
    return this.game.players[0]
  }

  // 当前角色站着且还没人入住的空房；只有站在房里才能上床。
  get insideRoom(): string | null {
    if (this.stage !== 'select' || this.me.room) return null
    const map = getMap(this.game.config.floor)
    const room = insideRoomAt(map, this.avatar.x, this.avatar.y)
    if (!room || Math.hypot(room.bed.x - this.avatar.x, room.bed.y - this.avatar.y) > 1.1) return null
    return this.game.players.some((p) => p.room === room.id) ? null : room.id
  }

  readyUp() {
    if (this.stage === 'prepare') this.ready[0] = true
  }

  available(id: string) {
    return !this.occupied(id)
  }
  private occupied = (id: string) => {
    while (id) {
      if (this.game.players.some((p) => p.room === id)) return true
      id = getMap(this.game.config.floor).rooms.find((r) => r.id === id)?.parent ?? ''
    }
    return false
  }

  move(vx: number, vy: number, ms: number) {
    const { config } = this.game
    if (this.game.paused || this.game.result || this.stage !== 'select' || this.me.room) return
    this.avatar = stepAvatar(getMap(config.floor), this.avatar, vx, vy, ms, this.occupied)
  }

  // 在空房上床：占房并自动锁门，之后才能建造。必须先让角色走进这间房。
  enter(id: string) {
    if (this.game.paused || this.game.result) return '对局已暂停或结束'
    if (this.stage === 'prepare') return '还在准备阶段'
    if (!this.me.room) {
      if (this.insideRoom !== id) return '请先走进空房，靠近床铺'
    } else if (this.me.room !== id) return '已上床'
    return chooseRoom(this.game, id)
  }

  open(slot: number, kind: Kind = 'at', level = 1) {
    if (!this.me.room || !this.me.locked || this.game.paused || this.game.result) return
    if (slot < -1 || slot >= this.me.slots.length) return
    this.site = { slot, level, kind: slot === -1 ? 'door' : this.me.slots[slot]?.kind || kind }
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

    const reason = act(game, command)
    if (!reason) {
      if (command.action === 'build' && command.kind && game.config.buildings[command.kind][0].blueprint)
        this.onSpend?.(command.kind)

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
      const previous = this.seconds
      this.prepMs += dt
      if (this.seconds > previous && this.matchRandom() < this.game.config.ai.matchChance) {
        const slot = this.ready.findIndex((ready, i) => i > 0 && !ready)
        if (slot > 0) this.ready[slot] = true
      }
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
      if (!this.me.room && !this.game.result) {
        const map = getMap(this.game.config.floor)
        // 锁门时角色若站在门槛上，整个碰撞框都应退回门外，避免下一帧被卡死。
        if (!walkable(map, this.avatar.x, this.avatar.y, this.occupied)) {
          const room = map.rooms.find(
            (r) => this.occupied(r.id) && !walkable(map, this.avatar.x, this.avatar.y, (id) => id === r.id),
          )
          if (room) {
            let exit = room
            while (exit.parent && this.occupied(exit.parent))
              exit = map.rooms.find((r) => r.id === exit.parent)!
            this.avatar = { ...exit.outside }
          }
        }
      }
      if (!this.game.result)
        this.stage = this.game.elapsedMs < this.game.config.prepareMs ? 'select' : 'battle'
      return !this.game.result
    })
  }
}
