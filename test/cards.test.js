const test = require('node:test')
const assert = require('node:assert/strict')
const definitions = require('../js/config/cards')
const { catalog, compileCatalog, cardLevel, levelText, drawCards } = require('../js/core/card/catalog')
const { compileDeck, acquireCard, fireSpell } = require('../js/core/card/deck')
const { define } = require('../js/core/card/effects')
const { create, step, FIRE, FPS } = require('../js/core/game')
const { setupPractice } = require('../js/core/practice')
const { cast, advanceShots } = require('../js/core/projectiles')
const { generate } = require('../js/core/dungeon')
const { openBook } = require('../js/cardBook')
const { checksum, combatHash, CARD_HASH, VERSION, start } = require('../js/core/sync')

function extend(changes) {
  return compileCatalog([...definitions, { ...definitions.find(c => c.id === 1001), id: 9001, ...changes }])
}
const loadout = (...slots) => ({ slots: slots.concat([null, null, null, null]).slice(0, 4), passives: [] })

test('新卡只需配置：前 stack 级按级累加效果，之后只加伤害；获得时的治疗只结算一次', () => {
  const source = extend({
    name: '共鸣', maxLevel: 3, stack: 2, description: '伤害 +{0.amount}，恢复 {1.amount}',
    effects: [
      { id: 'damage', params: { amount: [1, 3] } },
      { id: 'heal', params: { amount: 1 } }
    ]
  })
  assert.equal(cardLevel(9001, 2, source).description, '伤害 +3，恢复 1')
  assert.equal(cardLevel(9001, 3, source), null)
  assert.equal(levelText(9001, 3, source), '武器伤害 +20%')
  // 基础伤害 2：1 级 +1；2 级再 +3 并获得 20% 等级加成（向上取整）；3 级只加成。
  const damage = level => compileDeck(loadout(null, { id: 9001, level }), source).spells[0].stats.damage
  assert.deepEqual([1, 2, 3].map(damage), [3, 8, 9])
  const s = create(42)
  s.players[0].hp = 1
  for (let i = 0; i < 3; i++) acquireCard(s, 9001, source)
  assert.equal(s.players[0].hp, 3)
  assert.deepEqual(s.deck.slots[1], { id: 9001, level: 3 })
  // 满级后再获得不会越级，也不会重复治疗。
  const before = checksum(s)
  acquireCard(s, 9001, source)
  assert.equal(checksum(s), before)
  assert.throws(() => cardLevel(9001, 4, source), /等级/)
})

test('同卡升级、同类替换回到 1 级，被动不占槽；移动、冷却、生命及主副弹数值', () => {
  const s = create(41, 2)
  acquireCard(s, 1001)
  acquireCard(s, 1001)
  assert.deepEqual(s.deck.slots[1], { id: 1001, level: 2 })
  assert.equal(acquireCard(s, 1002), 1001)
  assert.deepEqual(s.deck.slots[1], { id: 1002, level: 1 })
  assert.equal(s.deck.levels[1001], undefined)
  for (const id of [1003, 1003, 1004, 1005]) assert.equal(acquireCard(s, id), 0)
  assert.deepEqual(s.deck.slots, [null, { id: 1002, level: 1 }, { id: 1003, level: 2 }, null])
  assert.deepEqual(s.deck.passives, [{ id: 1004, level: 1 }, { id: 1005, level: 1 }])
  assert.ok(s.players.every(p => p.hp === 8 && p.maxHp === 8))
  const p = s.players[0]
  const x = p.x
  step(s, [[127, 0, 127, 0, FIRE, 0]])
  assert.equal(p.x - x, 520)
  assert.equal(p.reload, 7)
  // 分光 2 级：两级效果各加两道副弹（半伤），并获得一级伤害加成 2 → 3。
  assert.deepEqual(s.shots.map(b => b.damage), [3, 1, 1, 1, 1])
  assert.deepEqual(s.shots.map(b => Math.sign(b.vy)), [0, -1, 1, -1, 1])
  const shots = []
  fireSpell(s.deck.spells[0], p.aim, (aim, damage) => shots.push(damage))
  assert.equal(shots.length, 5)
})

test('加权抽取按 ID 排序、无放回、保留有效卡位并排除满级和零权重卡', () => {
  const weights = { 1001: 3, 1002: 1, 1003: 1, 1004: 1, 1101: 1, 1102: 1, 1103: 1 }
  const source = compileCatalog(definitions.map(c => ({ ...c, weight: weights[c.id] || 0 })).reverse())
  assert.deepEqual(source.pool, [1001, 1002, 1003, 1004, 1101, 1102, 1103])
  const rolls = [2, 0]
  const limits = []
  assert.deepEqual(drawCards(n => { limits.push(n); return rolls.shift() }, {}, undefined, source), [1001, 1002])
  assert.deepEqual(limits, [9, 6])
  // 1003 已满级：宝箱预设的该卡位重抽，另一张保留。
  assert.deepEqual(drawCards(n => n - 1, { 1003: 5 }, [1003, 1004], source), [1103, 1004])
  assert.throws(() => compileCatalog(definitions.map(c => ({ ...c, weight: c.id === 1001 ? 1 : 0 }))), /二选一/)
})

