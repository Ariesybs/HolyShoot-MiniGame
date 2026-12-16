const { compileDeck, emptyLoadout, slotOf } = require('./deck')
const { catalog, SLOT_TYPES } = require('./catalog')
const types = require('../../config/cardTypes')

const MAX_PRESETS = 24
const MAX_BUFFS = 32

// 预设格式：slots 为武器卡、buffs 为被动卡，重复出现的次数即等级。
// 每类武器卡最多一种（各占一个技能槽），等级不超过上限。
function presetLoadout(slots, buffs = []) {
  if (!Array.isArray(slots) || slots.length > SLOT_TYPES.length * 9) throw new Error('武器卡列表无效')
  if (!Array.isArray(buffs) || buffs.length > MAX_BUFFS) throw new Error(`玩家被动最多 ${MAX_BUFFS} 级`)
  const loadout = emptyLoadout()
  slots.concat(buffs).forEach((id, i) => {
    if (!catalog.pool.includes(id)) throw new Error(`第 ${i + 1} 项不是可用卡牌`)
    const { maxLevel, name, type } = catalog.cards[id]
    const slot = slotOf(id)
    if ((slot < 0) !== (i >= slots.length)) {
      throw new Error(`「${name}」应放在${slot < 0 ? '玩家被动区' : '武器技能槽'}`)
    }
    let entry = slot < 0 ? loadout.passives.find(e => e.id === id) : loadout.slots[slot]
    if (entry && entry.id !== id) {
      throw new Error(`${types[type].label}槽只能放一张卡：「${catalog.cards[entry.id].name}」与「${name}」冲突`)
    }
    if (!entry) {
      entry = { id, level: 0 }
      if (slot < 0) loadout.passives.push(entry)
      else loadout.slots[slot] = entry
    }
    if (++entry.level > maxLevel) throw new Error(`「${name}」最高 ${maxLevel} 级`)
  })
  return loadout
}

function compilePreset(slots, buffs = []) {
  return compileDeck(presetLoadout(slots, buffs))
}

function validatePresets(data) {
  if (!data || !Array.isArray(data.decks) || data.decks.length > MAX_PRESETS) {
    throw new Error(`最多保存 ${MAX_PRESETS} 套牌组`)
  }
  const names = new Set()
  const decks = data.decks.map((item, i) => {
    const name = item && typeof item.name === 'string' && item.name.trim()
    if (!name || name.length > 12 || /[\x00-\x1f]/.test(name)) throw new Error(`第 ${i + 1} 套牌组名称应为 1～12 个字符`)
    if (names.has(name)) throw new Error(`名称重复：${name}`)
    names.add(name)
    try { presetLoadout(item.slots, item.buffs) } catch (e) { throw new Error(`${name}：${e.message}`) }
    return { name, slots: item.slots.slice(), buffs: (item.buffs || []).slice() }
  })
  if (data.starter !== null && !names.has(data.starter)) throw new Error('找不到指定的冒险初始牌组')
  return { starter: data.starter, decks }
}

module.exports = { validatePresets, compilePreset, presetLoadout, MAX_PRESETS, MAX_BUFFS }
