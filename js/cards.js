const { FPS, CHOICE_LIMIT, CARD_FX } = require('./core/game')
const { catalog, cardLevel } = require('./core/card/catalog')
const rarities = require('./config/rarities')
const { INK, GOLD, PAPER, box, glow, sprite, hasSprite, text, panel } = require('./art')
const { cards } = catalog

function cardText(id, level) {
  return `${cards[id].name} · ${cardLevel(id, level).description}`
}

const clamp = n => Math.max(0, Math.min(1, n))
const ease = n => 1 - (1 - clamp(n)) ** 3

function face(c, key, level, footer) {
  const { name, rarity, color, icon } = cards[key]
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
  text(c, `${rarities[rarity]}  ·  LV. ${level}`, 0, -54, 8, color, 'center', true)
  sprite(c, icon, 0, -24, 3, color)
  text(c, name, 0, 6, 14, PAPER, 'center', true)
  text(c, cardLevel(key, level).description, 0, 24, 9, '#d5cbe2')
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
  const frame = s.frame + view.motionProgress(s, now)
  const elapsed = frame - d.opened
  const progress = picked ? clamp((frame - d.chosenAt) / CARD_FX) : 0
  const lift = ease(progress * 3)
  view.buttons = []
  c.save()
  c.globalAlpha = 1 - clamp((progress - 0.78) / 0.22)
  box(c, -view.margin, 0, 400 + 2 * view.margin, 224, '#0c0a1ce8')
  if (picked) burst(c, d.cards[d.selected], progress)
  text(c, picked ? '强化已生效' : '选择强化卡', 200, 22, 14, GOLD, 'center', true)
  for (const x of [143, 257]) sprite(c, 'gem', x, 22)
  d.cards.forEach((key, i) => {
    const active = i === d.selected
    const side = i ? 1 : -1
    const entry = picked ? 1 : ease((elapsed - i * 1.5) / 8)
    const x = 200 + side * 63 * (active ? 1 - lift : 1 + lift)
    const y = 112 + 32 * (1 - entry) - (active ? 5 * lift : 0)
    const size = active ? 1 + Math.sin(progress * Math.PI) * 0.1 : 1
    c.save()
    c.globalAlpha *= entry * (active ? 1 : 1 - lift)
    c.translate(x, y)
    c.scale(size * (0.7 + entry * 0.3), size)
    const footer = active ? '已获得' : mine ? `${i + 1}   选取` : `P${d.owner + 1} 选择中`
    face(c, key, (s.deck.levels[key] || 0) + (active ? 0 : 1), footer)
    c.restore()
    if (mine && !picked && entry > 0.8) {
      view.buttons.push({ id: `card${i}`, x: x - 53, y: y - 68, w: 106, h: 136 })
    }
  })
  let tip = '点击卡牌或按 1 / 2 选择'
  if (picked) tip = cardText(s.lastLoot, s.deck.levels[s.lastLoot])
  else if (s.players.length > 1) {
    const seconds = Math.max(1, Math.ceil((CHOICE_LIMIT - elapsed) / FPS))
    tip = `${mine ? '选一张，全队共享' : `等待 P${d.owner + 1} 选牌`}  ·  ${seconds} 秒后自动选左卡`
  }
  text(c, tip, 200, 202, 10, PAPER)
  c.restore()
}

module.exports = { cardText, drawDraft }
