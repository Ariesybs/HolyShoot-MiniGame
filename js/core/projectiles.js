const { px, vector, distance2 } = require('./fixed')
const { WIDTH, HEIGHT } = require('./dungeon')
const { scale, directions } = require('./card/effects')
const { fireDeck } = require('./card/deck')
const { applyContacts, tickStatuses } = require('./card/contact')
const { practiceHit } = require('./practice')
const rules = require('../config/cardRules')

const near = (a, b, radius) => distance2(a, b) <= px(radius) ** 2
const aimAt = (a, b) => ({ x: b.x - a.x, y: b.y - a.y })
const bit = enemy => 1 << enemy.id

function nearest(p, actors, exclude = 0) {
  let target
  for (const a of actors) {
    if (a.hp <= 0 || (exclude & bit(a))) continue
    if (!target || distance2(p, a) < distance2(p, target)) target = a
  }
  return target
}

function blocked(room, p, radius) {
  return room.blocks.some(b => Math.abs(b.x - p.x) < px(9 + radius) &&
    Math.abs(b.y - p.y) < px(9 + radius))
}

function wall(room, x, y, radius) {
  return x < 0 || y < 0 || x > px(WIDTH) || y > px(HEIGHT) || blocked(room, { x, y }, radius)
}

function hurt(p, damage) {
  if (p.safe) return
  if (p.shield) p.shield--
  else p.hp = Math.max(0, p.hp - damage)
  p.hit = 5
  p.safe = 30
}

function projectile(origin, aim, speed, damage, hostile, stats, owner) {
  const v = vector(aim.x, aim.y, speed)
  if (!v.x && !v.y) return
  const b = { x: origin.x, y: origin.y, vx: v.x, vy: v.y, damage, hostile }
  if (!hostile) {
    Object.assign(b, {
      owner, speed, age: 0, hitMask: 0,
      bounce: stats.bounce || 0, pierce: stats.pierce || 0, radius: stats.radius || 0
    })
  }
  return b
}

function shoot(s, p, aim, speed, damage, hostile) {
  if (!hostile && s.shots.length >= rules.maxPlayerShots) return
  const b = projectile(p, aim, speed, damage, hostile, s.deck.stats, s.players.indexOf(p))
  if (b) s.shots.push(b)
}

function shotStats(deck, b) {
  return b.volley === undefined ? deck.stats : deck.sequence.volleys[b.volley].spells[b.branch].stats
}

function trace(s, kind, from, to, radius = 0) {
  if (s.traces.length < 48) {
    s.traces.push({ kind, x: from.x, y: from.y, endX: to.x, endY: to.y, radius, until: s.frame + 4 })
  }
}

function damageEnemy(s, e, damage) {
  if (e.hp <= 0) return false
  if (s.practice) damage = practiceHit(s, e, damage)
  e.hp -= damage
  e.hit = 3
  if (e.hp > 0) return false
  s.kills++
  if (s.practice) e.respawn = s.frame + Math.floor(s.practice.fps / 2)
  return true
}

function beam(s, p, damage) {
  const room = s.rooms[s.room]
  const v = vector(p.aim.x, p.aim.y, px(3))
  const end = { x: p.x, y: p.y }
  let mask = 0
  for (let i = 0; i < 112; i++) {
    if (wall(room, end.x + v.x, end.y + v.y, 1)) break
    end.x += v.x
    end.y += v.y
    for (const e of room.enemies) {
      if (!(mask & bit(e)) && near(end, e, e.type === 'warden' ? 13 : 7)) {
        damageEnemy(s, e, damage)
        mask |= bit(e)
      }
    }
  }
  trace(s, 'beam', p, end)
}

// 触发载荷只入队、不在当前帧推进。每个分支保留自己的属性、轮次和施法计数。
function emitVolley(s, volley, cycle, owner, origin, aim, output, link, exclude) {
  const { spells } = s.deck.sequence.volleys[volley]
  const limit = Math.min(link ? rules.maxChildrenPerFrame : rules.maxPlayerShots,
    output.length + 1 + rules.maxSideShots)
  for (let branch = 0; branch < spells.length; branch++) {
    const spell = spells[branch]
    const { stats } = spell
    const offset = branch === 0 ? 0 : branch === 1 ? 1 : -1
    const dir = vector(aim.x * 10 - offset * aim.y, aim.y * 10 + offset * aim.x, px(1))
    const speed = spell.ray ? px(336) : scale(stats.shotSpeed, 10000 + (stats.shotBoost || 0))
    fireDeck(spell, dir, (angle, damage) => {
      if (output.length >= limit) return
      if (spell.rate) damage = scale(damage, spell.rate)
      if (link) damage = scale(damage, link.damageRate)
      const b = projectile(origin, angle, speed, damage, false, stats, owner)
      if (!b) return
      Object.assign(b, { volley, branch, cycle, hitMask: exclude || 0 })
      if (spell.ray) {
        b.ray = true
        b.pierce = 31
      }
      output.push(b)
    }, cycle)
  }
  return Math.max(...spells.map(spell => spell.stats.interval))
}

