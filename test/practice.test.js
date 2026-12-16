const test = require('node:test')
const assert = require('node:assert/strict')
const { create, step, FPS, FIRE, DASH } = require('../js/core/game')
const { px } = require('../js/core/fixed')
const { setupPractice, resetPractice, editDeck, placeDummy, practiceHit, MAX_DUMMIES } = require('../js/core/practice')
const { landHit } = require('../js/core/hits')
const { damageNumbers, damagePose, shakeOnCrit } = require('../js/practiceView')
const { catalog, drawCards } = require('../js/core/card/catalog')
const { cast, advanceShots } = require('../js/core/projectiles')
const { acquireCard } = require('../js/core/card/deck')
const { checksum, packFrame, consume } = require('../js/core/sync')
const rules = require('../js/config/cardRules')
const fire = [0, 0, 127, 0, FIRE, 0]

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
  assert.equal(log.total, 126)
  assert.equal(s.rooms[0].enemies[0].hp, 174)
  assert.equal(log.dps, 102)
  assert.equal(s.floats.at(-1).crit, true)
  const sizes = {}
  const ctx = {
    save() {}, restore() {}, translate() {}, scale() {},
    strokeText() {},
    fillText(str) {
      sizes[str] = parseInt(this.font.match(/\d+/)[0], 10)
    }
  }
  damageNumbers(ctx, s, 0)
  assert.ok(sizes['46'] > sizes['17'])
  assert.ok(Object.keys(sizes).every(str => /^\d+$/.test(str)))
  run(s, 45)
  assert.equal(log.dps, 0)
  assert.equal(log.total, 126)
  assert.equal(s.floats.length, 0)
})

test('飘字沿弧线弹出、放大回落后淡出，暴击峰值更大，震屏不叠加也不影响模拟', () => {
  const s = lab()
  const translations = []
  const view = { pixelScale: 2, c: { translate: (x, y) => translations.push([x, y]) } }
  const target = s.rooms[0].enemies[0]
  landHit(s, target, 2)
  shakeOnCrit(view, s, 0)
  assert.equal(translations.length, 0)
  s.practice.critEvery = 1
  landHit(s, target, 2)
  const [normal, crit] = s.floats
  assert.ok(damagePose(crit, 0.1).scale > damagePose(normal, 0.1).scale)
  for (const f of [normal, crit]) {
    const peak = damagePose(f, 0.1)
    assert.ok(peak.scale > damagePose(f, 0).scale)
    assert.ok(peak.scale > damagePose(f, 0.5).scale)
    assert.ok(damagePose(f, 0.65).y < damagePose(f, 1).y)
    assert.equal(damagePose(f, 1).opacity, 0)
  }
  landHit(s, { ...target, id: 1 }, 2)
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
  for (let i = 0; i < 10; i++) practiceHit(s, landHit(s, s.rooms[0].enemies[0], 2))
  const [normal, crit] = s.floats
  assert.equal(s.floats.length, 2)
  assert.equal(normal.amount, 155)
  assert.equal(crit.amount, 96)
  assert.notEqual(normal.lane, crit.lane)
  assert.equal(s.practice.total, 251)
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
  assert.equal(s.rooms[0].enemies[0].hp, 300)
  assert.equal(p.hp, 3)
  editDeck(s, 0, 0)
  assert.deepEqual(s.deck.slots, [null, null, null, null])
  assert.deepEqual(s.deck.passives, [])
  assert.equal(s.practice.total, 0)
})

test('配卡与选卡规则一致：同类替换、同卡升级、满级拒绝，被动叠加生效', () => {
  const s = lab(...catalog.pool)
  // 每类技能只保留最后一张，被动全部持有。
  assert.deepEqual(s.deck.slots.map(entry => entry.id), [1106, 1604, 1305, 1405])
  assert.deepEqual(s.deck.passives.map(entry => entry.id), catalog.pool.filter(id => catalog.cards[id].type === 'passive'))
  for (let i = 0; i < 6; i++) editDeck(s, 1103, 1)
  assert.deepEqual(s.deck.slots[0], { id: 1103, level: catalog.cards[1103].maxLevel })
  editDeck(s, 1103, -1)
  assert.equal(s.deck.levels[1103], catalog.cards[1103].maxLevel - 1)
  editDeck(s, 1501, 1)
  editDeck(s, 1501, 1)
  assert.equal(s.deck.levels[1501], 2)
  const p = s.players[0]
  assert.equal(p.shield, 1)
  const x = p.x
  step(s, [[127, 0, 0, 0, 0, 0]])
  assert.equal(p.x - x, 624)
  step(s, [[127, 0, 0, 0, DASH, 0]])
  assert.equal(p.cool, 30)
  const weights = []
  drawCards(n => { weights.push(n); return 0 }, s.deck.levels, undefined, catalog, p.buffs.luck)
  const expected = catalog.pool.filter(id => (s.deck.levels[id] || 0) < catalog.cards[id].maxLevel).reduce((sum, id) => {
    const card = catalog.cards[id]
    return sum + card.weight * (card.rarity === 'common' ? 10000 : 15000)
  }, 0)
  assert.equal(weights[0], expected)
  assert.ok(!drawCards(n => n - 1, s.deck.levels).includes(1501))
})

test('火球、穿透、分裂与孤立命中触发：邻近伤害和派生弹，穿透不重复命中', () => {
  const s = lab(1102, 1202, 1305, 1401)
  placeDummy(s, 228, 80)
  run(s, 22, fire)
  const [first, second] = s.rooms[0].enemies
  assert.equal(first.hp, 276)
  assert.equal(second.hp, 290)
  assert.equal(s.shots.filter(b => b.child).length, 3)
  run(s, 1)
  assert.equal(first.hp, 276)
})

