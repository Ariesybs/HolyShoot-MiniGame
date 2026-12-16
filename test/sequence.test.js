const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { create, createAdventure, step, FIRE, FPS } = require('../js/core/game')
const { acquireCard } = require('../js/core/card/deck')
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

test('基础弹起头、效果向左绑定；缺少其他弹种时双重施法复制当前分支', () => {
  const s = lab(1101, 1601, 1201, 1102, 1604)
  const p = s.players[0]
  cast(s, p)
  cast(s, p)
  const [a, b] = s.shots.map(shot => shotStats(s.deck, shot))
  assert.equal(a.contacts[0].id, 'burn')
  assert.equal(b.contacts[0].id, 'shock')
  assert.ok(a.homing)
  assert.equal(b.homing, undefined)
  const double = lab(1101, 1602, 1301)
  cast(double, double.players[0])
  assert.equal(double.shots.length, 2)
  assert.ok(double.shots.every(shot => shotStats(double.deck, shot).contacts[0].id === 'infect'))
  assert.throws(() => compilePreset([1601, 1101]), /基础卡/)
})

test('灼烧后爆炸首击翻倍，反向首击不翻倍；普通灼烧每半秒一跳并到期', () => {
  for (const [first, second, damage] of [[1601, 1603, 4], [1603, 1601, 2]]) {
    const s = lab(1101, first, second)
    placeDummy(s, 228, 80)
    cast(s, s.players[0])
    advance(s, 22)
    const [a, b] = s.rooms[0].enemies
    assert.equal(a.hp, 28 - damage)
    assert.equal(b.hp, 30 - damage)
    assert.equal(b.burn, undefined)
    advance(s, 14)
    assert.equal(a.hp, 28 - damage)
    advance(s, 46)
    assert.equal(a.hp, 24 - damage)
    assert.equal(a.burn, undefined)
  }
})

test('感染只传播一次，先感染再电击可立即传导，麻痹有冷却', () => {
  for (const [first, second, conduct] of [[1602, 1604, true], [1604, 1602, false]]) {
    const s = lab(1101, first, second)
    placeDummy(s, 236, 80)
    placeDummy(s, 264, 80)
    cast(s, s.players[0])
    advance(s, 22)
    const [a, b, c] = s.rooms[0].enemies
    assert.equal(a.hp, 27)
    assert.equal(a.stunUntil, 28)
    assert.equal(b.hp, conduct ? 29 : 30)
    assert.equal(c.hp, 30)
    advance(s, 20)
    assert.ok(b.infect)
    assert.equal(a.hp, 26)
    advance(s, 60)
    assert.equal(b.hp, conduct ? 26 : 27)
    assert.equal(c.hp, 30)
    assert.equal(b.infect, undefined)
    assert.equal(c.infect, undefined)
  }
  const s = lab(1101, 1604)
  s.players[0].x = px(196)
  for (let i = 0; i < 9; i++) step(s, [[0, 0, 127, 0, FIRE]])
  assert.equal(s.rooms[0].enemies[0].stunUntil, 7)
})

test('灼烧刷新不推迟伤害，持续伤害击杀可触发下一弹，木偶复活清除状态', () => {
  const s = lab(1101, 1601, 1402, 1103)
  s.players[0].x = px(196)
  s.rooms[0].enemies[0].hp = 5
  for (let i = 0; i < 9; i++) step(s, [[0, 0, 127, 0, FIRE]])
  advance(s, 7)
  assert.equal(s.kills, 1)
  assert.equal(s.shots[0].volley, 1)
  advance(s, 15)
  assert.equal(s.rooms[0].enemies[0].burn, undefined)
  assert.equal(s.rooms[0].enemies[0].hp, 30)
})

