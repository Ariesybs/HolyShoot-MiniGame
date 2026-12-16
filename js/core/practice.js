const { px, distance2 } = require('./fixed')
const { WIDTH, HEIGHT, point } = require('./dungeon')
const { catalog } = require('./card/catalog')
const { compileDeck, equipDeck } = require('./card/deck')
const { compilePreset } = require('./card/presets')

const MAX_DUMMIES = 12
const MAX_SLOTS = 64
const FLOAT_FRAMES = 26
const CRIT_MODES = [5, 1, 0]

function dummy(id, x, y) {
  return { id, x, y, homeX: x, homeY: y, type: 'dummy', hp: 30, maxHp: 30, hit: 0 }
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
    hits: 0, total: 0, dps: 0, cleared: false, floats: [], history: new Array(lab.fps).fill(0)
  })
  s.kills = 0
  s.shots = []
  s.traces = []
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

function reorderSequence(s, from, to) {
  const count = s.deck.sequence && s.deck.sequence.count
  if (!count) return
  if (!Number.isInteger(from) || !Number.isInteger(to)) return
  if (from < 0 || to < 0 || from >= count || to >= count || from === to) return
  const slots = s.deck.slots.slice()
  const [card] = slots.splice(from, 1)
  slots.splice(to, 0, card)
  replaceDeck(s, compileDeck(slots, catalog, count, false))
}

function editDeck(s, id, change) {
  if (!change) return loadPreset(s, null)
  const slots = s.deck.slots.slice()
  const ordered = s.deck.sequence ? s.deck.sequence.count : 0
  if (change > 0) {
    if (!catalog.pool.includes(id) || slots.length >= MAX_SLOTS) return
    const cap = catalog.cards[id].maxLevel
    if (cap && s.deck.levels[id] >= cap) return
    slots.push(id)
  } else {
    const i = slots.lastIndexOf(id)
    if (i < ordered) return
    slots.splice(i, 1)
  }
  replaceDeck(s, compileDeck(slots, catalog, ordered))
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

function practiceHit(s, e, damage) {
  const lab = s.practice
  lab.hits++
  const crit = lab.critEvery > 0 && lab.hits % lab.critEvery === 0
  const amount = crit ? damage * 2 : damage
  lab.total += amount
  lab.dps += amount
  lab.history[s.frame % lab.fps] += amount
  // 同一帧同一木偶的同类伤害合并，避免密集弹幕完全遮挡数字。
  let lane = lab.hits % 3 - 1
  for (let i = lab.floats.length - 1; i >= 0; i--) {
    const f = lab.floats[i]
    if (f.frame !== s.frame) break
    if (f.id !== e.id) continue
    if (f.crit === crit) {
      f.amount += amount
      return amount
    }
    // 同帧的普通与暴击数字分居木偶两侧。
    f.lane = f.crit ? 1 : -1
    lane = -f.lane
  }
  if (lab.floats.length >= 48) lab.floats.shift()
  lab.floats.push({ id: e.id, x: e.x, y: e.y, amount, crit, frame: s.frame, lane })
  return amount
}

function practiceTick(s) {
  const lab = s.practice
  const i = s.frame % lab.fps
  lab.dps -= lab.history[i]
  lab.history[i] = 0
  lab.floats = lab.floats.filter(f => s.frame - f.frame < FLOAT_FRAMES)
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
  setupPractice, resetPractice, loadPreset, editDeck, reorderSequence, placeDummy, practiceHit, practiceTick, practiceClear,
  MAX_DUMMIES, MAX_SLOTS, FLOAT_FRAMES, CRIT_MODES
}
