const definitions = require('../../config/cards')
const rarities = require('../../config/rarities')
const types = require('../../config/cardTypes')
const rules = require('../../config/cardRules')
const { effects } = require('./effects')

const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key)
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
// 武器技能槽按 cardTypes 中的顺序排列：基础、修饰、数量、触发。
const SLOT_TYPES = Object.keys(types).filter(type => types[type].slot)
const MAX_LEVEL = rules.upgradeCost.length + 1

function check(card, condition, field) {
  if (!condition) throw new Error(`卡牌 ${card.id} 配置错误：${field}`)
}

// 卡牌所占的槽由 type 决定，这里保证效果与槽位匹配。
function checkRoles(card) {
  const defs = card.effects.map(({ id }) => effects[id])
  check(card, defs.every(def => !def.multicast) || card.type === 'quantity', '多重施法效果只能用于数量卡')
  check(card, defs.filter(def => def.multicast).length <= 1, '一张卡最多一个多重施法效果')
  if (card.type === 'passive') {
    check(card, defs.every(def => !def.listens && !def.fire && !def.multicast),
      '被动卡只能使用属性或获得类效果')
  }
}

function compileLevel(card, level) {
  // spell 作用于武器（被动卡作用于玩家属性）；acquire 只在获得该等级时执行一次。
  const commands = { spell: [], acquire: [] }
  const values = {}
  card.effects.forEach(({ id, params }, index) => {
    check(card, typeof id === 'string' && owns(effects, id), `未知效果 ${id}`)
    const effect = effects[id]
    const names = Object.keys(effect.params)
    check(card, params && Object.keys(params).length === names.length, `${id} 参数数量`)
    const resolved = {}
    for (const name of names) {
      const raw = params[name]
      if (Array.isArray(raw)) check(card, raw.length === card.stack, `${id}.${name} 等级数量应等于 stack`)
      const value = Array.isArray(raw) ? raw[level - 1] : raw
      check(card, int(value, 1, effect.params[name]), `${id}.${name} 第 ${level} 级`)
      resolved[name] = value
      values[`${index}.${name}`] = value
    }
    check(card, !effect.valid || effect.valid(resolved), `${id} 参数组合`)
    commands[effect.acquire ? 'acquire' : 'spell'].push({ id, params: resolved })
  })
  const description = card.description.replace(/\{([^}]+)\}/g, (_, key) => {
    check(card, owns(values, key), `描述引用 ${key}`)
    return values[key]
  })
  return { commands, description }
}

function checkRules() {
  const { base, minInterval, maxSideShots, choiceSeconds, revealFrames, upgradeCost } = rules
  if (!base || !int(base.damage, 1, 1000000) || !int(base.interval, 1, 600) ||
      !int(base.moveSpeed, 1, 4096) || !int(base.shotSpeed, 1, 4096) ||
      !int(minInterval, 1, base.interval) || !int(maxSideShots, 2, 64) || maxSideShots % 2 ||
      !int(rules.maxPlayerShots, 1, 2048) || !int(rules.maxChildrenPerFrame, 1, rules.maxPlayerShots) ||
      !int(rules.shotLife, 1, 600) || !int(rules.freezeFrames, 1, 600) ||
      ![rules.splashRadius, rules.chainRadius, rules.gravityRadius, rules.magnetRadius].every(n => int(n, 1, 512)) ||
      !int(choiceSeconds, 1, 600) || !int(revealFrames, 1, 600) || !int(rules.critEvery, 0, 1000) ||
      !int(rules.levelPower, 0, 100000) || !int(rules.magnetSpeed, 1, 4096) ||
      !int(rules.coinChance, 0, 10000) || !int(rules.bossCoins, 0, 60) ||
      !int(rules.draftRefreshCost, 1, 1000000) || !int(rules.draftExchangeGold, 1, 1000000) ||
      !Array.isArray(upgradeCost) || !int(upgradeCost.length, 1, 8) ||
      !upgradeCost.every((n, i) => int(n, 1, 1000000) && (!i || n >= upgradeCost[i - 1]))) {
    throw new Error('卡牌全局规则配置错误：检查 cardRules.js 的整数范围、升级价格和掉金概率')
  }
}

