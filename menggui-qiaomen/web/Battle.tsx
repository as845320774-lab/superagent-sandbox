import { memo, useEffect, useReducer, useRef, type CSSProperties } from 'react'
import { sound } from './sound'
import { Wall } from './Wall'
import { xpNeeded, quote, type Kind, type Game } from '../game'
import { type Session } from './session'
import { Icon, Modal } from './ui'
import { builds, devices, details, effect, getTime, ghostStatus, lineNames, shortcuts } from './viewModel'
import { Building, Hero, Ghost } from './art'
import { type Profile, metaConfig } from '../shared'
import './battle.css'

type Controls = { s: Session; draw: () => void; tell: (msg: string) => void }
type Props = { s: Session; profile: Profile; tell: Controls['tell']; finish: () => void; quit: () => void }
const person = (i: number, who: number) => (i === 0 ? who : i <= who ? i - 1 : i)
const face = (i: number, p: Profile) => (
  <Hero who={person(i, p.selectedCharacter)} skin={i === 0 ? p.selectedSkins[p.selectedCharacter] : 0} />
)
const Meter = ({ hp, max }: { hp: number; max: number }) => (
  <span className="meter">
    <i style={{ width: (100 * hp) / max + '%' }} />
  </span>
)
const Asset = memo(function Asset({ kind, level = 1 }: { kind: Kind; level?: number }) {
  switch (kind) {
    case 'ice':
    case 'repair':
    case 'smoney':
    case 'barb':
      return <Icon name={kind} />
    default:
      return <Building kind={kind} level={level} />
  }
})
const StillFace = memo(function StillFace({ i, p }: { i: number; p: Profile }) {
  return face(i, p)
})

function Lobby({ s, draw, tell, profile }: Controls & { profile: Profile }) {
  const g = s.game
  return (
    <section className="rooms">
      <h2>选择一间空房</h2>
      <span>点空房上床，倒计时结束后猎梦者出没</span>
      <div className="roomGrid">
        {g.config.roomIds.map((id) => {
          const i = g.players.findIndex((p) => p.room === id)
          return (
            <button
              key={id}
              disabled={i >= 0}
              aria-label={id + (i < 0 ? ' 空房' : ' 已入住')}
              onClick={() => {
                const error = s.enter(id)
                if (error) tell(error)
                draw()
              }}
            >
              <b>{id}</b>
              <div>{i < 0 ? <Asset kind="bed" /> : <StillFace i={i} p={profile} />}</div>
              <span>{i < 0 ? '空房' : metaConfig.characters[person(i, profile.selectedCharacter)].name}</span>
            </button>
          )
        })}
      </div>
      <span>
        已上床 {g.players.filter((p) => p.room).length} / {g.players.length}
      </span>
    </section>
  )
}

function Hud({ s, profile, draw }: Controls & { profile: Profile }) {
  const { game: g, me, room } = s,
    { ghost: h } = g
  const time = getTime(g)
  const need = xpNeeded(g)
  const max = g.config.buildings.door[room.door.level - 1].hp
  return (
    <header className="hud">
      <div className="wallet">
        <button
          className="round"
          aria-label="返回 / 暂停"
          onClick={() => {
            s.pause(true)
            draw()
          }}
        >
          <Icon name="pause" />
        </button>
        <b>
          <Icon name="gold" />
          <span className="sr">金币</span>
          <span data-value="gold">{me.gold}</span>
        </b>
        <b>
          <Icon name="power" />
          <span className="sr">电</span>
          <span data-value="power">{me.power}</span>
        </b>
        <strong>
          <small>{time.label}</small> <time>{time.time}</time>
        </strong>
      </div>
      <div className="bars">
        <div className={room.doorHp < max * 0.3 ? 'danger' : ''}>
          <span>
            <Asset kind="door" level={room.door.level} />
          </span>
          <b>{room.room || ''} 门</b>
          <strong>
            {Math.floor(room.doorHp)}/{max}
          </strong>
          <Meter hp={room.doorHp} max={max} />
        </div>
        <div title={need ? '猎梦者经验 ' + h.xp + '/' + need : '猎梦者已满级'}>
          <span>
            <Ghost />
          </span>
          <b>猎梦者</b>
          <strong>
            {Math.ceil(h.hp)}/{h.maxHp}
          </strong>
          <Meter hp={h.hp} max={h.maxHp} />
        </div>
      </div>
      <nav aria-label="切换房间" className="team">
        {g.players.map((p, i) => (
          <button
            key={i}
            className={(i === s.camera && me.room ? 'selected ' : '') + (h.target === i ? 'hunted' : '')}
            aria-label={
              (i === 0 ? '我的房间' : metaConfig.characters[person(i, profile.selectedCharacter)].name) +
              (p.room || '选房中')
            }
            disabled={!me.room || !p.room || !p.alive}
            onClick={() => {
              s.look(i)
              draw()
            }}
          >
            <StillFace i={i} p={profile} />
            <small>{!p.alive ? '已淘汰' : p.room || '选房中'}</small>
            {i === 0 && <em>我</em>}
            {h.target === i && <i>!</i>}
          </button>
        ))}
      </nav>
      <div className="mission">
        <i>◆</i>
        {!me.room ? '进入一间无人的房间，上床' : '击败猎梦者或抵御至天亮'}
        <b>未完成</b>
      </div>
    </header>
  )
}

