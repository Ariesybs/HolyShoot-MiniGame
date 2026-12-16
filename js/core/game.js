const { UNIT, px, vector, distance2 } = require('./fixed')
const { generate, reinforce, randomSource, WIDTH, HEIGHT, FLOORS, DOORS, DIRS, point } = require('./dungeon')
const { catalog, drawCards, upgradeCost, SLOT_TYPES } = require('./card/catalog')
const { compileDeck, acquireCard, upgradeSlot, equipDeck } = require('./card/deck')
const { validatePresets, compilePreset } = require('./card/presets')
const { near, nearest, blocked, cast, advanceShots } = require('./projectiles')
const { updateEnemies } = require('./enemy/ai')
const { practiceTick, practiceClear } = require('./practice')
const { expireFloats } = require('./hits')
const { updateCoins, bankCoins } = require('./coins')
const rules = require('../config/cardRules')
const presets = validatePresets(require('../config/decks'))
const starter = presets.decks.find(d => d.name === presets.starter)

const FPS = 30
const FIRE = 1
const DASH = 2
const USE = 4
const PICK = [8, 16]
const REFRESH = 32
const EXCHANGE = 64
const DRAFT_READY = 18
const CHOICE_LIMIT = rules.choiceSeconds * FPS
const CARD_FX = rules.revealFrames
// 输入：[移动 x, 移动 y, 瞄准 x, 瞄准 y, 按键位, 升级技能槽（0 为无，1～4 对应槽位）]
const IDLE = [0, 0, 0, 0, 0, 0]
const UPGRADE = 5
const gates = DOORS.map(([x, y], dir) => ({ ...point(x, y), dir, type: 'door' }))
const clamp = (x, lo, hi) => Math.max(lo, Math.min(x, hi))

function validInput(v) {
  return Array.isArray(v) && v.length === IDLE.length && v.every((n, i) => Number.isInteger(n) &&
    (i === 4 ? n >= 0 && n <= 127 : i === UPGRADE ? n >= 0 && n <= SLOT_TYPES.length : Math.abs(n) <= 127))
}

function enter(s, id, from) {
  s.room = id
  const room = s.rooms[id]
  room.visited = true
  bankCoins(s)
  s.coins = []
  s.shots = []
  s.traces = []
  s.hazards = []
  s.floats = []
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
    seed: seed >>> 0, frame: 0, floor: 1, status: 'playing', kills: 0, hits: 0,
    rooms: generate(seed, 1, count), players: [],
    deck: compileDeck(), coins: [],
    draft: null, drafts: 0, lastLoot: '', lootUntil: 0, upgraded: null
  }
  for (let i = 0; i < count; i++) {
    s.players.push({ hp: 6, maxHp: 6, aim: point(1, 0), cool: 0, roll: point(0, 0),
      casts: 0, drainHits: 0, shield: 0, mx: 0, my: 0, coins: 0, buffs: { ...s.deck.buffs } })
  }
  enter(s, 0)
  return s
}

function createAdventure(seed, count = 1, initial = starter) {
  const s = create(seed, count)
  if (initial) equipDeck(s, compilePreset(initial.slots, initial.buffs))
  return s
}

// 宝箱在清场（秘藏为进入）时自动打开，不能手动交互。
function nearby(s, p) {
  const room = s.rooms[s.room]
  if (!room.clear || !p.hp) return
  return room.items.find(item => item.type !== 'chest' && near(p, item, 22)) ||
    gates.find(g => room.links[g.dir] >= 0 && near(p, g, 22))
}

// 已清场房间里的宝箱直接进入选牌。联机由存活玩家按编号轮流选牌。
function offerCards(s, room) {
  const chest = room.items.find(item => item.type === 'chest')
  if (!room.clear || !chest || s.draft) return
  const count = s.players.length
  let owner = s.drafts % count
  for (let i = 0; i < count && !s.players[owner].hp; i++) owner = (owner + 1) % count
  s.drafts++
  const rand = randomSource(s.seed ^ Math.imul(s.floor, 0x85ebca6b) ^ s.room)
  const cards = drawCards(rand, s.deck.levels, chest.cards, undefined, s.players[owner].buffs.luck)
  s.draft = { cards, owner, opened: s.frame, presentedAt: s.frame, refreshes: 0, selected: -1, chosenAt: 0 }
}

function canRefreshDraft(s) {
  const draft = s.draft
  return !!draft && draft.selected < 0 && catalog.pool.some(id =>
    !draft.cards.includes(id) && (s.deck.levels[id] || 0) < catalog.cards[id].maxLevel)
}

