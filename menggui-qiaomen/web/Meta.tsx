import odds from '../shared/odds.json'
import { useState, useEffect } from 'react'
import { type Archive, uid } from './archive'
import { type Purchase } from '../shared'
import { Hero } from './art'
import { Icon, Modal, PageHead, type IconName } from './ui'

export type ScreenProps = { archive: Archive; back: () => void; tell: (s: string) => void }

const money = (fen: number) => '¥' + fen / 100
// PRD §7.5.1 与 05-home-shop。未接入战斗的货品仅展示资料，不提供下单。
const shelves = [
  {
    name: '高科技',
    ids: ['repair'],
    locked: [
      ['诱捕', '50 猛鬼币', '对逃跑的猎梦者射出一张网，网住 2 秒。'],
      ['能量罩', '50 猛鬼币', '门血量低于 30% 时，产生 3 秒无敌能量罩。'],
      ['修勾魔盒', '', '随机变成一种道具，只能在经典地图使用。'],
    ],
  },
  {
    name: '黑科技',
    ids: ['smoney', 'ice', 'barb'],
    locked: [['符咒弹射器', '20 猛鬼币', '猎梦者释放技能时，30% 概率控制 3 秒。']],
  },
  {
    name: '猛鬼工坊',
    ids: [] as string[],
    locked: [
      ['瞭望台', '30 猛鬼币', '增加炮台 30% 攻击范围。'],
      ['分裂器', '30 猛鬼币', '炮台可以攻击多个单位，单体伤害不变。'],
      ['粒子加速器', '', '增加炮台 50% 攻击速度。'],
      ['断头台', '', '猎梦者血量低于 30% 时，直接造成最大生命值 10% 的伤害。'],
    ],
  },
]
export function Shop({ archive: a, back, tell, coins }: ScreenProps & { coins: boolean }) {
  const [tab, setTab] = useState(coins ? 1 : 0)
  const [shelf, setShelf] = useState(0)
  const [showOdds, setOdds] = useState(false)
  const [owned, setOwned] = useState(false)
  const [selection, select] = useState('')
  const [busy, setBusy] = useState(false)
  const { packs, shop } = a.config
  const p = a.profile
  const pack = packs.find((c) => c.id === selection)
  const item = shop.find((c) => c.id === selection)
  const close = () => {
    if (!busy) select('')
  }
  const submit = async () => {
    if (busy || a.waiting) return
    setBusy(true)
    try {
      if (pack) {
        await a.checkout({ type: 'payment', id: uid(), packId: pack.id, confirmed: true })
        tell('模拟支付成功 · 猛鬼币 +' + pack.coins)
      } else if (item) {
        await a.checkout({ type: 'shop', id: uid(), sku: item.id })
        tell('购买成功 · ' + item.name)
      }
    } catch (e) {
      tell((e as Error).message)
    } finally {
      setBusy(false)
      select('')
    }
  }
  const items = shop.filter((i) => shelves[shelf].ids.includes(i.id) && (!owned || p.inventory[i.id]))
  return (
    <div className="page meta shop">
      <PageHead title="猛鬼商店" back={back} />
      <div className="balance">
        <Icon name="coin" />
        猛鬼币 <b>{p.ghostCoin}</b>
      </div>
      <div className="tabs">
        {['道具', '购买猛鬼币', '购买记录'].map((t, i) => (
          <button key={i} aria-pressed={i === tab} onClick={() => setTab(i)}>
            {t}
          </button>
        ))}
      </div>
      {a.waiting && !busy && (
        <button className="banner" onClick={() => void a.sync()}>
          订单待确认 · 点此重新同步
        </button>
      )}
      {tab === 0 ? (
        <>
          <div className="subhead">
            <h3>道具蓝图</h3>
            <button onClick={() => setOwned(!owned)}>
              {owned ? '查看全部' : '已拥有'} {Object.values(p.inventory).filter(Boolean).length}/
              {shop.length}
            </button>
          </div>
          <div className="tabs">
            {shelves.map(({ name }, i) => (
              <button key={name} aria-pressed={shelf === i} onClick={() => setShelf(i)}>
                {name}
              </button>
            ))}
          </div>
          <section className="shelf">
            {items.map((it) => {
              const has = !!p.inventory[it.id]
              const level = a.config.game.buildings[it.id as keyof typeof a.config.game.buildings][0]
              return (
                <article key={it.id}>
                  <Icon name={it.id as IconName} />
                  <h3>{it.name}</h3>
                  <span>拥有 {p.inventory[it.id] ?? 0}</span>
                  <small>
                    {level.description} · {level.power} 电
                  </small>
                  <b>
                    <Icon name="coin" />
                    {it.price} 猛鬼币
                  </b>
                  <button
                    aria-label={it.name + (has ? ' 已拥有' : ' 购买')}
                    className="btn mint"
                    disabled={has || a.waiting}
                    onClick={() => (p.ghostCoin < it.price ? tell('猛鬼币不足') : select(it.id))}
                  >
                    {has ? '✓ 已拥有 1/1' : '购买'}
                  </button>
                </article>
              )
            })}
            {!owned &&
              shelves[shelf].locked.map(([name, price, desc]) => (
                <article key={name}>
                  <Icon name="lock" />
                  <h3>{name}</h3>
                  <span>拥有 {name === '修勾魔盒' ? '0/20' : '0'}</span>
                  <small>{desc}</small>
                  <b>{price}</b>
                  <span>暂未开放</span>
                  {name === '修勾魔盒' && (
                    <button className="btn" onClick={() => setOdds(true)}>
                      概率公示
                    </button>
                  )}
                </article>
              ))}
          </section>
          {showOdds && (
            <Modal title="修勾魔盒概率公示" close={() => setOdds(false)}>
              <ul className="odds">
                {odds.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            </Modal>
          )}
          {owned && !items.length && <p>暂无已拥有道具</p>}
          <p className="muted">蓝图永久有效，每种限购 1 份。进入经典地图后点空地，消耗电建造。</p>
        </>
      ) : tab === 1 ? (
        <>
          <h3 className="warning">模拟支付（演示）</h3>
          <p>仅用于体验购买流程，不会实际扣费。</p>
          {packs.map((c) => (
            <button className="pack" key={c.id} disabled={a.waiting} onClick={() => select(c.id)}>
              <Icon name="coin" />
              <b>{c.coins} 猛鬼币</b>
              <strong>{money(c.priceFen)}</strong>
            </button>
          ))}
        </>
      ) : (
        <History archive={a} />
      )}
      {selection && (
        <Modal title={pack ? '购买猛鬼币' : '购买道具'} close={close}>
          {pack ? (
            <>
              <strong className="warning">模拟支付（演示）</strong>
              <p>
                {money(pack.priceFen)} 购买 {pack.coins} 猛鬼币
              </p>
              <p>不会实际扣费，不收集支付信息。</p>
            </>
          ) : (
            item && (
              <>
                <p>
                  使用 {item.price} 猛鬼币购买{item.name}蓝图？
                </p>
                <p>剩余猛鬼币 {p.ghostCoin - item.price}</p>
              </>
            )
          )}
          <div className="actions">
            <button className="btn" onClick={close} disabled={busy}>
              取消
            </button>
            <button className="btn mint" disabled={busy} onClick={submit}>
              {busy ? '正在确认' : pack ? '确认模拟支付' : '确认购买'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}

function useReport<T>(a: Archive, path: string) {
  const [data, update] = useState<T | null>()
  useEffect(() => {
    let live = true
    a.request<T>(path)
      .then((d) => {
        if (live) update(d)
      })
      .catch(() => {
        if (live) update(null)
      })
    return () => {
      live = false
    }
  }, [a, path, a.profile.revision])
  return data
}
function History({ archive: a }: { archive: Archive }) {
  const data = useReport<{ purchases: Purchase[] }>(a, 'purchases')
  if (!data?.purchases.length)
    return <p>{data === null ? '服务暂不可用，请稍后再试' : data ? '暂无购买记录' : '正在读取记录…'}</p>
  return (
    <section>
      {data.purchases.map((row) => (
        <div className="entry" key={row.id}>
          <div>
            {row.type === 'payment'
              ? '模拟支付（演示） ' + money(row.priceFen)
              : a.config.shop.find((i) => i.id === row.productId)?.name}
            <small>{new Date(row.createdAt).toLocaleString('zh-CN')}</small>
          </div>
          <b className={row.coins > 0 ? 'good' : 'warning'}>
            {row.coins > 0 ? '+' : ''}
            {row.coins} 猛鬼币
          </b>
        </div>
      ))}
    </section>
  )
}

export function Ranking({ archive: a, back }: ScreenProps) {
  const data = useReport<{
    rows: { name: string; wins: number; games: number; me: boolean }[]
    updatedAt: string
  }>(a, 'leaderboard')
  return (
    <div className="page meta">
      <PageHead title="排行榜" back={back} />
      <h3>
        <Icon name="trophy" /> 重制版世界榜
      </h3>
      <p className="muted">本机服务累计胜局排名 · 非官方榜单</p>
      {!data ? (
        <p>{data === null ? '无法连接服务，请稍后再试' : '正在读取排名…'}</p>
      ) : (
        <>
          <small>刷新时间 {new Date(data.updatedAt).toLocaleString('zh-CN')}</small>
          <div className="ranking">
            <div>
              <b>名次</b>
              <b>玩家</b>
              <b>总盘数</b>
              <b>胜局</b>
            </div>
            {data.rows.map((r, i) => (
              <div key={i} className={r.me ? 'good' : ''}>
                <strong>{i + 1}</strong>
                <b>
                  {r.name}
                  {r.me ? '（我）' : ''}
                </b>
                <span>{r.games}</span>
                <span>{r.wins}</span>
              </div>
            ))}
          </div>
          {!data.rows.length && <p>暂无记录，完成一局经典地图即可参与排名。</p>}
        </>
      )}
    </div>
  )
}

export function Dressing({ archive: a, back, tell, initial }: ScreenProps & { initial: number }) {
  const p = a.profile
  const [who, setWho] = useState(initial)
  const [skin, setSkin] = useState(p.selectedSkins[initial])
  const { characters } = a.config
  const character = characters[who]
  const chosen = character.skins[skin]
  const owned = p.ownedSkins[who].includes(skin)
  const current = who === p.selectedCharacter && p.selectedSkins[who] === skin
  const enough = p.skinFragments >= chosen.price
  const use = () => {
    try {
      a.commit({ type: owned ? 'equip' : 'buy', id: uid(), character: who, skin })
      tell(owned ? '使用中 · ' + character.name : '获得新皮肤 · ' + chosen.name)
    } catch (e) {
      tell((e as Error).message)
    }
  }
  return (
    <div className="page meta dressing">
      <PageHead title="角色与皮肤" back={back} />
      <div className="roster">
        {characters.map((c, i) => (
          <button
            key={c.id}
            className={i === who ? 'selected' : ''}
            onClick={() => {
              setWho(i)
              setSkin(p.selectedSkins[i])
            }}
          >
            <div>
              <Hero who={i} skin={p.selectedSkins[i]} />
            </div>
            {c.name}
          </button>
        ))}
      </div>
      <div className="portrait">
        <div className="window" />
        <div className="bunk" />
        <div className="model">
          <Hero who={who} skin={skin} pose="stand" />
        </div>
      </div>
      <div className="subhead">
        <h3>
          {character.name} · {chosen.name}
        </h3>
        <b>
          <Icon name="gem" />
          皮肤碎片 {p.skinFragments}
        </b>
      </div>
      <section className="skins">
        {character.skins.map((look, i) => (
          <button key={i} onClick={() => setSkin(i)} className={i === skin ? 'selected' : ''}>
            <small>{look.name}</small>
            <div>
              <Hero who={who} skin={i} />
            </div>
            <b>
              {who === p.selectedCharacter && i === p.selectedSkins[who] ? (
                '使用中'
              ) : p.ownedSkins[who].includes(i) ? (
                '已拥有'
              ) : (
                <>
                  <Icon name="gem" />
                  {look.price}
                </>
              )}
            </b>
          </button>
        ))}
      </section>
      <div className="subhead">
        <span>
          {owned
            ? '仅改变角色外观'
            : enough
              ? '消耗 ' + chosen.price + ' 皮肤碎片'
              : '皮肤碎片不足，还差 ' + (chosen.price - p.skinFragments)}
        </span>
        <button className="btn mint" disabled={current || (!owned && !enough)} onClick={use}>
          {current ? '使用中' : owned ? '使用' : '获取'}
        </button>
      </div>
    </div>
  )
}

const info: Record<string, string> = {
  意见反馈: '请通过 QQ 客服 2150029299 反馈问题，附上浏览器版本和遇到问题时的操作步骤。',
  隐私政策:
    '演示版说明，正式隐私政策待补充。本机存储随机设备编号、设置、对局及模拟购买记录。不会收集真实支付信息。清除浏览器站点数据会重置本地身份。',
  适龄提示: '含轻度惊悚的夜间追逐场景。未成年人请在监护人陪伴下体验，注意休息。',
  添加桌面: '请使用浏览器菜单里的「添加到主屏幕」或「安装应用」，即可把《猛鬼敲门》放到桌面。',
}
export function Settings({ archive: a, back }: ScreenProps) {
  const [topic, setTopic] = useState('')
  const [status, copyStatus] = useState('复制')
  const s = a.profile.settings
  const copy = async () => {
    try {
      await navigator.clipboard.writeText('2150029299')
      copyStatus('已复制')
    } catch {
      copyStatus('请长按号码复制')
    }
  }
  return (
    <Modal title={topic || '设置'} close={topic ? () => setTopic('') : back} cls="settings">
      {topic ? (
        <>
          <p>{info[topic]}</p>
          <button className="btn mint" onClick={() => setTopic('')}>
            返回设置
          </button>
        </>
      ) : (
        <>
          {(['music', 'sound'] as const).map((k, i) => (
            <button
              key={k}
              role="switch"
              aria-checked={s[k]}
              onClick={() => a.commit({ type: 'settings', id: uid(), ...s, [k]: !s[k] })}
            >
              {i ? '音效' : '音乐'}
              <span>{s[k] ? '开 ✓' : '关'}</span>
            </button>
          ))}
          <small className="muted">音乐和音效偏好保存在本机</small>
          <div>
            QQ 客服 <strong>2150029299</strong>
            <button onClick={copy}>{status}</button>
          </div>
          {Object.keys(info).map((t) => (
            <button key={t} onClick={() => setTopic(t)}>
              {t}
              <span>›</span>
            </button>
          ))}
        </>
      )}
    </Modal>
  )
}
