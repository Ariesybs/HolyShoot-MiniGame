const definitions = require('../../config/cards')
const rarities = require('../../config/rarities')
const types = require('../../config/cardTypes')
const rules = require('../../config/cardRules')
const { effects } = require('./effects')

const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key)
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max

function check(card, condition, field) {
  if (!condition) throw new Error(`卡牌 ${card.id} 配置错误：${field}`)
}

function compileLevel(card, level) {
  const commands = { build: [], acquire: [], fire: [] }
  const values = {}
  card.effects.forEach(({ id, params }, index) => {
    check(card, typeof id === 'string' && owns(effects, id), `未知效果 ${id}`)
    const effect = effects[id]
    const names = Object.keys(effect.params)
    check(card, params && Object.keys(params).length === names.length, `${id} 参数数量`)
    const resolved = {}
    for (const name of names) {
      const raw = params[name]
      if (Array.isArray(raw)) check(card, raw.length === card.maxLevel, `${id}.${name} 等级数量`)
      const value = Array.isArray(raw) ? raw[level - 1] : raw
      check(card, int(value, 1, effect.params[name]), `${id}.${name} 第 ${level} 级`)
      resolved[name] = value
      values[`${index}.${name}`] = value
    }
    check(card, !effect.valid || effect.valid(resolved), `${id} 参数组合`)
    commands[effect.event].push({ id, params: resolved })
  })
  const description = card.description.replace(/\{([^}]+)\}/g, (_, key) => {
    check(card, owns(values, key), `描述引用 ${key}`)
    return values[key]
  })
  return { commands, description }
}

function compileCatalog(rows) {
  const { base, minInterval, maxSideShots, choiceSeconds, revealFrames } = rules
  if (!base || !int(base.damage, 1, 1000000) || !int(base.interval, 1, 600) ||
      !int(base.moveSpeed, 1, 4096) || !int(base.shotSpeed, 1, 4096) ||
      !int(minInterval, 1, base.interval) || !int(maxSideShots, 2, 64) || maxSideShots % 2 ||
      !int(rules.maxPlayerShots, 1, 2048) || !int(rules.maxChildrenPerFrame, 1, rules.maxPlayerShots) ||
      !int(rules.shotLife, 1, 600) || !int(rules.freezeFrames, 1, 600) ||
      ![rules.splashRadius, rules.chainRadius, rules.gravityRadius].every(n => int(n, 1, 512)) ||
      !int(choiceSeconds, 1, 600) || !int(revealFrames, 1, 600)) {
    throw new Error('卡牌全局规则配置错误：检查 cardRules.js 的整数范围和弹道上限')
  }
  const cards = {}
  const ids = []
  const combat = []
  for (const card of rows.slice().sort((a, b) => a.id - b.id)) {
    const { id, weight, maxLevel } = card
    check(card, int(id, 1, 0x7fffffff) && !cards[id], 'ID 无效或重复')
    check(card, int(weight, 0, 1000000) && int(maxLevel, 0, 100), '权重或等级上限')
    check(card, owns(types, card.type), '类型')
    check(card, owns(rarities, card.rarity) && Array.isArray(card.tags) &&
      card.tags.every(tag => typeof tag === 'string' && tag.length), '稀有度或标签')
    for (const key of ['name', 'description', 'type', 'icon', 'animation', 'color']) {
      check(card, typeof card[key] === 'string' && card[key].length, key)
    }
    check(card, /^#[0-9a-f]{6}$/i.test(card.color), '颜色')
    check(card, Array.isArray(card.effects) && card.effects.length, '效果列表')
    const levels = Array.from({ length: maxLevel || 1 }, (_, i) => compileLevel(card, i + 1))
    cards[id] = { ...card, levels }
    ids.push(id)
    // 只将影响模拟的内容纳入指纹，允许客户端独立更换卡面。
    combat.push({ id, type: card.type, weight, maxLevel, rarity: card.rarity, levels: levels.map(l => l.commands) })
  }
  // 当前游戏保证任何一局都能二选一，不能让有限级卡全满后卡住。
  if (combat.filter(c => c.weight && !c.maxLevel).length < 2) {
    throw new Error('宝箱至少需要两张有权重且不限级的卡牌')
  }
  return { cards, ids, pool: ids.filter(id => cards[id].weight > 0), combat: { rules, cards: combat } }
}

const catalog = compileCatalog(definitions)

function cardLevel(id, level, source = catalog) {
  const card = source.cards[id]
  if (!Number.isSafeInteger(id) || !card || !Number.isSafeInteger(level) || level < 1 ||
      (card.maxLevel && level > card.maxLevel)) {
    throw new RangeError(`无效卡牌或等级：${id} / ${level}`)
  }
  return card.levels[card.maxLevel ? level - 1 : 0]
}

// 建层时加权无放回抽取；开箱时补抽满级卡位，有幸运加成则重抽两张。
function drawCards(rand, levels = {}, initial = [null, null], source = catalog, luck = 0) {
  const pool = source.pool.filter(id => {
    const { maxLevel } = source.cards[id]
    return !maxLevel || (levels[id] || 0) < maxLevel
  })
  function weightOf(id) {
    const { weight, rarity } = source.cards[id]
    if (!luck) return weight
    return weight * (rarity === 'common' ? 10000 : 10000 + luck)
  }
  // 幸运改变相对权重，使用该宝箱独立的随机流重抽；无幸运时保留建层结果。
  const choices = initial.map(id => !luck && pool.includes(id) ? id : null)
  for (let i = 0; i < choices.length; i++) {
    if (choices[i] !== null) continue
    const available = pool.filter(id => !choices.includes(id))
    const total = available.reduce((sum, id) => sum + weightOf(id), 0)
    let roll = rand(total)
    choices[i] = available.find(id => {
      roll -= weightOf(id)
      return roll < 0
    })
  }
  return choices
}

module.exports = { catalog, compileCatalog, cardLevel, drawCards }
