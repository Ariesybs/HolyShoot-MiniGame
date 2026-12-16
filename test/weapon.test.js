const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { create, createAdventure, step, FIRE, FPS } = require('../js/core/game')
const { acquireCard } = require('../js/core/card/deck')
const { catalog, SLOT_TYPES } = require('../js/core/card/catalog')
const { compilePreset, validatePresets } = require('../js/core/card/presets')
const { setupPractice, loadPreset, editDeck, placeDummy } = require('../js/core/practice')
const { cast, advanceShots, shotStats } = require('../js/core/projectiles')
const { packFrame, consume, checksum, combatHash } = require('../js/core/sync')
const { px } = require('../js/core/fixed')
const { serveEditor } = require('../server/editor')
const rules = require('../js/config/cardRules')

function lab(...slots) {
  const s = setupPractice(create(1), FPS)
  s.practice.critEvery = 0
  loadPreset(s, { slots })
  return s
}

function advance(s, frames) {
  for (let i = 0; i < frames; i++) step(s, [])
}

const hooks = (s, b) => s.deck.spells[b.branch].hooks.map(h => h.id)

test('四个技能槽：修饰与触发作用于每一颗弹丸，多重施法并排复制完整弹丸', () => {
  const s = lab(1101, 1601, 1301, 1401)
  cast(s, s.players[0])
  assert.equal(s.shots.length, 2)
  assert.deepEqual(s.shots.map(b => b.branch), [0, 1])
  for (const b of s.shots) assert.deepEqual(hooks(s, b), ['burn', 'onHit'])
  assert.notEqual(s.shots[0].vy, s.shots[1].vy)
  assert.throws(() => compilePreset([1601, 1602]), /修饰槽只能放一张/)
})

test('局内按任意顺序获得卡牌：每类最多一张、等级不越界，武器总能施法', () => {
  const pool = catalog.pool
  for (let seed = 1; seed <= 200; seed++) {
    const s = create(seed)
    let n = seed
    for (let i = 0; i < 16; i++) {
      n = Math.imul(n ^ (n >>> 15), 2246822507) >>> 0
      acquireCard(s, pool[n % pool.length])
    }
    s.deck.slots.forEach((entry, i) => {
      if (!entry) return
      assert.equal(catalog.cards[entry.id].type, SLOT_TYPES[i])
      assert.ok(entry.level >= 1 && entry.level <= catalog.cards[entry.id].maxLevel)
    })
    assert.ok(s.deck.passives.every(e => e.level <= catalog.cards[e.id].maxLevel))
    assert.ok(s.deck.spells.length >= 1)
    cast(s, s.players[0])
    assert.ok(s.shots.length >= 1)
  }
})

test('灼烧每半秒一跳并到期；击中爆炸波及附近目标', () => {
  const burn = lab(1101, 1601)
  placeDummy(burn, 228, 80)
  cast(burn, burn.players[0])
  advance(burn, 22)
  const [a, b] = burn.rooms[0].enemies
  assert.equal(a.hp, 276)
  assert.equal(b.hp, 300)
  advance(burn, 14)
  assert.equal(a.hp, 276)
  advance(burn, 46)
  assert.equal(a.hp, 236)
  assert.equal(a.burn, undefined)

  const blast = lab(1101, 1603)
  placeDummy(blast, 228, 80)
  cast(blast, blast.players[0])
  advance(blast, 22)
  const [first, second] = blast.rooms[0].enemies
  assert.equal(first.hp, 256)
  assert.equal(second.hp, 280)
})

test('感染只传播一次并到期；电击麻痹有冷却', () => {
  const s = lab(1101, 1602)
  placeDummy(s, 236, 80)
  placeDummy(s, 264, 80)
  cast(s, s.players[0])
  advance(s, 22)
  const [a, b, c] = s.rooms[0].enemies
  assert.ok(a.infect)
  advance(s, 20)
  assert.ok(b.infect)
  assert.equal(c.infect, undefined)
  advance(s, 60)
  assert.ok(a.hp === 246 && b.hp === 270)
  assert.equal(c.hp, 300)
  assert.equal(a.infect, undefined)
  assert.equal(b.infect, undefined)

  const shock = lab(1101, 1604)
  shock.players[0].x = px(196)
  for (let i = 0; i < 9; i++) step(shock, [[0, 0, 127, 0, FIRE, 0]])
  assert.equal(shock.rooms[0].enemies[0].stunUntil, 7)
})

