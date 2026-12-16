const { catalog, levelText, upgradeCost, SLOT_TYPES } = require('./core/card/catalog')
const { coinText } = require('./core/coins')
const types = require('./config/cardTypes')
const { INK, GOLD, PAPER, text, box, sprite, panel } = require('./art')

const muted = '#8f84a3'
const SLOT_W = 48
const STRIDE = 52
const LEFT = 200 - (STRIDE * SLOT_TYPES.length - (STRIDE - SLOT_W)) / 2
const TOP = 203
const HEIGHT = 19

const slotX = i => LEFT + i * STRIDE

// 升级价格与是否付得起；练习场免费。
function price(app, entry) {
  const cost = upgradeCost(entry.id, entry.level)
  if (!cost) return { cost, label: '满级', ok: false }
  if (app.state.practice) return { cost, label: '免费', ok: true }
  const coins = app.state.players[app.slot].coins
  return { cost, label: coinText(cost), ok: coins >= cost }
}

function tooltip(view, app, index, x) {
  const c = view.c
  const { deck, practice } = app.state
  const entry = deck.slots[index]
  const { id, level } = entry
  const { name, color, type } = catalog.cards[id]
  const width = 236
  const left = Math.max(56, Math.min(344 - width, x - width / 2))
  const { cost, label, ok } = price(app, entry)
  const y = TOP - 47
  panel(c, left, y, width, 42, '#19172ef7', color)
  text(c, `${name}  Lv.${level}`, left + 8, y + 10, 10, color, 'left', true)
  text(c, types[type].label, left + 172, y + 10, 8, types[type].color, 'right')
  text(c, levelText(id, level), left + 8, y + 22, 8, PAPER, 'left')
  text(c, cost ? '下一级：' + levelText(id, level + 1) : '已满级', left + 8, y + 33, 8, cost ? '#b8acc9' : GOLD, 'left')
  // dismiss 先注册，按钮后注册，后命中优先才能点到按钮
  view.buttons.push({ id: 'dismissCard', x: left, y, w: width, h: 42 })
  if (cost) view.button(`upgrade:${index}`, ok ? '升级 ' + label : label, left + width - 58, y + 3, 54, ok, 17)
  if (practice) view.button('editHeld', '编辑', left + width - 58, y + 22, 54, false, 17)
}

function slotPanel(view, app, i, active) {
  const c = view.c
  const entry = app.state.deck.slots[i]
  const type = types[SLOT_TYPES[i]]
  const x = slotX(i)
  if (!entry) {
    panel(c, x, TOP, SLOT_W, HEIGHT, '#151326d0', '#3e3650')
    text(c, type.label + '槽', x + SLOT_W / 2, TOP + 9, 7, '#5d5470')
    return
  }
  const card = catalog.cards[entry.id]
  panel(c, x, TOP, SLOT_W, HEIGHT, active ? '#49405c' : '#221e36', active ? GOLD : type.color)
  box(c, x + 2, TOP + HEIGHT - 2, SLOT_W - 4, 1, card.color)
  sprite(c, card.icon, x + 7, TOP + 9, 1, card.color)
  text(c, card.name, x + 14, TOP + 5, 7, PAPER, 'left', true)
  const { label, ok, cost } = price(app, entry)
  text(c, 'Lv' + entry.level, x + 14, TOP + 13, 6, GOLD, 'left', true)
  text(c, label, x + SLOT_W - 3, TOP + 13, 6, !cost ? GOLD : ok ? '#9ee6c4' : muted, 'right')
  if (ok) box(c, x + SLOT_W - 3, TOP + 2, 1, 1, '#9ee6c4')
}

function drawCardBar(view, app, hint = '', color = '#b8acc9') {
  const c = view.c
  const { frame } = app.state
  const tip = app.cardTip && app.cardTip.until > frame && app.state.deck.slots[app.cardTip.slot]
    ? app.cardTip : null
  for (let i = 0; i < SLOT_TYPES.length; i++) {
    slotPanel(view, app, i, tip && tip.slot === i)
    if (app.state.deck.slots[i]) {
      view.buttons.push({ id: `slot:${i}`, x: slotX(i), y: TOP - 4, w: SLOT_W, h: HEIGHT + 6 })
    }
  }
  if (tip) tooltip(view, app, tip.slot, slotX(tip.slot) + SLOT_W / 2)
  else if (hint) {
    const w = Math.min(252, hint.length * 8 + 16)
    panel(c, 200 - w / 2, TOP - 18, w, 13, '#17152be8', '#554664')
    text(c, hint, 200, TOP - 11, 8, color)
  }
}

// 被动显示在玩家右上角：每行三枚，超出向上排。ctx 已平移到玩家位置。
function drawPassives(c, deck) {
  deck.passives.forEach(({ id, level }, i) => {
    const card = catalog.cards[id]
    const x = 9 + (i % 3) * 9
    const y = -13 - Math.floor(i / 3) * 9
    box(c, x - 4, y - 4, 9, 9, INK)
    sprite(c, card.icon, x, y, 1, card.color)
    if (level > 1) text(c, String(level), x + 5, y + 3, 6, GOLD, 'center', true)
  })
}

module.exports = { drawCardBar, drawPassives, SLOT_TOP: TOP }
