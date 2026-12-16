// 纯渲染效果：输入经过的逻辑帧（含插值小数），不消耗游戏随机数。
class ScreenShake {
  constructor(duration = 5, amplitude = 2.4) {
    this.duration = duration
    this.amplitude = amplitude
  }

  apply(c, elapsed, pixelScale) {
    if (elapsed < 0 || elapsed >= this.duration) return
    const t = elapsed / this.duration
    const strength = this.amplitude * (1 - t) ** 2 * pixelScale
    const x = Math.round(Math.cos(t * Math.PI * 5) * strength)
    const y = Math.round(Math.sin(t * Math.PI * 7 - 0.8) * strength * 0.7)
    c.translate(x / pixelScale, y / pixelScale)
  }
}

module.exports = ScreenShake
