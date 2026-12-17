import {
  memo,
  useEffect,
  useReducer,
  useRef,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { sound } from './sound'
import { xpNeeded, quote, type Kind, type Game } from '../game'
import { type Session } from './session'
import { Icon, Modal } from './ui'
import { builds, devices, details, effect, getTime, lineNames, shortcuts } from './viewModel'
import { centerOf, getMap, rooms, TILE, type MapGeo, type Point, type RoomGeo } from './world'
import { Building, Hero, Ghost } from './art'
import { type Profile, metaConfig } from '../shared'
import './battle.css'
import './world.css'

type Controls = { s: Session; draw: () => void; tell: (msg: string) => void }
type Props = { s: Session; profile: Profile; tell: Controls['tell']; finish: () => void; quit: () => void }
// 夜战相机：x/y 是视口左上角在房间视图（TILE=48）里的像素位置；follow 时跟随玩家；focus 是最近查看的玩家下标。
type Cam = { x: number; y: number; follow: boolean; focus: number | null }
// 选房阶段的输入：虚拟摇杆 + WASD/方向键；点击空房时走 Session 的自动寻路。
type Input = { jx: number; jy: number; keys: Set<string>; stick: number | null }

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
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

function clampCam(cam: Cam, el: HTMLElement | null, map: MapGeo) {
  const w = el?.clientWidth ?? 0,
    h = el?.clientHeight ?? 0
  cam.x = clamp(cam.x, 0, Math.max(0, map.width * TILE - w))
  cam.y = clamp(cam.y, 0, Math.max(0, map.height * TILE - h))
}
function centerCam(cam: Cam, el: HTMLElement | null, map: MapGeo, wx: number, wy: number) {
  const w = el?.clientWidth ?? 0,
    h = el?.clientHeight ?? 0
  cam.x = wx * TILE - w / 2
  cam.y = wy * TILE - h / 2
  clampCam(cam, el, map)
}
function direction(input: Input) {
  let x = input.jx,
    y = input.jy
  const k = input.keys
  if (k.has('d') || k.has('arrowright')) x += 1
  if (k.has('a') || k.has('arrowleft')) x -= 1
  if (k.has('s') || k.has('arrowdown')) y += 1
  if (k.has('w') || k.has('arrowup')) y -= 1
  const len = Math.hypot(x, y)
  if (len > 1) {
    x /= len
    y /= len
  }
  return { x, y }
}

function Prepare({ s, profile, draw }: Controls & { profile: Profile }) {
  const count = s.ready.filter(Boolean).length
  return (
    <section className="prepare" aria-label="准备阶段">
      <h2>准备阶段</h2>
      <p>所有玩家准备后进入宿舍楼，开始 30 秒选房</p>
      <div className="readyGrid">
        {s.game.players.map((_, i) => (
          <div key={i} className={'readyCard' + (s.ready[i] ? ' is-ready' : '')}>
            <span className="readyFace">
              <StillFace i={i} p={profile} />
            </span>
            <b>{i === 0 ? '我' : metaConfig.characters[person(i, profile.selectedCharacter)].name}</b>
            <small>{s.ready[i] ? '已准备' : '准备中…'}</small>
          </div>
        ))}
      </div>
      <p className="readyCount">
        已准备 {count} / {s.ready.length}
      </p>
      <button
        className="btn mint readyBtn"
        disabled={s.ready[0]}
        onClick={() => {
          s.readyUp()
          draw()
        }}
      >
        {s.ready[0] ? '等待队友准备…' : '准备'}
      </button>
    </section>
  )
}

function Hud({
  s,
  profile,
  draw,
  cam,
  look,
}: Controls & { profile: Profile; cam: Cam; look: (index: number) => void }) {
  const { game: g, me } = s,
    { ghost: h } = g
  const time = s.stage === 'prepare' ? { label: '准备', time: '--:--' } : getTime(g)
  const need = xpNeeded(g)
  const max = g.config.buildings.door[me.door.level - 1].hp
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
          <Icon name="back" />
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
        <div className={me.doorHp < max * 0.3 ? 'danger' : ''}>
          <span>
            <Asset kind="door" level={me.door.level} />
          </span>
          <b>{me.room || '我的'} 门</b>
          <strong>
            {Math.floor(me.doorHp)}/{max}
          </strong>
          <Meter hp={me.doorHp} max={max} />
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
            className={(cam.focus === i ? 'selected ' : '') + (h.target === i ? 'hunted' : '')}
            aria-label={
              (i === 0 ? '我的房间' : metaConfig.characters[person(i, profile.selectedCharacter)].name) +
              (p.room || '选房中')
            }
            disabled={!p.room || !p.alive || !me.room}
            onClick={() => look(i)}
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
        {!me.room ? '猎梦者来了，进入一间无人的房间，上床' : '击败猎梦者或抵御至天亮'}
        <b>未完成</b>
      </div>
    </header>
  )
}

