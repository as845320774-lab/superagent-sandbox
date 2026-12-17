// 单调时钟只负责驱动，数值逻辑完全由离散 tick 决定。暂停时丢弃墙上时间，保留不足一拍的余量。
export class BattleClock {
  private previous?: number
  private remainder = 0
  constructor(private readonly interval: number) {}
  freeze() {
    this.previous = undefined
  }
  advance(now: number, tick: () => boolean) {
    const elapsed = this.previous === undefined ? 0 : now - this.previous
    this.previous = now
    this.remainder += Math.max(0, Math.min(1000, elapsed))
    let steps = 0
    while (this.remainder >= this.interval) {
      this.remainder -= this.interval
      steps++
      if (!tick()) break
    }
    return steps
  }
}
