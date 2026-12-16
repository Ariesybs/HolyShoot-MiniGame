const test = require('node:test')
const assert = require('node:assert/strict')
const { px, div, mul, vector, isqrt } = require('../js/core/fixed')
const { generate, DOORS, DIRS, point } = require('../js/core/dungeon')
const { create, step, nearby, validInput, IDLE, USE, FIRE, DASH, PICK, CARD_FX, CHOICE_LIMIT } = require('../js/core/game')
const { checksum, packFrame, consume } = require('../js/core/sync')
const { acquireCard } = require('../js/core/card/deck')
const use = [0, 0, 0, 0, USE]

test('定点负数、除零、整数平方根和短向量', () => {
  assert.equal(mul(div(px(-3), px(2)), px(4)), px(-6))
  assert.equal(div(-1, 3), -85)
  assert.throws(() => div(1, 0))
  for (const n of [0, 1, 3, 4, 1000, 7100000000, Number.MAX_SAFE_INTEGER]) {
    assert.equal(isqrt(n), Math.floor(Math.sqrt(n)))
  }
  assert.deepEqual(vector(1, -1, px(1)), { x: 181, y: -181 })
  assert.deepEqual(vector(0, 0, px(5)), { x: 0, y: 0 })
  assert.ok(!validInput([0, 0, 128, 0, 0]))
  assert.ok(!validInput([0, 0, 0, 0, 32]))
  for (const bit of PICK) assert.ok(validInput([0, 0, 0, 0, bit]))
  assert.ok(!validInput([0, 1.5, 0, 0, 0]))
})

test('1000 个种子：连通、双向门、唯一最远首领及随机物品', () => {
  const maps = new Set()
  for (let i = 0; i < 1000; i++) {
    const rooms = generate(i, i % 3 + 1, i % 4 + 1)
    assert.equal(rooms.filter(r => r.kind === 'vault').length, 1)
    assert.equal(rooms.filter(r => r.kind === 'boss').length, 1)
    const queue = [0]
    const depth = [0]
    for (const id of queue) {
      const r = rooms[id]
      r.links.forEach((link, dir) => {
        if (link < 0) return
        assert.equal(rooms[link].links[(dir + 2) % 4], id)
        if (depth[link] === undefined) {
          depth[link] = depth[id] + 1
          queue.push(link)
        }
      })
      for (const actor of [...r.enemies, ...r.items]) {
        assert.ok(Number.isInteger(actor.x) && Number.isInteger(actor.y))
        assert.ok(!r.blocks.some(b => b.x === actor.x && b.y === actor.y))
      }
      if (['fight', 'vault'].includes(r.kind)) {
        const chests = r.items.filter(item => item.type === 'chest')
        assert.equal(chests.length, 1)
        assert.equal(chests[0].cards.length, 2)
        assert.equal(new Set(chests[0].cards).size, 2)
      }
    }
    assert.equal(queue.length, rooms.length)
    assert.equal(depth[rooms.find(r => r.kind === 'boss').id], Math.max(...depth))
    maps.add(JSON.stringify(rooms.map(r => r.links)))
  }
  assert.ok(maps.size > 900)
})

test('只用操作输入从营地进战斗房，清场后原路返回', () => {
  const s = create(97313)
  const dir = s.rooms[0].links.findIndex(id => id >= 0 && s.rooms[id].kind === 'fight')
  for (let n = 0; n < 80 && s.room === 0; n++) step(s, [[...DIRS[dir], 0, 0, USE]])
  assert.notEqual(s.room, 0)
  assert.equal(s.rooms[s.room].clear, false)
  for (let n = 0; n < 400 && !s.rooms[s.room].clear; n++) step(s, [[0, 0, 0, 0, FIRE]])
  assert.ok(s.rooms[s.room].clear)
  step(s, [use])
  assert.equal(s.room, 0)
})

