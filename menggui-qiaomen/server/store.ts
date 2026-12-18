import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { applyCommand, migrate, metaConfig, newProfile, RuleError, type Command, type Profile } from '../shared'

export class Store {
  private readonly db: DatabaseSync

  constructor(dataDir: string) {
    mkdirSync(dataDir, { recursive: true })
    this.db = new DatabaseSync(join(dataDir, '猛鬼敲门.sqlite'))
    this.db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS profiles (
        device TEXT PRIMARY KEY,
        snapshot TEXT NOT NULL CHECK(json_valid(snapshot))
      );
      CREATE TABLE IF NOT EXISTS ledger (
        seq INTEGER PRIMARY KEY,
        device TEXT NOT NULL REFERENCES profiles(device),
        operation_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        command TEXT NOT NULL CHECK(json_valid(command)),
        coins INTEGER NOT NULL,
        price_fen INTEGER NOT NULL CHECK(price_fen >= 0),
        created_at TEXT NOT NULL,
        UNIQUE(device, operation_id)
      );
      CREATE INDEX IF NOT EXISTS ledger_history ON ledger(device, kind, seq);
    `)
  }

  close() {
    this.db.close()
  }

  profile(device: string): Profile {
    const row = this.db.prepare('SELECT snapshot FROM profiles WHERE device = ?').get(device)
    return row ? migrate(JSON.parse(String(row.snapshot))) : newProfile()
  }

  /** 整次读改写与流水使用同一个 SQLite 写事务，断开连接后的重试仍以原操作号识别。 */
  submit(device: string, command: Command) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = this.applyOnce(device, command)
      this.db.exec('COMMIT')
      return result
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  private applyOnce(device: string, command: Command) {
    const id = command.type === 'match' ? command.matchId : command.id
    const payload = JSON.stringify(command)
    const before = this.profile(device)
    const existing = this.db
      .prepare('SELECT command, coins FROM ledger WHERE device = ? AND operation_id = ?')
      .get(device, id)
    if (existing) {
      if (existing.command !== payload) {
        throw new RuleError(409, 'ID_CONFLICT', '操作编号已用于其他请求')
      }
      // 结算返回原奖励与最新档案，防止重试导致客户端余额倒退。
      return { profile: before, reward: command.type === 'match' ? Number(existing.coins) : 0, repeated: true }
    }

    const { profile, reward } = applyCommand(before, command)
    const priceFen =
      command.type === 'payment' ? metaConfig.packs.find((p) => p.id === command.packId)!.priceFen : 0
    this.db
      .prepare(
        `
      INSERT INTO profiles(device, snapshot) VALUES (?, ?)
      ON CONFLICT(device) DO UPDATE SET snapshot = excluded.snapshot
    `,
      )
      .run(device, JSON.stringify(profile))
    this.db
      .prepare(
        `
      INSERT INTO ledger(device, operation_id, kind, command, coins, price_fen, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
      )
      .run(
        device,
        id,
        command.type,
        payload,
        profile.ghostCoin - before.ghostCoin,
        priceFen,
        new Date().toISOString(),
      )
    return { profile, reward, repeated: false }
  }

  matches(device: string) {
    return this.db
      .prepare(
        `
      SELECT operation_id AS matchId, json_extract(command, '$.win') AS win,
             json_extract(command, '$.durationSec') AS durationSec, coins AS reward, created_at AS createdAt
      FROM ledger WHERE device = ? AND kind = 'match' ORDER BY seq DESC
    `,
      )
      .all(device)
      .map((row) => ({ ...row, win: Boolean(row.win) }))
  }

  purchases(device: string) {
    return this.db
      .prepare(
        `
      SELECT operation_id AS id, kind AS type, price_fen AS priceFen, coins, created_at AS createdAt,
             coalesce(json_extract(command, '$.sku'), json_extract(command, '$.packId')) AS productId
      FROM ledger WHERE device = ? AND kind IN ('payment','shop') ORDER BY seq DESC
    `,
      )
      .all(device)
  }

  leaderboard(device?: string) {
    // 返回匿名序号，不公开设备标识。胜局相同则优先展示用较少局数达成的玩家。
    return this.db
      .prepare(
        `
      SELECT rowid AS number, device, json_extract(snapshot, '$.stats.games') AS games,
             json_extract(snapshot, '$.stats.wins') AS wins
      FROM profiles WHERE json_extract(snapshot, '$.stats.games') > 0
      ORDER BY wins DESC, games ASC, number ASC LIMIT 100
    `,
      )
      .all()
      .map((row) => ({
        name: '玩家' + String(row.number).padStart(4, '0'),
        games: row.games,
        wins: row.wins,
        me: row.device === device,
      }))
  }
}