function Hunter({ g }: { g: Game }) {
  const h = g.ghost
  const t = Math.min(1, (g.elapsedMs - h.phaseStartMs) / Math.max(1, h.travelMs))
  const left = h.phase === 'approach' ? 100 - t * 50 : h.phase === 'retreat' ? 50 - t * 60 : 50
  return (
    <div className={'hunter ' + h.phase} style={{ left: left + '%' }}>
      <span>
        猎梦者 Lv.{h.level}
        <Meter hp={h.hp} max={h.maxHp} />
      </span>
      <div
        key={h.lastAttackMs}
        className={h.lastAttackMs >= 0 && g.elapsedMs - h.lastAttackMs < 400 ? 'strike' : ''}
      >
        <div key={h.lastHitMs} className={h.lastHitMs >= 0 && g.elapsedMs - h.lastHitMs < 300 ? 'ouch' : ''}>
          <Ghost />
        </div>
      </div>
    </div>
  )
}

function Field({ s, profile, draw, tell }: Controls & { profile: Profile }) {
  const { room: r, game: g, camera } = s
  const h = g.ghost
  const onMe = h.target === camera
  const target = h.target == null ? null : g.players[h.target]
  const select = (slot: number) => {
    s.open(slot)
    draw()
  }
  const player = person(camera, profile.selectedCharacter)
  const doorHit = onMe && h.phase === 'attack' && h.lastAttackMs >= 0 && g.elapsedMs - h.lastAttackMs < 300
  return (
    <>
      <section className="field">
        <div className="roomCaption">
          <b>
            {r.room} · {camera === 0 ? '我的房间' : metaConfig.characters[player].name}
          </b>
          {target && h.target !== camera ? (
            <button
              className="trace"
              onClick={() => {
                s.look(h.target!)
                draw()
              }}
            >
              {ghostStatus(g)} ›
            </button>
          ) : (
            <span className={onMe ? 'warning' : ''}>{ghostStatus(g)}</span>
          )}
        </div>
        <div className="stage">
          <Wall />
          <Wall right />
          <div className="tiles">
            <div className="roomWall">
              <i />
              <i />
              <i />
            </div>
            {r.slots.map((b, i) => {
              const recent = b && b.lastShotMs >= 0 && g.elapsedMs - b.lastShotMs < 300
              const output =
                b &&
                (b.kind === 'bed' || b.kind === 'game' || b.kind === 'mine') &&
                b.lastYieldMs > 0 &&
                g.elapsedMs - b.lastYieldMs < 400
              const level = b && g.config.buildings[b.kind][b.level - 1]
              return (
                <button
                  key={i}
                  disabled={camera !== 0}
                  className={'tile ' + (b ? 'built ' : '') + (s.site?.slot === i ? 'selected' : '')}
                  onClick={() => select(i)}
                  aria-label={
                    b
                      ? (level?.blueprint ? '' : lineNames[b.kind] + ' ') + level?.name + ' ' + b.level + '级'
                      : '空地 ' + i
                  }
                >
                  {b ? (
                    <>
                      <Asset kind={b.kind} level={b.level} />
                      {b.kind === 'bed' && (
                        <span className="sleeper">
                          <Hero
                            who={player}
                            pose="sleep"
                            skin={camera === 0 ? profile.selectedSkins[player] : 0}
                          />
                        </span>
                      )}
                      <small>{b.level}级</small>
                      {recent && (
                        <i
                          key={b.lastShotMs}
                          className="laser"
                          style={
                            {
                              '--x': (1.5 - (i % 4)) * 100 + '%',
                              '--y': (4.75 - Math.floor(i / 4)) * 100 + '%',
                            } as CSSProperties
                          }
                        />
                      )}
                      {output && level && (
                        <i className={'gain ' + b.kind} key={b.lastYieldMs}>
                          +{level.goldPerSec || level.powerPerSec * (b.level === 1 ? 2 : 1)}
                        </i>
                      )}
                    </>
                  ) : (
                    <span className="plus">+</span>
                  )}
                </button>
              )
            })}
            <div className="ledge" />
            <button
              onClick={() => select(-1)}
              disabled={camera !== 0}
              className={'gate ' + (doorHit ? 'ouch ' : '') + (s.site?.slot === -1 ? 'selected' : '')}
              aria-label={'门 ' + r.door.level + '级'}
            >
              <Asset kind="door" level={r.door.level} />
              <small>{r.repairEndMs ? '修复中' : r.door.level + '级'}</small>
            </button>
            {onMe && <Hunter g={g} />}
          </div>
          <div className="passage">
            <span>走 廊</span>
            {h.phase !== 'waiting' && (
              <small>
                猎梦者 Lv.{h.level}
                <br />
                {xpNeeded(g) ? '经验 ' + h.xp + '/' + xpNeeded(g) : '已满级'}
              </small>
            )}
          </div>
        </div>
      </section>
      <nav className="dock" aria-label="建造">
        {camera !== 0 ? (
          <button
            className="btn mint"
            onClick={() => {
              s.look(0)
              draw()
            }}
          >
            返回我的房间
          </button>
        ) : (
          shortcuts.map((kind) => (
            <button
              key={kind}
              onClick={() => {
                const msg = s.shortcut(kind)
                if (msg) tell(msg)
                draw()
              }}
            >
              <span>
                <Asset
                  kind={kind}
                  level={kind === 'bed' ? r.slots[0]?.level : kind === 'door' ? r.door.level : 1}
                />
              </span>
              {lineNames[kind]}
            </button>
          ))
        )}
      </nav>
    </>
  )
}

