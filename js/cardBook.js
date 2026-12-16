const { catalog, levelText, SLOT_TYPES } = require('./core/card/catalog')
const { slotOf } = require('./core/card/deck')
const types = require('./config/cardTypes')
const { INK, GOLD, PAPER, ICE, box, text, panel, glow, sprite } = require('./art')

const PAGE_SIZE = 9
const groups = Object.keys(types).map(type => ({
  type, ...types[type], ids: catalog.pool.filter(id => catalog.cards[id].type === type)
})).filter(group => group.ids.length)

function openBook(tab = 0, page = 0) {
  const group = groups[tab]
  const ids = group.ids.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
  return { tab, page, ids, selected: ids[0] }
}

function bookForCard(id) {
  const tab = groups.findIndex(group => group.ids.includes(id))
  if (tab < 0) return openBook()
  const page = Math.floor(groups[tab].ids.indexOf(id) / PAGE_SIZE)
  return { ...openBook(tab, page), selected: id }
}

// 均分长句，优先在标点后换行，避免句号挤到下一行行首。
function wrapDetail(value) {
  const lines = []
  while (value.length > 14) {
    const rows = Math.ceil(value.length / 14)
    let end = Math.ceil(value.length / rows)
    const stop = Math.max(value.lastIndexOf('。', 13), value.lastIndexOf('，', 13)) + 1
    if (stop >= end - 2 && value.length - stop <= (rows - 1) * 14) end = stop
    if (/[。，]/.test(value[end])) end += end < 14 ? 1 : -1
    lines.push(value.slice(0, end))
    value = value.slice(end)
  }
  return lines.concat(value)
}

function details(view, id, t, deck) {
  const c = view.c
  const card = catalog.cards[id]
  const { color, icon, name, type, maxLevel, weight } = card
  const level = deck && deck.levels[id] || 0
  const description = levelText(id, Math.max(1, level))
  panel(c, 237, 64, 150, 148, '#201c34', color)
  panel(c, 240, 67, 144, 142, '#17162b', '#403553')
  glow(c, 312, 91, 41, color + '88')
  for (const side of [-1, 1]) {
    box(c, 312 + side * 42 - 14, 91, 28, 1, '#654d70')
    box(c, 311 + side * 28, 90, 3, 3, color)
  }
  sprite(c, icon, 312, 91 + Math.round(Math.sin(t / 22)), 4, color)
  text(c, name, 312, 120, 14, PAPER, 'center', true)
  text(c, `${types[type].label}  ·  最高 ${maxLevel} 级`, 312, 136, 9, types[type].color)
  const lines = wrapDetail(card.detail || description)
  lines.forEach((line, i) => text(c, line, 312, 153 + i * 12, 9, '#dcd7ee'))
  if (deck) {
    const full = level >= maxLevel
    const slot = slotOf(id)
    const old = !level && slot >= 0 && deck.slots[slot]
    if (level) view.button('subtract', '−', 244, 185, 38, false, 20)
    // 同槽已有其他技能时，「+」会替换它。
    if (old) text(c, `替换 ${catalog.cards[old.id].name}`, 312, 196, 9, '#ff8a7a')
    else text(c, `LV. ${level}`, 312, 196, 10, ICE)
    if (!full) view.button('add', '+', 342, 185, 38, true, 20)
    else text(c, '已满', 361, 196, 9, GOLD)
  } else {
    box(c, 252, 187, 120, 1, '#423753')
    text(c, `宝箱掉落   ·   基础权重 ${weight}`, 312, 198, 8, '#b8acc9')
  }
}