test('灼烧击杀触发击杀爆发，木偶复活清除状态', () => {
  const s = lab(1101, 1601, 1402)
  s.players[0].x = px(196)
  s.rooms[0].enemies[0].hp = 50
  for (let i = 0; i < 9; i++) step(s, [[0, 0, 127, 0, FIRE, 0]])
  advance(s, 7)
  assert.equal(s.kills, 1)
  assert.equal(s.shots.filter(b => b.child).length, 4)
  advance(s, 15)
  assert.equal(s.rooms[0].enemies[0].burn, undefined)
  assert.equal(s.rooms[0].enemies[0].hp, 300)
})

test('冒险开局预设：被动属于各玩家，同卡升级增强溅射，选到同类卡替换技能', () => {
  const initial = { slots: [1102, 1102, 1202, 1301, 1401], buffs: [1504, 1004] }
  const s = createAdventure(34, 2, initial)
  const [p, other] = s.players
  assert.equal(p.maxHp, 8)
  assert.equal(other.hp, 8)
  assert.equal(p.buffs.shield, 1)
  assert.notEqual(p.buffs, other.buffs)
  assert.deepEqual(s.deck.slots, [{ id: 1102, level: 2 }, { id: 1202, level: 1 }, { id: 1301, level: 1 }, { id: 1401, level: 1 }])
  assert.equal(s.deck.spells[0].stats.shield, undefined)
  assert.equal(s.deck.spells[0].stats.moveSpeed, undefined)
  cast(s, p)
  assert.deepEqual(s.shots.map(b => b.damage), [2, 2])
  assert.deepEqual(s.shots.map(b => b.pierce), [1, 1])
  assert.ok(s.shots.every(b => shotStats(s.deck, b).splash === 2))
  assert.equal(acquireCard(s, 1001), 1202)
  acquireCard(s, 1504)
  assert.equal(p.buffs.shield, 2)
  cast(s, other)
  assert.deepEqual(s.shots.slice(-2).map(b => [b.damage, b.pierce]), [[2, 0], [2, 0]])
  assert.equal(p.maxHp, 8)
  assert.notEqual(combatHash(undefined, initial), combatHash(undefined, { ...initial, slots: [1102, 1202, 1301, 1401] }))
  assert.notEqual(combatHash(undefined, initial), combatHash(undefined, { ...initial, buffs: [] }))
})

test('命中追击：穿透弹命中后追向另一个目标，追击弹不再触发', () => {
  const s = lab(1101, 1202, 1401)
  placeDummy(s, 240, 60)
  const room = s.rooms[0]
  cast(s, s.players[0])
  for (let i = 0; i < 22; i++) step(s, [])
  assert.equal(room.enemies[0].hp, 276)
  assert.equal(s.shots.filter(b => b.child).length, 1)
  for (let i = 0; i < 20; i++) step(s, [])
  assert.ok(room.enemies[1].hp < 300)
  assert.ok(s.shots.filter(b => b.child).length <= 1)
})

test('定时、击杀、反弹、消失触发的衍生弹继承基础弹效果', () => {
  for (const id of [1402, 1403, 1404, 1405]) {
    const s = lab(1102, id)
    const room = s.rooms[0]
    cast(s, s.players[0])
    const b = s.shots[0]
    if (id === 1402) {
      room.enemies[0].hp = 1
      b.x = px(202)
    } else if (id === 1403) b.age = 9
    else if (id === 1404) b.x = px(287)
    else b.age = rules.shotLife
    advanceShots(s, room)
    const children = s.shots.filter(shot => shot.child)
    assert.equal(children.length, { 1402: 4, 1403: 2, 1404: 1, 1405: 4 }[id], `触发 ${id}`)
    assert.ok(children.every(child => shotStats(s.deck, child).splash))
  }
})

