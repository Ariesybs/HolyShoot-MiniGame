const { UNIT, px, vector, distance2 } = require('./fixed')
const { generate, randomSource, WIDTH, HEIGHT, FLOORS, DOORS, DIRS, point } = require('./dungeon')
const { drawCards } = require('./card/catalog')
const { compileDeck, acquireCard, equipDeck } = require('./card/deck')
const { validatePresets, compilePreset } = require('./card/presets')
const { near, nearest, blocked, hurt, shoot, cast, advanceShots } = require('./projectiles')
const { practiceTick, practiceClear } = require('./practice')
const rules = require('../config/cardRules')
const presets = validatePresets(require('../config/decks'))
const starter = presets.decks.find(d => d.name === presets.starter)

const FPS = 30
const FIRE = 1
const DASH = 2
const USE = 4
const PICK = [8, 16]
const CHOICE_LIMIT = rules.choiceSeconds * FPS
const CARD_FX = rules.revealFrames
const IDLE = [0, 0, 0, 0, 0]
const gates = DOORS.map(([x, y], dir) => ({ ...point(x, y), dir, type: 'door' }))
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))

function validInput(v) {
  return Array.isArray(v) && v.length === 5 &&
    v.every((n, i) => Number.isInteger(n) && (i === 4 ? n >= 0 && n <= 31 : Math.abs(n) <= 127))
}

function enter(s, id, from) {
  s.room = id
  const room = s.rooms[id]
  room.visited = true
  s.shots = []
  s.traces = []
  s.players.forEach((p, i) => {
    if (!room.clear) p.shield = p.buffs.shield || 0
    const offset = (2 * i + 1 - s.players.length) * 6
    let x = 144 + offset
    let y = 80
    if (from !== undefined) {
      const [dx, dy] = DIRS[from]
      x = 144 + dx * 124 + dy * offset
      y = 80 + dy * 60 + dx * offset
    }
    Object.assign(p, point(x, y), { safe: 35, dash: 0, hit: 0, reload: 0 })
  })
}

function create(seed, count = 1) {
  if (!Number.isInteger(count) || count < 1 || count > 4) throw new RangeError('players')
  const s = {
    seed: seed >>> 0, frame: 0, floor: 1, status: 'playing', kills: 0,
    rooms: generate(seed, 1, count), players: [],
    deck: compileDeck(),
    draft: null, lastLoot: '', lootUntil: 0
  }
  for (let i = 0; i < count; i++) {
    s.players.push({ hp: 6, maxHp: 6, aim: point(1, 0), cool: 0, roll: point(0, 0),
      casts: 0, drainHits: 0, shield: 0, buffs: { ...s.deck.buffs } })
  }
  enter(s, 0)
  return s
}

function createAdventure(seed, count = 1, initial = starter) {
  const s = create(seed, count)
  if (initial) equipDeck(s, compilePreset(initial.slots, initial.buffs))
  return s
}

function nearby(s, p) {
  const room = s.rooms[s.room]
  if (!room.clear || !p.hp) return
  return room.items.find(item => near(p, item, 22)) ||
    gates.find(g => room.links[g.dir] >= 0 && near(p, g, 22))
}

function openChest(s, item, owner) {
  const rand = randomSource(s.seed ^ Math.imul(s.floor, 0x85ebca6b) ^ s.room)
  const cards = drawCards(rand, s.deck.levels, item.cards, undefined, s.players[owner].buffs.luck)
  s.draft = { cards, owner, opened: s.frame, selected: -1, chosenAt: 0 }
}

function updateDraft(s, room, inputs) {
  const draft = s.draft
  if (draft.selected >= 0) {
    if (s.frame - draft.chosenAt >= CARD_FX) s.draft = null
    return
  }
  const flags = (inputs[draft.owner] || IDLE)[4]
  let index = PICK.findIndex(bit => flags & bit)
  if (index < 0) {
    if (s.players.length === 1 || s.frame - draft.opened < CHOICE_LIMIT) return
    index = 0
  }
  draft.selected = index
  draft.chosenAt = s.frame
  const card = draft.cards[index]
  acquireCard(s, card)
  room.items = room.items.filter(i => i.type !== 'chest')
  s.lastLoot = card
  s.lootUntil = s.frame + CARD_FX + 60
}

function interact(s, item, owner) {
  const room = s.rooms[s.room]
  if (item.type === 'door') {
    enter(s, room.links[item.dir], (item.dir + 2) % 4)
    return
  }
  if (item.type === 'portal') {
    if (s.floor === FLOORS) {
      s.status = 'won'
      return
    }
    s.rooms = generate(s.seed, ++s.floor, s.players.length)
    enter(s, 0)
  } else if (item.type === 'chest') {
    return openChest(s, item, owner)
  } else {
    if (s.players.every(p => p.hp === p.maxHp)) return
    room.items = room.items.filter(i => i !== item)
  }
  for (const p of s.players) p.hp = Math.min(p.maxHp, p.hp + 2)
  s.lastLoot = item.type
  s.lootUntil = s.frame + 60
}

