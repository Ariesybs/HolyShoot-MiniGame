const rules = require('../../config/cardRules')
const { vector } = require('../fixed')
const { applyDot, shock } = require('./contact')
const { isBoss, isHeavy } = require('../enemy/kinds')

const scale = (value, rate) => Math.max(1, Math.floor(value * rate / 10000))
const aimAt = (a, b) => ({ x: b.x - a.x, y: b.y - a.y })
const directions = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }
]

// 弹丸生命周期事件。钩子签名统一为 (ctx, b, params, stats, target)：
// tick 每帧移动前；hit 直接命中（target 为敌人）；kill 由本弹造成击杀（含溅射、持续伤害）；
// bounce 撞墙反弹后；expire 弹丸消失时。
const EVENTS = ['tick', 'hit', 'kill', 'bounce', 'expire']
const effects = {}

/**
 * 注册法术效果。卡牌配置只引用效果名与整数参数，状态里不保存函数，联机可逐帧校验。
 *
 * - params   必填，各整数参数的上限（下限为 1）
 * - valid    可选，(params) => boolean，校验参数组合
 * - acquire  (players, params)，获得或升级卡牌时执行一次，重编译不会重复
 * - build    (stats, params, spell)，编译期修改武器属性；被动卡作用于玩家属性，spell 为空
 * - fire     (ctx, params)，每次施法时追加发射，ctx.emit(dir, damage)
 * - on       { tick, hit, kill, bounce, expire } 弹丸事件钩子，按技能槽顺序执行
 * - stack    为 true 时同名钩子各自执行；默认合并，后者覆盖
 * - multicast  数字或 (params) => 数字：每次施法并排发射的弹丸数（数量槽）
 *
 * 触发卡在触发槽中以 on 钩子响应弹丸事件（如命中时追击、击杀时爆发）。
 */
function define(id, def) {
  if (typeof id !== 'string' || !id || Object.prototype.hasOwnProperty.call(effects, id)) {
    throw new Error(`效果 ${id} 名称无效或重复注册`)
  }
  if (!def || !def.params || typeof def.params !== 'object') throw new Error(`效果 ${id} 缺少参数上限`)
  for (const [name, max] of Object.entries(def.params)) {
    if (!Number.isSafeInteger(max) || max < 1) throw new Error(`效果 ${id}.${name} 上限无效`)
  }
  const on = def.on || {}
  for (const key of Object.keys(on)) {
    if (!EVENTS.includes(key) || typeof on[key] !== 'function') throw new Error(`效果 ${id} 监听了未知事件 ${key}`)
  }
  if (def.acquire && (def.build || def.fire || def.multicast || Object.keys(on).length)) {
    throw new Error(`效果 ${id}：获得类效果不能同时作用于弹丸`)
  }
  effects[id] = { ...def, on, listens: Object.keys(on).length > 0 }
  return effects[id]
}

function multicastOf(cmd) {
  const m = effects[cmd.id].multicast
  return typeof m === 'function' ? m(cmd.params) : m || 0
}

// 只作用于属性：被动卡写入玩家属性，武器卡写入所修饰弹。
function build(commands, stats, spell) {
  for (const { id, params } of commands) {
    const def = effects[id]
    if (def.build) def.build(stats, params, spell)
  }
}

function acquire(commands, players) {
  for (const { id, params } of commands) effects[id].acquire(players, params)
}

const add = (key, max, param = 'amount') => ({
  params: { [param]: max },
  build(stats, p) { stats[key] = (stats[key] || 0) + p[param] }
})
// 在属性上留下标记，供渲染与工坊按弹种着色；钩子本身读取自己的参数。
const mark = key => (stats, p) => { stats[key] = p }

// —— 数值 ——
define('damage', {
  params: { amount: 1000 },
  build(stats, p) { stats.damage += p.amount }
})
define('damageScale', {
  params: { rate: 100000 },
  build(stats, p) { stats.damage = Math.min(1000000, scale(stats.damage, p.rate)) }
})
define('fasterFire', {
  params: { frames: 60 },
  build(stats, p) { stats.interval = Math.max(rules.minInterval, stats.interval - p.frames) }
})
define('pierce', add('pierce', 10))
define('bounce', add('bounce', 10))
define('shotBoost', {
  params: { percent: 200 },
  build(stats, p) { stats.shotBoost = (stats.shotBoost || 0) + p.percent * 100 }
})
define('radius', add('radius', 6))

// —— 玩家被动 ——
define('moveSpeed', {
  params: { amount: 256 },
  build(stats, p) { stats.moveSpeed += p.amount }
})
define('clearHeal', add('clearHeal', 20))
define('fullSpeed', add('fullSpeed', 10000))
define('dashCut', add('dashCut', 30, 'frames'))
define('shield', add('shield', 10))
define('luck', add('luck', 10000))
define('alchemy', add('alchemy', 1000))
define('maxHealth', {
  params: { amount: 1000 },
  acquire(players, p) {
    for (const player of players) player.maxHp += p.amount
  }
})
define('heal', {
  params: { amount: 1000 },
  acquire(players, p) {
    for (const player of players) player.hp = Math.min(player.maxHp, player.hp + p.amount)
  }
})

