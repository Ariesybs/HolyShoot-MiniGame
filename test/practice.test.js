const test = require('node:test')
const assert = require('node:assert/strict')
const { create, step, FPS, FIRE, DASH } = require('../js/core/game')
const { px } = require('../js/core/fixed')
const { setupPractice, resetPractice, editDeck, placeDummy, practiceHit, MAX_DUMMIES } = require('../js/core/practice')
const { damageNumbers, damagePose, shakeOnCrit } = require('../js/practiceView')
const { catalog, drawCards } = require('../js/core/card/catalog')
const { cast, advanceShots } = require('../js/core/projectiles')
const { acquireCard } = require('../js/core/card/deck')
const { checksum, packFrame, consume } = require('../js/core/sync')
const rules = require('../js/config/cardRules')
const fire = [0, 0, 127, 0, FIRE]

function lab(...ids) {
  const s = setupPractice(create(1), FPS)
  s.practice.critEvery = 0
  for (const id of ids) editDeck(s, id, 1)
  return s
}

function run(s, n, input) {
  for (let i = 0; i < n; i++) step(s, [input])
}

test('木偶放置边界、移除、上限、复位和空场射击', () => {
  const s = lab()
  const room = s.rooms[0]
  placeDummy(s, 208, 80)
  placeDummy(s, -10, 0)
  placeDummy(s, 74, 80)
  run(s, 50, fire)
  assert.equal(room.enemies.length, 0)
  assert.equal(room.clear, false)
  assert.equal(s.status, 'playing')
  for (let i = 0; i < 14; i++) placeDummy(s, 12 + 20 * i, 32)
  assert.equal(room.enemies.length, MAX_DUMMIES)
  placeDummy(s, 32, 32)
  placeDummy(s, 32, 64)
  assert.equal(new Set(room.enemies.map(e => e.id)).size, MAX_DUMMIES)
  room.enemies[0].x += 16
  resetPractice(s)
  assert.equal(room.enemies[0].x, px(12))
  assert.equal(s.shots.length, 0)
})

test('第五击真实双倍伤害、金色大字、滚动秒伤及飘字过期', () => {
  const s = setupPractice(create(1), FPS)
  run(s, 33, fire) // 发射五次，松开后等最后一发命中。
  run(s, 21)
  const log = s.practice
  assert.equal(log.hits, 5)
  assert.equal(log.total, 12)
  assert.equal(s.rooms[0].enemies[0].hp, 18)
  assert.equal(log.dps, 10)
  assert.equal(log.floats.at(-1).crit, true)
  const sizes = {}
  const ctx = {
    save() {}, restore() {}, translate() {}, scale() {},
    fillText(str) {
      sizes[str] = parseInt(this.font.match(/\d+/)[0], 10)
    }
  }
  damageNumbers(ctx, s, 0)
  assert.ok(sizes['4'] > sizes['2'])
  assert.ok(Object.keys(sizes).every(str => /^\d+$/.test(str)))
  run(s, 45)
  assert.equal(log.dps, 0)
  assert.equal(log.total, 12)
  assert.equal(log.floats.length, 0)
})

test('飘字沿弧线弹出、放大回落后淡出，暴击峰值更大，震屏不叠加也不影响模拟', () => {
  const s = lab()
  const translations = []
  const view = { pixelScale: 2, c: { translate: (x, y) => translations.push([x, y]) } }
  const target = s.rooms[0].enemies[0]
  practiceHit(s, target, 2)
  shakeOnCrit(view, s, 0)
  assert.equal(translations.length, 0)
  s.practice.critEvery = 1
  practiceHit(s, target, 2)
  const [normal, crit] = s.practice.floats
  assert.ok(damagePose(crit, 0.1).scale > damagePose(normal, 0.1).scale)
  for (const f of [normal, crit]) {
    const peak = damagePose(f, 0.1)
    assert.ok(peak.scale > damagePose(f, 0).scale)
    assert.ok(peak.scale > damagePose(f, 0.5).scale)
    assert.ok(damagePose(f, 0.65).y < damagePose(f, 1).y)
    assert.equal(damagePose(f, 1).opacity, 0)
  }
  practiceHit(s, { ...target, id: 1 }, 2)
  const before = checksum(s)
  shakeOnCrit(view, s, 0)
  assert.equal(translations.length, 1)
  assert.notDeepEqual(translations[0], [0, 0])
  assert.equal(checksum(s), before)
  run(s, 5)
  shakeOnCrit(view, s, 0)
  assert.equal(translations.length, 1)
})

test('同帧多次命中分别合并普通和暴击数字，不丢失伤害统计', () => {
  const s = setupPractice(create(1), FPS)
  for (let i = 0; i < 10; i++) practiceHit(s, s.rooms[0].enemies[0], 2)
  const [normal, crit] = s.practice.floats
  assert.equal(s.practice.floats.length, 2)
  assert.equal(normal.amount, 16)
  assert.equal(crit.amount, 8)
  assert.notEqual(normal.lane, crit.lane)
  assert.equal(s.practice.total, 24)
  assert.equal(s.practice.hits, 10)
})