test('顺序编译：修饰只作用于左侧基础弹，多重并发，玩家各自循环；开箱不破坏结构', () => {
  const initial = { slots: [1102, 1001, 1202, 1301, 1103, 1104, 1201], buffs: [1504, 1004] }
  const s = createAdventure(34, 2, initial)
  const [p, other] = s.players
  assert.equal(p.maxHp, 8)
  assert.equal(other.hp, 8)
  assert.equal(p.buffs.shield, 1)
  assert.notEqual(p.buffs, other.buffs)
  assert.equal(s.deck.stats.shield, undefined)
  assert.equal(s.deck.sequence.volleys[0].spells[0].stats.moveSpeed, undefined)
  cast(s, p)
  assert.deepEqual(s.shots.map(b => b.damage), [3, 2])
  assert.deepEqual(s.shots.map(b => b.pierce), [1, 0])
  assert.ok(shotStats(s.deck, s.shots[0]).splash)
  assert.ok(shotStats(s.deck, s.shots[1]).freeze)
  cast(s, p)
  assert.ok(shotStats(s.deck, s.shots[2]).homing)
  cast(s, other)
  assert.equal(s.shots.length, 5)
  acquireCard(s, 1001)
  cast(s, p)
  assert.deepEqual(s.shots.slice(-2).map(b => b.damage), [4, 3])
  assert.equal(p.maxHp, 8)
  assert.equal(s.deck.sequence.count, initial.slots.length)
  assert.notEqual(combatHash(undefined, initial), combatHash(undefined, { ...initial, slots: initial.slots.slice().reverse() }))
  assert.notEqual(combatHash(undefined, initial), combatHash(undefined, { ...initial, buffs: [] }))
})

test('触发载荷按帧依次释放；穿透不重复施法，命中后两颗分别携带冰晶和雷电', () => {
  const s = lab(1102, 1202, 1401, 1103, 1301, 1104)
  placeDummy(s, 240, 80)
  const room = s.rooms[0]
  cast(s, s.players[0])
  assert.equal(s.deck.sequence.rounds.length, 1)
  assert.equal(s.shots.length, 1)
  for (let i = 0; i < 22; i++) step(s, [])
  assert.equal(s.shots.length, 3)
  assert.equal(s.shots[0].triggered, true)
  assert.deepEqual(s.shots.slice(1).map(b => b.age), [0, 0])
  assert.ok(shotStats(s.deck, s.shots[1]).freeze)
  assert.ok(shotStats(s.deck, s.shots[2]).chain)
  for (let i = 0; i < 8; i++) step(s, [])
  assert.ok(room.enemies[1].hp < 28)
  assert.equal(s.shots.length, 0)
})

test('载荷排除父弹已命中目标后，到达新目标时仍能首次分裂', () => {
  const s = lab(1101, 1401, 1102, 1305)
  placeDummy(s, 240, 80)
  cast(s, s.players[0])
  for (let i = 0; i < 27; i++) step(s, [])
  assert.equal(s.shots.filter(b => b.child).length, 2)
})

test('定时、死亡、反弹、消失触发和嵌套激光，载荷不会被当作独立轮次', () => {
  for (const id of [1402, 1403, 1404, 1405]) {
    const s = lab(1101, id, 1102, 1401, 1106)
    const room = s.rooms[0]
    cast(s, s.players[0])
    const b = s.shots[0]
    if (id === 1402) {
      room.enemies[0].hp = 1
      b.x = px(202)
    } else if (id === 1403) b.age = 9
    else b.x = px(287)
    advanceShots(s, room)
    const payload = s.shots.find(shot => shot.volley === 1)
    assert.ok(payload, `触发 ${id}`)
    assert.equal(s.deck.sequence.rounds.length, 1)
    assert.ok(shotStats(s.deck, payload).splash)
  }
  const s = lab(1102, 1405, 1103, 1401, 1106)
  cast(s, s.players[0])
  for (let i = 0; i < 24; i++) step(s, [])
  assert.ok(s.traces.some(fx => fx.kind === 'beam'))
  assert.equal(s.practice.hits, 3)
})

