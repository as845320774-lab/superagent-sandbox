import test from 'node:test'
import assert from 'node:assert/strict'
import { BattleClock } from '../web/clock'

test('不规则帧按整拍结算，暂停不补发，卡顿最多补一秒，结算立即停止', () => {
  const c = new BattleClock(100)
  const count = (ms: number) => c.advance(ms, () => true)
  assert.deepEqual([count(23), count(122), count(124), count(379)], [0, 0, 1, 2])
  c.freeze()
  assert.deepEqual([count(60000), count(60044), count(72000)], [0, 1, 10])
  assert.equal(
    c.advance(72800, () => false),
    1,
  )
})