function compileCatalog(rows) {
  checkRules()
  const cards = {}
  const ids = []
  const combat = []
  for (const row of rows.slice().sort((a, b) => a.id - b.id)) {
    const { id, weight, maxLevel } = row
    check(row, int(id, 1, 0x7fffffff) && !cards[id], 'ID 无效或重复')
    check(row, owns(types, row.type), '类型')
    const passive = row.type === 'passive'
    check(row, int(weight, 0, 1000000) && int(maxLevel, 1, MAX_LEVEL), `权重或等级上限（1～${MAX_LEVEL}）`)
    // 被动每一级都累加效果；武器卡前 stack 级累加效果，之后只提高伤害。
    check(row, passive ? row.stack === undefined : int(row.stack, 1, maxLevel), 'stack 应在 1～maxLevel，被动卡不填')
    const card = { ...row, stack: passive ? maxLevel : row.stack }
    check(card, owns(rarities, card.rarity) && Array.isArray(card.tags) &&
      card.tags.every(tag => typeof tag === 'string' && tag.length), '稀有度或标签')
    for (const key of ['name', 'description', 'type', 'icon', 'animation', 'color']) {
      check(card, typeof card[key] === 'string' && card[key].length, key)
    }
    check(card, /^#[0-9a-f]{6}$/i.test(card.color), '颜色')
    check(card, Array.isArray(card.effects) && card.effects.length, '效果列表')
    const levels = Array.from({ length: card.stack }, (_, i) => compileLevel(card, i + 1))
    checkRoles(card)
    cards[id] = { ...card, levels }
    ids.push(id)
    // 只将影响模拟的内容纳入指纹，允许客户端独立更换卡面。
    combat.push({ id, type: card.type, weight, maxLevel, stack: card.stack, rarity: card.rarity,
      levels: levels.map(l => l.commands) })
  }
  const pool = ids.filter(id => cards[id].weight > 0)
  // 最坏情况下四个技能槽和全部被动都已满级，剩余卡仍要够二选一。
  const passives = pool.filter(id => cards[id].type === 'passive').length
  if (pool.length - passives - SLOT_TYPES.length < 2) throw new Error('强化卡池中的武器卡太少，无法保证二选一')
  return { cards, ids, pool, combat: { rules, cards: combat } }
}

const catalog = compileCatalog(definitions)

// 第 level 级获得的效果；超过 stack 的等级只提供伤害加成，返回 null。
function cardLevel(id, level, source = catalog) {
  const card = source.cards[id]
  if (!Number.isSafeInteger(id) || !card || !Number.isSafeInteger(level) || level < 1 || level > card.maxLevel) {
    throw new RangeError(`无效卡牌或等级：${id} / ${level}`)
  }
  return level <= card.stack ? card.levels[level - 1] : null
}

// 卡面与提示文字：效果等级显示该级效果，之后显示伤害加成。
function levelText(id, level, source = catalog) {
  const entry = cardLevel(id, level, source)
  if (entry) return entry.description
  return `武器伤害 +${rules.levelPower / 100}%`
}

// 从 level 升到 level + 1 所需金币；已满级返回 0。
function upgradeCost(id, level, source = catalog) {
  return level >= source.cards[id].maxLevel ? 0 : rules.upgradeCost[level - 1]
}

// 选卡时加权无放回抽取，跳过已满级的卡；有幸运加成则用该宝箱独立的随机流重抽。
function drawCards(rand, levels = {}, initial = [null, null], source = catalog, luck = 0, excluded = []) {
  const pool = source.pool.filter(id => (levels[id] || 0) < source.cards[id].maxLevel)
  function weightOf(id) {
    const { weight, rarity } = source.cards[id]
    if (!luck) return weight
    return weight * (rarity === 'common' ? 10000 : 10000 + luck)
  }
  const choices = initial.map(id => !luck && pool.includes(id) ? id : null)
  for (let i = 0; i < choices.length; i++) {
    if (choices[i] !== null) continue
    const remaining = pool.filter(id => !choices.includes(id))
    const fresh = remaining.filter(id => !excluded.includes(id))
    const available = fresh.length ? fresh : remaining
    const total = available.reduce((sum, id) => sum + weightOf(id), 0)
    if (!total) continue
    let roll = rand(total)
    choices[i] = available.find(id => {
      roll -= weightOf(id)
      return roll < 0
    })
  }
  return choices
}

module.exports = { catalog, compileCatalog, cardLevel, levelText, upgradeCost, drawCards, SLOT_TYPES, MAX_LEVEL }