function updateDraft(s, room, inputs) {
  const draft = s.draft
  if (draft.selected >= 0) {
    if (s.frame - draft.chosenAt >= CARD_FX) s.draft = null
    return
  }
  const flags = (inputs[draft.owner] || IDLE)[4]
  const expired = s.players.length > 1 && s.frame - draft.opened >= CHOICE_LIMIT
  if (!expired && s.frame - draft.presentedAt < DRAFT_READY) return
  let index = expired || flags & EXCHANGE ? 2 : PICK.findIndex(bit => flags & bit)
  if (index < 0) {
    const player = s.players[draft.owner]
    if (!(flags & REFRESH) || player.coins < rules.draftRefreshCost || !canRefreshDraft(s)) return
    const rand = randomSource(s.seed ^ Math.imul(s.floor, 0x85ebca6b) ^ s.room ^
      Math.imul(draft.refreshes + 1, 0x9e3779b1))
    draft.cards = drawCards(rand, s.deck.levels, [null, null], undefined, player.buffs.luck, draft.cards)
    player.coins -= rules.draftRefreshCost
    draft.refreshes++
    draft.presentedAt = s.frame
    return
  }
  const card = draft.cards[index]
  if (index < 2 && (!card || (s.deck.levels[card] || 0) >= catalog.cards[card].maxLevel)) return
  draft.selected = index
  draft.chosenAt = s.frame
  if (index === 2) {
    s.players[draft.owner].coins += rules.draftExchangeGold
    s.lastLoot = 'exchange'
  } else {
    const card = draft.cards[index]
    acquireCard(s, card)
    s.lastLoot = card
  }
  room.items = room.items.filter(i => i.type !== 'chest')
  s.lootUntil = s.frame + CARD_FX + 60
}

function interact(s, item) {
  const room = s.rooms[s.room]
  if (item.type === 'door') {
    enter(s, room.links[item.dir], (item.dir + 2) % 4)
    offerCards(s, s.rooms[s.room])
    return
  }
  if (item.type === 'portal') {
    if (s.floor === FLOORS) {
      s.status = 'won'
      return
    }
    s.rooms = generate(s.seed, ++s.floor, s.players.length)
    enter(s, 0)
  } else {
    if (s.players.every(p => p.hp === p.maxHp)) return
    room.items = room.items.filter(i => i !== item)
  }
  for (const p of s.players) p.hp = Math.min(p.maxHp, p.hp + 2)
  s.lastLoot = item.type
  s.lootUntil = s.frame + 60
}

// 花自己钱包里的钱升级共享武器的一个技能槽；练习场免费。按玩家编号依次结算。
function upgrade(s, p, slot) {
  const entry = s.deck.slots[slot]
  if (!entry) return
  const cost = upgradeCost(entry.id, entry.level)
  if (!cost || (!s.practice && p.coins < cost)) return
  if (!upgradeSlot(s, slot)) return
  if (!s.practice) p.coins -= cost
  s.upgraded = { player: s.players.indexOf(p), id: entry.id, level: entry.level + 1, frame: s.frame }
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
  const { x, y } = p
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
  // 记录本帧位移，供敌人预判瞄准。
  p.mx = p.x - x
  p.my = p.y - y
}

function step(s, inputs) {
  if (s.status !== 'playing') return
  s.frame++
  if (s.practice) practiceTick(s)
  if (s.traces.length) s.traces = s.traces.filter(fx => fx.until > s.frame)
  expireFloats(s)
  const room = s.rooms[s.room]
  // 升级随时可用（包括选牌期间），同一帧多人升级按玩家编号依次结算。
  s.players.forEach((p, i) => {
    const slot = (inputs[i] || IDLE)[UPGRADE]
    if (slot) upgrade(s, p, slot - 1)
  })
  // 选牌期间仍按帧收发输入，但暂停场内行动和切房，只有选牌者能确认。
  if (s.draft) return updateDraft(s, room, inputs)
  let action
  for (let i = 0; i < s.players.length; i++) {
    const p = s.players[i]
    if (!p.hp) continue
    const input = inputs[i] || IDLE
    playerTurn(s, room, p, input)
    if (!action && input[4] & USE) action = nearby(s, p)
  }
  // 同帧交互按玩家编号裁决，每帧至多一次，切房后不再更新旧房间。
  if (action) return interact(s, action)
  advanceShots(s, room)
  if (s.practice) return practiceClear(s)
  updateEnemies(s, room)
  updateCoins(s, room)
  if (s.players.every(p => !p.hp)) {
    s.status = 'lost'
    return
  }
  if (room.clear) return
  reinforce(s, room)
  if (!room.pending && !room.enemies.length) {
    s.shots = []
    s.hazards = []
    room.clear = true
    for (const p of s.players) {
      if (!p.hp) p.hp = 2
      if (p.buffs.clearHeal) p.hp = Math.min(p.maxHp, p.hp + p.buffs.clearHeal)
    }
    offerCards(s, room)
  }
}

module.exports = {
  create, createAdventure, presets, starter, step, nearby, validInput,
  IDLE, FIRE, DASH, USE, UPGRADE, FPS, PICK, REFRESH, EXCHANGE, DRAFT_READY, canRefreshDraft, CHOICE_LIMIT, CARD_FX
}
