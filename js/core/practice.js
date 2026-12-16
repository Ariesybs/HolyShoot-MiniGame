const { points } = require('./hits')
const { px, distance2 } = require('./fixed')
const { WIDTH, HEIGHT, point } = require('./dungeon')
const { catalog } = require('./card/catalog')
const { compileDeck, equipDeck, gain, lose } = require('./card/deck')
const { compilePreset } = require('./card/presets')

const MAX_DUMMIES = 12
const CRIT_MODES = [5, 1, 0]

function dummy(id, x, y) {
  return { id, x, y, homeX: x, homeY: y, type: 'dummy', hp: points(30), maxHp: points(30), hit: 0 }
}

function setupPractice(s, fps) {
  const room = s.rooms[0]
  s.rooms = [room]
  room.links.fill(-1)
  room.clear = false
  room.items = []
  room.blocks = []
  room.enemies = [dummy(0, px(208), px(80))]
  const player = s.players[0]
  Object.assign(player, point(74, 80), { safe: 0 })
  s.practice = { fps, critEvery: CRIT_MODES[0], baseHp: player.maxHp }
  resetPractice(s)
  return s
}

function resetPractice(s) {
  const lab = s.practice
  Object.assign(lab, {
    hits: 0, total: 0, dps: 0, cleared: false, history: new Array(lab.fps).fill(0)
  })
  s.kills = 0
  s.hits = 0
  s.floats = []
  s.shots = []
  s.traces = []
  s.hazards = []
  const p = s.players[0]
  Object.assign(p, { hp: p.maxHp, safe: 0, hit: 0, cool: 0, reload: 0, dash: 0,
    shield: p.buffs.shield || 0, casts: 0, drainHits: 0 })
  s.rooms[0].enemies = s.rooms[0].enemies.map(e => dummy(e.id, e.homeX, e.homeY))
}

function replaceDeck(s, deck) {
  const p = s.players[0]
  p.hp = p.maxHp = s.practice.baseHp
  equipDeck(s, deck)
  resetPractice(s)
}

function loadPreset(s, preset) {
  replaceDeck(s, preset ? compilePreset(preset.slots, preset.buffs) : compileDeck())
}

// 增加与选卡规则相同：同卡升一级，同槽另一张卡替换原卡；减少时降一级，0 级移除。
function editDeck(s, id, change) {
  if (!change) return loadPreset(s, null)
  if (!catalog.pool.includes(id)) return
  const level = s.deck.levels[id] || 0
  if (change > 0) {
    if (level >= catalog.cards[id].maxLevel) return
    replaceDeck(s, compileDeck(gain(s.deck, id).loadout))
  } else {
    if (!level) return
    replaceDeck(s, compileDeck(lose(s.deck, id)))
  }
}

function placeDummy(s, x, y) {
  if (x < 0 || x > WIDTH || y < 0 || y > HEIGHT) return
  const pos = point(Math.round(x), Math.round(y))
  const list = s.rooms[0].enemies
  const index = list.findIndex(e => distance2(pos, e) <= px(11) ** 2 ||
    (Math.abs(e.x + px(9) - pos.x) <= px(5) && Math.abs(e.y - px(7) - pos.y) <= px(5)))
  if (index !== -1) list.splice(index, 1)
  else {
    if (list.length >= MAX_DUMMIES || x < 9 || x > WIDTH - 9 || y < 14 || y > HEIGHT - 9 ||
        distance2(pos, s.players[0]) < px(16) ** 2 ||
        list.some(e => distance2(pos, e) < px(18) ** 2)) return
    let id = 0
    while (list.some(e => e.id === id)) id++
    list.push(dummy(id, pos.x, pos.y))
  }
  resetPractice(s)
}

// 暴击与飘字由 hits.js 结算，这里只累计练习场统计（amount 为暴击后的伤害）。
function practiceHit(s, amount) {
  const lab = s.practice
  lab.hits++
  lab.total += amount
  lab.dps += amount
  lab.history[s.frame % lab.fps] += amount
}

function practiceTick(s) {
  const lab = s.practice
  const i = s.frame % lab.fps
  lab.dps -= lab.history[i]
  lab.history[i] = 0
  const enemies = s.rooms[0].enemies
  for (let j = 0; j < enemies.length; j++) {
    const e = enemies[j]
    if (e.hp <= 0 && e.respawn <= s.frame) {
      enemies[j] = dummy(e.id, e.homeX, e.homeY)
      lab.cleared = false
    }
    else {
      if (e.hit) e.hit--
      if (e.frozen) e.frozen--
      if (e.slow) e.slow--
    }
  }
}

function practiceClear(s) {
  const enemies = s.rooms[0].enemies
  if (s.practice.cleared || !enemies.length || enemies.some(e => e.hp > 0)) return
  s.practice.cleared = true
  const p = s.players[0]
  p.hp = Math.min(p.maxHp, p.hp + (p.buffs.clearHeal || 0))
}

module.exports = {
  setupPractice, resetPractice, loadPreset, editDeck, placeDummy, practiceHit, practiceTick, practiceClear,
  MAX_DUMMIES, CRIT_MODES
}