function trigger(ctx, b, event, origin) {
  if (b.volley === undefined || b.child || b.triggered) return
  const { s, room } = ctx
  const link = s.deck.sequence.volleys[b.volley].link
  if (!link || link.event !== event || (event === 'onTimer' && b.age !== link.frames)) return
  b.triggered = true
  const other = nearest(origin, room.enemies, b.hitMask)
  const aim = other && distance2(origin, other) ? aimAt(origin, other) : { x: b.vx, y: b.vy }
  emitVolley(s, link.next, b.cycle, b.owner, origin, aim, ctx.children, link, other ? b.hitMask : 0)
}

function cast(s, p) {
  const stats = s.deck.stats
  p.casts++
  if (s.deck.sequence) {
    const { rounds } = s.deck.sequence
    const volley = rounds[(p.casts - 1) % rounds.length]
    const cycle = Math.floor((p.casts - 1) / rounds.length) + 1
    p.reload = emitVolley(s, volley, cycle, s.players.indexOf(p), p, p.aim, s.shots)
  } else {
    const speed = scale(stats.shotSpeed, 10000 + (stats.shotBoost || 0))
    p.reload = stats.interval
    fireDeck(s.deck, p.aim, (aim, damage) => shoot(s, p, aim, speed, damage, false), p.casts)
  }
  if (stats.laser && p.casts % stats.laser.every === 0) beam(s, p, stats.damage)
}

// 衍生弹从下一帧开始运动，不能再派生；按父弹顺序消耗本帧预算。
function child(ctx, b, origin, aim, proc, exclude = 0) {
  if (!proc || b.child || ctx.children.length >= rules.maxChildrenPerFrame) return
  const v = vector(aim.x, aim.y, b.speed)
  if (!v.x && !v.y) return
  ctx.children.push({
    ...b, x: origin.x, y: origin.y, vx: v.x, vy: v.y, age: 0, child: true,
    hitMask: exclude, damage: scale(b.damage, proc.damageRate), pierce: 0, bounce: 0
  })
}

function strike(ctx, b, e, damage) {
  if (!damageEnemy(ctx.s, e, damage)) return
  trigger(ctx, b, 'onKill', e)
  const { onKill } = shotStats(ctx.s.deck, b)
  if (onKill && !b.child) {
    for (let i = 0; i < 4; i++) child(ctx, b, e, directions[i], onKill)
  }
}

function impact(ctx, b, e) {
  const { s, room, stats } = ctx
  b.hitMask |= bit(e)
  strike(ctx, b, e, b.damage)
  trigger(ctx, b, 'onHit', e)
  if (stats.contacts) applyContacts(ctx, b, e, stats.contacts)
  if (stats.slow) e.slow = stats.slow
  if (stats.freeze) {
    e.chill = ((e.chill || 0) + 1) % stats.freeze.hits
    if (!e.chill) e.frozen = e.type === 'warden' ? Math.ceil(rules.freezeFrames / 3) : rules.freezeFrames
  }
  const p = s.players[b.owner]
  if (stats.drain && p && p.hp) {
    p.drainHits = (p.drainHits + 1) % stats.drain.hits
    if (!p.drainHits) p.hp = Math.min(p.maxHp, p.hp + 1)
  }
  if (stats.splash) {
    trace(s, 'splash', e, e)
    for (const other of room.enemies) {
      if (other !== e && near(e, other, rules.splashRadius)) strike(ctx, b, other, stats.splash)
    }
  }
  if (stats.chain || stats.onHit) {
    const other = nearest(e, room.enemies, b.hitMask)
    if (other) {
      child(ctx, b, e, aimAt(e, other), stats.onHit, b.hitMask)
      if (stats.chain && near(e, other, rules.chainRadius)) {
        trace(s, 'arc', e, other)
        strike(ctx, b, other, stats.chain)
      }
    }
  }
  // 触发载荷可能已排除父弹的目标，不能用空命中掩码判断自身是否分裂过。
  if (stats.fragment && !b.child && !b.fragmented) {
    b.fragmented = true
    for (const sign of [-1, 1]) {
      child(ctx, b, e, { x: 2 * b.vx - sign * b.vy, y: 2 * b.vy + sign * b.vx }, stats.fragment, b.hitMask)
    }
  }
}