test('预设校验：每类一张、等级上限、被动分区和重名；练习加成可单独移除', () => {
  for (const slots of [[1501], [1101, 1102], [1301, 1302], [999], Array(6).fill(1101)]) {
    assert.throws(() => compilePreset(slots))
  }
  assert.deepEqual(compilePreset([]).slots, [null, null, null, null])
  const item = { name: '测试', slots: [1101] }
  assert.throws(() => validatePresets({ decks: [item, item], starter: null }), /名称重复/)
  assert.throws(() => compilePreset([1101, 1504]), /玩家被动/)
  assert.throws(() => compilePreset([1101], [1601]), /武器技能槽/)
  assert.throws(() => compilePreset([], [1501, 1501, 1501]), /最高 2 级/)
  const s = lab(1101)
  loadPreset(s, { slots: [1101], buffs: [1004] })
  editDeck(s, 1101, -1)
  assert.deepEqual(s.deck.slots, [null, null, null, null])
  assert.equal(s.players[0].maxHp, 8)
  editDeck(s, 1004, 1)
  assert.equal(s.players[0].maxHp, 10)
  editDeck(s, 1004, -1)
  assert.equal(s.players[0].maxHp, 8)
  editDeck(s, 0, 0)
  assert.equal(s.players[0].maxHp, 6)
  assert.deepEqual(s.deck.passives, [])
  assert.equal(s.deck.spells[0].base, 0)
})

test('四人复杂牌组边打边买升级：逐帧回放一致，事件弹幕有界', () => {
  const preset = { slots: [1102, 1102, 1202, 1302, 1403], buffs: [1504, 1005] }
  const a = createAdventure(14, 4, preset)
  const b = createAdventure(14, 4, preset)
  for (const s of [a, b]) {
    s.room = s.rooms.find(r => r.kind === 'fight').id
    for (const p of s.players) Object.assign(p, { safe: 1000, coins: 5000 })
    for (const e of s.rooms[s.room].enemies) e.hp = 10000
    for (const id of [1003, 1303, 1304, 1201]) acquireCard(s, id)
  }
  for (let i = 0; i < 180; i++) {
    const frame = packFrame(a, a.players.map((_, n) => [0, 0, 0, 0, FIRE, (i + n) % 23 === 0 ? 1 + (i + n) % 4 : 0]))
    consume(b, JSON.parse(JSON.stringify(frame)))
    assert.ok(a.shots.filter(shot => !shot.hostile).length <= rules.maxPlayerShots)
    assert.equal(checksum(a), checksum(b))
  }
  assert.ok(a.players.some(p => p.coins < 5000))
  assert.ok(a.deck.slots.some(entry => entry.level > 2))
})

test('工坊：静态资源、模拟预览、导入校验、保存与读回，过期或非法写入不覆盖文件', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'holy-editor-'))
  const file = path.join(dir, 'decks.js')
  fs.writeFileSync(file, 'module.exports = {"starter":null,"decks":[]}\n')
  const server = serveEditor(0, file)
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }) })
  await once(server, 'listening')
  const origin = `http://127.0.0.1:${server.address().port}`
  const request = (route, method, body) => fetch(origin + route, {
    method, headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })
  for (const route of ['/', '/app.js', '/style.css']) assert.equal((await request(route)).status, 200)
  const data = await (await request('/api/editor')).json()
  assert.equal(data.cards.length, catalog.pool.length)
  assert.deepEqual(data.slotTypes, SLOT_TYPES)
  assert.ok(data.cards.every(card => card.levels.length === card.maxLevel))
  const slots = [1102, 1102, 1601, 1301, 1401]
  const buffs = [1504]
  const config = { starter: '测试', decks: [{ name: '测试', slots, buffs }] }
  const result = await (await request('/api/preview', 'POST', { slots, buffs })).json()
  assert.equal(result.frames.length, 5 * FPS)
  assert.ok(result.hits > 0)
  assert.deepEqual(result.plan.slots.map(e => [e.id, e.level]), [[1102, 2], [1601, 1], [1301, 1], [1401, 1]])
  assert.deepEqual(result.plan.passives.map(e => e.id), [1504])
  assert.equal(result.plan.copies, 2)
  assert.equal(result.plan.damage, 20)
  assert.equal(result.frames[0].targets[0][2], 300)
  assert.ok(result.frames.some(frame => frame.floats.some(f => f[2] >= 10)))
  assert.equal((await request('/api/validate', 'POST', { config })).status, 200)
  const bad = { starter: null, decks: [{ name: '冲突', slots: [1101, 1102], buffs: [] }] }
  assert.equal((await request('/api/validate', 'POST', { config: bad })).status, 400)
  const put = payload => request('/api/decks', 'PUT', payload)
  const payload = { config, revision: data.revision }
  assert.equal((await put(payload)).status, 200)
  assert.equal((await put(payload)).status, 409)
  const fresh = await (await request('/api/editor')).json()
  assert.deepEqual(fresh.config, config)
  assert.equal((await put({ ...fresh, config: { starter: '不存在', decks: [] } })).status, 400)
  assert.deepEqual(require(file), config)
})

