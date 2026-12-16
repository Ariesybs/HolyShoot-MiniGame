const { catalog, cardLevel, SLOT_TYPES } = require('./catalog')
const { build, acquire, effects, multicastOf } = require('./effects')
const rules = require('../../config/cardRules')

// 装备（loadout）只保存卡牌 ID 与等级：
// - slots    四个武器技能槽，按 SLOT_TYPES 顺序（基础、修饰、数量、触发），空槽为 null
// - passives 玩家被动，按首次获得排序，不占技能槽
// 编译后的 deck 额外带有 levels（当前持有的卡 → 等级）、buffs（玩家属性）和 spells（每次施法的弹丸）。
const emptyLoadout = () => ({ slots: SLOT_TYPES.map(() => null), passives: [] })

function slotOf(id, source = catalog) {
  return SLOT_TYPES.indexOf(source.cards[id].type)
}

// 把一条效果指令写进武器：属性在编译期结算，发射样式与事件钩子按槽位顺序登记。
function apply(spell, cmd) {
  const def = effects[cmd.id]
  if (def.build) def.build(spell.stats, cmd.params, spell)
  if (def.fire) spell.fire.push(cmd)
  if (!def.listens) return
  const i = def.stack ? -1 : spell.hooks.findIndex(hook => hook.id === cmd.id)
  if (i < 0) spell.hooks.push(cmd)
  else spell.hooks[i] = cmd
}

// 第 1～min(level, stack) 级的效果依次生效。
function eachLevel(id, level, source, fn) {
  const { stack } = source.cards[id]
  for (let l = 1; l <= Math.min(level, stack); l++) fn(cardLevel(id, l, source).commands)
}

function compileDeck(loadout = emptyLoadout(), source = catalog) {
  const levels = {}
  const { moveSpeed, ...stats } = rules.base
  const buffs = { moveSpeed }
  for (const { id, level } of loadout.passives) {
    levels[id] = level
    eachLevel(id, level, source, commands => build(commands.spell, buffs))
  }
  const spell = { base: 0, stats: { ...stats }, fire: [], hooks: [] }
  let copies = 1
  let rate = 10000
  let bonus = 0
  for (const entry of loadout.slots) {
    if (!entry) continue
    const { id, level } = entry
    levels[id] = level
    bonus += level - 1
    if (source.cards[id].type === 'base') spell.base = id
    eachLevel(id, level, source, commands => {
      for (const cmd of commands.spell) {
        const count = multicastOf(cmd)
        if (count > 1) {
          copies = count
          rate = cmd.params.damageRate || 10000
        } else apply(spell, cmd)
      }
    })
  }
  // 技能等级的伤害加成在全部效果之后结算，向上取整，基础伤害很低时每次升级也有成长。
  if (bonus) {
    const boosted = Math.floor((spell.stats.damage * (10000 + rules.levelPower * bonus) + 9999) / 10000)
    spell.stats.damage = Math.min(1000000, boosted)
  }
  const spells = [spell]
  for (let i = 1; i < copies; i++) {
    spells.push({ ...spell, stats: { ...spell.stats }, fire: spell.fire.slice(), hooks: spell.hooks.slice(), rate })
  }
  return {
    slots: loadout.slots.map(entry => entry && { ...entry }),
    passives: loadout.passives.map(entry => ({ ...entry })),
    levels, buffs, spells
  }
}

/**
 * 获得一张卡后的装备与等级：
 * - 同一张卡：等级 +1（不超过上限）
 * - 同槽位的另一张武器卡：替换原卡，回到 1 级
 * - 被动：已持有则 +1 级，否则追加到被动列表
 */
function gain(deck, id, source = catalog) {
  const slots = deck.slots.map(entry => entry && { ...entry })
  const passives = deck.passives.map(entry => ({ ...entry }))
  const { maxLevel } = source.cards[id]
  const slot = slotOf(id, source)
  let entry = slot < 0 ? passives.find(e => e.id === id) : slots[slot]
  let replaced = 0
  if (entry && entry.id === id) entry.level = Math.min(maxLevel, entry.level + 1)
  else {
    if (entry) replaced = entry.id
    entry = { id, level: 1 }
    if (slot < 0) passives.push(entry)
    else slots[slot] = entry
  }
  return { loadout: { slots, passives }, level: entry.level, replaced }
}

// 练习场减少一级，降到 0 级时移除。
function lose(deck, id, source = catalog) {
  const slots = deck.slots.map(entry => entry && { ...entry })
  let passives = deck.passives.map(entry => ({ ...entry }))
  const slot = slotOf(id, source)
  const entry = slot < 0 ? passives.find(e => e.id === id) : slots[slot]
  if (entry && entry.id === id && !--entry.level) {
    if (slot < 0) passives = passives.filter(e => e !== entry)
    else slots[slot] = null
  }
  return { slots, passives }
}

function grantLevel(state, id, level, source) {
  const entry = cardLevel(id, level, source)
  if (entry) acquire(entry.commands.acquire, state.players)
}

function equip(state, deck) {
  state.deck = deck
  for (const p of state.players) p.buffs = { ...deck.buffs }
}

// 选卡获得：返回被替换的卡 ID（没有则为 0）。
function acquireCard(state, id, source = catalog) {
  const { loadout, level, replaced } = gain(state.deck, id, source)
  const before = state.deck.levels[id] || 0
  equip(state, compileDeck(loadout, source))
  if (level > before) grantLevel(state, id, level, source)
  return replaced
}

// 金钱升级第 slot 个武器技能槽，满级或空槽时返回 false。
function upgradeSlot(state, slot, source = catalog) {
  const entry = state.deck.slots[slot]
  if (!entry || entry.level >= source.cards[entry.id].maxLevel) return false
  const { loadout, level } = gain(state.deck, entry.id, source)
  equip(state, compileDeck(loadout, source))
  grantLevel(state, entry.id, level, source)
  return true
}

// 仅供开局或练习场恢复基础属性之后使用：逐级执行一次性效果（如生命上限）。
function equipDeck(state, deck, source = catalog) {
  equip(state, deck)
  for (const { id, level } of deck.slots.filter(Boolean).concat(deck.passives)) {
    for (let l = 1; l <= level; l++) grantLevel(state, id, l, source)
  }
}

// 发射一颗弹丸：主弹之后执行登记的发射样式，副弹总数受 maxSideShots 限制。
function fireSpell(spell, aim, emit, cast = 1) {
  const damage = spell.stats.damage
  emit(aim, damage)
  if (!spell.fire.length) return
  let remaining = rules.maxSideShots
  const ctx = {
    aim, damage, cast, sideCount: 0,
    emit(dir, amount) {
      if (remaining > 0) {
        remaining--
        emit(dir, amount)
      }
    }
  }
  for (const { id, params } of spell.fire) effects[id].fire(ctx, params)
}

module.exports = {
  emptyLoadout, slotOf, compileDeck, gain, lose, acquireCard, upgradeSlot, equipDeck, fireSpell
}
