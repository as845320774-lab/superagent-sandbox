// 只在用户操作后创建音频上下文。两条独立总线分别控制原创八音盒短句和操作反馈。
type Settings = { music: boolean; sound: boolean }
class Sound {
  private audio?: AudioContext
  private music?: GainNode
  private effects?: GainNode
  private loop?: number
  private beat = 0
  private preferences: Settings = { music: false, sound: false }
  private readonly melody = [
    69, 76, 72, 0, 71, 0, 67, 0, 65, 69, 72, 76, 74, 0, 71, 0, 64, 69, 72, 0, 76, 0, 79, 0, 74, 72, 71, 0, 68, 0,
    0, 0,
  ]

  set(p: Settings) {
    this.preferences = p
    if (!this.audio) return
    this.music!.gain.setTargetAtTime(p.music ? 0.025 : 0, this.audio.currentTime, 0.018)
    this.effects!.gain.setTargetAtTime(p.sound ? 0.054 : 0, this.audio.currentTime, 0.008)
  }

  press() {
    if (!this.audio) {
      if (!window.AudioContext) return
      try {
        const a = (this.audio = new AudioContext())
        this.music = a.createGain()
        this.effects = a.createGain()
        this.music.gain.value = this.effects.gain.value = 0
        this.music.connect(a.destination)
        this.effects.connect(a.destination)
        this.set(this.preferences)
        this.loop = window.setInterval(() => {
          if (!this.preferences.music || document.hidden) return
          const key = this.melody[this.beat++ % this.melody.length]
          if (key) this.tone(this.music, 440 * 2 ** ((key - 69) / 12), 1.6)
        }, 650)
      } catch {
        return
      }
    }
    if (this.audio.state === 'suspended') void this.audio.resume().catch(() => {})
    if (this.preferences.sound) this.tone(this.effects, 630, 0.084)
  }

  knock() {
    if (this.preferences.sound) this.tone(this.effects, 104, 0.19, 'triangle')
  }

  private tone(bus: GainNode | undefined, hz: number, seconds: number, type: OscillatorType = 'sine') {
    const a = this.audio
    if (!a || !bus || a.state !== 'running' || document.hidden) return
    const node = a.createOscillator(),
      volume = a.createGain(),
      now = a.currentTime
    node.frequency.value = hz
    node.type = type
    volume.gain.setValueAtTime(0, now)
    volume.gain.linearRampToValueAtTime(1, now + 0.012)
    volume.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    node.connect(volume).connect(bus)
    node.start()
    node.stop(now + seconds)
    node.onended = () => {
      node.disconnect()
      volume.disconnect()
    }
  }

  stop() {
    clearInterval(this.loop)
    void this.audio?.close()
    this.audio = undefined
  }
}
export const sound = new Sound()
