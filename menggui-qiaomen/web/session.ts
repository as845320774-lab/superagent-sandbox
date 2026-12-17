import { act, chooseRoom, createGame, tick, type Command, type GameConfig, type Kind } from '../game'
import { BattleClock } from './clock'

export type Site = { slot: number; kind: Kind; selling?: boolean }

export class Session {
  readonly game
  readonly clock
  camera = 0
  site: Site | null = null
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
  }

  get me() {
    return this.game.players[0]
  }
  get room() {
    return this.game.players[this.camera]
  }

  enter(id: string) {
    if (this.game.paused || this.game.result) return '对局已暂停或结束'
    return chooseRoom(this.game, id)
  }

  look(index: number) {
    if (!this.game.players[index]?.room || !this.me.room || this.game.paused || this.game.result) return
    this.camera = index
    this.site = null
  }

  open(slot: number, kind: Kind = 'at') {
    if (this.camera !== 0 || !this.me.room || this.game.paused || this.game.result) return
    if (slot < -1 || slot >= this.me.slots.length) return
    this.site = { slot, kind: slot === -1 ? 'door' : this.me.slots[slot]?.kind || kind }
  }

  shortcut(kind: Kind) {
    this.look(0)
    const slot = kind === 'bed' ? 0 : kind === 'door' ? -1 : this.me.slots.findLastIndex((x) => !x)
    if (slot === -1 && kind !== 'door') return '已无空地，请点选建筑升级或拆除'
    this.open(slot, kind)
    return ''
  }

  order(command: Command) {
    const { game, site } = this
    if (!site || site.slot !== command.slot || this.camera !== 0 || (command.action === 'sell' && !site.selling))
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
  }

  advance(now: number) {
    if (this.game.paused || this.game.result) return 0
    return this.clock.advance(now, () => {
      tick(this.game)
      return !this.game.result
    })
  }
}
