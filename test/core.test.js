const test = require('node:test')
const assert = require('node:assert/strict')
const { px, div, mul, vector, isqrt } = require('../js/core/fixed')
const { generate, SPAWNS, DOORS, DIRS, point } = require('../js/core/dungeon')
const { create, step, nearby, validInput, IDLE, USE, FIRE, DASH, PICK, REFRESH, EXCHANGE,
  DRAFT_READY, canRefreshDraft, CARD_FX, CHOICE_LIMIT, FPS } = require('../js/core/game')
const { checksum, packFrame, consume } = require('../js/core/sync')
const { acquireCard } = require('../js/core/card/deck')
const { createEnemy } = require('../js/core/enemy/kinds')
const { dropCoins, updateCoins, coinChance, coinText, MAX_COINS } = require('../js/core/coins')
const { setupPractice } = require('../js/core/practice')
const { catalog, upgradeCost } = require('../js/core/card/catalog')
const rules = require('../js/config/cardRules')
const use = [0, 0, 0, 0, USE, 0]

test('定点负数、除零、整数平方根和短向量', () => {
  assert.equal(mul(div(px(-3), px(2)), px(4)), px(-6))
  assert.equal(div(-1, 3), -85)
  assert.throws(() => div(1, 0))
  for (const n of [0, 1, 3, 4, 1000, 7100000000, Number.MAX_SAFE_INTEGER]) {
    assert.equal(isqrt(n), Math.floor(Math.sqrt(n)))
  }
  assert.deepEqual(vector(1, -1, px(1)), { x: 181, y: -181 })
  assert.deepEqual(vector(0, 0, px(5)), { x: 0, y: 0 })
  assert.ok(!validInput([0, 0, 128, 0, 0, 0]))
  assert.ok(!validInput([0, 0, 0, 0, 128, 0]))
  for (const bit of [...PICK, REFRESH, EXCHANGE]) assert.ok(validInput([0, 0, 0, 0, bit, 0]))
  assert.ok(!validInput([0, 1.5, 0, 0, 0, 0]))
  // 第 6 位为升级技能槽：0 表示不升级，1～4 对应四个槽，旧版 5 元输入被拒绝。
  for (const slot of [0, 1, 4]) assert.ok(validInput([0, 0, 0, 0, 0, slot]))
  for (const slot of [-1, 5, 0.5]) assert.ok(!validInput([0, 0, 0, 0, 0, slot]))
  assert.ok(!validInput([0, 0, 0, 0, 0]))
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

test('只用操作输入从营地进战斗房，清场选牌后原路返回', () => {
  const s = create(97313)
  const dir = s.rooms[0].links.findIndex(id => id >= 0 && s.rooms[id].kind === 'fight')
  for (let n = 0; n < 80 && s.room === 0; n++) step(s, [[...DIRS[dir], 0, 0, USE]])
  assert.notEqual(s.room, 0)
  assert.equal(s.rooms[s.room].clear, false)
  for (let n = 0; n < 30 * FPS && !s.rooms[s.room].clear; n++) step(s, [[0, 0, 0, 0, FIRE]])
  assert.ok(s.rooms[s.room].clear)
  assert.equal(s.draft.selected, -1)
  step(s, [use])
  assert.notEqual(s.room, 0)
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  step(s, [[0, 0, 0, 0, PICK[0], 0]])
  for (let i = 0; i < CARD_FX; i++) step(s, [])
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
      0, 0, n === 0 ? USE : FIRE | (n % 50 ? 0 : DASH), 0])
    const packet = JSON.parse(JSON.stringify(packFrame(a, inputs)))
    consume(b, packet)
    assert.equal(checksum(a), checksum(b))
  }
  assert.ok(a.kills)
  assert.throws(() => consume(b, { frame: 902, inputs: [] }), /帧序列/)
  assert.throws(() => consume(b, { frame: 901, inputs: a.players.map(() => IDLE), hash: -1 }), /校验/)
})

