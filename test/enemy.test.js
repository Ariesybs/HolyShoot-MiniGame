const test = require('node:test')
const assert = require('node:assert/strict')
const { px } = require('../js/core/fixed')
const { point } = require('../js/core/dungeon')
const { create, step, IDLE, FIRE } = require('../js/core/game')
const { checksum, packFrame, consume } = require('../js/core/sync')
const { blocked } = require('../js/core/projectiles')
const { define } = require('../js/core/enemy/behaviors')
const { kinds, compileKinds, createEnemy, pickType, freeId } = require('../js/core/enemy/kinds')
const { MAX_HOSTILE } = require('../js/core/enemy/ai')
const roster = require('../js/config/enemies')

// 空旷战斗房：无石柱、无道具，玩家血量充足，只放指定的敌人。
function arena(floor, enemies, at = point(144, 80), seed = 7, count = 1) {
  const s = create(seed, count)
  s.floor = floor
  const room = s.rooms.find(r => r.kind === 'fight')
  s.room = room.id
  room.blocks = []
  room.items = []
  room.pending = 0
  room.enemies = enemies
  s.players.forEach((p, i) => Object.assign(p, at, { y: at.y + px(i * 12), hp: 999, maxHp: 999, safe: 0 }))
  return { s, room, p: s.players[0] }
}
// 冻住的远处幽灵，防止测试中房间提前清场（清场会清空危险区）。
const anchor = id => Object.assign(createEnemy('wisp', point(280, 150), id, 1, 0), { frozen: 9999 })
const idle = s => step(s, [IDLE])
const pos = e => ({ x: e.x, y: e.y })

test('怪物表校验：未知行为、缺参数、越界、层数、引用和必需项', () => {
  const bad = edit => {
    const rows = structuredClone(roster)
    edit(rows)
    return () => compileKinds(rows)
  }
  assert.doesNotThrow(bad(() => {}))
  assert.throws(bad(r => { r.wisp.behaviors[0].id = 'teleport' }), /未知行为/)
  assert.throws(bad(r => { delete r.wisp.behaviors[0].params.speed }), /chase 参数/)
  assert.throws(bad(r => { r.wisp.behaviors[0].params.speed = 99999 }), /chase\.speed 第 1 层/)
  assert.throws(bad(r => { r.wisp.behaviors[0].params.speed = [1, 2] }), /3 层数组/)
  assert.throws(bad(r => { r.wisp.behaviors[0].params.speed = 1.5 }), /chase\.speed/)
  assert.throws(bad(r => { r.wisp.behaviors[0].phase = 3 }), /phase/)
  assert.throws(bad(r => { r.summoner.behaviors[1].params.type = 'dragon' }), /未知怪物/)
  assert.throws(bad(r => { delete r.warden }), /缺少首领/)
  assert.throws(bad(r => { for (const row of Object.values(r)) if (row.spawn) row.spawn[0] = 0 }), /第 1 层没有/)
  assert.throws(() => define('chase', { params: { speed: 1 }, tick() {} }), /重复/)
  assert.throws(() => define('broken', { params: { speed: 0 }, tick() {} }), /上限/)
})

test('按层权重生成：首领和召唤专用怪不随机出现，新怪物按层解锁', () => {
  let seed = 12345
  const rand = limit => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return (seed >>> 8) % limit
  }
  for (let floor = 1; floor <= 3; floor++) {
    const seen = new Set()
    for (let i = 0; i < 3000; i++) seen.add(pickType(rand, floor))
    const expected = Object.keys(kinds).filter(type => kinds[type].spawn[floor - 1] > 0)
    assert.deepEqual([...seen].sort(), expected.sort())
    assert.ok(!seen.has('warden'))
  }
  assert.ok(kinds.bomber.spawn[0] === 0 && kinds.bomber.spawn[1] > 0)
  const ids = Array.from({ length: 31 }, (_, id) => ({ id }))
  assert.equal(freeId(ids), -1)
  assert.equal(freeId(ids.filter(e => e.id !== 17)), 17)
})

test('冲锋：蓄力期间原地预警，撞墙眩晕，冲完未撞墙则不眩晕', () => {
  const e = createEnemy('charger', point(30, 80), 0, 1, 0)
  const { s } = arena(1, [e, anchor(1)], point(8, 80))
  idle(s)
  assert.ok(e.charge && e.busy === 2)
  const held = pos(e)
  while (e.charge.wind) idle(s)
  assert.deepEqual(pos(e), held)
  for (let i = 0; i < 40 && e.charge; i++) idle(s)
  assert.equal(e.charge, null)
  assert.equal(e.busy, 0)
  assert.ok(e.stunUntil > s.frame && e.x >= px(6))
  const stunned = pos(e)
  for (let i = 0; i < 10; i++) idle(s)
  assert.deepEqual(pos(e), stunned)

  const free = createEnemy('charger', point(144, 80), 0, 1, 0)
  const open = arena(1, [free, anchor(1)], point(44, 80)).s
  idle(open)
  assert.ok(free.charge)
  for (let i = 0; i < 60 && free.charge; i++) idle(open)
  assert.equal(free.charge, null)
  assert.ok(!(free.stunUntil > open.frame))
  assert.ok(free.x < px(144 - 40))
})

