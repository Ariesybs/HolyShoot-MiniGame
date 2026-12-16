const { px, distance2 } = require('../fixed')
const { isBoss } = require('../enemy/kinds')

// 命中状态的公共实现，供 effects.js 中的灼烧、感染、电击等钩子复用。
// ctx 由弹丸运行时提供：strike(b, e, damage)、trace(kind, from, to, radius) 等。
function applyDot(s, e, b, effect, secondary = false) {
  const key = effect.id
  const current = e[key]
  if (current && current.until >= s.frame) {
    // 刷新结束时间而不推迟下一跳，高射速时持续伤害也会正常结算。
    current.effect = effect
    current.source = b
    current.until = s.frame + effect.interval * effect.ticks
    return
  }
  e[key] = {
    effect, source: b, next: s.frame + effect.interval,
    until: s.frame + effect.interval * effect.ticks,
    spread: key === 'infect' && !secondary
  }
}

function spread(ctx, e, dot) {
  dot.spread = false
  const range = px(dot.effect.radius) ** 2
  const targets = ctx.room.enemies.filter(other => other !== e && other.hp > 0 &&
    !other.infect && distance2(e, other) <= range)
  targets.sort((a, b) => distance2(e, a) - distance2(e, b) || a.id - b.id)
  for (const target of targets.slice(0, dot.effect.count)) {
    applyDot(ctx.s, target, dot.source, dot.effect, true)
    ctx.trace('infect', e, target)
  }
}

function tickStatuses(ctx) {
  const { s, room } = ctx
  for (const e of room.enemies) {
    for (const key of ['burn', 'infect']) {
      const dot = e[key]
      if (!dot || e.hp <= 0) continue
      if (s.frame >= dot.next) {
        if (dot.spread) spread(ctx, e, dot)
        ctx.strike(dot.source, e, dot.effect.damage)
        dot.next += dot.effect.interval
      }
      if (s.frame >= dot.until) delete e[key]
    }
  }
}

function shock(ctx, b, origin, target, effect) {
  const { s } = ctx
  if (target.hp <= 0) return
  if (!target.shockReady || s.frame >= target.shockReady) {
    target.stunUntil = s.frame + (isBoss(target) ? Math.ceil(effect.stun / 3) : effect.stun)
    target.shockReady = s.frame + effect.cooldown
  }
  ctx.trace('shock', origin === target ? { x: target.x, y: target.y - px(17) } : origin, target)
  ctx.strike(b, target, effect.damage)
}

module.exports = { applyDot, shock, tickStatuses }