// —— 弹形 ——
define('laser', {
  params: { width: 31 },
  build(stats, p, spell) {
    if (spell) spell.ray = true
    stats.radius = Math.floor(p.width / 2)
  }
})

// 用整数方向保证联机一致。扇形两翼固定，新增弹道均匀插在中间。
function fan(x, y, count, emit) {
  const forward = 2 * Math.max(1, count - 1)
  for (let i = 0; i < count; i++) {
    const side = 2 * i - count + 1
    emit({ x: forward * x - side * y, y: forward * y + side * x })
  }
}

// 沿菱形四条边等距取方向，消失爆发再旋转 45 度。
function radial(count, diagonal, emit) {
  const axes = [directions[0], directions[2], directions[1], directions[3]]
  for (let i = 0; i < count; i++) {
    const side = Math.floor(4 * i / count)
    const t = 4 * i % count
    const a = axes[side]
    const b = axes[(side + 1) % 4]
    const x = a.x * (count - t) + b.x * t
    const y = a.y * (count - t) + b.y * t
    emit(diagonal ? { x: x - y, y: y + x } : { x, y })
  }
}

// —— 发射样式 ——
define('extraRound', {
  params: { every: 30, count: 8 },
  fire(ctx, p) {
    if (ctx.cast % p.every) return
    for (let i = 0; i < p.count; i++) ctx.emit(ctx.aim, ctx.damage)
  }
})
define('sideShots', {
  params: { count: rules.maxSideShots, damageRate: 100000 },
  valid: p => p.count % 2 === 0,
  fire(ctx, p) {
    const { x, y } = ctx.aim
    const damage = scale(ctx.damage, p.damageRate)
    for (let n = 0; n < p.count && ctx.sideCount < rules.maxSideShots; n += 2) {
      ctx.sideCount += 2
      const offset = ctx.sideCount / 2
      for (const sign of [-1, 1]) {
        ctx.emit({ x: x * 6 - sign * y * offset, y: y * 6 + sign * x * offset }, damage)
      }
    }
  }
})
define('mirrorCast', {
  params: { count: 8, damageRate: 10000 },
  fire(ctx, p) {
    fan(-ctx.aim.x, -ctx.aim.y, p.count, dir => ctx.emit(dir, scale(ctx.damage, p.damageRate)))
  }
})
define('ringCast', {
  params: { every: 30, count: rules.maxSideShots, damageRate: 10000 },
  fire(ctx, p) {
    if (ctx.cast % p.every === 0) {
      radial(p.count, false, dir => ctx.emit(dir, scale(ctx.damage, p.damageRate)))
    }
  }
})

// —— 多重施法：每次施法并排发射多颗完整的弹丸 ——
define('doubleCast', {
  params: { damageRate: 10000 },
  multicast: 2
})
define('tripleCast', {
  params: { damageRate: 10000 },
  multicast: 3
})
define('multiCast', {
  params: { count: 8, damageRate: 10000 },
  valid: p => p.count >= 2,
  multicast: p => p.count
})

// —— 飞行 ——
define('homing', {
  ...add('homing', 128),
  on: {
    tick(ctx, b, p, stats) {
      const target = ctx.nearest(b, b.hitMask)
      if (!target) return
      const steer = vector(target.x - b.x, target.y - b.y, stats.homing * 6)
      const v = vector(b.vx + steer.x, b.vy + steer.y, b.speed)
      b.vx = v.x
      b.vy = v.y
    }
  }
})
define('gravity', {
  ...add('gravity', 256),
  on: {
    tick(ctx, b, p, stats) {
      for (const e of ctx.room.enemies) {
        if (e.hp <= 0 || isHeavy(e) || e.pulled === ctx.s.frame || !ctx.near(e, b, rules.gravityRadius)) continue
        const v = vector(b.x - e.x, b.y - e.y, stats.gravity)
        e.x += v.x
        e.y += v.y
        e.pulled = ctx.s.frame
      }
    }
  }
})

