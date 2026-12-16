const { compileDeck } = require('./deck')
const { catalog } = require('./catalog')
const { MAX_SEQUENCE } = require('./sequence')

const MAX_PRESETS = 24
const MAX_BUFFS = 16

function compilePreset(slots, buffs = []) {
  if (!Array.isArray(slots) || !slots.length || slots.length > MAX_SEQUENCE) {
    throw new Error(`请放入 1～${MAX_SEQUENCE} 张武器卡`)
  }
  if (!Array.isArray(buffs) || buffs.length > MAX_BUFFS) throw new Error(`玩家被动最多 ${MAX_BUFFS} 张`)
  const all = slots.concat(buffs)
  const levels = {}
  all.forEach((id, i) => {
    if (!catalog.pool.includes(id)) throw new Error(`第 ${i + 1} 格不是可用卡牌`)
    const { maxLevel, name, type } = catalog.cards[id]
    if ((type === 'passive') !== (i >= slots.length)) {
      throw new Error(`「${name}」应放在${type === 'passive' ? '玩家被动区' : '武器牌序区'}`)
    }
    levels[id] = (levels[id] || 0) + 1
    if (maxLevel && levels[id] > maxLevel) throw new Error(`「${name}」最多 ${maxLevel} 张`)
  })
  return compileDeck(all, catalog, slots.length, true)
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
    try { compilePreset(item.slots, item.buffs) } catch (e) { throw new Error(`${name}：${e.message}`) }
    return { name, slots: item.slots.slice(), buffs: (item.buffs || []).slice() }
  })
  if (data.starter !== null && !names.has(data.starter)) throw new Error('找不到指定的冒险初始牌组')
  return { starter: data.starter, decks }
}

module.exports = { validatePresets, compilePreset, MAX_PRESETS, MAX_BUFFS }
