import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Archive, uid } from './archive'
import { sound } from './sound'
import { Battle } from './Battle'
import { Session } from './session'
import { formatTime } from './viewModel'
import { Campus } from './Campus'
import { Ghost, Hero } from './art'
import { Icon, Modal, PageHead } from './ui'
import { Dressing, Ranking, Settings, Shop } from './Meta'
import './style.css'
import './meta.css'

const archive = new Archive({
  getItem: (key) => localStorage.getItem(key),
  setItem: (key, val) => localStorage.setItem(key, val),
})
void archive.start()
window.addEventListener('online', () => void archive.sync())
if ('serviceWorker' in navigator)
  navigator.serviceWorker
    .register('/offline.js', { updateViaCache: 'none' })
    .then((r) => r.update())
    .catch(() => {})

type Screen = 'home' | 'map' | 'battle' | 'end' | 'dressing' | 'ranking' | 'shop' | 'coins' | 'settings' | 'notice'
type Nav = { go: (screen: Screen) => void; tell: (text: string) => void }

function Home({ go, tell, dress }: Nav & { dress: (i: number) => void }) {
  const { profile: p, config: c } = archive
  const who = p.selectedCharacter
  const modes = [
    <Ghost />,
    <Icon name="lock" />,
    <Hero who={0} />,
    <Icon name="wings" />,
    <Icon name="book" />,
    <Icon name="castle" />,
    <Icon name="forest" />,
  ]
  return (
    <div className="page home">
      <section className="scene">
        <Campus />
        <header className="tools">
          <button aria-label={'购买猛鬼币，余额 ' + p.ghostCoin} className="purse" onClick={() => go('coins')}>
            <Icon name="coin" />
            <span>
              猛鬼币<strong data-value="coins">{p.ghostCoin}</strong>
            </span>
            <b>+</b>
          </button>
          <button onClick={() => go('shop')}>
            <Icon name="store" />
            商店
          </button>
          <button onClick={() => go('notice')}>
            <Icon name="notice" />
            公告
          </button>
          <button onClick={() => go('ranking')}>
            <Icon name="trophy" />
            排行榜
          </button>
          <button onClick={() => go('settings')}>
            <Icon name="settings" />
            设置
          </button>
        </header>
        <h1 aria-label="猛鬼敲门">
          <span>猛</span>
          <span>鬼</span>
          <span>敲</span>
          <span>门</span>
        </h1>
        <div className="protagonist">
          <Hero who={who} skin={p.selectedSkins[who]} pose="stand" />
        </div>
        <button className="start" aria-label="开始游戏" onClick={() => go('map')}>
          开始游戏
        </button>
      </section>
      <div className="modes">
        {c.modes.slice(2).map((m, i) => (
          <button key={m.name} onClick={() => tell(m.name + (i === 1 ? '开发中，敬请期待' : '暂未开放'))}>
            <span>{modes[i]}</span>
            {m.name}
            {i === 1 && <small>开发中</small>}
          </button>
        ))}
      </div>
      <div className="roster">
        {c.characters.map((character, i) => (
          <button
            key={character.id}
            className={who === i ? 'selected' : ''}
            aria-label={character.name + ' 角色与皮肤'}
            onClick={() => dress(i)}
          >
            <Hero who={i} skin={p.selectedSkins[i]} />
            {who === i && <small>使用中</small>}
          </button>
        ))}
      </div>
      <footer>
        {archive.storageError ? (
          '无法保存，当前仅本次有效'
        ) : archive.offline ? (
          <button onClick={() => void archive.sync()}>离线游玩 · {archive.count} 项待同步 · 重试</button>
        ) : archive.count ? (
          '正在同步…'
        ) : (
          <button onClick={() => dress(who)}>角色与皮肤　›</button>
        )}
      </footer>
    </div>
  )
}

function Maps({ go, tell, start }: Nav & { start: () => void }) {
  const { games, wins } = archive.profile.stats
  return (
    <div className="page meta maps">
      <PageHead title="普通地图选择" back={() => go('home')} />
      <div className="stats">
        总盘数 <b>{games}</b> <span />
        胜率 <b>{games ? Number(((wins / games) * 100).toFixed(1)) : 0}%</b>
        <Icon name="trophy" />
      </div>
      <section>
        {archive.config.modes.slice(0, 2).map((m, i) => (
          <button
            key={m.name}
            aria-label={m.name + (m.open ? ' 开始' : ' 敬请期待')}
            onClick={m.open ? start : () => tell('爬塔暂未开放，敬请期待')}
          >
            <Campus tower={i === 1} />
            <h3>{m.name}</h3>
            <span className={m.open ? 'btn red' : 'btn'}>{m.open ? '开始 ▶' : '敬请期待'}</span>
          </button>
        ))}
      </section>
      <h3>击败猎梦者或抵御至天亮</h3>
      <p>进入空房上床，升级床和门，建造炮台。</p>
    </div>
  )
}

