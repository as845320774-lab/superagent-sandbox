import {
  memo,
  useEffect,
  useReducer,
  useState,
  useRef,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react'
import { sound } from './sound'
import { act, repairScale, menu, xpNeeded, quote, type Kind, type Game } from '../game'
import { type Session } from './session'
import { Icon, Modal, symbols, type IconName } from './ui'
import { details, effect, getTime, lineNames, shortcuts } from './viewModel'
import { centerOf, getMap, TILE, type MapGeo, type Point, type RoomGeo } from './world'
import { Building, Hero, Ghost } from './art'
import { type Profile, metaConfig } from '../shared'
import './battle.css'
import './world.css'

type Controls = { s: Session; draw: () => void; tell: (msg: string) => void }
type Props = { s: Session; profile: Profile; tell: Controls['tell']; finish: () => void; quit: () => void }
// 夜战相机：x/y 是视口左上角在房间视图（TILE=48）里的像素位置；follow 时跟随玩家；focus 是最近查看的玩家下标。
type Cam = { x: number; y: number; follow: boolean; focus: number | null }
// 选房阶段的输入：虚拟摇杆 + WASD/方向键。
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
      if (Object.hasOwn(symbols, kind)) return <Icon name={kind as IconName} />
      if (['at', 'door', 'bed', 'game', 'mine'].includes(kind)) return <Building kind={kind} level={level} />
      if (['doubleAt', 'frogAt', 'gatling', 'quirkyGunAt', 'mechlhxq'].includes(kind))
        return <Building kind="at" level={level} />
      if (['dogtailgrass', 'bigdogtailgrass', 'grave', 'watchtower', 'entrapment'].includes(kind))
        return <Fixture kind={kind + '_1'} />
      return (
        <i aria-hidden className="itemGlyph">
          {lineNames[kind].slice(0, 2)}
        </i>
      )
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
// 房间视角略向门口偏一格，让门外走廊（猎梦者站位）和整间房同时留在画面里。
function roomView(room: RoomGeo) {
  const c = centerOf(room)
  const dx = room.outside.x - c.x,
    dy = room.outside.y - c.y
  const len = Math.hypot(dx, dy)
  return len ? { x: c.x + dx / len, y: c.y + dy / len } : c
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

function Prepare({ s, profile, draw, quit }: Pick<Props, 'profile' | 's' | 'quit'> & { draw: () => void }) {
  return (
    <section className="prepare" aria-label="普通模式">
      <button className="matchBack" aria-label="返回" onClick={quit}>
        <Icon name="back" />
      </button>
      <h2>普通模式</h2>
      <p>匹配中 {s.seconds}s</p>
      <div className="hunterSlot">
        猎梦者<span className="readyFace">?</span>????
      </div>
      <strong>VS</strong>
      <div className="readyGrid">
        {[1, 0, 2, 3, 4, 5].map((i) => {
          const known = i === 0 || s.ready[i]
          const who = person(i, profile.selectedCharacter)
          return (
            <div className={'readyCard' + (i === 0 ? ' self' : '')} key={i}>
              <span className="readyFace">
                {known ? (
                  <Hero who={who} pose="stand" skin={i === 0 ? profile.selectedSkins[who] : 0} />
                ) : (
                  '?'
                )}
              </span>
              {i === 0 ? '自己' : known ? s.titles[i].name : '????'}
            </div>
          )
        })}
      </div>
      <button
        className="readyBtn"
        disabled={s.ready[0]}
        onClick={() => {
          s.readyUp()
          draw()
        }}
      >
        {s.ready[0] ? '已准备' : '准 备'}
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
  goldRef,
}: Controls & {
  profile: Profile
  cam: Cam
  look: (index: number) => void
  goldRef: RefObject<HTMLBRElement | null>
}) {
  const { game: g, me } = s,
    { ghost: h } = g
  const time = getTime(g)
  const need = xpNeeded(g)
  const max = g.config.buildings.door[me.door.level - 1].hp
  const goldPop = me.slots.some(
    (b) =>
      b &&
      b.lastYieldMs >= 0 &&
      g.elapsedMs - b.lastYieldMs < 260 &&
      (g.config.buildings[b.kind]?.[b.level - 1]?.goldPerSec ?? 0) > 0,
  )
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
        <b ref={goldRef} className={goldPop ? 'gainPop' : undefined}>
          {me.room ? <Icon name="gold" /> : <span className="goldG">G</span>}
          <span className="sr">金币</span>
          <span data-value="gold">{me.gold}</span>
        </b>
        <b>
          <Icon name="power" />
          <span className="sr">电</span>
          <span data-value="power">{me.power}</span>
        </b>
        {me.room && (
          <strong>
            <small>{time.label}</small> <time>{time.time}</time>
          </strong>
        )}
      </div>
      {me.room && (
        <div className="bars">
          <div className={me.doorHp < max * 0.3 ? 'danger' : ''}>
            <span>
              <Asset kind="door" level={me.door.level} />
            </span>
            <b>我的门</b>
            <strong>
              {Math.floor(me.doorHp)}/{max}
            </strong>
            <Meter hp={me.doorHp} max={max} />
          </div>
          <div title={need ? '猎梦者经验 ' + h.xp + '/' + need : '猎梦者已满级'}>
            <span>
              <Ghost />
            </span>
            <b>猎梦者 Lv.{h.level}</b>
            <strong>
              {Math.ceil(h.hp)}/{h.maxHp}
            </strong>
            <Meter hp={h.hp} max={h.maxHp} />
          </div>
        </div>
      )}
      <nav aria-label="切换房间" className="team">
        {g.players.map((p, i) => (
          <button
            key={i}
            className={(cam.focus === i ? 'selected ' : '') + (h.target === i ? 'hunted' : '')}
            aria-label={
              (i === 0 ? '我的房间' : metaConfig.characters[person(i, profile.selectedCharacter)].name) +
              (p.room ? '已入住' : '选房中')
            }
            disabled={!p.room || !p.alive || !me.room}
            onClick={() => look(i)}
          >
            <StillFace i={i} p={profile} />
            {me.room && <small>{!p.alive ? '已淘汰' : i === 0 ? '自己' : s.titles[i].name}</small>}
            {i === 0 && !me.room && <em>你</em>}
            {h.target === i && <i>!</i>}
          </button>
        ))}
      </nav>
      {s.mission && (
        <div className="mission">
          <span>{s.task === 0 ? '1. 猎梦者来了，进入一间空房间，上床' : s.mission}</span>
          {s.canClaim ? (
            <button
              className="claim"
              onClick={() => {
                s.claim()
                draw()
              }}
            >
              领取
            </button>
          ) : (
            <b>未完成</b>
          )}
        </div>
      )}
    </header>
  )
}

// 静态地形与动态角色分层，移动镜头时无需重绘全部地砖。
const Terrain = memo(function Terrain({ map }: { map: MapGeo }) {
  return (
    <div aria-hidden className="terrain">
      {map.tiles.flatMap((row, y) =>
        row.map((code, x) =>
          code === 0 ? null : (
            <i
              key={y * map.width + x}
              className={map.owner[y][x] ? 'floorTile' : 'wallTile'}
              style={{ left: x * TILE, top: y * TILE }}
            />
          ),
        ),
      )}
    </div>
  )
})

function Fixture({ kind }: { kind: string }) {
  if (kind.includes('grass')) return <span className="plant">🪴</span>
  if (kind === 'ice_1') return <span className="fridge" aria-label="冰箱" />
  if (kind === 'grave_1') return <span className="grave">†</span>
  if (kind === 'game_1')
    return (
      <span className="consoleDesk">
        <Asset kind="game" />
      </span>
    )
  if (kind === 'repair_1') return <Asset kind="repair" />
  if (kind === 'entrapment_1') return <span className="trap">🪤</span>
  if (kind === 'watchtower_1') return <span>🗼</span>
  return <Asset kind="at" />
}

const Vacant = memo(function Vacant({ room, prop }: { room: RoomGeo; prop: Session['furniture'][number] }) {
  const cell = room.cells[prop.slot]
  return (
    <>
      <div
        className="fitting bunkBed"
        style={{ left: room.bed.x * TILE, top: room.bed.y * TILE }}
        aria-label="床"
      >
        <i />
      </div>
      <div
        className="fitting prop"
        data-kind={prop.kind}
        style={{ left: (room.x + cell.col + 0.5) * TILE, top: (room.y + cell.row + 0.5) * TILE }}
      >
        <Fixture kind={prop.kind} />
      </div>
      <div
        className={'fitting openDoor' + (prop.kind === 'ice_1' ? ' icy' : '')}
        style={{ left: room.doorX * TILE, top: room.doorY * TILE, rotate: room.rotation + 'deg' }}
        aria-label={prop.kind === 'ice_1' ? '冰门' : '房门'}
      >
        <span />
        {prop.kind === 'ice_1' && <i className="keyMark" />}
      </div>
      <span
        className="fitting guide"
        style={{
          left: (room.doorX * 0.42 + room.outside.x * 0.58) * TILE,
          top: (room.doorY * 0.42 + room.outside.y * 0.58) * TILE,
          rotate: room.rotation - 90 + 'deg',
        }}
      >
        ❯❯
      </span>
    </>
  )
})

// 夜战视图：每间房按自己的格数显示可建造格子与房门，只有自己的房间可点。
function BattleRoom({ s, profile, draw, room }: Controls & { profile: Profile; room: RoomGeo }) {
  const { game: g } = s
  const h = g.ghost
  const owner = g.players.findIndex((p) => p.room === room.id)
  const mine = owner === 0
  const locked = mine && s.me.locked
  const p = owner >= 0 ? g.players[owner] : null
  const player = person(owner < 0 ? 0 : owner, profile.selectedCharacter)
  const doorHit =
    owner >= 0 &&
    h.target === owner &&
    h.phase === 'attack' &&
    h.lastAttackMs >= 0 &&
    g.elapsedMs - h.lastAttackMs < 300

  return (
    <section
      className={'mapRoom' + (owner >= 0 ? ' taken' : '') + (mine ? ' mine' : '') + (locked ? ' locked' : '')}
      style={{ left: room.x * TILE, top: room.y * TILE, width: room.cols * TILE, height: room.rows * TILE }}
      aria-label={mine ? '我的房间' : s.titles[owner].name + '的房间'}
    >
      <div
        className="mapTiles"
        style={{
          gridTemplateColumns: `repeat(${room.cols}, 1fr)`,
          gridTemplateRows: `repeat(${room.rows}, 1fr)`,
        }}
      >
        {room.cells.map((cell, i) => {
          const b = p
            ? p.slots[i]
            : i === 0
              ? { kind: 'bed' as Kind, level: 1, cycleStartMs: 0, lastShotMs: -1, lastYieldMs: -1 }
              : null
          const recent = b && b.lastShotMs >= 0 && g.elapsedMs - b.lastShotMs < 300
          const level = b && g.config.buildings[b.kind][b.level - 1]
          // 金币产出由飞向顶部金币栏的硬币表现；浮字只保留给游戏机等产电建筑，且只在自己的房间显示。
          const output =
            mine &&
            b &&
            level &&
            !level.goldPerSec &&
            level.powerPerSec > 0 &&
            b.lastYieldMs > 0 &&
            g.elapsedMs - b.lastYieldMs < 400
          return (
            <button
              key={i}
              disabled={!locked}
              aria-hidden={mine ? undefined : true}
              tabIndex={mine ? undefined : -1}
              className={
                'tile mapTile ' + (b ? 'built ' : '') + (mine && s.site?.slot === i ? 'selected ' : '')
              }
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
                      +{level.powerPerSec * (b.kind === 'game' && b.level === 1 ? 2 : 1)}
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
          style={{ left: (room.doorX - room.x) * TILE, top: (room.doorY - room.y) * TILE }}
          className={
            'mapGate ' +
            (p.slots.some((b) => b?.kind === 'ice') ? ' frozenGate ' : '') +
            (doorHit ? ' ouch' : '') +
            (mine && s.site?.slot === -1 ? ' selected' : '')
          }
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
          <small>
            {p.shieldUntil > g.elapsedMs ? '无敌' : p.repairEndMs ? '修复中' : p.door.level + '级'}
          </small>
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
        猎梦者 Lv.{h.level}{' '}
        {h.frozenUntil > g.elapsedMs
          ? '受控'
          : h.phase === 'heal'
            ? '回血'
            : h.phase === 'retreat'
              ? '撤退'
              : h.rageUntil > g.elapsedMs
                ? '狂暴'
                : ''}
        <Meter hp={h.hp} max={h.maxHp} />
      </span>
      <div>
        <Ghost />
      </div>
    </div>
  )
}

// 用二次贝塞尔弧线把硬币从产金格带到金币栏；起点、中途与终点在 JS 里算好，CSS 只负责补间。
function coinPath(tile: DOMRect, battle: DOMRect, gold: DOMRect, count: number): CSSProperties[] {
  const sx0 = tile.left + tile.width / 2 - battle.left
  const sy0 = tile.top + tile.height * 0.42 - battle.top
  const ex0 = gold.left + gold.width / 2 - battle.left
  const ey0 = gold.top + gold.height / 2 - battle.top
  return Array.from({ length: count }, (_, i) => {
    const sx = sx0 + (i - (count - 1) / 2) * 9
    const sy = sy0 + (i % 2) * 5
    const ex = ex0 + (i - (count - 1) / 2) * 4
    const ey = ey0
    const cx = (sx + ex) / 2 - 6 - i * 5
    const cy = Math.min(sy, ey) - 34 - i * 7
    const at = (t: number) => {
      const u = 1 - t
      return {
        x: u * u * sx + 2 * u * t * cx + t * t * ex,
        y: u * u * sy + 2 * u * t * cy + t * t * ey,
      }
    }
    const p1 = at(0.34),
      p2 = at(0.7)
    return {
      '--p0x': sx + 'px',
      '--p0y': sy + 'px',
      '--p1x': p1.x + 'px',
      '--p1y': p1.y + 'px',
      '--p2x': p2.x + 'px',
      '--p2y': p2.y + 'px',
      '--p3x': ex + 'px',
      '--p3y': ey + 'px',
      '--delay': i * 65 + 'ms',
      zIndex: 6 - i,
    } as CSSProperties
  })
}

function WorldMap({
  s,
  profile,
  draw,
  tell,
  cam,
  viewRef,
  input,
  goldRef,
}: Controls & {
  profile: Profile
  cam: RefObject<Cam>
  viewRef: RefObject<HTMLDivElement | null>
  input: RefObject<Input>
  goldRef: RefObject<HTMLBRElement | null>
}) {
  const { game: g, me } = s
  const camera = cam.current!
  const drag = useRef<{ id: number; x: number; y: number; camX: number; camY: number } | null>(null)
  const dragged = useRef(false)
  const flight = useRef(new Map<number, { key: number; coins: CSSProperties[] }>())
  const facing = useRef(1)
  const intent = !me.room ? direction(input.current) : { x: 0, y: 0 }
  const moving = !!intent.x || !!intent.y
  if (intent.x > 0.15) facing.current = 1
  else if (intent.x < -0.15) facing.current = -1
  const map = getMap(g.config.floor)
  const countdown = Math.ceil((g.config.prepareMs - g.elapsedMs) / 1000)
  const width = viewRef.current?.clientWidth ?? 0
  const height = viewRef.current?.clientHeight ?? 0
  const picking = !me.room

  const [scale, setScale] = useState(1)
  const pinch = useRef<{ distance: number; scale: number } | null>(null)
  const zoom = (picking ? width / (7.1 * TILE) || 1 : 1) * scale
  const tile = TILE
  const worldW = map.width * TILE,
    worldH = map.height * TILE
  const offX = picking ? width / 2 - camera.x * zoom : width / 2 - (camera.x + width / 2) * zoom
  const offY = picking ? height * 0.52 - camera.y * zoom : height / 2 - (camera.y + height / 2) * zoom
  const preview = (step: number, iceOnly = false) => {
    const targets = map.rooms.filter((r) => s.available(r.id))
    if (!targets.length) return
    const icy = targets.find((r) => s.furniture[map.rooms.indexOf(r)].kind === 'ice_1')
    const current = targets.findIndex((r) => r.bed.x * TILE === camera.x && r.bed.y * TILE === camera.y)
    const room =
      iceOnly && icy
        ? icy
        : current < 0
          ? targets[step > 0 ? 0 : targets.length - 1]
          : targets[(current + targets.length + step) % targets.length]
    camera.follow = false
    camera.x = room.bed.x * TILE
    camera.y = room.bed.y * TILE
    draw()
  }

  // 夜战视图拖动地面平移视野；自己房间的可点按钮与摇杆不参与拖动。
  const panDown = (e: ReactPointerEvent<HTMLDivElement>) => {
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
    camera.x = d.camX - dx / zoom
    camera.y = d.camY - dy / zoom
    if (picking) {
      camera.x = clamp(camera.x, 0, worldW)
      camera.y = clamp(camera.y, 0, worldH)
    } else clampCam(camera, viewRef.current, map)
    draw()
  }
  const panUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === e.pointerId) drag.current = null
  }
  // 床、矿场等产金建筑出金时，从该格飞出几枚硬币汇入顶部金币栏；轨迹在出金那一刻固定，不随镜头晃动。
  const goldYields = me.room
    ? me.slots.flatMap((b, slot) => {
        if (!b || b.lastYieldMs <= 0 || g.elapsedMs - b.lastYieldMs >= 760) return []
        const perSec = g.config.buildings[b.kind]?.[b.level - 1]?.goldPerSec ?? 0
        return perSec > 0 ? [{ slot, key: b.lastYieldMs, perSec }] : []
      })
    : []
  let coins: { id: string; style: CSSProperties }[] = []
  if (goldYields.length) {
    const fresh = goldYields.filter((y) => flight.current.get(y.slot)?.key !== y.key)
    if (fresh.length) {
      const view = viewRef.current?.getBoundingClientRect()
      const battle = viewRef.current?.closest('.battle')?.getBoundingClientRect()
      const gold = (goldRef.current?.querySelector('.icon') ?? goldRef.current)?.getBoundingClientRect()
      const tiles = viewRef.current?.querySelectorAll<HTMLElement>('.mapRoom.mine .mapTile')
      for (const y of fresh) {
        const tile = tiles?.[y.slot]?.getBoundingClientRect()
        const inView =
          view &&
          tile &&
          tile.left + tile.width / 2 > view.left &&
          tile.left + tile.width / 2 < view.right &&
          tile.top + tile.height / 2 > view.top &&
          tile.top + tile.height / 2 < view.bottom
        const count = Math.min(4, Math.max(1, Math.round(y.perSec)))
        flight.current.set(y.slot, {
          key: y.key,
          coins: inView && battle && tile && gold ? coinPath(tile, battle, gold, count) : [],
        })
      }
    }
    const active = new Set(goldYields.map((y) => y.slot))
    for (const slot of [...flight.current.keys()]) if (!active.has(slot)) flight.current.delete(slot)
    coins = goldYields.flatMap((y) =>
      (flight.current.get(y.slot)?.coins ?? []).map((style, i) => ({ id: y.slot + ':' + y.key + ':' + i, style })),
    )
  } else flight.current.clear()

  // FR-IN-04：点击空地收起建造/升级菜单；拖动镜头不触发。
  const tapFloor = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (picking || dragged.current || !s.site) return
    if ((e.target as Element).closest('button, .sheet')) return
    s.site = null
    draw()
  }

  return (
    <>
    <div
      className="worldView"
      ref={viewRef}
      onTouchStart={(e) => {
        if (e.touches.length !== 2) return
        const [a, b] = Array.from(e.touches)
        drag.current = null
        dragged.current = true
        pinch.current = {
          distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
          scale,
        }
      }}
      onTouchMove={(e) => {
        if (e.touches.length !== 2 || !pinch.current) return
        const [a, b] = Array.from(e.touches)
        setScale(
          clamp(
            (pinch.current.scale * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) /
              pinch.current.distance,
            0.6,
            1.6,
          ),
        )
      }}
      onTouchEnd={() => (pinch.current = null)}
      onTouchCancel={() => (pinch.current = null)}
      onPointerDown={panDown}
      onPointerMove={panMove}
      onPointerUp={panUp}
      onPointerCancel={panUp}
      onClick={tapFloor}
    >
      <div
        data-map={g.config.floor.id}
        className="world"
        style={
          {
            width: worldW,
            height: worldH,
            transform: `translate(${offX}px, ${offY}px) scale(${zoom})`,
            ['--tile' as string]: tile + 'px',
          } as CSSProperties
        }
      >
        <Terrain map={map} />
        {map.rooms.map((r, i) =>
          g.players.some((p) => p.room === r.id) ? (
            <BattleRoom key={r.id} s={s} profile={profile} draw={draw} tell={tell} room={r} />
          ) : (
            <Vacant key={r.id} room={r} prop={s.furniture[i]} />
          ),
        )}
        <GhostSprite g={g} tile={tile} />
        {picking &&
          s.games === 0 &&
          g.config.floor.guide.map(
            ([row, col, angle], i) =>
              (map.tiles[row][col] === 0 || map.owner[row][col]) &&
              i === Math.floor(g.elapsedMs / 400) % g.config.floor.guide.length && (
                <span
                  key={i}
                  className="fitting guide"
                  style={{ left: (col + 0.5) * tile, top: (row + 0.5) * tile, rotate: angle - 90 + 'deg' }}
                >
                  ❯❯
                </span>
              ),
          )}
        {g.walkers.map((walker, i) => {
          if (g.players[i].room) return null
          const pos = i === 0 ? s.avatar : walker.pos
          return (
            <div
              key={i}
              className={'walker' + (i === 0 ? ' mapMe' : ' bot')}
              style={{ left: pos.x * tile, top: pos.y * tile }}
              aria-label={i === 0 ? '我的角色' : s.titles[i].name}
            >
              <span
                className="figure"
                style={i === 0 && facing.current < 0 ? { transform: 'scaleX(-1)' } : undefined}
              >
                <span className={'bob' + (i === 0 && moving ? ' walk' : '')}>
                  <Hero
                    who={person(i, profile.selectedCharacter)}
                    skin={i === 0 ? profile.selectedSkins[profile.selectedCharacter] : 0}
                    pose="stand"
                  />
                </span>
              </span>
              <small style={{ color: s.titles[i].color }}>{s.titles[i].name}</small>
              {i === 0 && camera.follow && <strong className="countdown">{countdown}</strong>}
            </div>
          )
        })}
      </div>
      {picking && (
        <>
          {!camera.follow && <strong className="countdown pinned">{countdown}</strong>}
          <button className="switchRoom prev" aria-label="上一间空房" onClick={() => preview(-1)}>
            ❮❮❮
          </button>
          <button className="switchRoom next" aria-label="下一间空房" onClick={() => preview(1)}>
            ❯❯
          </button>
          {map.rooms.some((r, i) => s.furniture[i].kind === 'ice_1' && s.available(r.id)) && (
            <button className="icePreview" aria-label="查看冰门房间" onClick={() => preview(1, true)}>
              ❄
            </button>
          )}
          {!camera.follow && (
            <button
              className="btn backMe"
              onClick={() => {
                camera.follow = true
                camera.x = s.avatar.x * TILE
                camera.y = s.avatar.y * TILE
                draw()
              }}
            >
              回到角色
            </button>
          )}
        </>
      )}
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
    {coins.length > 0 && (
      <div className="coinLayer" aria-hidden>
        {coins.map((c) => (
          <span key={c.id} className="flyCoin" style={c.style}>
            <Icon name="coin" />
          </span>
        ))}
      </div>
    )}
    </>
  )
}

// 摇杆位于底部中央，指针离开圆盘后继续跟踪。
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
    <div
      className="stick"
      aria-label="移动摇杆"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
    >
      <i style={{ transform: `translate(${controls.jx * 28}px, ${controls.jy * 28}px)` }} />
    </div>
  )
}