test('拒绝断链、超等级、空牌组、无效槽位、超深嵌套和重名；练习加成可单独移除', () => {
  for (const slots of [[], [1501], [1401, 1101], [1102, 1401], [1302, 1102], [1101, 1101],
    [1201, 1301, 1101, 1102], [999], Array(17).fill(1001),
    [1101, 1401, 1102, 1402, 1103, 1403, 1104, 1404, 1105, 1405, 1106]]) {
    assert.throws(() => compilePreset(slots))
  }
  const item = { name: '测试', slots: [1101] }
  assert.throws(() => validatePresets({ decks: [item, item], starter: null }), /名称重复/)
  assert.throws(() => compilePreset([1101, 1504]), /玩家被动/)
  assert.throws(() => compilePreset([1101], [1601]), /武器牌序/)
  const s = lab(1101)
  loadPreset(s, { slots: [1101], buffs: [1004] })
  editDeck(s, 1101, -1)
  assert.equal(s.deck.sequence.count, 1)
  editDeck(s, 1004, 1)
  assert.equal(s.players[0].maxHp, 10)
  editDeck(s, 1004, -1)
  assert.equal(s.players[0].maxHp, 8)
  editDeck(s, 0, 0)
  assert.equal(s.players[0].maxHp, 6)
  assert.equal(s.deck.sequence, undefined)
})

test('四人复杂牌组逐帧回放一致，事件弹幕有界', () => {
  const preset = { slots: [1102, 1202, 1302, 1601, 1603, 1104, 1602, 1604, 1105, 1403, 1103, 1301, 1305, 1101, 1405, 1106],
    buffs: [1504, 1005] }
  const a = createAdventure(14, 4, preset)
  const b = createAdventure(14, 4, preset)
  for (const s of [a, b]) {
    s.room = s.rooms.find(r => r.kind === 'fight').id
    for (const p of s.players) p.safe = 1000
    for (const e of s.rooms[s.room].enemies) e.hp = 10000
    for (const id of [1003, 1303, 1304, 1201]) acquireCard(s, id)
  }
  for (let i = 0; i < 180; i++) {
    const frame = packFrame(a, a.players.map(() => [0, 0, 0, 0, FIRE]))
    consume(b, JSON.parse(JSON.stringify(frame)))
    assert.ok(a.shots.filter(shot => !shot.hostile).length <= rules.maxPlayerShots)
    assert.equal(checksum(a), checksum(b))
  }
})


test('拖拽调换灼烧与爆炸顺序会改变首击伤害', () => {
  const { reorderSequence } = require('../js/core/practice')
  const { shotStats } = require('../js/core/projectiles')
  const s = lab(1101, 1601, 1603)
  cast(s, s.players[0])
  advance(s, 22)
  assert.equal(s.rooms[0].enemies[0].hp, 24)
  reorderSequence(s, 1, 2)
  assert.deepEqual(s.deck.slots.slice(0, 3), [1101, 1603, 1601])
  cast(s, s.players[0])
  advance(s, 22)
  assert.equal(s.rooms[0].enemies[0].hp, 26)
  reorderSequence(s, 0, 2)
  assert.deepEqual(s.deck.slots.slice(0, 3), [1603, 1601, 1101])
  cast(s, s.players[0])
  assert.deepEqual(shotStats(s.deck, s.shots[0]).contacts.map(c => c.id), ['blast', 'burn'])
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
  assert.ok(data.cards.length >= 37)
  const slots = [1102, 1601, 1401, 1103, 1301, 1104]
  const buffs = [1504]
  const config = { starter: '测试', decks: [{ name: '测试', slots, buffs }] }
  const result = await (await request('/api/preview', 'POST', { slots, buffs })).json()
  assert.equal(result.frames.length, 5 * FPS)
  assert.ok(result.hits > 0)
  assert.deepEqual(result.plan[0][0].spells, [[0, 1]])
  assert.equal(result.plan[0][1].spells.length, 2)
  assert.equal((await request('/api/validate', 'POST', { config })).status, 200)
  const put = payload => request('/api/decks', 'PUT', payload)
  const payload = { config, revision: data.revision }
  assert.equal((await put(payload)).status, 200)
  assert.equal((await put(payload)).status, 409)
  const fresh = await (await request('/api/editor')).json()
  assert.deepEqual(fresh.config, config)
  assert.equal((await put({ ...fresh, config: { starter: '不存在', decks: [] } })).status, 400)
  assert.deepEqual(require(file), config)
})