// 选房总览：整栋楼一次看全。空房整间可点（自动前往），已入住的显示睡眠中的角色。
function OverviewRoom({
  s,
  profile,
  draw,
  tell,
  room,
  tile,
}: Controls & { profile: Profile; room: RoomGeo; tile: number }) {
  const { game: g } = s
  const owner = g.players.findIndex((p) => p.room === room.id)
  const p = owner >= 0 ? g.players[owner] : null
  const mine = owner === 0
  const player = person(owner < 0 ? 0 : owner, profile.selectedCharacter)
  const name = owner < 0 ? '空房' : mine ? '我的房间' : metaConfig.characters[player].name
  return (
    <section
      className={'mapRoom overview' + (owner >= 0 ? ' taken' : '') + (mine ? ' mine' : '')}
      style={{ left: room.x * tile, top: room.y * tile, width: room.cols * tile, height: room.rows * tile }}
      aria-label={room.id + ' 房间'}
    >
      <span className="roomBadge">
        {room.id} · {name}
      </span>
      {p ? (
        <span className="roomSleeper" aria-hidden>
          <Hero who={player} pose="sleep" skin={mine ? profile.selectedSkins[player] : 0} />
        </span>
      ) : (
        <button
          className="mapPick"
          aria-label={room.id + ' 空房 前往'}
          onClick={() => {
            const msg = s.walkTo(room.id)
            if (msg) tell(msg)
            s.site = null
            draw()
          }}
        >
          <span className="pickBed">
            <Asset kind="bed" />
          </span>
          <small>{room.slotCount} 格</small>
        </button>
      )}
    </section>
  )
}