test('冒险模式与练习场一致：每 5 次命中暴击双倍，记录伤害飘字，切房清空', () => {
  const s = create(8)
  const room = s.rooms.find(r => r.kind === 'fight')
  s.room = room.id
  room.blocks = []
  room.pending = 0
  room.enemies = [Object.assign(createEnemy('turret', point(200, 80), 0, 1, 0), { hp: 999, maxHp: 999, frozen: 9999 })]
  Object.assign(s.players[0], point(144, 80), { hp: 99, maxHp: 99 })
  const target = room.enemies[0]
  const amounts = []
  for (let n = 0; n < 200 && s.hits < 5; n++) {
    const before = target.hp
    step(s, [[0, 0, 0, 0, FIRE]])
    if (target.hp < before) amounts.push(before - target.hp)
    if (s.hits) assert.ok(s.floats.length > 0)
  }
  assert.equal(s.hits, 5)
  assert.deepEqual(amounts, [16, 22, 16, 25, 34])
  assert.equal(s.floats.at(-1).crit, true)
  assert.equal(s.floats.at(-1).amount, amounts[4])
  for (let n = 0; n < 30; n++) step(s, [])
  assert.ok(s.floats.every(f => s.frame - f.frame < 26))
})

// 进入一个已无敌人的战斗房，下一帧即清场并自动选牌。
function clearedFight(s) {
  const room = s.rooms.find(r => r.kind === 'fight')
  s.room = room.id
  room.pending = 0
  room.enemies = []
  return room
}

function readyDraft(seed = 83, count = 1) {
  const s = create(seed, count)
  clearedFight(s)
  step(s, [])
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  return s
}

function draftInput(s, flag, who = s.draft.owner) {
  return s.players.map((_, i) => i === who ? [0, 0, 0, 0, flag, 0] : IDLE)
}

test('选卡刷新花个人金币，不增等级、不延时，优先两张新卡；金币不足和翻牌期间不扣费', () => {
  const s = readyDraft()
  const draft = s.draft
  const old = draft.cards.slice()
  const deck = JSON.stringify(s.deck)
  s.players[0].coins = rules.draftRefreshCost - 1
  step(s, draftInput(s, REFRESH))
  assert.deepEqual(draft.cards, old)
  assert.equal(draft.refreshes, 0)
  const opened = draft.opened
  s.players[0].coins = rules.draftRefreshCost * 2
  step(s, draftInput(s, REFRESH))
  assert.equal(s.players[0].coins, rules.draftRefreshCost)
  assert.equal(draft.refreshes, 1)
  assert.equal(draft.opened, opened)
  assert.equal(draft.presentedAt, s.frame)
  assert.ok(draft.cards.every(id => !old.includes(id)))
  assert.equal(new Set(draft.cards).size, 2)
  assert.equal(JSON.stringify(s.deck), deck)
  step(s, draftInput(s, REFRESH))
  assert.equal(draft.refreshes, 1)
  assert.equal(s.players[0].coins, rules.draftRefreshCost)
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  step(s, draftInput(s, REFRESH))
  assert.equal(draft.refreshes, 2)
  assert.equal(s.players[0].coins, 0)
})

test('兑换结束选卡，仅个人获得一次金币，原技能不变，重复指令不能重复发放', () => {
  const s = readyDraft(84, 3)
  acquireCard(s, 1102)
  acquireCard(s, 1102)
  const deck = JSON.stringify(s.deck)
  const owner = s.draft.owner
  step(s, draftInput(s, EXCHANGE, (owner + 1) % 3))
  assert.equal(s.draft.selected, -1)
  step(s, draftInput(s, EXCHANGE))
  assert.equal(s.draft.selected, 2)
  assert.equal(s.lastLoot, 'exchange')
  assert.equal(JSON.stringify(s.deck), deck)
  assert.equal(s.rooms[s.room].items.some(i => i.type === 'chest'), false)
  for (let i = 0; i < CARD_FX + 10; i++) step(s, s.players.map(() => [0, 0, 0, 0, EXCHANGE, 0]))
  assert.equal(s.draft, null)
  assert.deepEqual(s.players.map(p => p.coins), s.players.map((_, i) => i === owner ? rules.draftExchangeGold : 0))
  assert.equal(JSON.stringify(s.deck), deck)
})

