const rules = require('../config/cardRules')

// 将配置单位转换为实际伤害点数。敌人生命、飘字和练习统计均按整数点数保存。
const points = value => value * 10
const FLOAT_FRAMES = 26
const MAX_FLOATS = 48

// 按对局种子和命中序号混合取样，不消耗地图、掉落或客户端特效的随机流。
function rollDamage(seed, hit, damage) {
  let n = seed ^ Math.imul(hit, 0x9e3779b9)
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  const offset = ((n ^ (n >>> 16)) >>> 0) % 11 - 5
  return Math.max(1, points(damage) + offset)
}

// 冒险与练习场共用的命中结算：按命中次数暴击（伤害翻倍），并记录伤害飘字。
// 冒险模式的暴击间隔取 cardRules.critEvery，练习场可切换。飘字属于逻辑状态，联机两端一致。
function landHit(s, e, damage, direct = true) {
  const every = s.practice ? s.practice.critEvery : rules.critEvery
  s.hits++
  const crit = every > 0 && s.hits % every === 0
  const base = direct ? rollDamage(s.seed, s.hits, damage) : points(damage)
  const amount = crit ? base * 2 : base
  const lethal = amount >= e.hp
  // 同一帧同一目标的同类伤害合并，避免密集弹幕完全遮挡数字。
  let lane = s.hits % 3 - 1
  for (let i = s.floats.length - 1; i >= 0; i--) {
    const f = s.floats[i]
    if (f.frame !== s.frame) break
    if (f.id !== e.id) continue
    if (f.crit === crit) {
      f.amount += amount
      if (lethal) f.lethal = true
      return amount
    }
    // 同帧的普通与暴击数字分居目标两侧。
    f.lane = f.crit ? 1 : -1
    lane = -f.lane
  }
  if (s.floats.length >= MAX_FLOATS) s.floats.shift()
  s.floats.push({ id: e.id, x: e.x, y: e.y, amount, crit, lethal, frame: s.frame, lane })
  return amount
}

function expireFloats(s) {
  if (s.floats.length) s.floats = s.floats.filter(f => s.frame - f.frame < FLOAT_FRAMES)
}

module.exports = { points, rollDamage, landHit, expireFloats, FLOAT_FRAMES }
