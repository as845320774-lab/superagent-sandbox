import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

await mkdir('.qa', { recursive: true })
const db = await mkdtemp(resolve('.qa/smoke-'))
const proc = spawn(process.execPath, ['dist/server.mjs'], {
  env: { ...process.env, PORT: '0', DATA_DIR: db, HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const output = await Promise.race([
    once(proc.stdout, 'data'),
    once(proc, 'exit').then(() => {
      throw new Error('服务未启动')
    }),
  ])
  const url = output[0].toString().trim().split(' ')[1]
  const health = await fetch(url + '/api/v1/health')
  assert.equal((await health.json()).ok, true)
  browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  })
  if (process.env.REALTIME) {
    const real = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await real.goto(url)
    const click = (name) => real.getByRole('button', { name, exact: true }).click()
    await click('同意') // 首次启动的隐私政策与服务协议
    await click('同意')
    await click('知道了')
    await click('开始游戏')
    await click('准 备')
    await real.locator('.countdown').waitFor({ timeout: 45000 })
    const before = Date.now()
    await real.getByText('被猎梦者袭击', { exact: true }).waitFor({ timeout: 45000 })
    const elapsed = (Date.now() - before) / 1000
    assert.ok(elapsed >= 29.5 && elapsed < 33)
    console.log('PASS 未加速浏览器选房超时，耗时', elapsed, '秒')
    await real.close()
  }
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
  const p = await context.newPage()
  p.setDefaultTimeout(5000)
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  // 只在自动化页面控制浏览器帧时刻及随机种子。对局本身仍按原配置逐拍运行。
  await p.addInitScript(() => {
    const original = AudioContext.prototype.createOscillator
    window.tones = 0
    AudioContext.prototype.createOscillator = function () {
      window.tones++
      return original.call(this)
    }
    const rng = crypto.getRandomValues.bind(crypto)
    window.seed = 6
    crypto.getRandomValues = (arr) =>
      arr instanceof Uint32Array && arr.length === 1 ? arr.fill(window.seed) : rng(arr)
    let ms = 0,
      next = 0
    const jobs = new Map()
    window.requestAnimationFrame = (fn) => {
      jobs.set(++next, fn)
      return next
    }
    window.cancelAnimationFrame = (id) => jobs.delete(id)
    window.step = (amount) => {
      do {
        const dt = Math.min(amount, 1000)
        ms += dt
        const tasks = [...jobs.values()]
        jobs.clear()
        tasks.forEach((cb) => cb(ms))
        amount -= dt
      } while (amount > 0)
    }
    window.saved = () => JSON.parse(localStorage.getItem('menggui-qiaomen.archive.v1'))
  })
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const txt = (t) => p.getByText(t, { exact: true }).first().waitFor()
  const step = async (ms) => {
    await p.evaluate((n) => window.step(n), ms)
    await p.waitForTimeout(40)
  }
  const saved = () => p.evaluate(() => window.saved())
  const synced = () =>
    p.waitForFunction(() => window.saved()?.pending.length === 0, undefined, { polling: 50 })
  const snap = async (name) => {
    if (!process.env.SCREENSHOTS) return
    if (['matching', 'select'].includes(name) && p.viewportSize().width !== 360) return
    if (name === 'loss' && p.viewportSize().width !== 390) return
    await p.locator('.toast').waitFor({ state: 'hidden' })
    await p.waitForTimeout(300)
    await p.screenshot({ path: '.qa/' + name + '.png' })
  }
  const MAP = '1. 猎梦者来了，进入一间空房间，上床'
  const match = async () => {
    await txt('普通模式')
    await txt('匹配中 0s')
    assert.equal(await p.locator('.readyCard').count(), 6)
    await txt('自己')
    await txt('VS')
    await step(0)
    await step(1000)
    await txt('匹配中 1s')
    await snap('matching')
    assert.equal(await p.locator('.hud').count(), 0)
    await btn('准 备').focus()
    await p.keyboard.press('Enter')
    await txt('已准备')
    for (let i = 0; i < 30 && (await p.locator('.prepare').count()); i++) await step(1000)
    if ((await saved()).profile.stats.games < 3) await txt(MAP)
    else assert.equal(await p.locator('.mission').count(), 0)
    await step(0)
    if ((await saved()).profile.stats.games < 3) await txt('未完成')
    assert.equal(await p.locator('.team button').count(), 6)
    assert.equal(await p.locator('.bars,time,.mapPick').count(), 0)
    assert.equal(await p.locator('.walker').count(), 6)
    assert.equal(
      await p.locator('.world').getAttribute('data-map'),
      (await saved()).profile.stats.wins ? 'map2' : 'map26',
    )
    assert.equal(await p.locator('.countdown').innerText(), '30')
  }
  const enterRoom = async (keyboard = false) => {
    const box = await p.locator('.stick').boundingBox()
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2
    const path =
      (await saved()).profile.stats.wins === 1
        ? [
            ['ArrowDown', 0, 1, 3],
            ['ArrowRight', 1, 0, 4],
            ['ArrowUp', 0, -1, 3],
            ['ArrowRight', 1, 0, 1],
          ]
        : [
            ['ArrowUp', 0, -1, 6],
            ['ArrowRight', 1, 0, 3],
            ['ArrowDown', 0, 1, 2],
            ['ArrowRight', 1, 0, 2],
          ]
    const before = await p.locator('.bot').first().getAttribute('style')
    for (const [key, dx, dy, n] of path) {
      if (keyboard) await p.keyboard.down(key)
      else {
        await p.mouse.move(x, y)
        await p.mouse.down()
        await p.mouse.move(x + dx * box.width, y + dy * box.width)
      }
      await p.evaluate((distance) => {
        let ms = (distance * 1000) / 6.5
        while (ms > 0) {
          window.step(Math.min(50, ms))
          ms -= 50
        }
      }, n)
      if (keyboard) await p.keyboard.up(key)
      else await p.mouse.up()
      await p.waitForTimeout(60)
      if (n === 6) {
        assert.notEqual(await p.locator('.bot').first().getAttribute('style'), before)
        await snap('select')
      }
    }
    await btn('上床').waitFor()
  }
  const lockIn = async () => {
    await enterRoom()
    await click('上床')
    await step(0)
    await p.locator('.mine.locked').waitFor()
  }
  const emptyTile = () =>
    p
      .locator('.mapRoom.mine .mapTile')
      .filter({ has: p.locator('.plus') })
      .first()
  const start = async (seed = 10) => {
    await p.evaluate((v) => {
      window.seed = v
    }, seed)
    await click('开始游戏')
    await match()
  }
  const loss = async () => {
    await txt('被猎梦者袭击')
    await txt('噩梦惊醒！')
    await txt('安慰奖')
    assert.match(await p.locator('.prize').innerText(), /猛鬼币\s*\+10/)
    assert.equal(await p.locator('.lost button').count(), 1)
    assert.doesNotMatch(await p.locator('body').innerText(), /广告|视频|三倍/)
    await snap('loss')
    await click('返回主页')
    await synced()
  }
  await p.goto(url)
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await click('不同意')
  assert.equal(await btn('开始游戏').count(), 0)
  await click('同意')
  await txt('温馨提示')
  await snap('warning')
  await click('同意')
  await txt('楼内公告')
  await snap('welcome')
  assert.equal(await p.locator('.intro li').count(), 8)
  await click('知道了')
  await btn('开始游戏').waitFor()
  await snap('home390')
  await click('开始游戏')
  await txt('普通模式')
  await click('返回')
  await click('猎梦者')
  await txt('猎梦者暂未开放 · 猎梦者碎片 0/12')
  await click('公告')
  assert.equal(await p.locator('.bulletin p').count(), 3)
  await click('知道了')
  await click('设置')
  await p.waitForFunction(() => window.tones > 0, undefined, { polling: 50 })
  await p.getByRole('switch').first().click()
  await p.getByRole('switch').last().click()
  const muted = await p.evaluate(() => window.tones)
  await click('关闭')
  await click('设置')
  assert.equal(await p.evaluate(() => window.tones), muted)
  await p.getByRole('switch').last().click()
  await click('关闭')
  await click('孙小美 角色与皮肤')
  await p.getByText('小狸', { exact: true }).click()
  assert.ok(await btn('获取').isDisabled())
  await synced()
  assert.equal((await saved()).profile.skinFragments, 0)
  await click('返回')
  await click('进入大楼')
  await click('商店')
  await click('维修台 购买')
  await txt('猛鬼币不足')
  await click('购买猛鬼币')
  await p.locator('.pack').first().click()
  await click('取消')
  assert.equal((await saved()).profile.ghostCoin, 0)
  await p.locator('.pack').first().click()
  await txt('模拟支付（演示）')
  await snap('pay')
  await click('确认模拟支付')
  await txt('模拟支付成功 · 猛鬼币 +60')
  await click('道具')
  await click('维修台 购买')
  await click('确认购买')
  await txt('拥有 11')
  await click('黑科技')
  await btn('冰箱 购买').waitFor()
  await snap('black')
  await click('蜜獾工坊')
  await txt('瞭望台')
  await snap('workshop')
  await click('高科技')
  await txt('拥有 3/20')
  await click('概率公示')
  assert.equal(await p.locator('dialog li').count(), 37)
  await click('关闭')
  await snap('shop')
  await click('购买记录')
  await p.locator('.entry').nth(1).waitFor()
  await p.reload()
  await click('进入大楼')
  await click('商店')
  await txt('拥有 11')
  const profile = (await saved()).profile
  assert.deepEqual([profile.ghostCoin, profile.selectedSkins[0], profile.settings.music], [50, 0, false])
  await click('返回')
  console.log('PASS 商店扣款/不足、模拟支付确认/取消、流水、初始碎片不足和设置跨刷新')
  await p.setViewportSize({ width: 360, height: 640 })
  await start(51)
  await snap('spawn')
  await lockIn()
  await click('领取')
  await txt('2.升级湿冷小床')
  await snap('mission')
  await step(1000)
  await click('床')
  assert.ok(await btn('升级').isDisabled())
  await step(25000)
  await click('升级')
  await txt('升级成功 · 湿冷小床')
  await click('领取')
  await txt('3.升级铁门2')
  await step(8000)
  await click('门')
  await snap('door')
  await click('升级')
  await step(8000)
  await emptyTile().click()
  await click('建造')
  await btn('炮台 笤帚炮台 1级').waitFor()
  await step(5000)
  await snap('night')
  const view = p.locator('.worldView')
  const scaleBefore = await p.locator('.world').evaluate((e) => e.style.transform)
  const touch = await context.newCDPSession(p)
  const rect = await view.boundingBox()
  for (const [type, span] of [
    ['touchStart', 30],
    ['touchMove', 55],
    ['touchEnd', 0],
  ]) {
    await touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: span
        ? [-1, 1].map((sign, id) => ({ id, x: rect.x + rect.width / 2 + sign * span, y: rect.y + 35 }))
        : [],
    })
  }
  await touch.detach()
  await p.waitForTimeout(80)
  assert.notEqual(await p.locator('.world').evaluate((e) => e.style.transform), scaleBefore)
  await click('返回 / 暂停')
  const time = await p.locator('time').innerText()
  await step(20000)
  assert.equal(await p.locator('time').innerText(), time)
  await click('继续游戏')
  await step(0)
  await p.locator('.team button').nth(1).click()
  await click('回到我的房间')
  await step(0)
  await click('炮台 笤帚炮台 1级')
  await click('拆除')
  await txt('按当前等级价格折半返还')
  await click('确认拆除')
  await emptyTile().waitFor()
  await emptyTile().click()
  await click('修勾魔盒')
  await snap('box')
  await click('开盒')
  await synced()
  assert.equal((await saved()).profile.inventory.dice, 2)
  await click('返回 / 暂停')
  await click('返回主界面')
  assert.equal((await saved()).profile.stats.games, 0)
  console.log('PASS 360x640 摇杆进房→锁门→升床/门→建炮→暂停冻结→看队友→拆除→开盒→退出，双指缩放')
  await p.setViewportSize({ width: 1280, height: 800 })
  await snap('desktop')
  await start()
  const transform = () => p.locator('.world').evaluate((e) => e.style.transform)
  const initialView = await transform()
  await click('查看冰门房间')
  assert.notEqual(await transform(), initialView)
  await click('下一间空房')
  await click('回到角色')
  await step(0)
  assert.equal(await transform(), initialView)
  await step(29000)
  assert.equal(await p.locator('.countdown').innerText(), '1')
  await step(1000)
  await loss()
  assert.equal((await saved()).profile.ghostCoin, 70)
  assert.equal((await saved()).profile.stats.games, 1)
  console.log('PASS 1280x800 超时失败，安慰奖 +10')
  await context.setOffline(true)
  await p.reload()
  await p.setViewportSize({ width: 390, height: 844 })
  await txt('第2局解锁')
  await snap('claim')
  await p.locator('.skinLinks button').nth(1).click()
  assert.equal((await saved()).profile.selectedCharacter, 1)
  await start(4952)
  await lockIn()
  await step(1000)
  await click('床')
  assert.ok(await btn('升级').isDisabled())
  await step(25000)
  await click('升级')
  await step(104000)
  await emptyTile().click()
  await click('黑科技')
  await click('倒刺')
  await snap('insufficient')
  assert.ok(await btn('建造').isDisabled())
  await click('基础')
  await click('维修台')
  await snap('blueprint')
  await click('建造')
  await txt('建造成功 · 维修台')
  assert.equal(await p.locator('[data-value=power]').innerText(), '0')
  console.log('PASS 离线读取库存、不足拦截、随机游戏机产电、消耗 65 电建造维修台')
  await step(110000)
  await txt('赢得')
  await txt('+16')
  await snap('win')
  await click('返回主页')
  const offline = await saved()
  assert.equal(offline.pending.length, 3)
  assert.equal(offline.profile.ghostCoin, 86)
  await context.setOffline(false)
  await synced()
  await p.reload()
  await click('进入大楼')
  await click('排行榜')
  await p.locator('.ranking .good').waitFor()
  assert.deepEqual((await saved()).profile.stats, { games: 2, wins: 1 })
  const after = (await saved()).profile
  assert.equal(after.inventory.repair, 10)
  assert.equal(after.inventory.dice, offline.profile.inventory.dice)
  assert.equal(after.selectedCharacter, 1)
  const request = await fetch(url + '/api/v1/matches', { headers: { 'X-Device-Id': offline.device } })
  assert.deepEqual(
    (await request.json()).matches.map((m) => m.reward),
    [16, 10],
  )
  await click('返回')
  await p.setViewportSize({ width: 1080, height: 1920 })
  await p.reload()
  await snap('large')
  await btn('开始游戏').focus()
  await p.keyboard.press('Enter')
  await match()
  await enterRoom(true)
  await btn('上床').focus()
  await p.keyboard.press('Enter')
  await step(0)
  await emptyTile().waitFor()
  await p.keyboard.press('Escape')
  await btn('继续游戏').waitFor()
  await click('返回主界面')
  console.log('PASS 1080x1920 键盘开局、准备、走廊进房锁门、暂停和退出')
  await p.setViewportSize({ width: 390, height: 844 })
  await snap('returning')
  await start(12)
  await snap('map2')
  await lockIn()
  await step(38000)
  await click('快速修复')
  await step(1000)
  // 修复倒计时按剩余秒向上取整：首帧可能只校准时钟，允许 19/20 秒的边界差。
  assert.match(await btn('快速修复').innerText(), /^(19|20)秒$/)
  assert.ok(await btn('快速修复').isDisabled())
  await snap('repair')
  await step(21000)
  await loss()
  assert.equal((await saved()).profile.ghostCoin, 96)
  await start()
  await step(30000)
  await loss()
  assert.equal((await saved()).profile.stats.games, 4)
  await click('开始游戏')
  await txt('普通地图选择')
  await snap('maps')
  assert.doesNotMatch(await p.locator('body').innerText(), /Buff/)
  await click('经典地图 开始')
  await txt('普通模式')
  console.log('PASS 快速修复、冷却、破门失败安慰奖 +10、3 盘直达匹配、4 盘地图选择')
  assert.deepEqual(errors, [])
  console.log('PASS 390x844 断网重载→击杀胜利→本地结算+16→恢复自动补传→榜单，无页面异常')
} finally {
  if (browser) await browser.close()
  if (proc.exitCode === null) {
    proc.kill()
    await once(proc, 'exit')
  }
  await rm(db, { recursive: true, force: true })
}