test('每张武器卡逐级改变专属效果和说明，不改变主弹伤害', () => {
  for (const id of catalog.pool) {
    const card = catalog.cards[id]
    if (card.type === 'passive') continue
    const s = lab(id)
    const plans = new Set()
    for (let level = 1; level <= card.maxLevel; level++) {
      if (level > 1) acquireCard(s, id)
      assert.equal(s.deck.spells[0].stats.damage, rules.base.damage, card.name)
      plans.add(JSON.stringify(s.deck.spells))
    }
    assert.equal(plans.size, card.maxLevel, card.name)
    assert.equal(new Set(card.levels.map(l => l.description)).size, card.maxLevel, card.name)
  }
})

test('分裂逐级产生 2～6 道独立弹道，穿透、反弹逐级增加且互不覆盖', () => {
  for (let level = 1; level <= 5; level++) {
    const s = lab(...Array(level).fill(1305), ...Array(level).fill(1202), ...Array(level).fill(1404))
    cast(s, s.players[0])
    assert.equal(s.shots[0].pierce, level)
    assert.equal(s.shots[0].bounce, level)
    advance(s, 22)
    const children = s.shots.filter(b => b.child)
    assert.equal(children.length, level + 1)
    assert.equal(new Set(children.map(b => b.vy)).size, level + 1)
    assert.ok(children.every(b => b.vx > 0 && b.damage === 1))
  }
  const s = lab(...Array(5).fill(1203), 1404)
  assert.equal(s.deck.spells[0].stats.bounce, 6)
})

test('升级感染按距离选择目标，二次感染不再传播', () => {
  for (let level = 1; level <= 5; level++) {
    const s = lab(...Array(level).fill(1602))
    for (const [x, y] of [[254, 80], [208, 36], [178, 108], [184, 56], [234, 80], [208, 100]]) {
      placeDummy(s, x, y)
    }
    cast(s, s.players[0])
    advance(s, 42)
    const targets = s.rooms[0].enemies.slice(1)
    assert.equal(targets.length, 6)
    assert.deepEqual(targets.map(e => !!e.infect), targets.map((_, i) => i >= 6 - level))
    advance(s, 20)
    assert.equal(targets.filter(e => e.infect).length, level)
  }
})

test('烈焰提升每跳伤害，灼烧延长时间，火球与燃烧共用一个计时器', () => {
  for (const [slots, damage, ticks] of [[[1001, 1001], 2, 2], [Array(5).fill(1601), 1, 8], [[1102, 1601], 1, 6]]) {
    const s = lab(...slots)
    cast(s, s.players[0])
    advance(s, 22)
    const e = s.rooms[0].enemies[0]
    assert.equal(e.burn.until - s.frame, ticks * 15)
    advance(s, ticks * 15)
    assert.equal(e.hp, 276 - 10 * damage * ticks)
    assert.equal(e.burn, undefined)
  }
})

test('二级爆炸扩大半径，只对范围内燃烧中的目标增伤', () => {
  const s = lab(1102, 1603, 1603)
  placeDummy(s, 244, 80)
  placeDummy(s, 208, 120)
  cast(s, s.players[0])
  advance(s, 22)
  assert.deepEqual(s.rooms[0].enemies.map(e => e.hp), [226, 280, 300])
  assert.equal(s.traces.find(t => t.kind === 'blast').radius, 38)
})
