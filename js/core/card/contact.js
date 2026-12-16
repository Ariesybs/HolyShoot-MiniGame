const { px, distance2 } = require('../fixed')

function applyDot(s, e, b, effect, secondary = false) {
  const key = effect.id
  const current = e[key]
  if (current && current.until >= s.frame) {
    // 刷新结束时间而不推迟下一跳，高射速时持续伤害也会正常结算。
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
  let target
  let range = px(dot.effect.radius) ** 2
  for (const other of ctx.room.enemies) {
    if (other === e || other.hp <= 0 || other.infect) continue
    const d = distance2(e, other)
    if (d <= range && (!target || d < range)) {
      target = other
      range = d
    }
  }
  if (!target) return
  applyDot(ctx.s, target, dot.source, dot.effect, true)
  ctx.trace(ctx.s, 'infect', e, target)
}

function tickStatuses(ctx) {
  const { s, room } = ctx
  for (const e of room.enemies) {
    for (const key of ['burn', 'infect']) {
      const dot = e[key]
      if (!dot || e.hp <= 0) continue
      if (s.frame >= dot.next) {
        if (dot.spread) spread(ctx, e, dot)
        ctx.strike(ctx, dot.source, e, dot.effect.damage)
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
    target.stunUntil = s.frame + (target.type === 'warden' ? Math.ceil(effect.stun / 3) : effect.stun)
    target.shockReady = s.frame + effect.cooldown
  }
  ctx.trace(s, 'shock', origin === target ? { x: target.x, y: target.y - px(17) } : origin, target)
  ctx.strike(ctx, b, target, effect.damage)
}

// 只在弹丸直接命中时执行。范围、持续和传导伤害复用击杀结算，不再触发本列表。
function applyContacts(ctx, b, e, contacts) {
  const { s, room } = ctx
  for (const effect of contacts) {
    if (effect.id === 'burn' || effect.id === 'infect') {
      applyDot(s, e, b, effect)
    } else if (effect.id === 'blast') {
      const damage = effect.damage + (e.burn ? effect.burningBonus : 0)
      ctx.trace(s, 'blast', e, e, effect.radius)
      for (const other of room.enemies) {
        if (other.hp > 0 && distance2(e, other) <= px(effect.radius) ** 2) ctx.strike(ctx, b, other, damage)
      }
    } else if (effect.id === 'shock') {
      shock(ctx, b, e, e, effect)
      if (!e.infect) continue
      for (const other of room.enemies) {
        if (other !== e && distance2(e, other) <= px(effect.radius) ** 2) shock(ctx, b, e, other, effect)
      }
    }
  }
}

module.exports = { applyContacts, tickStatuses }
