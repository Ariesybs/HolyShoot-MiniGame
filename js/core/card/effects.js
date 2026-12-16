const rules = require('../../config/cardRules')

const scale = (value, rate) => Math.max(1, Math.floor(value * rate / 10000))
const directions = [
  { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 },
  { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: -1, y: -1 }
]

function bonus(key, max, param = 'amount') {
  return {
    event: 'build', params: { [param]: max },
    run(stats, p) { stats[key] = (stats[key] || 0) + p[param] }
  }
}

function proc(key, params) {
  return { event: 'build', params, run(stats, p) { stats[key] = p } }
}

function contact(id, params) {
  return {
    event: 'build', params,
    run(stats, p) {
      // 分支属性是浅拷贝，不原地修改其他弹种的效果数组。
      stats.contacts = (stats.contacts || []).concat({ id, ...p })
    }
  }
}

// 每个效果声明执行时机及各整数参数上限。卡牌只引用效果名，不持有函数。
const effects = {
  burn: contact('burn', { damage: 100, interval: 300, ticks: 30 }),
  infect: contact('infect', { damage: 100, interval: 300, ticks: 30, radius: 256 }),
  blast: contact('blast', { damage: 100, burningBonus: 100, radius: 256 }),
  shock: contact('shock', { damage: 100, stun: 90, cooldown: 300, radius: 256 }),
  splash: bonus('splash', 100),
  chain: bonus('chain', 100),
  gravity: bonus('gravity', 256),
  homing: bonus('homing', 128),
  pierce: bonus('pierce', 10),
  bounce: bonus('bounce', 10),
  shotBoost: bonus('shotBoost', 10000),
  slow: bonus('slow', 300, 'frames'),
  radius: bonus('radius', 6),
  clearHeal: bonus('clearHeal', 20),
  fullSpeed: bonus('fullSpeed', 10000),
  dashCut: bonus('dashCut', 30, 'frames'),
  shield: bonus('shield', 10),
  luck: bonus('luck', 10000),
  freeze: proc('freeze', { hits: 20 }),
  drain: proc('drain', { hits: 100 }),
  laser: proc('laser', { every: 30 }),
  onHit: proc('onHit', { damageRate: 10000 }),
  onKill: proc('onKill', { damageRate: 10000 }),
  onBounce: proc('onBounce', { damageRate: 10000 }),
  onExpire: proc('onExpire', { damageRate: 10000 }),
  onTimer: proc('onTimer', { frames: rules.shotLife, damageRate: 10000 }),
  fragment: proc('fragment', { damageRate: 10000 }),
  extraRound: {
    event: 'fire', params: { every: 30 },
    run(ctx, p) {
      if (ctx.cast % p.every === 0) ctx.emit(ctx.aim, ctx.damage)
    }
  },
  doubleCast: {
    event: 'fire', params: { damageRate: 10000 },
    run(ctx, p) {
      const { x, y } = ctx.aim
      ctx.emit({ x: x * 14 - y, y: y * 14 + x }, scale(ctx.damage, p.damageRate))
    }
  },
  tripleCast: {
    event: 'fire', params: { damageRate: 10000 },
    run(ctx, p) {
      const { x, y } = ctx.aim
      for (const sign of [-1, 1]) {
        ctx.emit({ x: x * 2 - sign * y, y: y * 2 + sign * x }, scale(ctx.damage, p.damageRate))
      }
    }
  },
  mirrorCast: {
    event: 'fire', params: { damageRate: 10000 },
    run(ctx, p) { ctx.emit({ x: -ctx.aim.x, y: -ctx.aim.y }, scale(ctx.damage, p.damageRate)) }
  },
  ringCast: {
    event: 'fire', params: { every: 30, damageRate: 10000 },
    run(ctx, p) {
      if (ctx.cast % p.every === 0) {
        for (const dir of directions) ctx.emit(dir, scale(ctx.damage, p.damageRate))
      }
    }
  },
  damage: {
    event: 'build', params: { amount: 1000 },
    run(stats, p) { stats.damage += p.amount }
  },
  damageScale: {
    event: 'build', params: { rate: 100000 },
    run(stats, p) { stats.damage = Math.min(1000000, scale(stats.damage, p.rate)) }
  },
  fasterFire: {
    event: 'build', params: { frames: 60 },
    run(stats, p) { stats.interval = Math.max(rules.minInterval, stats.interval - p.frames) }
  },
  moveSpeed: {
    event: 'build', params: { amount: 256 },
    run(stats, p) { stats.moveSpeed += p.amount }
  },
  maxHealth: {
    event: 'acquire', params: { amount: 1000 },
    run(players, p) {
      for (const player of players) player.maxHp += p.amount
    }
  },
  heal: {
    event: 'acquire', params: { amount: 1000 },
    run(players, p) {
      for (const player of players) player.hp = Math.min(player.maxHp, player.hp + p.amount)
    }
  },
  sideShots: {
    event: 'fire', params: { count: rules.maxSideShots, damageRate: 100000 },
    valid: p => p.count % 2 === 0,
    run(ctx, p) {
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
  }
}

function execute(commands, context) {
  for (const command of commands) effects[command.id].run(context, command.params)
}

module.exports = { effects, execute, scale, directions }