function Dock({
  s,
  draw,
  tell,
  input,
  look,
}: Controls & { input: RefObject<Input>; look: (i: number) => void }) {
  const { me } = s
  if (!me.locked)
    return (
      <nav className="movement" aria-label="移动">
        <Joystick input={input} draw={draw} />
        {s.insideRoom && (
          <button
            className="btn mint lie"
            onClick={() => {
              const msg = s.enter(s.insideRoom!)
              if (msg) tell(msg)
              else look(0)
              draw()
            }}
          >
            上床
          </button>
        )}
      </nav>
    )
  const repair = { action: 'repair', slot: -1 } as const
  const wait = Math.ceil((me.repairReadyMs - s.game.elapsedMs) / 1000)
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
            <Asset
              kind={kind}
              level={kind === 'bed' ? me.slots[0]?.level : kind === 'door' ? me.door.level : 1}
            />
          </span>
          {lineNames[kind]}
        </button>
      ))}
      <button
        aria-label="快速修复"
        disabled={!!quote(s.game, repair).error || !!s.site}
        onClick={() => {
          tell(act(s.game, repair) || '正在修复门')
          draw()
        }}
      >
        <span>
          <Icon name="repair" />
        </span>
        {wait > 0 ? wait + '秒' : '修复'}
      </button>
    </nav>
  )
}