test('五类图鉴展示的 38 张卡与实际生成的宝箱掉落一致', () => {
  const book = [0, 1, 2, 3, 4].map(tab => {
    const ids = []
    for (let page = 0; ; page++) {
      const { ids: list } = openBook(tab, page)
      if (!list.length) return ids
      ids.push(...list)
    }
  })
  assert.deepEqual(book.map(ids => ids.length), [6, 13, 6, 5, 8])
  const drops = new Set()
  for (let seed = 1; seed <= 100; seed++) {
    for (const room of generate(seed, 1, 1)) {
      for (const item of room.items) {
        if (item.type !== 'chest') continue
        assert.equal(new Set(item.cards).size, 2)
        for (const id of item.cards) drops.add(id)
      }
    }
  }
  assert.deepEqual(drops, new Set(book.flat()))
  assert.deepEqual(drops, new Set(catalog.pool))
})

test('非法配置在启动时被拒绝', () => {
  assert.throws(() => extend({ id: 1001 }), /重复/)
  assert.throws(() => extend({ weight: -1 }), /权重/)
  assert.throws(() => extend({ maxLevel: 10 }), /等级上限/)
  assert.throws(() => extend({ stack: 6 }), /stack/)
  assert.throws(() => extend({ type: 'passive' }), /被动卡不填/)
  assert.throws(() => extend({ description: '{0.bad}' }), /描述引用/)
  assert.throws(() => extend({ effects: [{ id: 'notRegistered' }] }), /未知效果/)
  assert.throws(() => extend({ effects: [{ id: 'damage', params: { amount: 0.5 } }] }), /amount/)
  assert.throws(() => extend({
    stack: 2, effects: [{ id: 'damage', params: { amount: [1] } }]
  }), /等级数量/)
  assert.throws(() => extend({
    effects: [{ id: 'sideShots', params: { count: 3, damageRate: 5000 } }]
  }), /参数组合/)
  assert.throws(() => extend({ description: '双重', effects: [{ id: 'doubleCast', params: { damageRate: 5000 } }] }), /数量卡/)
  assert.throws(() => extend({
    type: 'passive', stack: undefined, effects: [{ id: 'splash', params: { amount: 1 } }]
  }), /被动卡/)
  assert.throws(() => define('damage', { params: {} }), /重复/)
  assert.throws(() => define('badEvent', { params: {}, on: { land() {} } }), /未知事件/)
})

test('注册新效果即可与现有卡组合：自定义命中钩子、任意数量施法和自定义触发条件', () => {
  define('testMark', {
    params: { amount: 10 },
    on: { hit(ctx, b, p, stats, e) { e.marked = (e.marked || 0) + p.amount } }
  })
  define('testSecondFrame', {
    params: { damageRate: 10000 },
    on: { tick(ctx, b, p) { if (b.age === 2) ctx.spawn(b, b, { x: b.vx, y: b.vy }, p.damageRate) } }
  })
  const row = { rarity: 'rare', weight: 0, maxLevel: 1, stack: 1, tags: ['test'], icon: 'orb', color: '#ffffff', animation: 'shards' }
  const source = compileCatalog([...definitions,
    { ...row, id: 9101, name: '标记', type: 'modifier', description: '标记', effects: [{ id: 'testMark', params: { amount: 3 } }] },
    { ...row, id: 9102, name: '四重', type: 'quantity', description: '四重', effects: [{ id: 'multiCast', params: { count: 4, damageRate: 5000 } }] },
    { ...row, id: 9103, name: '次帧触发', type: 'trigger', description: '次帧', effects: [{ id: 'testSecondFrame', params: { damageRate: 5000 } }] }
  ])
  const deck = compileDeck(loadout({ id: 1101, level: 1 }, { id: 9101, level: 1 }, { id: 9102, level: 1 }, { id: 9103, level: 1 }), source)
  assert.deepEqual(deck.spells.map(spell => [spell.base, spell.rate]), [[1101, undefined], [1101, 5000], [1101, 5000], [1101, 5000]])

  const s = setupPractice(create(1), FPS)
  s.practice.critEvery = 0
  s.deck = deck
  cast(s, s.players[0])
  assert.deepEqual(s.shots.map(b => [b.branch, b.damage]), [[0, 2], [1, 1], [2, 1], [3, 1]])
  advanceShots(s, s.rooms[0])
  assert.equal(s.shots.length, 4)
  advanceShots(s, s.rooms[0])
  // 每颗主弹第 2 帧各派生一颗衍生弹，衍生弹不再触发。
  assert.equal(s.shots.filter(b => b.child).length, 4)
  for (let i = 0; i < 30; i++) {
    step(s, [])
    assert.ok(s.shots.filter(b => b.child).length <= 4)
  }
  const { marked } = s.rooms[0].enemies[0]
  assert.ok(marked >= 6 && marked % 3 === 0)
})

test('配置指纹忽略卡面和配置行顺序，拒绝战斗参数不一致的开局', () => {
  const cosmetic = definitions.map(c => ({ ...c, color: '#111111', name: '测试' })).reverse()
  assert.equal(combatHash(compileCatalog(cosmetic)), CARD_HASH)
  const changed = JSON.parse(JSON.stringify(definitions))
  changed.find(c => c.id === 1001).effects[0].params.amount++
  const cardHash = combatHash(compileCatalog(changed))
  assert.notEqual(cardHash, CARD_HASH)
  assert.throws(() => start({ version: VERSION, slot: 0, count: 2, seed: 1, cardHash }), /配置不一致/)
})