// 夜战视图：每间房按自己的格数显示可建造格子与房门，只有自己的房间可点。
function BattleRoom({
  s,
  profile,
  draw,
  room,
}: Controls & { profile: Profile; room: RoomGeo }) {
  const { game: g } = s
  const h = g.ghost
  const owner = g.players.findIndex((p) => p.room === room.id)
  const mine = owner === 0
  const locked = mine && s.me.locked
  const p = owner >= 0 ? g.players[owner] : null
  const player = person(owner < 0 ? 0 : owner, profile.selectedCharacter)
  const doorHit = owner >= 0 && h.target === owner && h.phase === 'attack' && h.lastAttackMs >= 0 && g.elapsedMs - h.lastAttackMs < 300
  const badge = room.id + ' · ' + (owner < 0 ? '空房' : mine ? '我的房间' : metaConfig.characters[player].name)
  return (
    <section
      className={'mapRoom row-' + room.row + (owner >= 0 ? ' taken' : '') + (mine ? ' mine' : '') + (locked ? ' locked' : '')}
      style={{ left: room.x * TILE, top: room.y * TILE, width: room.cols * TILE, height: room.rows * TILE }}
      aria-label={room.id + ' 房间'}
    >
      <span className="roomBadge">{badge}</span>
      <div
        className="mapTiles"
        style={{ gridTemplateColumns: `repeat(${room.cols}, 1fr)`, gridTemplateRows: `repeat(${room.rows}, 1fr)` }}
      >
        {(room.skip ?? []).map((k) => (
          <i
            key={'void' + k}
            className="mapVoid"
            aria-hidden
            style={{ gridColumn: (k % room.cols) + 1, gridRow: Math.floor(k / room.cols) + 1 }}
          />
        ))}
        {room.cells.map((cell, i) => {
          const b = p ? p.slots[i] : i === 0 ? { kind: 'bed' as Kind, level: 1, cycleStartMs: 0, lastShotMs: -1, lastYieldMs: -1 } : null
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
              disabled={!locked}
              aria-hidden={mine ? undefined : true}
              tabIndex={mine ? undefined : -1}
              className={'tile mapTile ' + (b ? 'built ' : '') + (mine && s.site?.slot === i ? 'selected ' : '')}
              style={{ gridColumn: cell.col + 1, gridRow: cell.row + 1 }}
              onClick={() => {
                s.open(i)
                draw()
              }}
              aria-label={
                b
                  ? (level?.blueprint ? '' : lineNames[b.kind] + ' ') + level?.name + ' ' + b.level + '级'
                  : '空地 ' + i
              }
            >
              {b ? (
                <>
                  <Asset kind={b.kind} level={b.level} />
                  {b.kind === 'bed' && p && (
                    <span className="sleeper">
                      <Hero who={player} pose="sleep" skin={mine ? profile.selectedSkins[player] : 0} />
                    </span>
                  )}
                  {p && <small>{b.level}级</small>}
                  {recent && (
                    <i
                      key={b.lastShotMs}
                      className="laser"
                      style={
                        {
                          '--x': (h.x - (room.x + cell.col + 0.5)) * TILE + 'px',
                          '--y': (h.y - (room.y + cell.row + 0.5)) * TILE + 'px',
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
      </div>
      {p && (
        <button
          className={'mapGate ' + room.door + (doorHit ? ' ouch' : '') + (mine && s.site?.slot === -1 ? ' selected' : '')}
          disabled={!locked}
          aria-hidden={mine ? undefined : true}
          tabIndex={mine ? undefined : -1}
          onClick={() => {
            s.open(-1)
            draw()
          }}
          aria-label={'门 ' + p.door.level + '级'}
        >
          <Asset kind="door" level={p.door.level} />
          <small>{p.repairEndMs ? '修复中' : p.door.level + '级'}</small>
          {mine && <Meter hp={p.doorHp} max={g.config.buildings.door[p.door.level - 1].hp} />}
        </button>
      )}
    </section>
  )
}

function GhostSprite({ g, tile }: { g: Game; tile: number }) {
  const h = g.ghost
  // 选房倒计时结束前猎梦者尚未出没，不显示在出生点。
  if (h.phase === 'dead' || h.phase === 'waiting') return null
  const recent = h.lastAttackMs >= 0 && g.elapsedMs - h.lastAttackMs < 400
  return (
    <div
      className={'mapGhost ' + h.phase + (recent ? ' strike' : '')}
      style={{ left: h.x * tile, top: h.y * tile }}
      aria-label="猎梦者"
    >
      <span>
        猎梦者 Lv.{h.level}
        <Meter hp={h.hp} max={h.maxHp} />
      </span>
      <div>
        <Ghost />
      </div>
    </div>
  )
}

function WorldMap({
  s,
  profile,
  draw,
  tell,
  cam,
  viewRef,
}: Controls & {
  profile: Profile
  cam: RefObject<Cam>
  viewRef: RefObject<HTMLDivElement | null>
}) {
  const { game: g, me } = s
  const camera = cam.current!
  const drag = useRef<{ id: number; x: number; y: number; camX: number; camY: number } | null>(null)
  const dragged = useRef(false)
  const map = getMap(g.config.rooms)
  const width = viewRef.current?.clientWidth ?? 0
  const height = viewRef.current?.clientHeight ?? 0
  // 选房阶段把整栋楼缩放到视口内（一次看全）；上床后切回 TILE=48 的房间视图。
  const overview = s.stage === 'select' && !me.room
  // 总览时在顶部给提示条留出位置，避免第一行房间被提示条盖住。
  const topPad = overview ? 38 : 0
  const tile = overview ? Math.max(10, Math.min((width - 6) / map.width, (height - topPad - 8) / map.height)) : TILE
  const worldW = map.width * tile,
    worldH = map.height * tile
  const offX = overview ? (width - worldW) / 2 : Math.max(0, (width - worldW) / 2)
  const offY = overview ? topPad + (height - topPad - worldH) / 2 : Math.max(0, (height - worldH) / 2)

  // 夜战视图拖动地面平移视野；自己房间的可点按钮与摇杆不参与拖动。
  const panDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (overview) return
    if ((e.target as Element).closest('button:not(:disabled), .stick')) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, camX: camera.x, camY: camera.y }
    dragged.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const panMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      camera.follow = false
      camera.focus = null
      dragged.current = true
    }
    camera.x = d.camX - dx
    camera.y = d.camY - dy
    clampCam(camera, viewRef.current, map)
    draw()
  }
  const panUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  // FR-IN-04：点击空地收起建造/升级菜单；拖动镜头不触发。
  const tapFloor = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (overview || dragged.current || !s.site) return
    if ((e.target as Element).closest('button, .sheet')) return
    s.site = null
    draw()
  }

  return (
    <div
      className={'worldView' + (overview ? ' overview' : '')}
      ref={viewRef}
      onPointerDown={panDown}
      onPointerMove={panMove}
      onPointerUp={panUp}
      onPointerCancel={panUp}
      onClick={tapFloor}
    >
      <div
        className="world"
        style={{
          width: worldW,
          height: worldH,
          transform: overview ? `translate(${offX}px, ${offY}px)` : `translate(${offX - camera.x}px, ${offY - camera.y}px)`,
          ['--tile' as string]: tile + 'px',
        } as CSSProperties}
      >
        {map.rooms.map((r) =>
          overview ? (
            <OverviewRoom key={r.id} s={s} profile={profile} draw={draw} tell={tell} room={r} tile={tile} />
          ) : (
            <BattleRoom key={r.id} s={s} profile={profile} draw={draw} tell={tell} room={r} />
          ),
        )}
        <GhostSprite g={g} tile={tile} />
        {s.stage === 'select' && !me.room && (
          <div className="mapMe" style={{ left: s.avatar.x * tile, top: s.avatar.y * tile }} aria-label="我的角色">
            <Hero who={profile.selectedCharacter} skin={profile.selectedSkins[profile.selectedCharacter]} pose="stand" />
            <small>我</small>
          </div>
        )}
      </div>
      <div className="mapTip" role="status">
        {overview
          ? '点空房自动前往，或用左下摇杆移动；进房后点「上床并锁门」'
          : !me.room
            ? '倒计时结束前：进入空房，上床并锁门'
            : me.room + ' 已锁门 · 拖动屏幕或点队友头像查看其他房间'}
      </div>
      {me.room && (camera.focus !== 0 || !camera.follow) && !s.game.paused && (
        <button
          className="btn backMe"
          onClick={() => {
            camera.focus = 0
            camera.follow = true
            draw()
          }}
        >
          回到我的房间
        </button>
      )}
    </div>
  )
}

// 摇杆放在底部操作栏里，不再盖住地图角落的房间；按住圆内任意位置拖动即可。
function Joystick({ input, draw }: { input: RefObject<Input>; draw: () => void }) {
  const controls = input.current!
  const stickAt = (e: ReactPointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const max = r.width / 2 - 14
    let dx = e.clientX - (r.left + r.width / 2)
    let dy = e.clientY - (r.top + r.height / 2)
    const len = Math.hypot(dx, dy)
    if (len > max) {
      dx *= max / len
      dy *= max / len
    }
    controls.jx = dx / max
    controls.jy = dy / max
  }
  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    controls.stick = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    stickAt(e)
    draw()
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (controls.stick !== e.pointerId) return
    stickAt(e)
    draw()
  }
  const up = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (controls.stick !== e.pointerId) return
    controls.stick = null
    controls.jx = 0
    controls.jy = 0
    draw()
  }
  return (
    <div className="stick" aria-label="移动摇杆" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <i style={{ transform: `translate(${controls.jx * 28}px, ${controls.jy * 28}px)` }} />
    </div>
  )
}

function Dock({ s, draw, tell, input }: Controls & { input: RefObject<Input> }) {
  const { me } = s
  if (!me.locked)
    return (
      <nav className={'dock locked' + (s.insideRoom ? ' hasBed' : '')} aria-label="建造">
        {s.insideRoom ? (
          <button
            className="btn mint bedBtn"
            onClick={() => {
              const msg = s.enter(s.insideRoom!)
              if (msg) tell(msg)
              draw()
            }}
          >
            上床并锁门
          </button>
        ) : (
          <>
            {s.stage === 'select' && !me.room && <Joystick input={input} draw={draw} />}
            <span className="dockHint">
              {s.stage === 'select' && !me.room ? (
                <>
                  <b>点空房自动前往</b>
                  <br />
                  或按住左下摇杆移动；进房后点「上床并锁门」
                </>
              ) : (
                '进入空房并上床锁门后才能建造'
              )}
            </span>
          </>
        )}
      </nav>
    )
  return (
    <nav className="dock" aria-label="建造">
      {shortcuts.map((kind) => (
        <button
          key={kind}
          onClick={() => {
            const msg = s.shortcut(kind)
            if (msg) tell(msg)
            draw()
          }}
        >
          <span>
            <Asset kind={kind} level={kind === 'bed' ? me.slots[0]?.level : kind === 'door' ? me.door.level : 1} />
          </span>
          {lineNames[kind]}
        </button>
      ))}
    </nav>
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
  const cam = useRef<Cam>({ x: 0, y: 0, follow: true, focus: 0 })
  const input = useRef<Input>({ jx: 0, jy: 0, keys: new Set(), stick: null })
  const viewRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    let frame: number
    let last = 0
    const map = getMap(s.game.config.rooms)
    const animate = (now: number) => {
      const dt = last ? Math.min(100, Math.max(0, now - last)) : 0
      last = now
      const lastAttack = s.game.ghost.lastAttackMs
      s.advance(now)
      const controls = input.current
      if (s.stage === 'select' && !s.me.room && !s.game.paused) {
        const v = direction(controls)
        if (v.x || v.y) s.move(v.x, v.y, dt)
        else {
          const msg = s.stepAuto(dt)
          if (msg) tell(msg)
        }
      }
      if (cam.current.follow && s.stage !== 'prepare') {
        const c = s.me.room ? centerOf(map.rooms.find((r) => r.id === s.me.room)!) : s.avatar
        centerCam(cam.current, viewRef.current, map, c.x, c.y)
      }
      if (s.game.ghost.lastAttackMs !== lastAttack && s.game.ghost.target === 0) sound.knock()
      draw()
      if (s.game.result) return done.current()
      frame = requestAnimationFrame(animate)
    }
    const moveKeys = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'])
    const down = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if (key === 'escape') {
        if (s.game.paused) return
        e.preventDefault()
        if (s.site) s.site = null
        else s.pause(true)
        draw()
      } else if (moveKeys.has(key) && s.stage === 'select' && !s.me.room && !s.game.paused) {
        e.preventDefault()
        input.current.keys.add(key)
      }
    }
    const up = (e: KeyboardEvent) => {
      input.current.keys.delete(e.key.toLowerCase())
    }
    const blur = () => {
      input.current.keys.clear()
      input.current.jx = 0
      input.current.jy = 0
      input.current.stick = null
    }
    const hidden = () => {
      if (document.hidden) {
        s.pause(true)
        blur()
        draw()
      }
    }
    frame = requestAnimationFrame(animate)
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [s])
  const resume = () => {
    input.current.keys.clear()
    s.pause(false)
    draw()
  }
  const look = (i: number) => {
    const p = s.game.players[i]
    if (!p.room) return
    cam.current.focus = i
    cam.current.follow = i === 0
    const map = getMap(s.game.config.rooms)
    const rect = map.rooms.find((r) => r.id === p.room)
    if (rect) {
      const c = centerOf(rect)
      centerCam(cam.current, viewRef.current, map, c.x, c.y)
    }
    s.site = null
    draw()
  }
  const controls = { s, draw, tell, profile }
  return (
    <div className={'battle page ' + (s.game.paused ? 'frozen' : '')}>
      <Hud {...controls} cam={cam.current} look={look} />
      {s.stage === 'prepare' ? (
        <Prepare {...controls} />
      ) : (
        <>
          <WorldMap {...controls} cam={cam} viewRef={viewRef} />
          <Dock {...controls} input={input} />
        </>
      )}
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