function Menu({ s, draw, tell }: Controls) {
  const { kind, slot, selling } = s.site!
  const [tab, setTab] = useState(() =>
    Math.max(
      0,
      menu.findIndex((group) => group.includes(kind + '_1')),
    ),
  )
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
            : cmd.action === 'build' && kind === 'dice'
              ? '获得 · ' + s.game.config.buildings[s.me.slots[slot]!.kind][s.me.slots[slot]!.level - 1].name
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
              <div className="categories">
                {['基础', '矿场', '高科技', '黑科技', '蜜獾工坊'].map((label, i) => (
                  <button
                    key={label}
                    aria-pressed={tab === i}
                    onClick={() => {
                      const [k, l] = menu[i][0].split('_')
                      setTab(i)
                      s.open(slot, k as Kind, +l)
                      draw()
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="options choices">
                {menu[tab].map((key) => {
                  const [id, num] = key.split('_'),
                    k = id as Kind,
                    l = +num
                  const row = s.game.config.buildings[k][l - 1]
                  return (
                    <button
                      key={key}
                      className={kind === k && s.site!.level === l ? 'selected' : ''}
                      onClick={() => {
                        s.open(slot, k, l)
                        draw()
                      }}
                    >
                      <span>
                        <Asset kind={k} level={l} />
                      </span>
                      {k === 'mine' ? row.name : lineNames[k]}
                    </button>
                  )
                })}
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
          {next?.blueprint && (
            <div className="stock">
              拥有 {s.me.inventory[kind] ?? 0} ·{' '}
              {kind === 'dice'
                ? '本局已开 ' + s.me.boxes + '/4'
                : '可建造 ' + s.me.slots.filter((b) => b?.kind === kind).length + '/' + next.cap}
            </div>
          )}
          <p className={error ? 'warning' : ''}>{hint}</p>
          {fix && (
            <p>
              修复 · {s.game.config.repairMs / 1000} 秒恢复{' '}
              {s.game.config.repairFraction * 100 * repairScale(s.game, s.me)}% 门血 · 冷却{' '}
              {s.game.config.repairCooldownMs / 1000} 秒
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
              {placed ? '升级' : kind === 'dice' ? '开盒' : '建造'}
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
  const goldRef = useRef<HTMLBRElement | null>(null)
  useEffect(() => {
    let frame: number
    let last = 0
    const map = getMap(s.game.config.floor)
    const animate = (now: number) => {
      const dt = last ? Math.min(100, Math.max(0, now - last)) : 0
      last = now
      const lastAttack = s.game.ghost.lastAttackMs
      s.advance(now)
      const controls = input.current
      if (s.stage === 'select' && !s.me.room && !s.game.paused) {
        const v = direction(controls)
        if (v.x || v.y) {
          cam.current.follow = true
          s.move(v.x, v.y, dt)
        }
      }
      if (cam.current.follow && s.stage !== 'prepare') {
        const c = s.me.room ? roomView(map.rooms.find((r) => r.id === s.me.room)!) : s.avatar
        if (s.me.room) centerCam(cam.current, viewRef.current, map, c.x, c.y)
        else {
          cam.current.x = c.x * TILE
          cam.current.y = c.y * TILE
        }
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
        if (s.stage === 'prepare') return quit()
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
    input.current.jx = input.current.jy = 0
    s.pause(false)
    draw()
  }
  const look = (i: number) => {
    const p = s.game.players[i]
    if (!p.room) return
    cam.current.focus = i
    cam.current.follow = i === 0
    const map = getMap(s.game.config.floor)
    const rect = map.rooms.find((r) => r.id === p.room)
    if (rect) {
      const c = roomView(rect)
      centerCam(cam.current, viewRef.current, map, c.x, c.y)
    }
    s.site = null
    draw()
  }
  const controls = { s, draw, tell, profile }
  return (
    <div
      className={
        'battle page ' +
        (s.stage === 'select' && !s.me.room ? 'picking ' : '') +
        (s.game.paused ? 'frozen' : '')
      }
    >
      {s.stage === 'prepare' ? (
        <Prepare {...controls} quit={quit} />
      ) : (
        <>
          <Hud {...controls} cam={cam.current} look={look} goldRef={goldRef} />
          <WorldMap {...controls} cam={cam} viewRef={viewRef} input={input} goldRef={goldRef} />
          <Dock {...controls} input={input} look={look} />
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
