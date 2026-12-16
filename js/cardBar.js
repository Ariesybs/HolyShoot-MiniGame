const { catalog, cardLevel } = require('./core/card/catalog')
const { INK, GOLD, PAPER, text, box, sprite, panel } = require('./art')

const PAGE_SIZE = 10
const STRIDE = 26
const SLOT = 24
const BAR_TOP = 190
const BAR_BOTTOM = 224

function tooltip(view, id, deck, practice, x, sequenced) {
  const c = view.c
  const { name, color, levels, sequenceTip, type } = catalog.cards[id]
  const level = deck.levels[id]
  const width = practice ? 168 : 126
  const left = Math.max(56, Math.min(344 - width, x - width / 2))
  panel(c, left, 152, width, 36, '#19172ef7', color)
  text(c, `${name}  Lv.${level}`, left + 8, 163, 10, color, 'left', true)
  text(c, type === 'passive' ? '玩家' : sequenced ? '牌序' : '武器', left + 111, 163, 8, '#b8acc9', 'right')
  const { description } = cardLevel(id, level)
  const prefix = level === 1 ? '' : levels.every(l => l.description === description) ? '每级：' : '本级：'
  text(c, sequenced && sequenceTip ? sequenceTip : prefix + description, left + 8, 178, 9, PAPER, 'left')
  // dismiss 先注册，编辑按钮后注册，后命中优先才能点到「编辑」
  view.buttons.push({ id: 'dismissCard', x: left, y: 152, w: width, h: 36 })
  if (practice) view.button('editHeld', '编辑', left + width - 43, 157, 38, true, 19)
}

function slotIcon(view, id, x, level, active, sequenced, passive) {
  const c = view.c
  const card = catalog.cards[id]
  panel(c, x - 11, 198, 22, 22, active ? '#49405c' : passive ? '#192c49' : sequenced ? '#2a2140' : '#211e34',
    active ? GOLD : passive ? '#81baff' : sequenced ? '#d7b56a' : '#655578')
  box(c, x - 7, 220, 14, 2, card.color)
  sprite(c, card.icon, x, 209, 2, card.color)
  if (level > 1) {
    const w = level < 10 ? 8 : 13
    box(c, x + 11 - w, 211, w, 9, INK)
    text(c, String(level), x + 10, 215, 8, GOLD, 'right', true)
  }
}

function drawCardBar(view, app, hint = '', color = '#b8acc9') {
  const { deck, practice, frame } = app.state
  const c = view.c
  view.barLayout = null
  if (!deck.slots.length) {
    text(c, hint, 200, 211, 9, color)
    return
  }

  const sequenced = !!(deck.sequence && deck.sequence.count)
  if (sequenced) {
    view.barDeck = null
    view.barIds = null
  } else if (view.barDeck !== deck) {
    view.barDeck = deck
    view.barIds = [...new Set(deck.slots)]
  }
  const list = sequenced ? deck.slots.slice(0, deck.sequence.count) : view.barIds
  const last = Math.floor((list.length - 1) / PAGE_SIZE)
  const page = Math.min(app.cardPage == null ? last : app.cardPage, last)
  const start = page * PAGE_SIZE
  const count = Math.min(PAGE_SIZE, list.length - start)
  const left = 200 - count * STRIDE / 2
  view.barLayout = {
    left, stride: STRIDE, start, count, page, sequenced, total: list.length,
    top: BAR_TOP, bottom: BAR_BOTTOM, right: left + count * STRIDE
  }

  // 整条底栏热区，避免点在图标缝隙时被左右摇杆抢走
  if (sequenced && practice) {
    view.buttons.push({ id: 'barStrip', x: left - 4, y: BAR_TOP, w: count * STRIDE + 8, h: BAR_BOTTOM - BAR_TOP })
  }

  if (page > 0) view.button(`barPage:${page - 1}`, '‹', 57, 199, 21, false, 18)
  if (page < last) view.button(`barPage:${page + 1}`, '›', 322, 199, 21, false, 18)

  const tip = app.cardTip && app.cardTip.until > frame ? app.cardTip : null
  const drag = app.drag && app.drag.active ? app.drag : null
  let anchor
  for (let i = 0; i < count; i++) {
    const index = start + i
    const id = list[index]
    const level = sequenced
      ? deck.slots.slice(0, index + 1).filter(n => n === id).length
      : deck.levels[id]
    const x = left + i * STRIDE + STRIDE / 2
    const active = tip && (sequenced ? tip.index === index : tip.id === id)
    const passive = catalog.cards[id].type === 'passive'
    if (drag && sequenced && drag.from === index) {
      panel(c, x - 11, 198, 22, 22, '#17152b', '#3a3348')
      box(c, x - 7, 220, 14, 2, '#3a3348')
    } else {
      slotIcon(view, id, x, level, active, sequenced, passive)
    }
    if (sequenced) view.buttons.push({ id: `seq:${index}`, x: x - SLOT / 2, y: BAR_TOP, w: SLOT, h: BAR_BOTTOM - BAR_TOP })
    else view.buttons.push({ id: `held:${id}`, x: x - 11, y: 198, w: 22, h: 26 })
    if (active) anchor = x
  }

  if (drag && sequenced) {
    const local = Math.max(0, Math.min(count - 1, drag.insert - start))
    const mark = left + local * STRIDE + STRIDE / 2
    box(c, mark - 13, 196, 26, 2, GOLD)
    box(c, mark - 13, 220, 26, 2, GOLD)
    box(c, mark - 13, 196, 2, 26, GOLD)
    box(c, mark + 11, 196, 2, 26, GOLD)
    const card = catalog.cards[deck.slots[drag.from]]
    c.save()
    c.globalAlpha = 0.92
    panel(c, drag.x - 12, drag.y - 12, 24, 24, '#49405c', GOLD)
    sprite(c, card.icon, drag.x, drag.y, 2, card.color)
    c.restore()
  }

  if (anchor != null) {
    tooltip(view, tip.id, deck, practice, anchor, sequenced && tip.index != null && tip.index < deck.sequence.count)
  } else if (hint) {
    const w = Math.min(278, hint.length * 9 + 16)
    panel(c, 200 - w / 2, 176, w, 16, '#17152be8', '#554664')
    text(c, hint, 200, 184, 9, color)
  } else if (practice && sequenced && !drag) {
    text(c, '按住拖动调换顺序', 200, 184, 8, '#8f84a3')
  }
}

function barInsertAt(view, x) {
  const layout = view.barLayout
  if (!layout || !layout.sequenced || !layout.count) return -1
  const { left, stride, start, count, total } = layout
  const i = x < left ? 0 : Math.floor((x - left) / stride)
  return Math.max(0, Math.min(total - 1, start + Math.min(count - 1, Math.max(0, i))))
}

function barIndexAt(view, x, y) {
  const layout = view.barLayout
  if (!layout || !layout.sequenced) return -1
  if (y < layout.top || y > layout.bottom) return -1
  if (x < layout.left - 4 || x > layout.right + 4) return -1
  return barInsertAt(view, x)
}

module.exports = { drawCardBar, barInsertAt, barIndexAt }