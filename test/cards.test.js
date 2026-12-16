const test = require('node:test')
const assert = require('node:assert/strict')
const definitions = require('../js/config/cards')
const { catalog, compileCatalog, cardLevel, drawCards } = require('../js/core/card/catalog')
const { compileDeck, acquireCard, fireDeck } = require('../js/core/card/deck')
const { create, step, FIRE } = require('../js/core/game')
const { generate } = require('../js/core/dungeon')
const { openBook } = require('../js/cardBook')
const { checksum, combatHash, CARD_HASH, VERSION, start } = require('../js/core/sync')

const original = definitions.filter(c => c.id >= 1001 && c.id <= 1005)
function extend(changes) {
  return compileCatalog([...original, { ...original.find(c => c.id === 1001), id: 9001, ...changes }])
}

test('新卡只需配置：按级取值、按槽位和效果顺序执行，获得时的治疗只结算一次', () => {
  const source = extend({
    name: '共鸣', maxLevel: 2, description: '伤害 +{0.amount}，恢复 {2.amount}',
    effects: [
      { id: 'damage', params: { amount: [1, 3] } },
      { id: 'damageScale', params: { rate: 15000 } },
      { id: 'heal', params: { amount: 1 } },
      { id: 'sideShots', params: { count: 2, damageRate: 5000 } }
    ]
  })
  assert.equal(cardLevel(9001, 2, source).description, '伤害 +3，恢复 1')
  assert.equal(compileDeck([9001, 1001], source).stats.damage, 5)
  assert.equal(compileDeck([1001, 9001], source).stats.damage, 6)
  const s = create(42)
  s.players[0].hp = 1
  acquireCard(s, 9001, source)
  acquireCard(s, 9001, source)
  assert.equal(s.players[0].hp, 3)
  const shots = []
  fireDeck(s.deck, s.players[0].aim, (aim, damage) => shots.push(damage))
  assert.deepEqual(shots, [10, 5, 5, 5, 5])
  const before = checksum(s)
  assert.throws(() => acquireCard(s, 9001, source), /等级/)
  assert.equal(checksum(s), before)
})

test('五张原有卡的移动、冷却、生命及主副弹数值保持一致', () => {
  const s = create(41, 2)
  for (const id of [1001, 1001, 1002, 1003, 1003, 1004, 1005]) acquireCard(s, id)
  assert.ok(s.players.every(p => p.hp === 8 && p.maxHp === 8))
  const p = s.players[0]
  const x = p.x
  step(s, [[127, 0, 127, 0, FIRE]])
  assert.equal(p.x - x, 520)
  assert.equal(p.reload, 7)
  assert.deepEqual(s.shots.map(b => b.damage), [4, 2, 2, 2, 2])
  assert.deepEqual(s.shots.map(b => Math.sign(b.vy)), [0, -1, 1, -1, 1])
})

test('加权抽取按 ID 排序、无放回、保留有效卡位并排除满级和零权重卡', () => {
  const source = compileCatalog(original.map(c => ({
    ...c, weight: c.id === 1001 ? 3 : c.id === 1005 ? 0 : 1
  })).reverse())
  const rolls = [2, 0]
  const limits = []
  assert.deepEqual(drawCards(n => { limits.push(n); return rolls.shift() }, {}, undefined, source), [1001, 1002])
  assert.deepEqual(limits, [6, 3])
  assert.deepEqual(drawCards(n => n - 1, { 1003: 2 }, [1003, 1004], source), [1002, 1004])
})

test('六类图鉴展示的 37 张卡与实际生成的宝箱掉落一致', () => {
  const book = [0, 1, 2, 3, 4, 5].map(tab => openBook(tab).ids)
  assert.deepEqual(book.map(ids => ids.length), [6, 9, 6, 5, 7, 4])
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
  assert.throws(() => extend({ description: '{0.bad}' }), /描述引用/)
  assert.throws(() => extend({ effects: [{ id: 'notRegistered' }] }), /未知效果/)
  assert.throws(() => extend({ effects: [{ id: 'damage', params: { amount: 0.5 } }] }), /amount/)
  assert.throws(() => extend({
    maxLevel: 2, effects: [{ id: 'damage', params: { amount: [1] } }]
  }), /等级数量/)
  assert.throws(() => extend({
    effects: [{ id: 'sideShots', params: { count: 3, damageRate: 5000 } }]
  }), /参数组合/)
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
