const { catalog, cardLevel } = require('../../js/core/card/catalog')
const { MAX_SEQUENCE, MAX_LINKS } = require('../../js/core/card/sequence')
const { MAX_PRESETS, MAX_BUFFS } = require('../../js/core/card/presets')
const { create, step, FIRE, FPS } = require('../../js/core/game')
const { setupPractice, loadPreset, placeDummy } = require('../../js/core/practice')
const { UNIT } = require('../../js/core/fixed')
const { sprite } = require('../../js/art')
const rules = require('../../js/config/cardRules')
const types = require('../../js/config/cardTypes')
const rarities = require('../../js/config/rarities')

// 复用游戏精灵的像素色块，浏览器不需要加载微信运行环境。
function pixels(icon, color) {
  const rects = []
  sprite({ fillRect(x, y, w, h) { rects.push([x, y, w, h, this.fillStyle]) } }, icon, 0, 0, 1, color)
  return rects
}

function library() {
  const cards = catalog.pool.map(id => {
    const { name, color, type, icon, rarity, maxLevel, detail, sequenceTip } = catalog.cards[id]
    const { description, commands } = cardLevel(id, 1)
    const link = type === 'trigger' && commands.build.find(cmd => cmd.id.startsWith('on'))
    const rate = link ? `，后续弹丸伤害 ${link.params.damageRate / 100}%` : ''
    return { id, name, color, type, rarity: rarities[rarity], maxLevel, detail: (sequenceTip || detail || description) + rate,
      description: sequenceTip || description, pixels: pixels(icon, color) }
  })
  return { cards, types, maxSlots: MAX_SEQUENCE, maxBuffs: MAX_BUFFS, maxLinks: MAX_LINKS, maxDecks: MAX_PRESETS,
    hero: pixels('hero'), dummy: pixels('dummy', '#cd8650'), splashRadius: rules.splashRadius }
}

const pos = n => Math.round(n / UNIT)

function preview(slots, buffs) {
  const s = setupPractice(create(1), FPS)
  loadPreset(s, { slots, buffs })
  s.practice.critEvery = 0
  placeDummy(s, 229, 62)
  placeDummy(s, 229, 98)
  const { rounds, volleys } = s.deck.sequence
  const plan = rounds.map(index => {
    const groups = []
    while (true) {
      const { spells, link } = volleys[index]
      groups.push({ spells: spells.map(spell => spell.slots), trigger: link && link.id })
      if (!link) return groups
      index = link.next
    }
  })
  const frames = []
  for (let i = 0; i < FPS * 5; i++) {
    step(s, [[0, 0, 127, 0, FIRE]])
    frames.push({
      round: (s.players[0].casts - 1) % rounds.length,
      shots: s.shots.filter(b => !b.ray).map(b => [
        pos(b.x), pos(b.y), volleys[b.volley].spells[b.branch].base, b.radius, !!b.child
      ]),
      targets: s.rooms[0].enemies.map(e => [
        pos(e.x), pos(e.y), e.hp, e.hit, !!e.frozen, !!e.burn, !!e.infect, e.stunUntil > s.frame
      ]),
      traces: s.traces.map(f => [f.kind, pos(f.x), pos(f.y), pos(f.endX), pos(f.endY), f.radius]),
      floats: s.practice.floats.map(f => [pos(f.x) + f.lane * 8, pos(f.y), f.amount, s.frame - f.frame])
    })
  }
  return { plan, frames, fps: FPS, hits: s.practice.hits, total: s.practice.total, kills: s.kills }
}

module.exports = { library, preview }