function guide(ctx, b) {
  const { s, stats, room } = ctx
  if (stats.homing) {
    const target = nearest(b, room.enemies, b.hitMask)
    if (target) {
      const steer = vector(target.x - b.x, target.y - b.y, stats.homing * 6)
      const v = vector(b.vx + steer.x, b.vy + steer.y, b.speed)
      b.vx = v.x
      b.vy = v.y
    }
  }
  if (stats.gravity) {
    for (const e of room.enemies) {
      if (e.hp <= 0 || e.type === 'warden' || e.pulled === s.frame || !near(e, b, rules.gravityRadius)) continue
      const v = vector(b.x - e.x, b.y - e.y, stats.gravity)
      e.x += v.x
      e.y += v.y
      e.pulled = s.frame
    }
  }
  trigger(ctx, b, 'onTimer', b)
  if (stats.onTimer && b.age === stats.onTimer.frames) {
    child(ctx, b, b, { x: -b.vy, y: b.vx }, stats.onTimer)
    child(ctx, b, b, { x: b.vy, y: -b.vx }, stats.onTimer)
  }
}

function advance(ctx, b) {
  const { room, s, stats } = ctx
  b.age = (b.age || 0) + 1
  if (b.age > rules.shotLife) return false
  if (!b.hostile) guide(ctx, b)
  const radius = b.radius || 0
  const x = b.x
  const y = b.y
  // 快速弹丸分段碰撞。穿透用房间内固定编号去重，不依赖击杀后变化的数组下标。
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.vx), Math.abs(b.vy)) / px(6)))
  for (let k = 1; k <= steps; k++) {
    const nx = x + Math.trunc(b.vx * k / steps)
    const ny = y + Math.trunc(b.vy * k / steps)
    if (wall(room, nx, ny, 1 + radius)) {
      if (!b.bounce) return false
      b.bounce--
      const hitX = wall(room, nx, b.y, 1 + radius)
      const hitY = wall(room, b.x, ny, 1 + radius)
      if (hitX || !hitY) b.vx = -b.vx
      if (hitY || !hitX) b.vy = -b.vy
      trigger(ctx, b, 'onBounce', b)
      if (stats.onBounce) {
        const target = nearest(b, room.enemies, b.hitMask)
        if (target) child(ctx, b, b, aimAt(b, target), stats.onBounce)
      }
      return true
    }
    b.x = nx
    b.y = ny
    for (const t of b.hostile ? s.players : room.enemies) {
      if (t.hp <= 0 || (b.hitMask & bit(t)) || !near(b, t, (t.type === 'warden' ? 13 : 7) + radius)) continue
      if (b.hostile) hurt(t, b.damage)
      else impact(ctx, b, t)
      if (!b.pierce) return false
      b.pierce--
    }
  }
  return true
}

function advanceShots(s, room) {
  const ctx = { s, room, stats: s.deck.stats, children: [], strike, trace }
  tickStatuses(ctx)
  s.shots = s.shots.filter(b => {
    ctx.stats = shotStats(s.deck, b)
    const start = b.ray && { x: b.x, y: b.y }
    const alive = advance(ctx, b)
    if (b.ray) trace(s, 'beam', start, b)
    if (alive) return true
    trigger(ctx, b, 'onExpire', b)
    if (!b.hostile && !b.child && ctx.stats.onExpire) {
      for (let i = 4; i < 8; i++) child(ctx, b, b, directions[i], ctx.stats.onExpire, b.hitMask)
    }
    return false
  })
  const space = Math.max(0, rules.maxPlayerShots - s.shots.length)
  s.shots.push(...ctx.children.slice(0, space))
  if (!s.practice) room.enemies = room.enemies.filter(e => e.hp > 0)
}

module.exports = { near, nearest, blocked, hurt, shoot, cast, advanceShots, shotStats }