function End({ session: s, reward, back }: { session: Session; reward: number; back: () => void }) {
  const { game: g } = s,
    win = g.result === 'win',
    p = archive.profile
  return (
    <div className={'page end ' + (win ? 'won' : 'lost')}>
      <div className="medal">{win ? <Icon name="trophy" /> : <Icon name="close" />}</div>
      <h2>{win ? '赢得' : '被猎梦者袭击'}</h2>
      <p>
        {
          {
            timeout: '未及时上床，下一局记得先选空房',
            breach: '房门被攻破',
            dawn: '坚守至天亮',
            kill: '击败猎梦者',
          }[g.reason!]
        }{' '}
        · {formatTime(g.elapsedMs)}
      </p>
      <div className="finalArt">
        <div className="window" />
        <div className="bunk" />
        {!win && (
          <div className="intruder">
            <Ghost />
          </div>
        )}
        <div className="model">
          <Hero
            who={p.selectedCharacter}
            skin={p.selectedSkins[p.selectedCharacter]}
            pose={win ? 'win' : 'scared'}
          />
        </div>
      </div>
      {win ? (
        <div className="prize">
          <Icon name="coin" />
          猛鬼币 <b>+{reward}</b>
        </div>
      ) : (
        <p>{g.reason === 'timeout' ? '选一间空房即可上床' : '下一局，试试先升级床和门'}</p>
      )}
      <button onClick={back} className={'btn ' + (win ? 'mint' : 'red')}>
        <Icon name="home" />
        返回主页
      </button>
    </div>
  )
}

function App() {
  useSyncExternalStore(archive.subscribe, archive.version)
  const [screen, go] = useState<Screen>('home')
  const [initial, setInitial] = useState(0)
  const [s, setSession] = useState<Session>()
  const [reward, setReward] = useState(0)
  const [message, setMessage] = useState('')
  const timer = useRef<number>(undefined)
  const tell = useCallback((msg: string) => {
    setMessage(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 2000)
  }, [])
  useEffect(() => sound.set(archive.profile.settings), [archive.profile.settings])
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('button')) sound.press()
    }
    document.addEventListener('click', click, true)
    return () => {
      window.clearTimeout(timer.current)
      document.removeEventListener('click', click, true)
      sound.stop()
    }
  }, [])
  useEffect(() => {
    setMessage('')
  }, [screen])
  useEffect(() => {
    if (archive.message) tell(archive.message)
  }, [tell])
  const back = () => {
    go('home')
    setSession(undefined)
  }
  const nav = { go, tell }
  const base = { archive, back, tell }
  const dress = (i: number) => {
    setInitial(i)
    go('dressing')
  }
  const start = () => {
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]
    setSession(new Session(uid(), seed, archive.config.game, archive.profile.inventory))
    go('battle')
  }
  const finish = () => {
    if (!s?.game.result) return
    const win = s.game.result === 'win'
    setReward(
      archive.commit({ type: 'match', matchId: s.id, win, durationSec: Math.floor(s.game.elapsedMs / 1000) }),
    )
    go('end')
  }
  return (
    <>
      {['home', 'settings', 'notice'].includes(screen) && <Home {...nav} dress={dress} />}
      {screen === 'notice' && (
        <Modal title="公告" close={back}>
          {archive.config.announcements.map((t) => (
            <p key={t}>{t}</p>
          ))}
          <button className="btn mint" onClick={back}>
            知道了
          </button>
        </Modal>
      )}
      {screen === 'settings' && <Settings {...base} />}
      {screen === 'map' && <Maps {...nav} start={start} />}
      {screen === 'battle' && s && (
        <Battle s={s} profile={archive.profile} tell={tell} finish={finish} quit={back} />
      )}
      {screen === 'end' && s && <End session={s} reward={reward} back={back} />}
      {screen === 'ranking' && <Ranking {...base} />}
      {screen === 'dressing' && <Dressing {...base} initial={initial} />}
      {(screen === 'shop' || screen === 'coins') && <Shop {...base} coins={screen === 'coins'} />}
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