function Menu({ s, draw, tell }: Controls) {
  const { kind, slot, selling } = s.site!
  const { command, placed, current, next, error, hint } = details(s)
  const close = () => {
    s.site = null
    draw()
  }
  const submit = (cmd = command) => {
    const msg = s.order(cmd)
    if (msg) tell(msg)
    else
      tell(
        cmd.action === 'sell'
          ? '拆除成功'
          : cmd.action === 'repair'
            ? '正在修复门'
            : (cmd.action === 'build' ? '建造成功 · ' : '升级成功 · ') + next?.name,
      )
    draw()
  }
  const repair = { action: 'repair', slot } as const
  const fix = kind === 'door' ? quote(s.game, repair) : null
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    btn.current?.focus({ preventScroll: true })
  }, [slot, selling])
  return (
    <section className="sheet" aria-label="建造升级菜单">
      <button className="round x" ref={btn} onClick={close} aria-label="关闭菜单">
        <Icon name="close" />
      </button>
      {selling && current ? (
        <>
          <h3>拆除{current.name}？</h3>
          <p>按当前等级价格折半返还</p>
          <strong>
            金币 +{current.refundGold}　电 +{current.refundPower}
          </strong>
          <div className="actions">
            <button
              className="btn"
              onClick={() => {
                s.site!.selling = false
                draw()
              }}
            >
              取消
            </button>
            <button className="btn red" onClick={() => submit({ action: 'sell', slot })}>
              确认拆除
            </button>
          </div>
        </>
      ) : (
        <>
          {!placed && (
            <>
              <div className="options">
                {builds.map((k) => (
                  <button
                    key={k}
                    className={kind === k ? 'selected' : ''}
                    onClick={() => {
                      s.open(slot, k)
                      draw()
                    }}
                  >
                    <span>
                      <Asset kind={k} />
                    </span>
                    {lineNames[k]}
                  </button>
                ))}
              </div>
              <div className="options devices">
                {devices.map((k) => (
                  <button
                    key={k}
                    className={kind === k ? 'selected' : ''}
                    onClick={() => {
                      s.open(slot, k)
                      draw()
                    }}
                  >
                    <span>
                      <Asset kind={k} />
                    </span>
                    {lineNames[k]}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="itemInfo">
            <span>
              <Asset kind={kind} level={next?.level || current?.level} />
            </span>
            <div>
              <h3>
                {current && current.name + ' ' + current.level + '级'}
                {next && (
                  <b>
                    {current ? ' → ' : ''}
                    {next.name} {next.level}级
                  </b>
                )}
              </h3>
              <p>
                {current && effect(kind, current)}
                {current && next ? ' → ' : ''}
                {next && effect(kind, next)}
              </p>
            </div>
          </div>
          {next && (
            <div className="prices">
              <b>
                <Icon name="gold" />
                金币 {next.gold}
              </b>
              <b>
                <Icon name="power" />电 {next.power}
              </b>
            </div>
          )}
          <p className={error ? 'warning' : ''}>{hint}</p>
          {fix && (
            <p>
              修复无需消耗 · {s.game.config.repairMs / 1000} 秒恢复 {s.game.config.repairFraction * 100}% 门血
              {fix.error && ' · ' + fix.error}
            </p>
          )}
          <div className="actions">
            {current?.dismantle && (
              <button
                className="btn red"
                onClick={() => {
                  s.site!.selling = true
                  draw()
                }}
              >
                拆除
              </button>
            )}
            {fix && (
              <button className="btn" disabled={!!fix.error} onClick={() => submit(repair)}>
                修复
              </button>
            )}
            <button className="btn mint" disabled={!!error} onClick={() => submit()}>
              {placed ? '升级' : '建造'}
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export function Battle({ s, profile, tell, finish, quit }: Props) {
  const [, draw] = useReducer((n) => n + 1, 0)
  const done = useRef(finish)
  done.current = finish
  useEffect(() => {
    let frame: number
    const animate = (now: number) => {
      const last = s.game.ghost.lastAttackMs
      if (s.advance(now)) {
        if (s.game.ghost.lastAttackMs !== last && s.game.ghost.target === s.camera) sound.knock()
        draw()
      }
      if (s.game.result) return done.current()
      frame = requestAnimationFrame(animate)
    }
    const hidden = () => {
      if (document.hidden) {
        s.pause(true)
        draw()
      }
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !s.game.paused) {
        e.preventDefault()
        if (s.site) s.site = null
        else s.pause(true)
        draw()
      }
    }
    frame = requestAnimationFrame(animate)
    document.addEventListener('visibilitychange', hidden)
    document.addEventListener('keydown', escape)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hidden)
      document.removeEventListener('keydown', escape)
    }
  }, [s])
  const resume = () => {
    s.pause(false)
    draw()
  }
  const controls = { s, draw, tell, profile }
  return (
    <div className={'battle page ' + (s.game.paused ? 'frozen' : '')}>
      <Hud {...controls} />
      {s.me.room ? <Field {...controls} /> : <Lobby {...controls} />}
      {s.site && <Menu {...controls} />}
      {s.game.paused && (
        <Modal title="暂停" close={resume}>
          <p>对局与资源产出已暂停</p>
          <p className="warning">如中途退出，下一局走廊道具出现概率为0</p>
          <div className="actions">
            <button className="btn mint" onClick={resume}>
              继续游戏
            </button>
            <button className="btn" onClick={quit}>
              返回主界面
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
