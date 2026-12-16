const { px, vector, distance2 } = require('./fixed')
const { WIDTH, HEIGHT } = require('./dungeon')
const { effects, scale } = require('./card/effects')
const { fireSpell } = require('./card/deck')
const { tickStatuses } = require('./card/contact')
const { practiceHit } = require('./practice')
const { landHit } = require('./hits')
const { bodyRadius } = require('./enemy/kinds')
const { dropCoins } = require('./coins')
const rules = require('../config/cardRules')

const NO_STATS = Object.freeze({})
const near = (a, b, radius) => distance2(a, b) <= px(radius) ** 2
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

// 弹丸只保存并排序号；更换技能后旧弹按新武器执行效果，序号超出时不再执行法术效果。
function spellOf(deck, b) {
  if (b.branch === undefined) return null
  return deck.spells[b.branch] || null
}

function shotStats(deck, b) {
  const spell = spellOf(deck, b)
  return spell ? spell.stats : NO_STATS
}

function trace(s, kind, from, to, radius = 0) {
  if (s.traces.length < 48) {
    s.traces.push({ kind, x: from.x, y: from.y, endX: to.x, endY: to.y, radius, until: s.frame + 4 })
  }
}

function damageEnemy(s, e, damage, direct) {
  if (e.hp <= 0) return false
  damage = landHit(s, e, damage, direct)
  if (s.practice) practiceHit(s, damage)
  e.hp -= damage
  e.hit = 3
  if (e.hp > 0) return false
  s.kills++
  dropCoins(s, e)
  if (s.practice) e.respawn = s.frame + Math.floor(s.practice.fps / 2)
  return true
}

// 施法一次：数量槽的多重施法并排发射多颗完整弹丸，每颗都执行武器的发射样式。
function cast(s, p) {
  p.casts++
  const { spells } = s.deck
  const owner = s.players.indexOf(p)
  const output = s.shots
  const limit = Math.min(rules.maxPlayerShots, output.length + spells.length + rules.maxSideShots)
  for (let branch = 0; branch < spells.length; branch++) {
    const spell = spells[branch]
    const { stats } = spell
    const offset = branch === 0 ? 0 : branch % 2 ? (branch + 1) >> 1 : -(branch >> 1)
    const dir = vector(p.aim.x * 10 - offset * p.aim.y, p.aim.y * 10 + offset * p.aim.x, px(1))
    const speed = spell.ray ? px(336) : scale(stats.shotSpeed, 10000 + (stats.shotBoost || 0))
    fireSpell(spell, dir, (angle, damage) => {
      if (output.length >= limit) return
      if (spell.rate) damage = scale(damage, spell.rate)
      const b = projectile(p, angle, speed, damage, false, stats, owner)
      if (!b) return
      b.branch = branch
      if (spell.ray) {
        b.ray = true
        b.pierce = 31
      }
      output.push(b)
    }, p.casts)
  }
  p.reload = spells[0].stats.interval
}

// 法术运行时的唯一入口：按技能槽顺序执行武器登记的事件钩子。
function dispatch(ctx, b, event, target) {
  const spell = !b.hostile && spellOf(ctx.s.deck, b)
  if (!spell) return
  for (const { id, params } of spell.hooks) {
    const hook = effects[id].on[event]
    if (hook) hook(ctx, b, params, spell.stats, target)
  }
}

// 衍生弹从下一帧开始运动，不能再派生或触发；按父弹顺序消耗本帧预算。
function spawn(ctx, b, origin, aim, rate, exclude = 0) {
  if (b.child || ctx.children.length >= rules.maxChildrenPerFrame) return
  const v = vector(aim.x, aim.y, b.speed)
  if (!v.x && !v.y) return
  ctx.children.push({
    ...b, x: origin.x, y: origin.y, vx: v.x, vy: v.y, age: 0, child: true,
    hitMask: exclude, damage: scale(b.damage, rate), pierce: 0, bounce: 0
  })
}

function strike(ctx, b, e, damage, direct = false) {
  if (damageEnemy(ctx.s, e, damage, direct)) dispatch(ctx, b, 'kill', e)
}

function advance(ctx, b) {
  const { room, s } = ctx
  b.age = (b.age || 0) + 1
  if (b.age > rules.shotLife) return false
  if (!b.hostile) dispatch(ctx, b, 'tick')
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
      dispatch(ctx, b, 'bounce')
      return true
    }
    b.x = nx
    b.y = ny
    for (const t of b.hostile ? s.players : room.enemies) {
      if (t.hp <= 0 || (b.hitMask & bit(t)) || !near(b, t, bodyRadius(t) + radius)) continue
      if (b.hostile) hurt(t, b.damage)
      else {
        b.hitMask |= bit(t)
        strike(ctx, b, t, b.damage, true)
        dispatch(ctx, b, 'hit', t)
      }
      if (!b.pierce) return false
      b.pierce--
    }
  }
  return true
}

function advanceShots(s, room) {
  // 提供给效果钩子的接口，效果实现不直接依赖本模块。
  const ctx = {
    s, room, children: [], near,
    strike: (b, e, damage) => strike(ctx, b, e, damage),
    trace: (kind, from, to, radius) => trace(s, kind, from, to, radius),
    nearest: (p, exclude) => nearest(p, room.enemies, exclude),
    spawn: (b, origin, aim, rate, exclude) => spawn(ctx, b, origin, aim, rate, exclude)
  }
  tickStatuses(ctx)
  s.shots = s.shots.filter(b => {
    const start = b.ray && { x: b.x, y: b.y }
    const alive = advance(ctx, b)
    if (b.ray) trace(s, 'beam', start, b, b.radius)
    if (alive) return true
    if (!b.hostile) dispatch(ctx, b, 'expire')
    return false
  })
  const space = Math.max(0, rules.maxPlayerShots - s.shots.length)
  s.shots.push(...ctx.children.slice(0, space))
  // 阵亡敌人由 enemy/ai.js 结算死亡效果后移除；练习场木偶原地复活。
}

module.exports = { near, nearest, blocked, hurt, cast, advanceShots, shotStats, trace }
