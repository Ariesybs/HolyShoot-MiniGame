const { px, vector } = require('../fixed')
const { WIDTH, HEIGHT } = require('../dungeon')
const { hurt, nearest, near, blocked, trace } = require('../projectiles')
const { behaviors } = require('./behaviors')
const { kindOf, createEnemy, freeId } = require('./kinds')

const MAX_HOSTILE = 240
const MAX_HAZARDS = 24
const SUMMON_WAKE = 20
const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi))

// 行为可用的接口。行为实现不直接依赖弹道或地图模块。
function context(s, room) {
  let hostile = 0
  for (const b of s.shots) if (b.hostile) hostile++
  const ctx = {
    s, room, floor: s.floor, target: null, slowed: false, spawns: [], near, hurt,
    toward(e, point, speed) {
      const v = vector(point.x - e.x, point.y - e.y, ctx.slowed ? speed >> 1 : speed)
      e.x += v.x
      e.y += v.y
    },
    // 中心是否与石柱重叠（留 4 像素余量，保证停下后身体露在柱外能被击中）。
    inside(e) { return blocked(room, e, 4) },
    // 受地形阻挡的位移（冲锋用），越界或撞到石柱返回 false。
    move(e, vx, vy) {
      const x = e.x + vx
      const y = e.y + vy
      if (x < px(6) || y < px(6) || x > px(WIDTH - 6) || y > px(HEIGHT - 6) || blocked(room, { x, y }, 3)) return false
      e.x = x
      e.y = y
      return true
    },
    shoot(e, dir, speed, damage) {
      if (hostile >= MAX_HOSTILE) return
      const v = vector(dir.x, dir.y, speed)
      if (!v.x && !v.y) return
      hostile++
      s.shots.push({ x: e.x, y: e.y, vx: v.x, vy: v.y, damage, hostile: true })
    },
    hazard(pos, radius, delay, damage) {
      if (s.hazards.length >= MAX_HAZARDS) return
      s.hazards.push({ x: pos.x, y: pos.y, radius, damage, start: s.frame, at: s.frame + Math.max(1, delay) })
    },
    explode(pos, radius, damage) {
      trace(s, 'boom', pos, pos, radius)
      for (const p of s.players) {
        if (p.hp && near(pos, p, radius)) hurt(p, damage)
      }
    },
    summon(type, pos) { ctx.spawns.push({ type, pos }) }
  }
  return ctx
}

function enemyTurn(ctx, e) {
  const { s } = ctx
  if (e.hit) e.hit--
  ctx.slowed = !!e.slow
  if (e.slow) e.slow--
  if (e.frozen) {
    e.frozen--
    return
  }
  if (e.wake) {
    e.wake--
    return
  }
  const kind = kindOf(e)
  if (!kind || e.hp <= 0 || e.stunUntil > s.frame) return
  const target = nearest(e, s.players)
  if (!target) return
  ctx.target = target
  const list = kind.floors[ctx.floor - 1]
  // 手工构造的敌人可只给 cooldown：剩余 n 帧表示第 n 帧开火。
  if (!e.cd) e.cd = list.map(() => Math.max(0, (e.cooldown || 1) - 1))
  // 生命降到一半进入第二阶段，打断当前动作并换一套攻击。
  if (kind.phased && e.phase !== 2 && e.hp * 2 <= e.maxHp) {
    e.phase = 2
    e.busy = 0
    e.charge = null
    trace(s, 'roar', e, e, 30)
  }
  for (const b of list) {
    if (b.phase && b.phase !== (e.phase || 1)) continue
    const def = behaviors[b.id]
    if (!def.tick || (e.busy && e.busy !== b.slot + 1 && !def.always)) continue
    def.tick(ctx, e, b.params, b.slot)
    if (e.hp <= 0) return
  }
}

// 先结算上一帧的死亡（含持续伤害），再处理危险区与行动；召唤物下一帧开始可见并短暂出场。
function updateEnemies(s, room) {
  const ctx = context(s, room)
  if (room.enemies.some(e => e.hp <= 0)) {
    for (const e of room.enemies) {
      const kind = e.hp <= 0 && kindOf(e)
      if (!kind) continue
      for (const b of kind.floors[ctx.floor - 1]) {
        if (behaviors[b.id].death && (!b.phase || b.phase === (e.phase || 1))) behaviors[b.id].death(ctx, e, b.params)
      }
    }
    room.enemies = room.enemies.filter(e => e.hp > 0)
    // 补怪和召唤会复用空闲编号，飞行中的弹丸只保留对存活敌人的命中记录。
    const alive = room.enemies.reduce((mask, e) => mask | (1 << e.id), 0)
    for (const shot of s.shots) if (shot.hitMask) shot.hitMask &= alive
  }
  s.hazards = s.hazards.filter(h => {
    if (s.frame < h.at) return true
    ctx.explode(h, h.radius, h.damage)
    return false
  })
  for (const e of room.enemies) enemyTurn(ctx, e)
  for (const { type, pos } of ctx.spawns) {
    const id = freeId(room.enemies)
    if (id < 0) break
    const at = { x: clamp(pos.x, px(10), px(WIDTH - 10)), y: clamp(pos.y, px(10), px(HEIGHT - 10)) }
    const e = createEnemy(type, at, id, ctx.floor, SUMMON_WAKE)
    e.wake = SUMMON_WAKE
    e.summoned = true
    room.enemies.push(e)
  }
}

module.exports = { updateEnemies, MAX_HOSTILE, MAX_HAZARDS }