test('爆虫：引信爆炸只伤一次；被提前击杀则留下延迟爆炸的危险区', () => {
  const fuse = createEnemy('bomber', point(100, 80), 0, 2, 0)
  const a = arena(2, [fuse, anchor(1)], point(110, 80))
  idle(a.s)
  assert.ok(fuse.fuse && fuse.busy === 2)
  const frames = kinds.bomber.floors[1][1].params.frames
  for (let i = 1; i < frames; i++) idle(a.s)
  assert.equal(a.p.hp, 999)
  idle(a.s)
  assert.equal(a.p.hp, 998)
  assert.ok(a.s.traces.some(t => t.kind === 'boom'))
  idle(a.s)
  assert.ok(!a.room.enemies.includes(fuse))
  assert.equal(a.s.hazards.length, 0)

  const early = createEnemy('bomber', point(100, 80), 0, 2, 0)
  early.hp = 0
  const b = arena(2, [early, anchor(1)], point(110, 80))
  idle(b.s)
  assert.ok(!b.room.enemies.includes(early))
  assert.equal(b.s.hazards.length, 1)
  const { at } = b.s.hazards[0]
  while (b.s.frame < at - 1) idle(b.s)
  assert.equal(b.p.hp, 999)
  idle(b.s)
  assert.equal(b.p.hp, 998)
  assert.equal(b.s.hazards.length, 0)
})

test('首领：半血进入二阶段并换招，召唤数量受上限约束', () => {
  const calm = createEnemy('warden', point(200, 80), 0, 2, 0)
  const one = arena(2, [calm], point(100, 80)).s
  for (let i = 0; i < 30; i++) idle(one)
  assert.equal(calm.phase, 1)
  assert.equal(one.hazards.length, 0)

  const boss = createEnemy('warden', point(200, 80), 0, 2, 0)
  const { s, room } = arena(2, [boss], point(100, 80))
  boss.hp = boss.maxHp / 2
  idle(s)
  assert.equal(boss.phase, 2)
  assert.ok(s.traces.some(t => t.kind === 'roar'))
  let hazard = false
  let wisps = 0
  for (let i = 0; i < 300; i++) {
    idle(s)
    hazard ||= s.hazards.length > 0
    const now = room.enemies.filter(e => e.type === 'wisp')
    wisps = Math.max(wisps, now.length)
    assert.ok(now.length <= 4)
  }
  assert.ok(hazard)
  assert.ok(wisps > 0)
  assert.equal(new Set(room.enemies.map(e => e.id)).size, room.enemies.length)
})

test('唤灵师：召唤物带出场延迟，场上同类不超过上限', () => {
  const caster = createEnemy('summoner', point(144, 80), 0, 1, 0)
  const { s, room } = arena(1, [caster], point(144, 20))
  idle(s)
  idle(s)
  const first = room.enemies.filter(e => e.type === 'wisp')
  assert.equal(first.length, 2)
  assert.ok(first.every(e => e.wake > 0 && e.id > 0 && e.id <= 30))
  const held = first.map(pos)
  idle(s)
  assert.deepEqual(first.map(pos), held)
  for (let i = 0; i < 170 * 5; i++) {
    idle(s)
    assert.ok(room.enemies.filter(e => e.type === 'wisp').length <= 6)
  }
  assert.equal(room.enemies.filter(e => e.type === 'wisp').length, 6)
})

test('保持距离的怪物不会停在石柱里', () => {
  const tower = createEnemy('turret', point(144, 80), 0, 1, 0)
  const { s, room } = arena(1, [tower], point(144, 30))
  room.blocks = [point(144, 80)]
  for (let i = 0; i < 80; i++) idle(s)
  assert.ok(!blocked(room, tower, 4))
  const parked = pos(tower)
  for (let i = 0; i < 20; i++) idle(s)
  assert.deepEqual(pos(tower), parked)
})

test('敌弹数量有上限', () => {
  const towers = Array.from({ length: 30 }, (_, i) => createEnemy('turret', point(40 + (i % 10) * 20, 30 + (i >> 3) * 30), i, 3, 0))
  const { s } = arena(3, towers, point(144, 150))
  for (let i = 0; i < 120; i++) {
    idle(s)
    assert.ok(s.shots.filter(b => b.hostile).length <= MAX_HOSTILE)
  }
})

test('全部怪物混战：双人联机回放逐帧一致，状态可无损序列化', () => {
  const lineup = () => [
    ...Object.keys(kinds).map((type, i) => createEnemy(type, point(30 + i * 36, i % 2 ? 30 : 130), i, 3, 10 + i * 5)),
    createEnemy('bomber', point(150, 80), 10, 3, 0)
  ]
  const a = arena(3, lineup(), point(144, 80), 97313, 2)
  const b = arena(3, lineup(), point(144, 80), 97313, 2)
  assert.equal(checksum(a.s), checksum(b.s))
  const seen = { charge: false, fuse: false, hazard: false, phase: false, summon: false }
  for (let n = 0; n < 900 && a.s.status === 'playing'; n++) {
    const inputs = a.s.players.map((_, i) => [(n * 7 + i * 31) % 255 - 127, (n * 13 + i * 17) % 255 - 127, 0, 0, FIRE, 0])
    consume(b.s, JSON.parse(JSON.stringify(packFrame(a.s, inputs))))
    assert.equal(checksum(a.s), checksum(b.s))
    const room = a.room
    seen.charge ||= room.enemies.some(e => e.charge)
    seen.fuse ||= room.enemies.some(e => e.fuse)
    seen.hazard ||= a.s.hazards.length > 0
    seen.phase ||= room.enemies.some(e => e.phase === 2)
    seen.summon ||= room.enemies.some(e => e.wake)
    assert.deepEqual(JSON.parse(JSON.stringify(room.enemies)), room.enemies)
  }
  assert.ok(a.s.kills > 0)
  assert.deepEqual(seen, { charge: true, fuse: true, hazard: true, phase: true, summon: true })
})