test('刷新不抽满级卡，无其他卡可换时不扣钱，卡池耗尽也能兑换金币', () => {
  const s = readyDraft()
  s.players[0].coins = 10
  const old = s.draft.cards.slice()
  const fresh = catalog.pool.find(id => !old.includes(id))
  for (const id of catalog.pool) if (![...old, fresh].includes(id)) s.deck.levels[id] = catalog.cards[id].maxLevel
  step(s, draftInput(s, REFRESH))
  assert.ok(s.draft.cards.includes(fresh))
  assert.equal(new Set(s.draft.cards).size, 2)
  assert.ok(s.draft.cards.every(id => [fresh, ...old].includes(id)))
  for (const id of catalog.pool) if (!s.draft.cards.includes(id)) s.deck.levels[id] = catalog.cards[id].maxLevel
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  const coins = s.players[0].coins
  assert.equal(canRefreshDraft(s), false)
  step(s, draftInput(s, REFRESH))
  assert.equal(s.players[0].coins, coins)
  const empty = create(19)
  for (const id of catalog.pool) empty.deck.levels[id] = catalog.cards[id].maxLevel
  clearedFight(empty)
  step(empty, [])
  assert.deepEqual(empty.draft.cards, [null, null])
  for (let i = 0; i < DRAFT_READY; i++) step(empty, [])
  step(empty, draftInput(empty, PICK[0]))
  assert.equal(empty.draft.selected, -1)
  step(empty, draftInput(empty, EXCHANGE))
  assert.equal(empty.players[0].coins, rules.draftExchangeGold)
  assert.equal(empty.draft.selected, 2)
})

test('临近超时刷新不会延长倒计时，截止帧自动兑换且不再扣刷新费用', () => {
  const s = readyDraft(21, 2)
  const opened = s.draft.opened
  s.players[0].coins = 10
  while (s.frame - opened < CHOICE_LIMIT - 2) step(s, [])
  step(s, draftInput(s, REFRESH))
  assert.equal(s.draft.refreshes, 1)
  assert.equal(s.draft.opened, opened)
  step(s, draftInput(s, REFRESH))
  assert.equal(s.draft.selected, 2)
  assert.equal(s.players[0].coins, 10 - rules.draftRefreshCost + rules.draftExchangeGold)
})

test('四人刷新与兑换逐帧回放一致，非选卡玩家操作无效', () => {
  const a = readyDraft(28, 4)
  a.draft.owner = 2
  for (const p of a.players) p.coins = 8
  const b = JSON.parse(JSON.stringify(a))
  const tick = inputs => {
    const packet = packFrame(a, inputs)
    packet.hash = checksum(a)
    consume(b, JSON.parse(JSON.stringify(packet)))
    assert.equal(checksum(a), checksum(b))
  }
  tick(draftInput(a, REFRESH, 0))
  assert.deepEqual(a.players.map(p => p.coins), [8, 8, 8, 8])
  tick(a.players.map(() => [0, 0, 0, 0, REFRESH, 0]))
  assert.deepEqual(a.players.map(p => p.coins), [8, 8, 8 - rules.draftRefreshCost, 8])
  for (let i = 0; i < DRAFT_READY; i++) tick(a.players.map(() => IDLE))
  tick(a.players.map(() => [0, 0, 0, 0, EXCHANGE, 0]))
  for (let i = 0; i < CARD_FX; i++) tick(a.players.map(() => [0, 0, 0, 0, EXCHANGE, 0]))
  assert.equal(a.draft, null)
  assert.equal(a.players[2].coins, 8 - rules.draftRefreshCost + rules.draftExchangeGold)
  assert.deepEqual(a.deck.levels, {})
})