function move(room, p, velocity) {
  const { x, y } = p
  p.x = clamp(x + velocity.x, px(5), px(WIDTH - 5))
  if (blocked(room, p, 5)) p.x = x
  p.y = clamp(y + velocity.y, px(5), px(HEIGHT - 5))
  if (blocked(room, p, 5)) p.y = y
}

function playerTurn(s, room, p, [mx, my, ax, ay, flags]) {
  for (const key of ['safe', 'cool', 'reload', 'hit']) {
    if (p[key]) p[key]--
  }
  const target = nearest(p, room.enemies)
  if (ax || ay) p.aim = vector(ax, ay, UNIT)
  else if (target && distance2(target, p)) p.aim = vector(target.x - p.x, target.y - p.y, UNIT)
  else if (mx || my) p.aim = vector(mx, my, UNIT)
  if (flags & DASH && !p.cool) {
    p.roll = mx || my ? vector(mx, my, px(6)) : vector(p.aim.x, p.aim.y, px(6))
    p.cool = Math.max(12, 36 - (p.buffs.dashCut || 0))
    p.safe = Math.max(p.safe, 10)
    p.dash = 6
  }
  if (p.dash) {
    p.dash--
    move(room, p, p.roll)
  } else {
    const stats = p.buffs
    const speed = stats.fullSpeed && p.hp === p.maxHp
      ? Math.floor(stats.moveSpeed * (10000 + stats.fullSpeed) / 10000) : stats.moveSpeed
    move(room, p, vector(mx, my, speed))
    if (flags & FIRE && !p.reload) cast(s, p)
  }
}

function enemyTurn(s, e) {
  if (e.hit) e.hit--
  const speed = (e.type === 'warden' ? 112 : 145) + 20 * s.floor
  const velocity = e.slow ? Math.floor(speed / 2) : speed
  if (e.slow) e.slow--
  if (e.frozen) {
    e.frozen--
    return
  }
  if (e.stunUntil > s.frame) return
  const target = nearest(e, s.players)
  if (!target) return
  const boss = e.type === 'warden'
  const aim = { x: target.x - e.x, y: target.y - e.y }
  // 幽灵能穿过石柱，弹幕不能；远程敌人定期逼近，避免隔墙僵持。
  if (e.type !== 'eye' || !near(e, target, 70) || s.frame % 150 < 60) {
    const v = vector(aim.x, aim.y, velocity)
    e.x += v.x
    e.y += v.y
  }
  if (near(e, target, boss ? 15 : 10)) hurt(target, 1)
  if (e.type !== 'wisp' && --e.cooldown <= 0) {
    e.cooldown = (boss ? 35 : 65) - 3 * s.floor
    shoot(s, e, aim, 580 + 50 * s.floor, 1, true)
    if (boss) {
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) shoot(s, e, { x: i, y: j }, 475, 1, true)
      }
    }
  }
}

function step(s, inputs) {
  if (s.status !== 'playing') return
  s.frame++
  if (s.practice) practiceTick(s)
  if (s.traces.length) s.traces = s.traces.filter(fx => fx.until > s.frame)
  const room = s.rooms[s.room]
  // 选牌期间仍按帧收发输入，但暂停场内行动和切房，只有开箱者能确认。
  if (s.draft) return updateDraft(s, room, inputs)
  let action
  let owner
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i]
    if (!p.hp) continue
    const input = inputs[i] || IDLE
    playerTurn(s, room, p, input)
    if (!action && input[4] & USE) {
      action = nearby(s, p)
      owner = i
    }
  }
  // 同帧交互按玩家编号裁决，每帧至多一次，切房后不再更新旧房间。
  if (action) return interact(s, action, owner)
  advanceShots(s, room)
  if (s.practice) return practiceClear(s)
  for (const e of room.enemies) enemyTurn(s, e)
  if (s.players.every(p => !p.hp)) s.status = 'lost'
  else if (!room.clear && !room.enemies.length) {
    room.clear = true
    s.shots = []
    for (const p of s.players) {
      if (!p.hp) p.hp = 2
      if (p.buffs.clearHeal) p.hp = Math.min(p.maxHp, p.hp + p.buffs.clearHeal)
    }
  }
}

module.exports = {
  create, createAdventure, presets, starter, step, nearby, validInput,
  IDLE, FIRE, DASH, USE, FPS, PICK, CHOICE_LIMIT, CARD_FX
}
