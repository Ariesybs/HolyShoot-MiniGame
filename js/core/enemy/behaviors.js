const { px, vector, isqrt, distance2 } = require('../fixed')

// 32 方向单位向量（×1024）。写死常量而不调用 Math.cos，保证各平台联机逐帧一致。
const RING = [
  [1024, 0], [1004, 200], [946, 392], [851, 569], [724, 724], [569, 851], [392, 946], [200, 1004],
  [0, 1024], [-200, 1004], [-392, 946], [-569, 851], [-724, 724], [-851, 569], [-946, 392], [-1004, 200],
  [-1024, 0], [-1004, -200], [-946, -392], [-851, -569], [-724, -724], [-569, -851], [-392, -946], [-200, -1004],
  [0, -1024], [200, -1004], [392, -946], [569, -851], [724, -724], [851, -569], [946, -392], [1004, -200]
]

const behaviors = {}

/**
 * 注册敌人行为。怪物配置（js/config/enemies.js）只引用行为名与整数参数，状态里不保存函数。
 *
 * - params  必填，参数名 → 上限整数（下限为 0），或字符串 'enemy' 表示引用怪物类型
 * - tick(ctx, e, params, slot)  每帧执行；slot 为该行为在怪物行为列表中的序号，可用于独立冷却
 * - death(ctx, e, params)       敌人死亡时执行一次
 * - always  为 true 时，敌人被其他行为占用（冲锋、引信）期间仍然执行，例如接触伤害
 *
 * 约定：参数 every 为 0 表示该层禁用此行为；所有计算只用整数与 fixed.js 的定点运算。
 */
function define(id, def) {
  if (typeof id !== 'string' || !id || Object.prototype.hasOwnProperty.call(behaviors, id)) {
    throw new Error(`敌人行为 ${id} 名称无效或重复注册`)
  }
  if (!def || !def.params || (!def.tick && !def.death)) throw new Error(`敌人行为 ${id} 缺少参数或执行函数`)
  for (const [name, max] of Object.entries(def.params)) {
    if (max !== 'enemy' && (!Number.isSafeInteger(max) || max < 1)) throw new Error(`敌人行为 ${id}.${name} 上限无效`)
  }
  behaviors[id] = def
  return def
}

// 冷却到 0 时返回 true 并重置；every 为 0 时永不就绪。
function ready(e, slot, every) {
  if (!every) return false
  if (e.cd[slot] > 0) {
    e.cd[slot]--
    return false
  }
  e.cd[slot] = every
  return true
}

// 按玩家上一帧位移预判落点，lead 为百分比。
function predict(e, target, speed, lead) {
  if (!lead || !speed) return { x: target.x - e.x, y: target.y - e.y }
  const frames = Math.trunc(isqrt(distance2(e, target)) / speed)
  const k = frames * lead
  return {
    x: target.x + Math.trunc((target.mx || 0) * k / 100) - e.x,
    y: target.y + Math.trunc((target.my || 0) * k / 100) - e.y
  }
}

// —— 移动 ——
define('chase', {
  params: { speed: 1024 },
  tick(ctx, e, p) { ctx.toward(e, ctx.target, p.speed) }
})

// 保持距离，周期性逼近，避免隔墙僵持；不会停在石柱里（否则玩家子弹全被石柱挡住）。
define('kite', {
  params: { speed: 1024, range: 200, approach: 600, period: 600 },
  tick(ctx, e, p) {
    if (!ctx.near(e, ctx.target, p.range) || ctx.s.frame % p.period < p.approach || ctx.inside(e)) {
      ctx.toward(e, ctx.target, p.speed)
    }
  }
})

// 接触伤害：对范围内所有存活玩家生效。
define('contact', {
  params: { radius: 40, damage: 5 },
  always: true,
  tick(ctx, e, p) {
    for (const player of ctx.s.players) {
      if (player.hp && ctx.near(e, player, p.radius)) ctx.hurt(player, p.damage)
    }
  }
})

