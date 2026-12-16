const { FPS, CHOICE_LIMIT, CARD_FX, DRAFT_READY, canRefreshDraft } = require('./core/game')
const { coinText } = require('./core/coins')
const rules = require('./config/cardRules')
const { catalog, levelText } = require('./core/card/catalog')
const { slotOf } = require('./core/card/deck')
const types = require('./config/cardTypes')
const { INK, GOLD, PAPER, box, glow, sprite, hasSprite, text, panel } = require('./art')
const { cards } = catalog

function cardText(id, level) {
  return `${cards[id].name} Lv.${level} · ${levelText(id, level)}`
}

// 选这张卡会发生什么：同卡升级、替换同槽技能、装入空槽或获得新被动。
function gainNote(deck, id) {
  const held = deck.levels[id] || 0
  if (held) return { label: `升级  Lv.${held} → ${held + 1}`, color: GOLD }
  const slot = slotOf(id)
  const old = slot >= 0 && deck.slots[slot]
  if (old) return { label: `替换 ${cards[old.id].name} Lv.${old.level}`, color: '#ff8a7a' }
  return { label: slot >= 0 ? `装入${types[cards[id].type].label}槽` : '新被动', color: '#9ee6c4' }
}

const clamp = n => Math.max(0, Math.min(1, n))
const ease = n => 1 - (1 - clamp(n)) ** 3
// 回弹缓动：略微越过终点再收回，用于卡牌翻开。
const back = n => {
  const t = clamp(n) - 1
  return 1 + 2.70158 * t ** 3 + 1.70158 * t ** 2
}
// 打开动画各阶段的起始帧与时长（逻辑帧，30 帧 = 1 秒）。
const OPEN = { veil: 6, flash: 14, title: [2, 8], card: [5, 10, 3] }

function face(c, key, level, footer, note) {
  const { name, type, color, icon } = cards[key]
  panel(c, -54, -67, 108, 139, INK, INK)
  panel(c, -53, -68, 106, 136, '#242039', color)
  panel(c, -49, -64, 98, 128, '#19192e', '#49415b')
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      box(c, side * 48 - 2, end * 63 - 2, 4, 4, color)
    }
    box(c, side * 32 - 9, -25, 18, 1, '#645879')
    box(c, side * 23 - 1, -26, 3, 3, color)
  }
  glow(c, 0, -24, 47, color + '88')
  text(c, `${types[type].label}  ·  LV. ${level}`, 0, -54, 8, types[type].color, 'center', true)
  sprite(c, icon, 0, -24, 3, color)
  text(c, name, 0, 4, 14, PAPER, 'center', true)
  text(c, levelText(key, level), 0, 20, 9, '#d5cbe2')
  if (note) text(c, note.label, 0, 31, 8, note.color, 'center', true)
  panel(c, -39, 39, 78, 18, color, color)
  text(c, footer, 0, 48, 9, INK, 'center', true)
}

const particles = {
  hearts(c, i, side, offset, r) {
    sprite(c, 'heart', 200 + side * (61 + i * 4), 154 + offset - r, 1 + i % 2)
  },
  wind(c, i, side, offset, r, progress, color) {
    box(c, 40 + (i * 53 + progress * 245) % 313, 108 + offset, 8 + i % 5 * 6, 2, color)
  },
  shards(c, i, side, offset, r, progress, color) {
    const dx = side * (54 + r * (0.35 + i % 3 / 5))
    box(c, 200 + dx, 108 + offset * r / 93, 5, 5, color)
    box(c, 200 + dx - side * 7, 108 + offset * r / 100, 3, 3, PAPER)
  },
  lightning(c, i, side, offset, r, progress) {
    const angle = i * Math.PI / 9 + progress * 4
    sprite(c, 'tempo', 200 + Math.cos(angle) * r, 108 + Math.sin(angle) * r * 0.8)
  },
  flames(c, i, side, offset, r) {
    sprite(c, 'flame', 200 + side * (42 + i * 4), 164 + offset - r * 0.85, 1 + i % 2)
  }
}

for (const id of catalog.ids) {
  const { icon, animation } = cards[id]
  if (!hasSprite(icon) || !Object.prototype.hasOwnProperty.call(particles, animation)) {
    throw new Error(`卡牌 ${id} 图标或动效不存在：${icon} / ${animation}`)
  }
}

// 仅用选中后经过的帧数绘制各卡牌粒子，不消耗地牢随机数。
function burst(c, key, progress) {
  const { color, animation } = cards[key]
  const r = ease(progress) * 119
  c.save()
  c.globalAlpha = 1 - clamp((progress - 0.52) * 2.2)
  glow(c, 200, 108, 145, color + 'aa')
  for (let i = 0; i < 18; i++) {
    const side = i % 2 ? 1 : -1
    const offset = (i * 37) % 131 - 65
    particles[animation](c, i, side, offset, r, progress, color)
  }
  c.restore()
}