function drawBook(view, book, t, deck) {
  const c = view.c
  const group = groups[book.tab]
  box(c, -view.margin, 0, 400 + 2 * view.margin, 224, '#100f21ef')
  if (deck) {
    view.button('done', '完成', 13, 6, 48, true, 21)
    view.button('emptyDeck', '清空', 69, 6, 48, false, 21)
    text(c, group.type === 'passive' ? '玩家被动' : '武器配卡', 176, 18, 14, PAPER, 'center', true)
    text(c, `技能 ${deck.slots.filter(Boolean).length} / ${SLOT_TYPES.length}  ·  被动 ${deck.passives.length}`, 262, 18, 10, GOLD)
  } else {
    view.button('back', '‹ 返回', 13, 6, 48, false, 21)
    sprite(c, 'gem', 134, 18)
    text(c, '卡牌图鉴', 177, 18, 15, PAPER, 'center', true)
    text(c, `可掉落 ${catalog.pool.length} 张`, 248, 18, 9, GOLD)
  }
  const tabWidth = Math.floor(375 / groups.length)
  groups.forEach(({ label, color, ids }, i) => {
    const x = 13 + i * tabWidth
    const active = book.tab === i
    panel(c, x, 35, tabWidth - 4, 22, active ? color : '#26223c', active ? color : '#554662')
    box(c, x + 7, 44, 4, 4, active ? INK : color)
    text(c, `${label} ${ids.length}`, x + tabWidth / 2 + 2, 46, 10, active ? INK : PAPER, 'center', true)
    view.buttons.push({ id: `tab:${i}`, x, y: 33, w: tabWidth - 3, h: 26 })
  })
  const pages = Math.ceil(group.ids.length / PAGE_SIZE)
  const rows = Math.max(2, Math.ceil(book.ids.length / 3))
  const h = Math.floor((pages > 1 ? 127 : 153) / rows) - 5
  book.ids.forEach((id, i) => {
    const x = 13 + i % 3 * 73
    const y = 64 + Math.floor(i / 3) * (h + 5)
    const active = book.selected === id
    const card = catalog.cards[id]
    panel(c, x, y, 68, h, active ? '#37304b' : '#211e34', active ? group.color : '#504462')
    if (active) {
      box(c, x + 2, y + 3, 2, h - 6, group.color)
      glow(c, x + 34, y + h / 2, 29, card.color + '45')
    }
    sprite(c, card.icon, x + 34, y + h / 2 - 7, h > 50 ? 3 : 2, card.color)
    if (deck && deck.levels[id]) text(c, `Lv${deck.levels[id]}`, x + 64, y + 8, 8, ICE, 'right', true)
    text(c, card.name, x + 34, y + h / 2 + (h > 50 ? 16 : 11), 10, active ? PAPER : '#d3cce3')
    view.buttons.push({ id: `inspect:${id}`, x, y, w: 68, h })
  })
  if (pages > 1) {
    if (book.page) view.button('prev', '上一页', 13, 191, 58, false, 19)
    if (book.page < pages - 1) view.button('next', '下一页', 169, 191, 58, false, 19)
    text(c, `${book.page + 1} / ${pages}`, 120, 201)
  }
  details(view, book.selected, t, deck)
}

function drawPresets(view, presets, page) {
  const c = view.c
  const start = page * 4
  box(c, -view.margin, 0, 400 + 2 * view.margin, 224, '#100f21ef')
  view.button('done', '返回', 12, 7, 46, false, 20)
  text(c, '武器牌组', 200, 17, 15, GOLD, 'center', true)
  view.button('freeDeck', '清空配卡', 321, 7, 67, false, 20)
  text(c, '基础 · 修饰 · 数量 · 触发各占一槽  ·  被动另计', 200, 39, 9, ICE)
  presets.slice(start, start + 4).forEach(({ name, slots, buffs }, i) => {
    const y = 51 + i * 35
    panel(c, 12, y, 376, 31, '#211e34', '#655578')
    text(c, name, 20, y + 10, 10, PAPER, 'left', true)
    text(c, `玩家被动 ×${new Set(buffs).size}`, 20, y + 22, 8, types.passive.color, 'left')
    // 预设里重复的卡表示等级。
    Array.from(new Set(slots)).forEach((id, j) => {
      const card = catalog.cards[id]
      const level = slots.filter(n => n === id).length
      const x = 151 + j * 22
      sprite(c, card.icon, x, y + 14, 1, card.color)
      box(c, x - 5, y + 23, 10, 2, types[card.type].color)
      if (level > 1) text(c, String(level), x + 8, y + 18, 7, GOLD, 'center', true)
    })
    view.buttons.push({ id: `preset:${start + i}`, x: 12, y, w: 376, h: 31 })
  })
  if (!presets.length) text(c, '请在 Web 牌组工坊中添加预设', 200, 107, 11, PAPER)
  if (page) view.button('prev', '上一页', 12, 194, 56, false, 19)
  if (presets.length > start + 4) view.button('next', '下一页', 332, 194, 56, false, 19)
  text(c, '切换牌组会替换当前练习配卡', 200, 204, 9, '#b8acc9')
}

module.exports = { drawBook, openBook, bookForCard, drawPresets }
