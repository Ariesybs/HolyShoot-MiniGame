const { catalog, cardLevel } = require('./catalog')
const { execute } = require('./effects')
const { compileSequence, MAX_SEQUENCE } = require('./sequence')
const rules = require('../../config/cardRules')

// 每次获得一张卡追加一个槽位。只在卡组改变时编译；重编译不能重复治疗。
// strict 仅用于工坊预设校验；局内与练习场用宽松模式，方便拖拽试验任意顺序。
function compileDeck(slots = [], source = catalog, ordered = 0, strict = false) {
  if (!Number.isInteger(ordered) || ordered < 0 || ordered > Math.min(MAX_SEQUENCE, slots.length)) {
    throw new Error(`顺序牌组最多 ${MAX_SEQUENCE} 格`)
  }
  const levels = {}
  const { moveSpeed, ...stats } = rules.base
  const buffs = { moveSpeed }
  const fire = []
  const tokens = []
  for (let slot = 0; slot < slots.length; slot++) {
    const id = slots[slot]
    const level = (levels[id] || 0) + 1
    const { commands } = cardLevel(id, level, source)
    levels[id] = level
    const { type, name } = source.cards[id]
    if (type === 'passive') {
      execute(commands.build, buffs)
      continue
    }
    if (slot < ordered) {
      tokens.push({ slot, id, type, name, commands })
      continue
    }
    // 自由配卡和宝箱追加的武器卡强化整把武器，不改写已编排的轮次。
    execute(commands.build, stats)
    fire.push(...commands.fire)
  }
  const deck = { slots: slots.slice(), levels, stats, fire, buffs }
  if (ordered) {
    deck.sequence = compileSequence(tokens, stats, strict)
    deck.sequence.count = ordered
  }
  return deck
}

function acquireCard(state, id, source = catalog) {
  const deck = compileDeck(state.deck.slots.concat(id), source, state.deck.sequence && state.deck.sequence.count)
  const { commands } = cardLevel(id, deck.levels[id], source)
  execute(commands.acquire, state.players)
  state.deck = deck
  for (const p of state.players) p.buffs = { ...deck.buffs }
}

// 仅供开局或练习场恢复基础属性之后使用；先校验整套牌再执行一次性效果。
function equipDeck(state, deck) {
  state.deck = deck
  for (const p of state.players) p.buffs = { ...deck.buffs }
  const levels = {}
  for (const id of deck.slots) {
    levels[id] = (levels[id] || 0) + 1
    execute(cardLevel(id, levels[id]).commands.acquire, state.players)
  }
}

function fireDeck(deck, aim, emit, cast = 1) {
  const damage = deck.stats.damage
  emit(aim, damage)
  if (!deck.fire.length) return
  let remaining = rules.maxSideShots
  execute(deck.fire, {
    aim, damage, cast, sideCount: 0,
    emit(dir, amount) {
      if (remaining > 0) {
        remaining--
        emit(dir, amount)
      }
    }
  })
}

module.exports = { compileDeck, acquireCard, equipDeck, fireDeck }
