const { UNIT } = require('./core/fixed')
const { GOLD, PAPER, box } = require('./art')

// 粒子从已有命中记录和帧龄计算。重绘不重复生成，暂停时停在同一位置。
const rays = Array.from({ length: 32 }, (_, i) => {
  const angle = i * Math.PI / 16
  return { x: Math.cos(angle), y: Math.sin(angle) }
})

function burst(c, x, y, age, seed, crit, lethal) {
  const life = lethal ? 16 : crit ? 10 : 7
  if (age < 0 || age >= life) return
  const t = age / life
  const color = lethal ? '#ff7354' : crit ? GOLD : '#89faff'
  const count = lethal ? 14 : crit ? 9 : 5
  const reach = lethal ? 27 : crit ? 19 : 12
  if (t < 0.45) {
    c.globalAlpha = 1 - t / 0.45
    c.strokeStyle = color
    c.lineWidth = lethal ? 2 : 1
    c.beginPath()
    c.arc(x, y, 3 + reach * t, 0, Math.PI * 2)
    c.stroke()
  }
  c.globalAlpha = 1 - t * t
  for (let i = 0; i < count; i++) {
    const dir = rays[(seed + Math.floor(i * 32 / count)) & 31]
    const dist = 3 + reach * t * (2 - t) * (0.55 + ((seed + i * 7) & 7) / 16)
    const size = lethal && i % 3 === 0 && t < 0.6 ? 3 : t < 0.7 ? 2 : 1
    box(c, x + dir.x * dist, y + dir.y * dist + (lethal ? 12 * t * t : 0),
      size, size, i % 3 ? color : lethal ? GOLD : PAPER)
  }
}

function impacts(c, s, alpha) {
  c.save()
  // 爆虫主动自爆不经过命中结算，沿用其爆炸轨迹。
  for (const fx of s.traces) {
    if (fx.kind === 'boom') burst(c, fx.x / UNIT, fx.y / UNIT, (s.frame + alpha - fx.until + 4) * 4, fx.until, false, true)
  }
  for (const f of s.floats) {
    burst(c, f.x / UNIT, f.y / UNIT, s.frame + alpha - f.frame, f.id * 7 + f.frame, f.crit, f.lethal)
  }
  c.restore()
}

// 按逻辑帧记录真实轨迹，转向和反弹后拖尾仍沿来路，弹丸销毁后可自动回收。
class Trails {
  constructor() { this.paths = new WeakMap() }

  capture(shots) {
    for (const b of shots) {
      if (b.ray) continue
      let path = this.paths.get(b)
      if (!path) {
        path = []
        this.paths.set(b, path)
      }
      path.unshift(b.x / UNIT, b.y / UNIT)
      if (path.length > 6) path.length = 6
    }
  }

  draw(c, b, x, y, color) {
    const path = this.paths.get(b)
    if (!path) return
    c.save()
    c.strokeStyle = color
    for (let i = 0; i < path.length; i += 2) {
      c.globalAlpha = (b.hostile ? 0.45 : 0.65) * (1 - i / 6)
      c.lineWidth = (b.child ? 2 : 3) - i * 0.35
      c.beginPath()
      c.moveTo(x, y)
      x = path[i]
      y = path[i + 1]
      c.lineTo(x, y)
      c.stroke()
    }
    c.restore()
  }
}

module.exports = { impacts, Trails }
