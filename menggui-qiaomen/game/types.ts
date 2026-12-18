import type { Point } from './layout'
import type { gameConfig } from './config'

import type classic from '../shared/classic.json'
export type Device = keyof typeof classic.extras
export type Kind = 'bed' | 'door' | 'at' | 'game' | 'mine' | Device
export type Level = {
  name: string
  description?: string
  blueprint?: boolean
  level: number
  gold: number
  power: number
  goldPerSec: number
  powerPerSec: number
  hp: number
  attack: number
  range: number
  prereq: string
  refundGold: number
  refundPower: number
  dismantle: boolean
  cap: number
  cooldownMs: number
}

export type GameConfig = typeof gameConfig

export interface Building {
  kind: Kind
  level: number
  shieldHp?: number
  cycleStartMs: number
  shotCarry?: number
  lastShotMs: number
  lastYieldMs: number
}

export interface Player {
  room: string | null
  // 上床时房门自动上锁；只有 locked 的玩家才能建造/升级/拆除/修复。
  locked: boolean
  alive: boolean
  gold: number
  power: number
  doorHp: number
  door: Building
  slots: (Building | null)[]
  pendingGold: number
  boxes: number
  shieldUntil: number
  shieldUsed: boolean
  firstMatch: boolean
  repairReadyMs: number
  repairEndMs: number
  cooldowns: Record<string, number>
  inventory: Record<string, number>
}

export interface Ghost {
  phase: 'waiting' | 'approach' | 'attack' | 'retreat' | 'heal' | 'dead'
  target: number | null
  phaseStartMs: number
  travelMs: number
  level: number
  hp: number
  maxHp: number
  xp: number
  kills: number
  lastAttackMs: number
  lastHitMs: number
  lastHealMs: number
  nextThinkMs: number
  attackScale: number
  rageUntil: number
  rageReady: number
  beforeRage: number
  frozenUntil: number
  slowUntil: number
  slowDelayMs: number
  home: number
  path: Point[]
  barbAtMs: number
  x: number
  y: number
}

export interface Game {
  config: GameConfig
  seed: number
  rng: number
  elapsedMs: number
  paused: boolean
  result: 'win' | 'loss' | null
  reason: 'timeout' | 'breach' | 'dawn' | 'kill' | null
  players: Player[]
  ghost: Ghost
  furniture: Record<string, { kind: string; slot: number }>
  walkers: { pos: Point; path: Point[]; target: string; since: number }[]
}

// slot -1 表示门，0 为配置床位，余下格子按行排序。
export interface Command {
  action: 'build' | 'upgrade' | 'sell' | 'repair'
  slot: number
  kind?: Kind
  level?: number
}

export interface Quote {
  current: Level | null
  next: Level | null
  error: string
}
