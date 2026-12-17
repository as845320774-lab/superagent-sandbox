import assert from 'node:assert/strict'
import type { Session } from '../web/session'
import { SPEED } from '../web/world'

// 按 qfx[26] 经过 (15,24) 门洞，抵达 (17,27) 床边。
export function walk(s: Session) {
  for (const [dx, dy, n] of [
    [0, -1, 6],
    [1, 0, 3],
    [0, 1, 2],
    [1, 0, 2],
  ])
    s.move(dx, dy, (n * 1000) / SPEED)
  assert.equal(s.insideRoom, '17_27')
}

export function started(s: Session) {
  s.readyUp()
  let now = 0
  while (s.stage === 'prepare' && now < 60000) s.advance((now += 1000))
  assert.equal(s.stage, 'select')
  s.advance(now)
  return now
}