test('清场自动选牌：无需开箱、宝箱不可交互，联机按存活玩家轮流选牌；进入秘藏直接选牌', () => {
  const s = create(41, 3)
  const room = clearedFight(s)
  const chest = room.items.find(i => i.type === 'chest')
  Object.assign(s.players[0], { x: chest.x, y: chest.y })
  s.players[1].hp = 0
  s.drafts = 1
  step(s, [])
  assert.ok(room.clear)
  assert.equal(s.players[1].hp, 2)
  assert.equal(s.draft.owner, 1)
  assert.equal(s.draft.opened, s.frame)
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  step(s, [IDLE, [0, 0, 0, 0, PICK[0], 0]])
  for (let i = 0; i < CARD_FX; i++) step(s, [])
  assert.equal(s.draft, null)
  assert.equal(room.items.some(i => i.type === 'chest'), false)

  // 秘藏无需战斗，进门即选牌；轮到倒下的玩家时顺延给存活玩家。
  const solo = create(41, 2)
  const vault = solo.rooms.find(r => r.kind === 'vault')
  const from = solo.rooms.find(r => r.links.includes(vault.id))
  const dir = from.links.indexOf(vault.id)
  solo.room = from.id
  from.clear = true
  solo.drafts = 1
  solo.players[1].hp = 0
  Object.assign(solo.players[0], point(...DOORS[dir]))
  step(solo, [use])
  assert.equal(solo.room, vault.id)
  assert.equal(solo.draft.owner, 0)
  assert.equal(nearby(solo, Object.assign(solo.players[0], vault.items.find(i => i.type === 'chest'))), undefined)
})

test('联机选牌：仅选牌者可选、动效期间不重复发放、两端校验一致', () => {
  const a = create(73, 2)
  const b = create(73, 2)
  for (const s of [a, b]) {
    const room = clearedFight(s)
    room.items.find(i => i.type === 'chest').cards = [1003, 1004]
    // 满级的卡不再出现在宝箱里。
    for (let i = 0; i < 5; i++) acquireCard(s, 1003)
    s.drafts = 1
  }
  const tick = inputs => {
    consume(b, JSON.parse(JSON.stringify(packFrame(a, inputs))))
    assert.equal(checksum(a), checksum(b))
  }
  tick([IDLE, IDLE])
  assert.equal(a.draft.owner, 1)
  assert.equal(a.draft.cards[1], 1004)
  assert.ok(![1003, 1004].includes(a.draft.cards[0]))
  const pick = [0, 0, 0, 0, PICK[1], 0]
  for (let i = 0; i < DRAFT_READY; i++) tick([IDLE, IDLE])
  tick([pick, IDLE])
  assert.equal(a.draft.selected, -1)
  tick([IDLE, pick])
  assert.equal(a.draft.selected, 1)
  assert.ok(a.players.every(p => p.hp === 8 && p.maxHp === 8))
  for (let i = 0; i < CARD_FX; i++) tick([IDLE, pick])
  assert.equal(a.draft, null)
  assert.equal(a.deck.levels[1004], 1)
})

test('联机超时兑换金币，单机可一直等待且不会自动兑换', () => {
  for (const count of [1, 2]) {
    const s = create(15, count)
    clearedFight(s)
    step(s, [])
    for (let i = 0; i < CHOICE_LIMIT; i++) step(s, [])
    assert.equal(s.draft.selected, count === 1 ? -1 : 2)
    assert.equal(s.players[0].coins, count === 1 ? 0 : rules.draftExchangeGold)
    assert.deepEqual(s.deck.levels, {})
  }
})