// —— 射击 ——
// 扇形瞄准弹：count 颗，相邻夹角约 atan(spread / 16)。
define('aimed', {
  params: { every: 600, speed: 2048, count: 9, spread: 16, lead: 100, damage: 5 },
  tick(ctx, e, p, slot) {
    if (!ready(e, slot, p.every)) return
    const aim = predict(e, ctx.target, p.speed, p.lead)
    const u = vector(aim.x, aim.y, 256)
    if (!u.x && !u.y) return
    for (let i = 0; i < p.count; i++) {
      const k = 2 * i - (p.count - 1)
      ctx.shoot(e, { x: u.x * 32 - u.y * k * p.spread, y: u.y * 32 + u.x * k * p.spread }, p.speed, p.damage)
    }
  }
})

// 环形弹：count 个方向均匀分布，spin 让每轮整体旋转，形成螺旋。
define('ring', {
  params: { every: 600, count: 32, speed: 2048, spin: 16, damage: 5 },
  tick(ctx, e, p, slot) {
    if (!ready(e, slot, p.every)) return
    const offset = e.turn = ((e.turn || 0) + p.spin) % 32
    for (let i = 0; i < p.count; i++) {
      const [x, y] = RING[(Math.floor(i * 32 / p.count) + offset) % 32]
      ctx.shoot(e, { x, y }, p.speed, p.damage)
    }
  }
})

// 迫击：在玩家脚下标记危险区，延迟后爆炸。
define('mortar', {
  params: { every: 600, count: 4, radius: 80, delay: 120, damage: 5 },
  tick(ctx, e, p, slot) {
    if (!ready(e, slot, p.every)) return
    let left = p.count
    for (const player of ctx.s.players) {
      if (!player.hp || !left--) continue
      ctx.hazard(player, p.radius, p.delay, p.damage)
    }
  }
})

// —— 特殊动作 ——
// 冲锋：锁定方向蓄力（显示预警线）后高速直冲，撞墙或石柱会眩晕。
define('charge', {
  params: { every: 600, range: 300, windup: 90, frames: 60, speed: 4096, daze: 90 },
  tick(ctx, e, p, slot) {
    const c = e.charge
    if (c) {
      if (c.wind > 0) {
        c.wind--
        return
      }
      if (c.left-- > 0 && ctx.move(e, c.x, c.y)) return
      if (c.left >= 0) e.stunUntil = ctx.s.frame + p.daze
      e.charge = null
      e.busy = 0
      return
    }
    if (!p.every) return
    if (e.cd[slot] > 0) {
      e.cd[slot]--
      return
    }
    if (!ctx.near(e, ctx.target, p.range)) return
    const v = vector(ctx.target.x - e.x, ctx.target.y - e.y, ctx.slowed ? p.speed >> 1 : p.speed)
    if (!v.x && !v.y) return
    e.cd[slot] = p.every
    e.charge = { wind: p.windup, left: p.frames, x: v.x, y: v.y }
    e.busy = slot + 1
  }
})

// 自爆：接近玩家后点燃引信，原地闪烁后爆炸；被提前击杀时留下延迟爆炸的残骸。
define('fuse', {
  params: { trigger: 100, frames: 90, radius: 80, damage: 5, delay: 90 },
  tick(ctx, e, p, slot) {
    if (e.fuse) {
      if (--e.fuse.left > 0) return
      ctx.explode(e, p.radius, p.damage)
      e.spent = true
      e.hp = 0
      return
    }
    if (!ctx.near(e, ctx.target, p.trigger)) return
    e.fuse = { left: p.frames, radius: p.radius }
    e.busy = slot + 1
  },
  death(ctx, e, p) {
    if (!e.spent) ctx.hazard(e, p.radius, p.delay, p.damage)
  }
})

// 召唤：在身边召唤同伴，场上同类达到上限时不再召唤。
define('summon', {
  params: { every: 600, type: 'enemy', count: 4, max: 12 },
  tick(ctx, e, p, slot) {
    if (!ready(e, slot, p.every)) return
    let alive = ctx.room.enemies.filter(other => other.type === p.type && other.hp > 0).length
    for (let i = 0; i < p.count && alive < p.max; i++, alive++) {
      const side = i % 2 ? -1 : 1
      ctx.summon(p.type, { x: e.x + side * px(14), y: e.y + px(10) * (i >> 1) - px(5) })
    }
  }
})

module.exports = { behaviors, define, ready, RING }