function drawDraft(view, app, now) {
  const c = view.c
  const s = app.state
  const d = s.draft
  const mine = d.owner === app.slot
  const picked = d.selected >= 0
  const exchanged = d.selected === 2
  const frame = s.frame + view.motionProgress(s, now)
  const elapsed = frame - d.presentedAt
  const ready = s.frame - d.presentedAt >= DRAFT_READY
  const progress = picked ? clamp((frame - d.chosenAt) / CARD_FX) : 0
  const lift = ease(progress * 3)
  // 打开动画：遮罩淡入，中线闪光向两侧展开，标题落下，两张卡依次翻开弹起。
  const stage = (start, length) => picked ? 1 : clamp((elapsed - start) / length)
  view.buttons = []
  c.save()
  c.globalAlpha = 1 - clamp((progress - 0.78) / 0.22)
  c.save()
  c.globalAlpha *= ease(stage(0, OPEN.veil))
  box(c, -view.margin, 0, 400 + 2 * view.margin, 224, '#0c0a1ce8')
  c.restore()
  const flash = stage(0, OPEN.flash)
  if (flash < 1) {
    const spread = ease(flash)
    c.save()
    c.globalAlpha *= 1 - flash
    glow(c, 200, 112, 30 + 130 * spread, GOLD + '99')
    box(c, 200 - 190 * spread, 111, 380 * spread, 2, GOLD)
    c.restore()
  }
  if (exchanged) {
    glow(c, 200, 108, 60 + ease(progress) * 60, GOLD + '77')
    sprite(c, 'coin', 200, 98 - ease(progress) * 10, 4, GOLD)
    text(c, '+' + coinText(rules.draftExchangeGold), 200, 126, 16, GOLD, 'center', true)
  } else if (picked) burst(c, d.cards[d.selected], progress)
  const title = ease(stage(...OPEN.title))
  c.save()
  c.globalAlpha *= title
  c.translate(0, -12 * (1 - title))
  text(c, exchanged ? '金币已到账' : picked ? '强化已生效' : '选择强化卡', 200, 22, 14, GOLD, 'center', true)
  for (const x of [127, 273]) sprite(c, 'gem', x, 22)
  text(c, `P${d.owner + 1} · ${coinText(s.players[d.owner].coins)}`, 332, 22, 9, GOLD)
  c.restore()
  const [cardStart, cardLength, cardGap] = OPEN.card
  d.cards.forEach((key, i) => {
    const active = i === d.selected
    const side = i ? 1 : -1
    const entry = stage(cardStart + i * cardGap, cardLength)
    const x = 200 + side * 63 * (active ? 1 - lift : 1 + lift)
    const y = 112 + 24 * (1 - ease(entry)) - (active ? 5 * lift : 0)
    const size = active ? 1 + Math.sin(progress * Math.PI) * 0.1 : 1
    if (!entry) return
    c.save()
    c.globalAlpha *= clamp(entry * 3) * (active ? 1 : 1 - lift)
    c.translate(x, y)
    c.scale(size * Math.max(0.02, back(entry)), size)
    const footer = active ? '已获得' : mine ? '选取' : `P${d.owner + 1} 选择中`
    const available = key && (s.deck.levels[key] || 0) < cards[key].maxLevel
    if (active) face(c, key, s.deck.levels[key] || 1, footer)
    else if (available) face(c, key, (s.deck.levels[key] || 0) + 1, footer, gainNote(s.deck, key))
    else {
      panel(c, -53, -68, 106, 136, '#19192e', '#49415b')
      text(c, key ? '此卡已满级' : '暂无可选卡', 0, -8, 11, '#b8acc9')
      text(c, '可刷新或兑换金币', 0, 14, 8, GOLD)
    }
    c.restore()
    if (mine && !picked && available && ready && entry >= 1) {
      view.buttons.push({ id: `card${i}`, x: x - 53, y: y - 68, w: 106, h: 136 })
    }
  })
  if (!picked) {
    const refreshable = canRefreshDraft(s)
    const afford = s.players[d.owner].coins >= rules.draftRefreshCost
    const action = (id, label, x, enabled, color) => {
      panel(c, x, 188, 116, 20, enabled ? '#29233d' : '#181629', enabled ? color : '#49415b')
      text(c, label, x + 58, 198, 9, enabled ? color : '#847b95', 'center', true)
      if (mine && ready && enabled) view.buttons.push({ id, x, y: 188, w: 116, h: 20 })
    }
    action('refreshCards', refreshable ? `刷新 ${coinText(rules.draftRefreshCost)}${afford ? ' · R' : ' · 不足'}` : '无更多可选卡',
      78, refreshable && afford, '#9ee6c4')
    action('exchangeCards', `兑换 +${coinText(rules.draftExchangeGold)} · 3`, 206, true, GOLD)
  }
  let tip = '可选卡、花钱刷新，或兑换金币'
  if (exchanged) tip = `P${d.owner + 1} 获得 ${coinText(rules.draftExchangeGold)} · 未选择卡牌`
  else if (picked) tip = cardText(s.lastLoot, s.deck.levels[s.lastLoot])
  else if (s.players.length > 1) {
    const seconds = Math.max(1, Math.ceil((CHOICE_LIMIT - (frame - d.opened)) / FPS))
    tip = `${mine ? '你为全队选卡' : `等待 P${d.owner + 1} 选卡`} · ${seconds} 秒后兑换金币`
  }
  c.globalAlpha *= title
  text(c, tip, 200, 217, 9, PAPER)
  c.restore()
}

module.exports = { cardText, drawDraft }
