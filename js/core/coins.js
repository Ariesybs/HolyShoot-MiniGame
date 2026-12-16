const { px, vector, distance2, isqrt } = require('./fixed')
const { randomSource } = require('./dungeon')
const { isBoss } = require('./enemy/kinds')
const rules = require('../config/cardRules')

// 只有金币一种货币，每枚 1 金，钱包按金币枚数记账。
const MAX_COINS = 64
const PICKUP = px(7)
// 多枚掉落沿八个方向散开（整数常量，不使用三角函数）。
const SCATTER = [[0, 0], [6, 0], [-6, 0], [0, 6], [0, -6], [4, 4], [-4, 4], [4, -4], [-4, -4]]

// 普通怪的掉金概率（万分比）：基础概率加点金石加成，不超过 100%。
function coinChance(s) {
  return Math.min(10000, rules.coinChance + (s.deck.buffs.alchemy || 0))
}

// 普通怪按概率掉 1 枚，首领固定掉 bossCoins 枚。
// 每次击杀使用独立的随机流（种子、楼层、累计击杀数），联机两端结果一致。
function dropCoins(s, e) {
  if (s.practice || e.summoned) return
  let count = rules.bossCoins
  if (!isBoss(e)) {
    const rand = randomSource(s.seed ^ Math.imul(s.kills, 0x9e3779b1) ^ Math.imul(s.floor, 0x85ebca6b) ^ 0x2c1b3c6d)
    count = rand(10000) < coinChance(s) ? 1 : 0
  }
  for (let i = 0; i < count && s.coins.length < MAX_COINS; i++) {
    const [dx, dy] = SCATTER[i % SCATTER.length]
    s.coins.push({ x: e.x + px(dx), y: e.y + px(dy), age: 0 })
  }
}

function closest(players, coin) {
  let target
  for (const p of players) {
    if (p.hp && (!target || distance2(p, coin) < distance2(target, coin))) target = p
  }
  return target
}

// 靠近的金币飞向最近的存活玩家（清场后全屏吸附），碰到即入账该玩家的钱包。
function updateCoins(s, room) {
  if (!s.coins.length) return
  const range = px(rules.magnetRadius) ** 2
  s.coins = s.coins.filter(coin => {
    coin.age++
    const p = closest(s.players, coin)
    if (!p) return true
    const d = distance2(p, coin)
    if (d <= PICKUP ** 2) {
      p.coins++
      return false
    }
    if (room.clear || d <= range) {
      const v = vector(p.x - coin.x, p.y - coin.y, Math.min(rules.magnetSpeed, isqrt(d)))
      coin.x += v.x
      coin.y += v.y
    }
    return true
  })
}

// 离开房间时未拾取的金币归最近的存活玩家（全灭时归 1 号玩家）。
function bankCoins(s) {
  if (!s.coins || !s.coins.length) return
  for (const coin of s.coins) (closest(s.players, coin) || s.players[0]).coins++
  s.coins = []
}

function coinText(value) {
  return value + '金'
}

module.exports = { dropCoins, updateCoins, bankCoins, coinChance, coinText, MAX_COINS }