test('黑洞引力搭配加速、巨大化、追踪、减速和吸血；冰晶三击冻结；激光发射光束', () => {
  function blackHole(id) {
    const s = lab(1105, id)
    const e = s.rooms[0].enemies[0]
    e.x = px(98)
    e.y = px(84)
    return { s, e, p: s.players[0] }
  }
  const fast = blackHole(1204)
  step(fast.s, [fire])
  assert.equal(fast.s.shots[0].speed, px(6) * 5 / 4)
  assert.ok(fast.e.x < px(98))
  const big = blackHole(1206)
  step(big.s, [fire])
  assert.equal(big.s.shots[0].radius, 2)
  const homing = blackHole(1201)
  step(homing.s, [fire])
  assert.ok(homing.s.shots[0].vy > 0)
  const slow = blackHole(1205)
  run(slow.s, 4, fire)
  assert.ok(slow.e.slow > 0)
  const drain = blackHole(1207)
  drain.p.hp = 3
  drain.p.drainHits = 11
  run(drain.s, 4, fire)
  assert.equal(drain.p.hp, 4)
  const ice = lab(1103)
  run(ice, 37, fire)
  assert.ok(!ice.rooms[0].enemies[0].frozen)
  run(ice, 1, fire)
  assert.ok(ice.rooms[0].enemies[0].frozen > 0)
  const laser = lab(1106)
  step(laser, [fire])
  assert.equal(laser.traces[0].kind, 'beam')
  assert.equal(laser.rooms[0].enemies[0].hp, 276)
})

test('数量槽：双重、三重并排完整施法，环形与镜像追加，普通弹每三轮追加', () => {
  const count = (id, casts = 1) => {
    const s = lab(1101, id)
    s.players[0].casts = casts - 1
    cast(s, s.players[0])
    return s.shots.length
  }
  assert.equal(count(1301), 2)
  assert.equal(count(1302), 3)
  assert.equal(count(1304), 2)
  assert.equal(count(1303, 3), 2)
  assert.equal(count(1303, 4), 9)
  assert.equal(count(1302, 3), 6)
  // 多重施法的每一颗都带着修饰与触发效果。
  const s = lab(1101, 1203, 1302, 1405)
  cast(s, s.players[0])
  assert.ok(s.shots.every(b => b.bounce === 1))
})

test('触发槽：定时两侧分射、反弹追击、消失斜角爆发，衍生弹不可递归', () => {
  const timer = lab(1101, 1403)
  cast(timer, timer.players[0])
  timer.shots[0].age = 9
  advanceShots(timer, timer.rooms[0])
  assert.equal(timer.shots.filter(shot => shot.child).length, 2)

  const s = lab(1101, 1203, 1404)
  cast(s, s.players[0])
  const b = s.shots[0]
  assert.equal(b.bounce, 2)
  b.x = px(286)
  advanceShots(s, s.rooms[0])
  assert.ok(b.vx < 0)
  assert.equal(b.bounce, 1)
  assert.equal(s.shots.filter(shot => shot.child).length, 1)

  const expire = lab(1101, 1405)
  cast(expire, expire.players[0])
  expire.shots[0].age = rules.shotLife
  advanceShots(expire, expire.rooms[0])
  assert.equal(expire.shots.length, 4)
  assert.ok(expire.shots.every(shot => shot.child))
  for (const shot of expire.shots) shot.age = rules.shotLife
  advanceShots(expire, expire.rooms[0])
  assert.equal(expire.shots.length, 0)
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

test('同种子直击覆盖 15～25，必暴逐次翻倍；持续伤害不随机', () => {
  const a = lab()
  const b = lab()
  b.practice.critEvery = 1
  const seen = new Set()
  for (let i = 0; i < 256; i++) {
    a.frame = b.frame = i
    const hit = landHit(a, a.rooms[0].enemies[0], 2)
    seen.add(hit)
    assert.equal(landHit(b, b.rooms[0].enemies[0], 2), hit * 2)
  }
  assert.deepEqual(seen, new Set(Array.from({ length: 11 }, (_, i) => 15 + i)))
  assert.equal(landHit(a, a.rooms[0].enemies[0], 1, false), 10)
})

test('命中与击杀粒子分级、过期停止绘制，反弹拖尾经过真实拐点', () => {
  const { impacts, Trails } = require('../js/combatFx')
  const s = lab()
  const target = s.rooms[0].enemies[0]
  const path = []
  let sparks = 0
  const c = { save() {}, restore() {}, beginPath() {}, arc() {}, stroke() {}, moveTo() {},
    fillRect() { sparks++ }, lineTo(x, y) { path.push([x, y]) } }
  landHit(s, target, 2)
  impacts(c, s, 0)
  const normal = sparks
  assert.ok(normal > 0)
  target.hp = 1
  landHit(s, target, 2)
  const before = checksum(s)
  sparks = 0
  impacts(c, s, 0)
  assert.ok(sparks > normal)
  assert.equal(checksum(s), before)
  sparks = 0
  impacts(c, s, 16)
  assert.equal(sparks, 0)
  const trails = new Trails()
  const b = { x: px(1), y: px(2) }
  trails.capture([b])
  b.x = px(4)
  trails.capture([b])
  trails.draw(c, b, 4, 5, '#fff')
  assert.deepEqual(path, [[4, 2], [1, 2]])
})
