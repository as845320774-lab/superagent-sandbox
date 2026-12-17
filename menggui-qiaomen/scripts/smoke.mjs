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
    await click('开始游戏')
    await click('经典地图 开始')
    await real.getByText('准备阶段', { exact: true }).waitFor()
    const before = Date.now()
    await click('准备')
    await real.getByText('点空房自动前往，或用左下摇杆移动；进房后点「上床并锁门」', { exact: true }).waitFor({ timeout: 10000 })
    await real.getByText('被猎梦者袭击', { exact: true }).waitFor({ timeout: 45000 })
    const elapsed = (Date.now() - before) / 1000
    assert.ok(elapsed >= 33.5 && elapsed < 45)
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
  const synced = () => p.waitForFunction(() => window.saved()?.pending.length === 0, undefined, { polling: 50 })
  const snap = async (name) => {
    if (!process.env.SCREENSHOTS) return
    await p.locator('.toast').waitFor({ state: 'hidden' })
    await p.waitForTimeout(300)
    await p.screenshot({ path: '.qa/' + name + '.png' })
  }
  const MAP = '点空房自动前往，或用左下摇杆移动；进房后点「上床并锁门」'
  // 点空房自动沿走廊走进房间；若半路被 AI 抢先入住，就换一间空房再点。
  const enterRoom = async () => {
    await step(0) // 让选房总览按当前视口完成一次布局
    for (let round = 0; round < 5; round++) {
      const pick = p.locator('.mapPick').first()
      await pick.waitFor()
      await pick.click()
      for (let i = 0; i < 40; i++) {
        await step(100)
        if (await btn('上床并锁门').count()) return
      }
    }
    throw new Error('未能进入空房')
  }
  const lockIn = async () => {
    await enterRoom()
    await click('上床并锁门')
    await step(0)
  }
  const emptyTile = () => p.locator('.mapRoom.mine .mapTile').filter({ has: p.locator('.plus') }).first()
  const start = async (seed = 6) => {
    await p.evaluate((v) => {
      window.seed = v
    }, seed)
    await click('开始游戏')
    await click('经典地图 开始')
    await txt('准备阶段')
    await click('准备')
    await step(5000)
    await txt(MAP)
    await p.waitForTimeout(50)
    await step(0)
  }
  await p.goto(url)
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await btn('同意').click() // P-02 首次启动的隐私政策与服务协议
  await btn('开始游戏').waitFor()
  await snap('home390')
  await click('双人 开发中')
  await txt('双人开发中，敬请期待')
  await click('公告')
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
  await click('获取')
  await synced()
  assert.equal((await saved()).profile.skinFragments, 69)
  await click('返回')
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
  await btn('维修台 已拥有').waitFor()
  const heights=await p.locator('.shelf small').evaluateAll(lines=>lines.map(e=>e.clientHeight))
  assert.equal(new Set(heights).size,1)
  await snap('shop')
  await click('购买记录')
  await p.locator('.entry').nth(1).waitFor()
  await p.reload()
  await click('商店')
  await btn('维修台 已拥有').waitFor()
  const profile = (await saved()).profile
  assert.deepEqual([profile.ghostCoin, profile.selectedSkins[0], profile.settings.music], [50, 1, false])
  await click('返回')
  console.log('PASS 商店扣款/不足、模拟支付确认/取消、流水、皮肤与设置跨刷新')
  await p.setViewportSize({ width: 360, height: 640 })
  await start()
  await lockIn()
  await step(1000)
  await click('床')
  assert.ok(await btn('升级').isDisabled())
  await step(25000)
  await click('升级')
  await txt('升级成功 · 湿冷小床')
  await step(8000)
  await click('门')
  await click('升级')
  await step(8000)
  await emptyTile().click()
  await click('建造')
  await btn('炮台 笤帚炮台 1级').waitFor()
  await step(5000)
  await snap('night')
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
  await click('返回 / 暂停')
  await click('返回主界面')
  assert.equal((await saved()).profile.stats.games, 0)
  console.log('PASS 360x640 点空房自动进房→锁门→升床/门→建炮→暂停冻结→看队友→拆除→退出')
  await p.setViewportSize({ width: 1280, height: 800 })
  await snap('desktop')
  await start()
  await step(30000)
  await txt('被猎梦者袭击')
  await snap('loss')
  await click('返回主页')
  await synced()
  assert.equal((await saved()).profile.stats.games, 1)
  console.log('PASS 1280x800 超时失败，未发币')
  await context.setOffline(true)
  await p.reload()
  await p.setViewportSize({ width: 390, height: 844 })
  await start(4)
  await lockIn()
  await step(1000)
  await click('床')
  assert.ok(await btn('升级').isDisabled())
  await step(25000)
  await click('升级')
  await step(100000)
  await click('游戏机')
  await click('建造')
  await step(130000)
  await emptyTile().click()
  await click('倒刺')
  await txt('需在主界面商店购买倒刺蓝图')
  await click('维修台')
  await snap('blueprint')
  await click('建造')
  await txt('建造成功 · 维修台')
  assert.equal(await p.locator('[data-value=power]').innerText(), '0')
  console.log('PASS 离线读取已购买蓝图、未购买拦截、游戏机产电、消耗 65 电建造维修台')
  await step(44000)
  await txt('赢得')
  await txt('+19')
  await snap('win')
  await click('返回主页')
  const offline = await saved()
  assert.equal(offline.pending.length, 1)
  assert.equal(offline.profile.ghostCoin, 69)
  await context.setOffline(false)
  await synced()
  await p.reload()
  await click('排行榜')
  await p.locator('.ranking .good').waitFor()
  assert.deepEqual((await saved()).profile.stats, { games: 2, wins: 1 })
  const request = await fetch(url + '/api/v1/matches', { headers: { 'X-Device-Id': offline.device } })
  assert.deepEqual(
    (await request.json()).matches.map((m) => m.reward),
    [19, 0],
  )
  await click('返回')
  await p.setViewportSize({ width: 1080, height: 1920 })
  await p.reload()
  await snap('large')
  await btn('开始游戏').focus()
  await p.keyboard.press('Enter')
  await btn('经典地图 开始').focus()
  await p.keyboard.press('Space')
  await txt('准备阶段')
  await btn('准备').focus()
  await p.keyboard.press('Enter')
  await step(5000)
  await txt(MAP)
  await enterRoom()
  await btn('上床并锁门').focus()
  await p.keyboard.press('Enter')
  await emptyTile().waitFor()
  await p.keyboard.press('Escape')
  await btn('继续游戏').waitFor()
  await click('返回主界面')
  console.log('PASS 1080x1920 键盘开局、准备、点空房进房锁门、暂停和退出')
  assert.deepEqual(errors, [])
  console.log('PASS 390x844 断网重载→300秒天亮胜利→本地结算+19→恢复自动补传→榜单，无页面异常')
} finally {
  if (browser) await browser.close()
  if (proc.exitCode === null) {
    proc.kill()
    await once(proc, 'exit')
  }
  await rm(db, { recursive: true, force: true })
}