test('同种子和同输入的独立回放逐帧一致，拒绝缺帧与校验差异', () => {
  const a = create(97313, 4)
  const b = create(97313, 4)
  const dir = a.rooms[0].links.findIndex(id => id >= 0 && a.rooms[id].kind === 'fight')
  assert.notEqual(dir, -1)
  for (const s of [a, b]) Object.assign(s.players[0], point(...DOORS[dir]))
  for (let n = 0; n < 900; n++) {
    const inputs = a.players.map((_, i) => [n % 97 - 48, (n * 3 + i) % 83 - 42,
      0, 0, n === 0 ? USE : FIRE | (n % 50 ? 0 : DASH)])
    const packet = JSON.parse(JSON.stringify(packFrame(a, inputs)))
    consume(b, packet)
    assert.equal(checksum(a), checksum(b))
  }
  assert.ok(a.kills)
  assert.throws(() => consume(b, { frame: 902, inputs: [] }), /帧序列/)
  assert.throws(() => consume(b, { frame: 901, inputs: a.players.map(() => IDLE), hash: -1 }), /校验/)
})

test('联机选牌：仅开箱者可选、动效期间不重复发放、两端校验一致', () => {
  const a = create(73, 2)
  const b = create(73, 2)
  for (const s of [a, b]) {
    const room = s.rooms.find(r => r.kind === 'vault')
    s.room = room.id
    const chest = room.items.find(i => i.type === 'chest')
    chest.cards = [1003, 1004]
    acquireCard(s, 1003)
    acquireCard(s, 1003)
    Object.assign(s.players[1], { x: chest.x, y: chest.y })
  }
  const tick = inputs => {
    consume(b, JSON.parse(JSON.stringify(packFrame(a, inputs))))
    assert.equal(checksum(a), checksum(b))
  }
  tick([IDLE, use])
  assert.equal(a.draft.owner, 1)
  assert.equal(a.draft.cards[1], 1004)
  assert.ok(![1003, 1004].includes(a.draft.cards[0]))
  const pick = [0, 0, 0, 0, PICK[1]]
  tick([pick, IDLE])
  assert.equal(a.draft.selected, -1)
  tick([IDLE, pick])
  assert.equal(a.draft.selected, 1)
  assert.ok(a.players.every(p => p.hp === 8 && p.maxHp === 8))
  for (let i = 0; i < CARD_FX; i++) tick([IDLE, pick])
  assert.equal(a.draft, null)
  assert.equal(a.deck.levels[1004], 1)
})

test('联机超时默认左卡，单机可一直等待', () => {
  for (const count of [1, 2]) {
    const s = create(15, count)
    const room = s.rooms.find(r => r.kind === 'vault')
    s.room = room.id
    const chest = room.items.find(i => i.type === 'chest')
    Object.assign(s.players[0], { x: chest.x, y: chest.y })
    step(s, [use])
    for (let i = 0; i < CHOICE_LIMIT; i++) step(s, [])
    assert.equal(s.draft.selected, count === 1 ? -1 : 0)
  }
})

test('交互按编号裁决、全队共享、清场复活、传送和结算', () => {
  const s = create(34, 2)
  const room = s.rooms.find(r => r.kind === 'vault')
  s.room = room.id
  const chest = room.items.find(i => i.type === 'chest')
  s.players.forEach(p => Object.assign(p, { x: chest.x, y: chest.y }))
  const relic = chest.cards[0]
  step(s, [use, use])
  assert.equal(s.draft.owner, 0)
  step(s, [[0, 0, 0, 0, PICK[0]]])
  for (let i = 0; i < CARD_FX; i++) step(s, [])
  assert.equal(s.deck.levels[relic], 1)
  assert.equal(room.items.filter(i => i.type === 'chest').length, 0)
  for (let floor = 1; floor <= 3; floor++) {
    const boss = s.rooms.find(r => r.kind === 'boss')
    s.room = boss.id
    Object.assign(s.players[0], point(144, 80))
    s.players[1].hp = 0
    assert.equal(nearby(s, s.players[0]), undefined)
    Object.assign(boss.enemies[0], point(158, 80), { hp: 1 })
    step(s, [[0, 0, 0, 0, FIRE]])
    assert.ok(boss.clear)
    assert.equal(s.players[1].hp, 2)
    step(s, [use])
    assert.equal(s.deck.levels[relic], 1)
  }
  assert.equal(s.status, 'won')
  const solo = create(0)
  solo.players[0].hp = 0
  step(solo, [])
  assert.equal(solo.status, 'lost')
})