test('击杀触发、清场回复、木偶重生和重复配卡不累积生命', () => {
  const s = lab(1004, 1402, 1501)
  const p = s.players[0]
  assert.equal(p.maxHp, 8)
  editDeck(s, 1004, -1)
  assert.equal(p.maxHp, 6)
  p.hp = 2
  s.rooms[0].enemies[0].hp = 1
  run(s, 22, fire)
  assert.equal(s.kills, 1)
  assert.equal(p.hp, 3)
  assert.equal(s.shots.filter(b => b.child).length, 4)
  run(s, 15)
  assert.equal(s.rooms[0].enemies[0].hp, 30)
  assert.equal(p.hp, 3)
  editDeck(s, 0, 0)
  assert.deepEqual(s.deck.slots, [])
  assert.equal(s.practice.total, 0)
})

test('全池均可配置，叠加上限、生命、闪避、满血移速与幸运权重生效', () => {
  const s = lab(...catalog.pool)
  assert.equal(s.deck.slots.length, 37)
  editDeck(s, 1103, 1)
  assert.equal(s.deck.levels[1103], 1)
  const p = s.players[0]
  assert.equal(p.shield, 1)
  const x = p.x
  step(s, [[127, 0, 0, 0, 0]])
  assert.equal(p.x - x, 624)
  step(s, [[127, 0, 0, 0, DASH]])
  assert.equal(p.cool, 30)
  const weights = []
  drawCards(n => { weights.push(n); return 0 }, {}, undefined, catalog, p.buffs.luck)
  const expected = catalog.pool.reduce((sum, id) => {
    const card = catalog.cards[id]
    return sum + card.weight * (card.rarity === 'common' ? 10000 : 15000)
  }, 0)
  assert.equal(weights[0], expected)
})

test('火球、雷电、命中、分裂与穿透：邻近伤害和派生弹，穿透不重复命中', () => {
  const s = lab(1102, 1104, 1202, 1305, 1401)
  placeDummy(s, 228, 80)
  run(s, 22, fire)
  const [first, second] = s.rooms[0].enemies
  assert.equal(first.hp, 28)
  assert.equal(second.hp, 27)
  assert.equal(s.shots.filter(b => b.child).length, 3)
  run(s, 1)
  assert.equal(first.hp, 28)
})

test('追踪、加速、黑洞、巨大化、减速、冰冻、吸血和光束', () => {
  const s = lab(1103, 1105, 1106, 1201, 1204, 1205, 1206, 1207)
  const p = s.players[0]
  const e = s.rooms[0].enemies[0]
  e.x = px(98)
  e.y = px(84)
  p.hp = 3
  p.drainHits = 11
  p.casts = 3
  step(s, [fire])
  assert.equal(s.traces[0].kind, 'beam')
  assert.equal(s.shots[0].speed, px(6) * 5 / 4)
  assert.equal(s.shots[0].radius, 2)
  assert.ok(s.shots[0].vy > 0)
  assert.ok(e.x < px(98))
  run(s, 3)
  assert.equal(p.hp, 4)
  assert.ok(e.slow > 0)
  run(s, 17, fire)
  assert.ok(e.frozen > 0)
})

test('数量卡、定时、反弹、消失触发，衍生弹不可递归', () => {
  const s = lab(1101, 1203, 1301, 1302, 1303, 1304, 1403, 1404, 1405)
  const p = s.players[0]
  p.casts = 11
  cast(s, p)
  assert.equal(s.shots.length, 14)
  const b = s.shots[0]
  s.shots = [b]
  b.age = 9
  b.x = px(286)
  advanceShots(s, s.rooms[0])
  assert.ok(b.vx < 0)
  assert.equal(b.bounce, 1)
  assert.equal(s.shots.filter(shot => shot.child).length, 3)
  b.age = rules.shotLife
  advanceShots(s, s.rooms[0])
  assert.ok(s.shots.every(shot => shot.child))
  assert.ok(s.shots.length >= 4)
  for (const shot of s.shots) shot.age = rules.shotLife
  advanceShots(s, s.rooms[0])
  assert.equal(s.shots.length, 0)
})

test('四人全卡组持续施法：弹幕有界，重放校验一致，冒险不注入练习数据', () => {
  const a = create(55, 4)
  const b = create(55, 4)
  for (const s of [a, b]) {
    for (const id of catalog.pool) acquireCard(s, id)
    assert.equal(s.practice, undefined)
    s.room = s.rooms.find(r => r.kind === 'fight').id
    for (const e of s.rooms[s.room].enemies) e.hp = 100000
    for (const p of s.players) p.safe = 500
  }
  for (let i = 0; i < 240; i++) {
    const packet = packFrame(a, a.players.map(() => fire))
    consume(b, JSON.parse(JSON.stringify(packet)))
    assert.ok(a.shots.filter(shot => !shot.hostile).length <= rules.maxPlayerShots)
    assert.ok(a.shots.every(shot => Number.isSafeInteger(shot.x) && Number.isSafeInteger(shot.y)))
  }
  assert.equal(checksum(a), checksum(b))
})