test('全队共享、清场复活、传送和结算', () => {
  const s = create(34, 2)
  const room = clearedFight(s)
  const relic = room.items.find(i => i.type === 'chest').cards[0]
  step(s, [use, use])
  assert.equal(s.draft.owner, 0)
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  step(s, [[0, 0, 0, 0, PICK[0], 0]])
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

test('击杀只掉金币：普通怪按概率掉 1 枚，首领固定多掉，召唤物与练习场不掉；点金石提高掉率', () => {
  const s = create(5)
  const room = clearedFight(s)
  room.clear = false
  const enemy = createEnemy('turret', point(200, 80), 0, 1, 0)
  s.deck.buffs.alchemy = 10000
  s.kills = 1
  dropCoins(s, enemy)
  assert.equal(s.coins.length, 1)
  assert.deepEqual(Object.keys(s.coins[0]).sort(), ['age', 'x', 'y'])
  dropCoins(s, { ...enemy, summoned: true })
  assert.equal(s.coins.length, 1)
  s.coins = []
  s.deck.buffs.alchemy = 0
  dropCoins(s, createEnemy('warden', point(200, 80), 0, 1, 0))
  assert.equal(s.coins.length, rules.bossCoins)
  const lab = setupPractice(create(1), FPS)
  lab.deck.buffs.alchemy = 10000
  dropCoins(lab, enemy)
  assert.equal(lab.coins.length, 0)
  const golds = alchemy => {
    const t = create(9)
    t.deck.buffs.alchemy = alchemy
    let gold = 0
    for (let k = 0; k < 1000; k++) {
      t.kills = k
      t.coins = []
      dropCoins(t, enemy)
      assert.ok(t.coins.length <= 1)
      gold += t.coins.length
    }
    return gold
  }
  const base = golds(0)
  assert.ok(Math.abs(base - rules.coinChance / 10) < 60, `基础掉率偏差过大：${base}`)
  assert.ok(golds(3000) - base > 220)
  assert.equal(golds(10000), 1000)
  const rich = create(9)
  assert.equal(coinChance(rich), rules.coinChance)
  acquireCard(rich, 1506)
  acquireCard(rich, 1506)
  assert.equal(coinChance(rich), rules.coinChance + 2000)
  assert.ok(MAX_COINS >= rules.bossCoins)
  assert.equal(coinText(0), '0金')
  assert.equal(coinText(12), '12金')
})

test('金币靠近吸附、清场全屏吸附，拾取入账个人钱包；离房未拾取的归最近玩家', () => {
  const s = create(7, 2)
  const room = clearedFight(s)
  room.clear = false
  room.enemies = [createEnemy('turret', point(250, 20), 0, 1, 0)]
  Object.assign(s.players[0], point(40, 80))
  Object.assign(s.players[1], point(240, 80))
  s.coins = [{ ...point(60, 80), age: 0 }, { ...point(150, 140), age: 0 }]
  for (let i = 0; i < 10; i++) updateCoins(s, room)
  assert.deepEqual(s.players.map(p => p.coins), [1, 0])
  assert.equal(s.coins.length, 1)
  room.clear = true
  for (let i = 0; i < 30; i++) updateCoins(s, room)
  assert.deepEqual(s.players.map(p => p.coins), [1, 1])
  s.coins = [{ ...point(230, 80), age: 0 }, { ...point(232, 82), age: 0 }]
  const dir = room.links.findIndex(id => id >= 0)
  Object.assign(s.players[0], point(...DOORS[dir]))
  step(s, [use, IDLE])
  assert.notEqual(s.room, room.id)
  assert.deepEqual(s.players.map(p => p.coins), [1, 3])
  assert.deepEqual(s.coins, [])
})

test('花个人金币升级共享技能槽：价格随等级上涨，钱不够、空槽、满级都不扣钱；练习场免费', () => {
  const s = create(3, 2)
  acquireCard(s, 1101)
  const [p, other] = s.players
  const upgrade = (who, slot) => {
    const inputs = [IDLE, IDLE]
    inputs[who] = [0, 0, 0, 0, 0, slot + 1]
    step(s, inputs)
  }
  other.coins = upgradeCost(1101, 1) - 1
  upgrade(1, 0)
  assert.equal(s.deck.slots[0].level, 1)
  assert.equal(other.coins, upgradeCost(1101, 1) - 1)
  other.coins = 10000
  upgrade(1, 1)
  assert.equal(other.coins, 10000)
  let spent = 0
  for (let level = 1; level < 5; level++) {
    spent += upgradeCost(1101, level)
    upgrade(1, 0)
    assert.equal(s.deck.slots[0].level, level + 1)
    assert.equal(s.upgraded.player, 1)
  }
  assert.deepEqual(rules.upgradeCost.slice(0, 4).reduce((a, b) => a + b), spent)
  assert.equal(other.coins, 10000 - spent)
  assert.equal(p.coins, 0)
  assert.equal(upgradeCost(1101, 5), 0)
  upgrade(1, 0)
  assert.equal(other.coins, 10000 - spent)
  assert.equal(s.deck.slots[0].level, 5)
  assert.equal(s.deck.spells[0].stats.damage, rules.base.damage)
  assert.equal(s.deck.spells[0].fire[0].params.count, 5)

  const lab = setupPractice(create(1), FPS)
  acquireCard(lab, 1102)
  step(lab, [[0, 0, 0, 0, 0, 1]])
  assert.equal(lab.deck.slots[0].level, 2)
  assert.equal(lab.players[0].coins, 0)
})

test('普通房在有敌人时持续补怪，清得快立即补，全部消灭才结算', () => {
  for (const floor of [1, 2, 3]) {
    const s = create(37, 2)
    s.floor = floor
    s.rooms = generate(s.seed, floor, 2)
    const room = s.rooms.find(r => r.kind === 'fight')
    s.room = room.id
    s.players[1].hp = 0
    const first = room.enemies.length
    const total = first + room.pending
    assert.ok(total >= 20 && total <= 40)
    for (const e of room.enemies) e.frozen = 999
    for (let i = 1; i < SPAWNS[floor - 1].interval; i++) step(s, [])
    assert.equal(room.enemies.length, first)
    step(s, [])
    assert.equal(room.enemies.length, first + 1)
    assert.equal(room.enemies.at(-1).wake, 12)
    let spawned = first + 1
    while (spawned < total) {
      room.enemies = []
      step(s, [use])
      assert.equal(room.enemies.length, 1)
      assert.equal(room.pending, total - ++spawned)
      assert.equal(room.clear, false)
      assert.equal(s.draft, null)
      assert.equal(s.players[1].hp, 0)
    }
    room.enemies = []
    step(s, [])
    assert.ok(room.clear && s.draft)
    assert.equal(s.players[1].hp, 2)
    assert.equal(s.drafts, 1)
  }
})

test('满场保留补怪名额，腾出位置后当帧补齐，复用编号不继承命中记录', () => {
  const s = create(37)
  const room = s.rooms.find(r => r.kind === 'fight')
  s.room = room.id
  room.blocks = []
  const { cap } = SPAWNS[0]
  room.enemies = Array.from({ length: cap }, (_, id) => ({
    ...createEnemy('wisp', point(40 + 24 * id, 60), id, 1, 100), frozen: 100
  }))
  room.spawnIn = 1
  const pending = room.pending
  step(s, [])
  assert.equal(room.pending, pending)
  assert.equal(room.enemies.length, cap)
  room.enemies[0].hp = 0
  s.shots.push({ ...point(144, 120), vx: 1, vy: 0, hitMask: 3, damage: 2 })
  step(s, [])
  assert.equal(room.pending, pending - 1)
  assert.equal(room.enemies.length, cap)
  assert.equal(room.enemies.at(-1).id, 0)
  assert.equal(s.shots[0].hitMask, 2)
})
