const { points } = require('../../js/core/hits')
const { catalog, levelText, SLOT_TYPES } = require('../../js/core/card/catalog')
const { MAX_PRESETS, MAX_BUFFS } = require('../../js/core/card/presets')
const { create, step, FIRE, FPS } = require('../../js/core/game')
const { setupPractice, loadPreset, placeDummy } = require('../../js/core/practice')
const { UNIT } = require('../../js/core/fixed')
const { sprite } = require('../../js/art')
const rules = require('../../js/config/cardRules')
const types = require('../../js/config/cardTypes')

// 复用游戏精灵的像素色块，浏览器不需要加载微信运行环境。
function pixels(icon, color) {
  const rects = []
  sprite({ fillRect(x, y, w, h) { rects.push([x, y, w, h, this.fillStyle]) } }, icon, 0, 0, 1, color)
  return rects
}

function library() {
  const cards = catalog.pool.map(id => {
    const { name, color, type, icon, maxLevel, detail } = catalog.cards[id]
    const levels = Array.from({ length: maxLevel }, (_, i) => levelText(id, i + 1))
    return { id, name, color, type, maxLevel, levels, detail: detail || levels[0],
      description: levels[0], pixels: pixels(icon, color) }
  })
  return { cards, types, slotTypes: SLOT_TYPES, maxBuffs: MAX_BUFFS, maxDecks: MAX_PRESETS,
    hero: pixels('hero'), dummy: pixels('dummy', '#cd8650'), splashRadius: rules.splashRadius }
}

const pos = n => Math.round(n / UNIT)
const describe = entry => entry && { ...entry, text: levelText(entry.id, entry.level) }

function preview(slots, buffs) {
  const s = setupPractice(create(1), FPS)
  loadPreset(s, { slots, buffs })
  s.practice.critEvery = 0
  placeDummy(s, 229, 62)
  placeDummy(s, 229, 98)
  const { deck } = s
  const [spell] = deck.spells
  const plan = {
    slots: deck.slots.map(describe),
    passives: deck.passives.map(describe),
    damage: points(spell.stats.damage), interval: spell.stats.interval, copies: deck.spells.length
  }
  const frames = []
  for (let i = 0; i < FPS * 5; i++) {
    step(s, [[0, 0, 127, 0, FIRE, 0]])
    frames.push({
      shots: s.shots.filter(b => !b.ray).map(b => [
        pos(b.x), pos(b.y), (deck.spells[b.branch] || spell).base, b.radius, !!b.child
      ]),
      targets: s.rooms[0].enemies.map(e => [
        pos(e.x), pos(e.y), e.hp, e.hit, !!e.frozen, !!e.burn, !!e.infect, e.stunUntil > s.frame, e.maxHp
      ]),
      traces: s.traces.map(f => [f.kind, pos(f.x), pos(f.y), pos(f.endX), pos(f.endY), f.radius]),
      floats: s.floats.map(f => [pos(f.x) + f.lane * 8, pos(f.y), f.amount, s.frame - f.frame])
    })
  }
  return { plan, frames, fps: FPS, hits: s.practice.hits, total: s.practice.total, kills: s.kills }
}

module.exports = { library, preview }