// —— 命中 ——
define('splash', {
  ...add('splash', 100),
  on: {
    hit(ctx, b, p, stats, e) {
      ctx.trace('splash', e, e)
      for (const other of ctx.room.enemies) {
        if (other !== e && ctx.near(e, other, rules.splashRadius)) ctx.strike(b, other, stats.splash)
      }
    }
  }
})
define('chain', {
  ...add('chain', 100),
  on: {
    hit(ctx, b, p, stats, e) {
      const other = ctx.nearest(e, b.hitMask)
      if (!other || !ctx.near(e, other, rules.chainRadius)) return
      ctx.trace('arc', e, other)
      ctx.strike(b, other, stats.chain)
    }
  }
})
define('slow', {
  ...add('slow', 300, 'frames'),
  on: { hit(ctx, b, p, stats, e) { e.slow = stats.slow } }
})
define('freeze', {
  params: { hits: 20, frames: 600 },
  build: mark('freeze'),
  on: {
    hit(ctx, b, p, stats, e) {
      e.chill = ((e.chill || 0) + 1) % p.hits
      if (!e.chill) e.frozen = isBoss(e) ? Math.ceil(p.frames / 3) : p.frames
    }
  }
})
define('drain', {
  params: { hits: 100 },
  build: mark('drain'),
  on: {
    hit(ctx, b, p, stats, e) {
      const player = ctx.s.players[b.owner]
      if (!player || !player.hp) return
      player.drainHits = (player.drainHits + 1) % p.hits
      if (!player.drainHits) player.hp = Math.min(player.maxHp, player.hp + 1)
    }
  }
})
// 触发载荷可能已排除父弹的目标，不能用空命中掩码判断自身是否分裂过。
define('fragment', {
  params: { count: 8, damageRate: 10000 },
  build: mark('fragment'),
  on: {
    hit(ctx, b, p, stats, e) {
      if (b.child || b.fragmented) return
      b.fragmented = true
      fan(b.vx, b.vy, p.count, dir => ctx.spawn(b, e, dir, p.damageRate, b.hitMask))
    }
  }
})

// —— 命中效果：按技能槽顺序依次读取目标当前状态；范围与持续伤害不再递归触发本列表 ——
const dot = id => ({
  params: id === 'burn' ? { damage: 100, interval: 300, ticks: 30 } : { damage: 100, interval: 300, ticks: 30, radius: 256, count: 16 },
  on: { hit(ctx, b, p, stats, e) { applyDot(ctx.s, e, b, { id, ...p }) } }
})
define('burn', {
  ...dot('burn'),
  // 火球与火系修饰共用一个计时器，延长燃烧并保留高伤害，不重复触发。
  merge(a, b) { return { ...b, damage: Math.max(a.damage, b.damage), ticks: a.ticks + b.ticks } }
})
define('infect', dot('infect'))
define('blast', {
  params: { damage: 100, burningBonus: 100, radius: 256 },
  stack: true,
  on: {
    hit(ctx, b, p, stats, e) {
      ctx.trace('blast', e, e, p.radius)
      for (const other of ctx.room.enemies) {
        if (other.hp > 0 && ctx.near(e, other, p.radius)) {
          ctx.strike(b, other, p.damage + (other.burn ? p.burningBonus : 0))
        }
      }
    }
  }
})
define('shock', {
  params: { damage: 100, stun: 90, cooldown: 300, radius: 256 },
  stack: true,
  on: {
    hit(ctx, b, p, stats, e) {
      shock(ctx, b, e, e, p)
      if (!e.infect) return
      for (const other of ctx.room.enemies) {
        if (other !== e && ctx.near(e, other, p.radius)) shock(ctx, b, e, other, p)
      }
    }
  }
})

// —— 触发：弹丸满足事件时射出衍生弹（衍生弹继承修饰效果，但不再触发） ——
define('onHit', {
  params: { count: 8, damageRate: 10000 },
  on: {
    hit(ctx, b, p, stats, e) {
      if (b.child) return
      let exclude = b.hitMask
      for (let i = 0; i < p.count; i++) {
        const other = ctx.nearest(e, exclude)
        if (!other) break
        exclude |= 1 << other.id
        ctx.spawn(b, e, aimAt(e, other), p.damageRate, b.hitMask)
      }
    }
  }
})
define('onKill', {
  params: { count: 8, damageRate: 10000 },
  on: {
    kill(ctx, b, p, stats, e) {
      radial(p.count, false, dir => ctx.spawn(b, e, dir, p.damageRate))
    }
  }
})
define('onTimer', {
  params: { frames: rules.shotLife, count: 8, damageRate: 10000 },
  on: {
    tick(ctx, b, p) {
      if (b.age !== p.frames) return
      for (const sign of [-1, 1]) {
        fan(sign * b.vy, -sign * b.vx, p.count, dir => ctx.spawn(b, b, dir, p.damageRate))
      }
    }
  }
})
define('onBounce', {
  params: { damageRate: 10000 },
  on: {
    bounce(ctx, b, p) {
      const target = ctx.nearest(b, b.hitMask)
      if (target) ctx.spawn(b, b, aimAt(b, target), p.damageRate)
    }
  }
})
define('onExpire', {
  params: { count: 8, damageRate: 10000 },
  on: {
    expire(ctx, b, p) {
      radial(p.count, true, dir => ctx.spawn(b, b, dir, p.damageRate, b.hitMask))
    }
  }
})

module.exports = { effects, define, build, acquire, multicastOf, scale, aimAt, directions, EVENTS }
