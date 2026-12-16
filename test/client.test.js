const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')
const { serve } = require('../server/index')
const { checksum, packFrame, VERSION, CARD_HASH } = require('../js/core/sync')
const { create, step, presets, FPS, DASH, FIRE, REFRESH, EXCHANGE, DRAFT_READY, CARD_FX } = require('../js/core/game')
const rules = require('../js/config/cardRules')
const { catalog, levelText, upgradeCost } = require('../js/core/card/catalog')
const { acquireCard, slotOf } = require('../js/core/card/deck')
const { px } = require('../js/core/fixed')
const { setupPractice } = require('../js/core/practice')
const { createEnemy } = require('../js/core/enemy/kinds')
const Main = require('../js/main')

function mockWx(port) {
  const callbacks = {}
  const noop = () => {}
  const context = new Proxy({
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop })
  }, { get: (obj, key) => obj[key] || noop })
  global.requestAnimationFrame = noop
  global.wx = {
    getWindowInfo: () => ({ windowWidth: 800, windowHeight: 448, pixelRatio: 2 }),
    createCanvas: () => ({ getContext: () => context }),
    connectSocket: () => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}`)
      return {
        onOpen: fn => { socket.onopen = fn },
        onMessage: fn => { socket.onmessage = fn },
        onClose: fn => { socket.onclose = fn },
        onError: fn => { socket.onerror = fn },
        send: options => socket.send(options.data),
        close: () => socket.close()
      }
    }
  }
  for (const name of ['TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel', 'Hide', 'Show']) {
    wx['on' + name] = fn => { callbacks[name] = fn }
  }
  return callbacks
}

function impactApp(practice = false, count = 1) {
  const app = new Main()
  app.state = practice ? setupPractice(create(73), FPS) : create(73, count)
  app.page = 'game'
  const s = app.state
  const p = s.players[0]
  s.rooms[s.room].rocks = []
  s.rooms[s.room].enemies = [createEnemy('wisp', { x: p.x + px(40), y: p.y }, 0, 1, 60)]
  s.rooms[s.room].enemies[0].hp = 999
  return app
}

function impact(app, count = 5) {
  const e = app.state.rooms[app.state.room].enemies[0]
  for (let i = 0; i < count; i++) {
    app.state.shots.push({ x: e.x, y: e.y, vx: 0, vy: 0, damage: 2, owner: 0 })
  }
}

async function until(check) {
  for (let i = 0; i < 300; i++) {
    if (check()) return
    await delay(20)
  }
  assert.fail('等待客户端状态超时')
}

test('小游戏入口：单机触控、松手、后台暂停与返回', () => {
  const hooks = mockWx()
  require('../game')
  const app = new Main()
  function touch(name, id, x, y) {
    hooks[name]({ changedTouches: [{ identifier: id, clientX: x * 2, clientY: y * 2 }] })
  }
  touch('TouchStart', 0, 110, 120)
  assert.equal(app.page, 'game')
  const x = app.state.players[0].x
  touch('TouchStart', 1, 45, 176)
  touch('TouchStart', 2, 372, 176)
  app.last -= 50
  app.loop()
  assert.ok(app.state.players[0].x > x)
  assert.equal(app.state.players[0].casts, 1)
  touch('TouchEnd', 1, 45, 176)
  touch('TouchCancel', 2, 372, 176)
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0, 0])
  hooks.Hide()
  const frame = app.state.frame
  app.loop()
  assert.equal(frame, app.state.frame)
  touch('TouchStart', 0, 130, 135)
  assert.equal(app.page, 'title')
})

test('主界面进入图鉴和练习场：配卡、摆放、受击、暴击开关、退出隔离', () => {
  mockWx()
  const app = new Main()
  function tap(id) {
    app.view.draw(app, 10)
    const b = app.view.buttons.find(button => button.id === id)
    assert.ok(b, `缺少按钮 ${id}`)
    app.touch({ clientX: b.x * 2 + b.w, clientY: b.y * 2 + b.h })
  }
  tap('book')
  const ids = []
  for (let i = 0; i < 5; i++) {
    tap(`tab:${i}`)
    for (;;) {
      ids.push(...app.book.ids)
      for (const id of app.book.ids) {
        tap(`inspect:${id}`)
        assert.equal(app.book.selected, id)
      }
      app.view.draw(app, 10)
      if (!app.view.buttons.some(b => b.id === 'next')) break
      tap('next')
    }
  }
  assert.ok(!app.view.buttons.some(b => b.id === 'tab:5'))
  assert.deepEqual(ids.sort((a, b) => a - b), catalog.pool)
  tap('back')
  tap('practice')
  const s = app.state
  tap('loadout')
  tap('inspect:1102')
  tap('add')
  tap('add')
  tap('subtract')
  tap('tab:4')
  tap('inspect:1504')
  tap('add')
  tap('done')
  assert.deepEqual(s.deck.slots.map(e => e && { id: e.id, level: e.level }), [{ id: 1102, level: 1 }, null, null, null])
  assert.deepEqual(s.deck.passives.map(e => ({ id: e.id, level: e.level })), [{ id: 1504, level: 1 }])
  assert.equal(s.players[0].shield, 1)
  tap('testHit')
  assert.equal(s.players[0].shield, 0)
  assert.equal(s.players[0].hp, 6)
  tap('testHit')
  assert.equal(s.players[0].hp, 5)
  tap('place')
  tap('emptyDummies')
  app.touch({ clientX: 400, clientY: 232 })
  assert.equal(s.rooms[0].enemies.length, 1)
  assert.equal(s.rooms[0].enemies[0].x, px(144))
  assert.equal(app.aim, null)
  tap('place')
  tap('crit')
  assert.equal(s.practice.critEvery, 1)
  app.keyboard({ code: 'KeyJ' }, true)
  for (let i = 0; i < 13; i++) app.advance(i * 34)
  assert.equal(s.practice.total, 48)
  const before = checksum(s)
  tap('slot:0')
  assert.equal(app.cardTip.slot, 0)
  assert.equal(checksum(s), before)
  tap('editHeld')
  assert.equal(app.page, 'loadout')
  assert.equal(app.book.tab, 0)
  assert.equal(app.book.selected, 1102)
  tap('subtract')
  assert.equal(s.deck.slots[0], null)
  assert.equal(s.players[0].shield, 1)
  tap('add')
  tap('done')
  assert.equal(app.cardTip, null)
  assert.equal(s.deck.slots[0].id, 1102)
  tap('resetLab')
  assert.equal(s.practice.total, 0)
  assert.equal(s.deck.slots[0].id, 1102)
  assert.equal(s.deck.passives.length, 1)
  tap('back')
  tap('solo')
  assert.equal(app.state.practice, undefined)
  assert.ok(app.state.deck.slots.every(e => !e))
  assert.deepEqual(app.state.deck.passives, [])
})

test('练习场通过 P 打开预设牌组，按类型装入四槽，清空配卡', () => {
  mockWx()
  const app = new Main()
  app.action('practice')
  app.keyboard({ code: 'KeyP' }, true)
  assert.equal(app.page, 'presets')
  app.view.draw(app, 1)
  assert.ok(presets.decks.length)
  const button = app.view.buttons.find(b => b.id === 'preset:0')
  app.touch({ clientX: button.x * 2 + button.w, clientY: button.y * 2 + button.h })
  assert.equal(app.page, 'game')
  const { deck } = app.state
  const preset = presets.decks[0]
  for (const id of preset.slots) assert.equal(deck.slots[slotOf(id)].id, id)
  assert.deepEqual(deck.passives.map(e => e.id), preset.buffs)
  app.action('resetLab')
  assert.equal(app.state.deck.slots[slotOf(preset.slots[0])].id, preset.slots[0])
  app.action('presets')
  app.action('freeDeck')
  assert.deepEqual(app.state.deck.slots, [null, null, null, null])
  assert.deepEqual(app.state.deck.passives, [])
})

test('点击技能槽显示说明，升级按钮随下一帧输入发出并花费个人金币', () => {
  mockWx()
  const app = new Main()
  app.action('solo')
  const s = app.state
  const p = s.players[0]
  acquireCard(s, 1102)
  const cost = upgradeCost(1102, 1)
  const left = upgradeCost(1102, 2) - 1
  p.coins = cost + left
  app.view.draw(app, 1)
  assert.ok(!app.view.buttons.some(b => b.id === 'slot:1'))
  const tap = id => {
    const b = app.view.buttons.find(button => button.id === id)
    assert.ok(b, `缺少按钮 ${id}`)
    app.touch({ clientX: b.x * 2 + b.w, clientY: b.y * 2 + b.h })
    app.view.draw(app, 1)
  }
  tap('slot:0')
  assert.equal(app.cardTip.slot, 0)
  tap('upgrade:0')
  assert.equal(app.upgrade, 1)
  app.advance(0)
  assert.equal(s.deck.slots[0].level, 2)
  assert.equal(p.coins, left)
  assert.equal(app.upgrade, 0)
  app.view.draw(app, 2)
  const label = app.view.buttons.find(b => b.id === 'upgrade:0')
  assert.ok(label)
  tap('upgrade:0')
  app.advance(1)
  assert.equal(s.deck.slots[0].level, 2)
  assert.equal(p.coins, left)
  app.keyboard({ code: 'Digit1' }, true)
  p.coins = upgradeCost(1102, 2)
  app.advance(2)
  assert.equal(s.deck.slots[0].level, 3)
  assert.equal(p.coins, 0)
})

test('练习场升级免费；被动不占技能槽', () => {
  mockWx()
  const app = new Main()
  app.action('practice')
  const s = app.state
  acquireCard(s, 1102)
  acquireCard(s, 1504)
  assert.equal(s.deck.slots.filter(Boolean).length, 1)
  assert.equal(s.deck.passives.length, 1)
  app.action('upgrade:0')
  app.advance(0)
  assert.equal(s.deck.slots[0].level, 2)
  assert.equal(s.players[0].coins, 0)
})

test('紧凑技能栏贴底显示，四槽热区可点击且不占用上方移动区域', () => {
  mockWx()
  const app = new Main()
  app.action('solo')
  for (const id of [1102, 1603, 1302, 1401]) acquireCard(app.state, id)
  const before = checksum(app.state)
  app.view.draw(app, 1)
  const slots = app.view.buttons.filter(b => b.id.startsWith('slot:'))
  assert.equal(slots.length, 4)
  assert.equal(slots[3].x + slots[3].w - slots[0].x, 103)
  for (const [i, b] of slots.entries()) {
    assert.equal(b.w, 25)
    assert.equal(b.y, 199)
    assert.equal(b.h, 25)
    assert.equal(b.y + b.h, 224)
    app.view.draw(app, 1)
    app.touch({ clientX: (b.x + b.w / 2) * 2, clientY: (b.y + 2) * 2 })
    assert.equal(app.cardTip.slot, i)
    assert.equal(app.move, null)
    assert.equal(app.aim, null)
    app.view.draw(app, 1)
    const tip = app.view.buttons.find(button => button.id === 'dismissCard')
    assert.ok(tip.y + tip.h < b.y)
  }
  app.touch({ clientX: 100 * 2, clientY: 195 * 2 })
  assert.ok(app.move)
  app.clearControls()
  app.touch({ clientX: 75 * 2, clientY: 204 * 2 })
  assert.equal(app.move, null)
  assert.equal(app.aim, null)
  assert.equal(checksum(app.state), before)
})

test('联机共享技能栏：四槽、同槽替换、叠级、提示超时且不影响输入和同步状态', () => {
  mockWx()
  const app = new Main()
  app.page = 'game'
  const s = app.state = create(915, 2)
  app.slot = 1
  for (const id of [1102, 1001, 1102, 1603, 1303, 1504]) acquireCard(s, id)
  assert.deepEqual(s.deck.slots.map(e => e && e.id), [1102, 1603, 1303, null])
  assert.equal(s.deck.slots[0].level, 2)
  assert.deepEqual(s.deck.passives.map(e => e.id), [1504])
  const before = checksum(s)
  const labels = []
  app.view.c.fillText = str => labels.push(str)
  const tap = id => {
    const b = app.view.buttons.find(button => button.id === id)
    assert.ok(b, id)
    app.touch({ clientX: b.x * 2 + b.w, clientY: b.y * 2 + b.h })
    app.view.draw(app, 1)
  }
  app.view.draw(app, 1)
  assert.deepEqual(app.view.buttons.filter(b => b.id.startsWith('slot:')).map(b => b.id), ['slot:0', 'slot:1', 'slot:2'])
  assert.ok(!labels.includes('火球') && !labels.includes('触发槽') && !labels.includes('Lv2'))
  assert.ok(labels.includes('2'))
  tap('slot:0')
  assert.equal(app.cardTip.slot, 0)
  assert.ok(labels.includes('火球  Lv.2'))
  assert.ok(labels.includes(levelText(1102, 2)))
  assert.ok(!app.view.buttons.some(b => b.id === 'editHeld'))
  assert.ok(app.view.buttons.some(b => b.id === 'upgrade:0'))
  tap('slot:0')
  assert.equal(app.cardTip, null)
  tap('slot:2')
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0, 0])
  assert.equal(checksum(s), before)
  tap('upgrade:2')
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0, 3])
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0, 0])
  assert.equal(checksum(s), before)
  for (let i = 0; i < FPS * 4; i++) step(s, [])
  app.view.draw(app, 2)
  assert.ok(!app.view.buttons.some(b => b.id === 'dismissCard'))
})

test('电脑键盘：WASD 组合、相反方向、同时射击、松键与失焦', () => {
  const hooks = mockWx()
  wx.onKeyDown = fn => { hooks.down = fn }
  wx.onKeyUp = fn => { hooks.up = fn }
  const app = new Main()
  app.action('solo')
  hooks.down({ code: 'KeyW', altKey: 'false' })
  hooks.down({ key: 'D' })
  hooks.down({ key: 'j' })
  assert.deepEqual(app.sample(), [90, -90, 0, 0, FIRE, 0])
  hooks.down({ keyCode: 65 })
  assert.deepEqual(app.sample(), [0, -127, 0, 0, FIRE, 0])
  hooks.up({ code: 'KeyD' })
  hooks.up({ key: 'J' })
  hooks.down({ key: 's' })
  assert.deepEqual(app.sample(), [-127, 0, 0, 0, 0, 0])
  hooks.Hide()
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0, 0])
  // 微信 PC 端布尔字段为字符串；中文输入法下 key 为 Process，靠 code 识别。
  assert.equal(app.paused, true)
  app.paused = false
  hooks.down({ key: 'w', code: 'KeyW', altKey: 'false', shiftKey: 'false', repeat: 'false' })
  assert.deepEqual(app.sample(), [0, -127, 0, 0, 0, 0])
  hooks.down({ key: 'Process', code: 'KeyD', keyCode: 229 })
  assert.deepEqual(app.sample(), [90, -90, 0, 0, 0, 0])
  hooks.up({ key: 'd', code: 'KeyD' })
  hooks.down({ key: 'a', code: 'KeyA', repeat: 'true' })
  hooks.down({ key: 'j', code: 'KeyJ', ctrlKey: 'true' })
  assert.deepEqual(app.sample(), [0, -127, 0, 0, 0, 0])
})

test('清场自动弹出选牌面板，打开动画结束后才可点选，支持数字键，动效不写入逻辑状态', () => {
  mockWx()
  const app = new Main()
  const pool = catalog.ids.filter(id => catalog.cards[id].weight > 0)
  for (const [index, card] of pool.entries()) {
    app.action('solo')
    const s = app.state = create(10)
    const room = s.rooms.find(r => r.kind === 'fight')
    s.room = room.id
    room.pending = 0
    room.enemies = []
    const chest = room.items.find(i => i.type === 'chest')
    const slot = index % 2
    const other = pool.find(id => id !== card)
    chest.cards = slot ? [other, card] : [card, other]
    app.keyboard({ code: 'KeyD' }, true)
    app.advance(0)
    assert.ok(room.clear)
    assert.equal(s.draft.owner, 0)
    assert.equal(app.keys.size, 0)
    app.view.draw(app, 1)
    assert.equal(app.view.buttons.length, 0)
    for (let n = 0; n < 20; n++) step(s, [])
    app.view.draw(app, 1)
    assert.deepEqual(app.view.buttons.map(b => b.id), ['card0', 'card1', 'exchangeCards'])
    if (slot) app.keyboard({ code: 'Digit2' }, true)
    else app.touch({ clientX: 137 * 2, clientY: 112 * 2 })
    app.advance(450)
    assert.equal(s.draft.selected, slot)
    assert.equal(s.deck.levels[card], 1)
    for (let n = 0; n < 10; n++) step(s, [])
    const hash = checksum(s)
    app.view.draw(app, 2)
    assert.equal(app.view.buttons.length, 0)
    assert.equal(checksum(s), hash)
  }
})

function draftApp(count = 1) {
  const app = new Main()
  const s = app.state = create(22, count)
  app.page = 'game'
  const room = s.rooms.find(r => r.kind === 'fight')
  s.room = room.id
  room.pending = 0
  room.enemies = []
  app.advance(0)
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  return app
}

test('选卡面板点击金币刷新、兑换：扣款随下一帧结算，翻牌期间禁止重复操作，兑换反馈可渲染', () => {
  mockWx()
  const app = draftApp()
  const s = app.state
  s.players[0].coins = rules.draftRefreshCost + 1
  const labels = []
  app.view.c.fillText = str => labels.push(str)
  const tap = id => {
    app.view.draw(app, 1)
    const b = app.view.buttons.find(button => button.id === id)
    assert.ok(b, `缺少按钮 ${id}`)
    app.touch({ clientX: (b.x + b.w / 2) * 2, clientY: (b.y + b.h / 2) * 2 })
  }
  const cards = s.draft.cards.slice()
  const before = checksum(s)
  tap('refreshCards')
  app.action('exchangeCards')
  assert.equal(app.pressed, REFRESH)
  assert.equal(checksum(s), before)
  app.advance(1)
  assert.equal(s.players[0].coins, 1)
  assert.ok(s.draft.cards.every(id => !cards.includes(id)))
  app.keyboard({ code: 'Digit3' }, true)
  assert.equal(app.pressed, 0)
  app.view.draw(app, 2)
  assert.equal(app.view.buttons.length, 0)
  for (let i = 0; i < DRAFT_READY; i++) step(s, [])
  app.view.draw(app, 2)
  assert.ok(!app.view.buttons.some(b => b.id === 'refreshCards'))
  tap('exchangeCards')
  app.advance(2)
  assert.equal(s.draft.selected, 2)
  assert.equal(s.players[0].coins, 1 + rules.draftExchangeGold)
  assert.doesNotThrow(() => app.view.draw(app, 3))
  assert.ok(labels.includes('金币已到账'))
  for (let i = 0; i < CARD_FX; i++) app.advance(i + 3)
  assert.equal(s.draft, null)
  assert.equal(s.players[0].coins, 1 + rules.draftExchangeGold)
})

test('选卡快捷键 R 刷新、3 兑换；联机观战端看得到钱包但不能选卡、刷新或兑换', () => {
  mockWx()
  const app = draftApp(2)
  const s = app.state
  s.players[0].coins = rules.draftRefreshCost + 1
  app.slot = 1
  const before = checksum(s)
  app.view.draw(app, 1)
  assert.equal(app.view.buttons.length, 0)
  for (const code of ['KeyR', 'Digit3', 'Digit1']) app.keyboard({ code }, true)
  app.action('exchangeCards')
  app.action('refreshCards')
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0, 0])
  assert.equal(checksum(s), before)
  app.slot = 0
  app.keyboard({ code: 'KeyR' }, true)
  assert.deepEqual(app.sample(), [0, 0, 0, 0, REFRESH, 0])
  app.keyboard({ code: 'Digit3' }, true)
  assert.deepEqual(app.sample(), [0, 0, 0, 0, EXCHANGE, 0])
})

test('候选卡耗尽或升级到满级时仍能渲染，并只保留有效卡和兑换按钮', () => {
  mockWx()
  const app = draftApp()
  const s = app.state
  s.draft.cards = [null, null]
  for (const id of catalog.pool) s.deck.levels[id] = catalog.cards[id].maxLevel
  app.view.draw(app, 1)
  assert.deepEqual(app.view.buttons.map(b => b.id), ['exchangeCards'])
  app.keyboard({ code: 'Digit1' }, true)
  assert.equal(app.pressed, 0)
  s.draft.cards = [1102, 1504]
  app.view.draw(app, 1)
  assert.deepEqual(app.view.buttons.map(b => b.id), ['exchangeCards'])
  app.keyboard({ code: 'Digit3' }, true)
  app.advance(1)
  assert.equal(s.draft.selected, 2)
  assert.doesNotThrow(() => app.view.draw(app, 2))
})

test('渲染插值：移动与闪避平滑、提前到帧连续、切房不滑行，不修改同步状态', () => {
  mockWx()
  const { view } = new Main()
  const s = create(73, 2)
  const dt = 1000 / FPS
  const [p, teammate] = s.players
  const x = p.x
  const y = teammate.y
  const inputs = [[127, 0, 0, 0, 0, 0], [0, 127, 0, 0, DASH, 0]]
  view.captureMotion(s, 0)
  step(s, inputs)
  const hash = checksum(s)
  assert.equal(view.playerPosition(s, 0, 0).x, x)
  const mid = view.playerPosition(s, 0, dt / 2)
  assert.equal(mid.x, (x + p.x) / 2)
  assert.equal(view.playerPosition(s, 1, dt / 2).y, (y + teammate.y) / 2)
  assert.equal(view.playerPosition(s, 0, dt * 3).x, p.x)
  assert.equal(checksum(s), hash)
  view.captureMotion(s, dt / 2)
  step(s, inputs)
  assert.deepEqual(view.playerPosition(s, 0, dt / 2), mid)
  s.room = 1
  assert.equal(view.playerPosition(s, 0, dt / 2).x, p.x)
})

test('弹道插值：首帧区分敌我、提前到帧连续、前一颗移除后不串位', () => {
  mockWx()
  const { view } = new Main()
  const s = create(73)
  const { x, y } = s.players[0]
  const dt = 1000 / FPS
  s.rooms[0].enemies.push({ type: 'eye', x: x + px(55), y, hp: 5, cooldown: 1 })
  s.shots.push({ x: px(1), y, vx: -px(1), vy: 0, hostile: false })
  view.captureMotion(s, 0)
  step(s, [[0, 0, 127, 0, FIRE, 0]])
  const [, shot, enemy] = s.shots
  const hash = checksum(s)
  assert.deepEqual(view.shotPosition(s, shot, 0), { x, y })
  const mid = view.shotPosition(s, shot, dt / 2)
  assert.equal(mid.x, x + shot.vx / 2)
  const origin = view.shotPosition(s, enemy, 0)
  assert.deepEqual(origin, { x: enemy.x, y: enemy.y })
  view.captureMotion(s, dt / 2)
  assert.equal(checksum(s), hash)
  step(s, [])
  assert.equal(s.shots[0], shot)
  assert.deepEqual(view.shotPosition(s, shot, dt / 2), mid)
  assert.equal(view.shotPosition(s, enemy, dt).x, origin.x + enemy.vx / 2)
  assert.equal(view.shotPosition(s, shot, dt * 2).x, shot.x)
})

test('冒险与练习场暴击短震动：普通命中不触发、重绘不重复、模拟状态不变', t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  for (const practice of [false, true]) {
    mockWx()
    const calls = []
    wx.vibrateShort = options => calls.push(options)
    const app = impactApp(practice)
    impact(app)
    const expected = JSON.parse(JSON.stringify(app.state))
    step(expected, [])
    app.advance(now)
    assert.ok(app.state.floats.some(f => f.crit))
    assert.equal(calls.length, 1)
    assert.equal(calls[0].type, 'light')
    assert.equal(typeof calls[0].fail, 'function')
    assert.equal(checksum(app.state), checksum(expected))
    now += 200
    app.view.draw(app, 1, now)
    app.view.draw(app, 2, now)
    app.advance(now)
    assert.equal(calls.length, 1)
    impact(app, 1)
    app.advance(now)
    assert.equal(calls.length, 1)
    now += 200
  }
})

test('暴击短震动节流：同帧多个暴击合并，150毫秒内跳过且不补播', t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  mockWx()
  let calls = 0
  wx.vibrateShort = () => calls++
  const app = impactApp()
  impact(app, 10)
  app.advance(now)
  assert.equal(calls, 1)
  now += 149
  impact(app)
  app.advance(now)
  assert.equal(calls, 1)
  now++
  app.advance(now)
  assert.equal(calls, 1)
  impact(app)
  app.advance(now)
  assert.equal(calls, 2)
})

test('暴击短震动生命周期：联机后台、暂停、放置及菜单不震动，恢复不补播', t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const hooks = mockWx()
  let calls = 0
  wx.vibrateShort = () => calls++
  const app = impactApp()
  app.net = { input: () => {} }
  hooks.Hide()
  assert.equal(app.paused, false)
  impact(app)
  app.advance(now)
  assert.equal(calls, 0)
  hooks.Show()
  now += 200
  app.advance(now)
  assert.equal(calls, 0)
  for (const field of ['paused', 'placing']) {
    app[field] = true
    impact(app)
    app.advance(now)
    app[field] = false
    now += 200
    app.advance(now)
    assert.equal(calls, 0)
  }
  app.page = 'loadout'
  impact(app)
  app.advance(now)
  app.page = 'game'
  app.advance(now)
  assert.equal(calls, 0)
  impact(app)
  app.advance(now)
  assert.equal(calls, 1)
})

test('暴击短震动降级：缺少接口、同步异常及失败回调均不影响战斗', t => {
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  mockWx()
  const app = impactApp()
  const implementations = [undefined, () => { throw new Error('not supported') }, options => {
    options.fail({ errMsg: 'vibrateShort:fail style is not support' })
  }]
  for (const implementation of implementations) {
    wx.vibrateShort = implementation
    impact(app)
    const expected = JSON.parse(JSON.stringify(app.state))
    step(expected, [])
    assert.doesNotThrow(() => app.advance(now))
    assert.equal(checksum(app.state), checksum(expected))
    now += 200
  }
})

test('联机帧暴击震动：只在收到完整帧后触发，客户端与服务端校验一致', t => {
  t.mock.method(Date, 'now', () => 1000)
  mockWx()
  let calls = 0
  wx.vibrateShort = () => calls++
  const app = impactApp(false, 2)
  impact(app)
  const server = JSON.parse(JSON.stringify(app.state))
  const packet = packFrame(server, [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]])
  packet.hash = checksum(server)
  app.advance(1000, packet)
  assert.equal(calls, 1)
  assert.equal(checksum(app.state), checksum(server))
  app.advance(1200, packFrame(server, [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]]))
  assert.equal(calls, 1)
})

test('真实 WebSocket：四端建房、满员拒绝、房主开局、同步及离线通知', async t => {
  const server = serve(0)
  t.after(() => {
    for (const ws of server.clients) ws.terminate()
    server.close()
  })
  await once(server, 'listening')
  mockWx(server.address().port)
  const mismatch = new WebSocket(`ws://127.0.0.1:${server.address().port}`)
  await once(mismatch, 'open')
  const response = once(mismatch, 'message')
  mismatch.send(JSON.stringify({ type: 'create', version: VERSION, cardHash: CARD_HASH + 1 }))
  assert.match(JSON.parse((await response)[0].data).message, /卡牌配置不一致/)
  const peers = Array.from({ length: 4 }, () => new Main())
  const host = peers[0]
  host.action('create')
  await until(() => host.page === 'lobby')
  for (const peer of peers.slice(1)) {
    peer.connect(host.code)
    await until(() => peer.page === 'lobby')
  }
  await until(() => peers.every(a => a.count === 4))
  const extra = new Main()
  extra.connect(host.code)
  await until(() => extra.page === 'error')
  assert.match(extra.message, /已满/)
  peers[1].action('start')
  await delay(80)
  assert.equal(host.page, 'lobby')
  host.action('start')
  await until(() => peers.every(a => a.page === 'game'))
  assert.deepEqual(peers.map(a => a.slot), [0, 1, 2, 3])
  const x = host.state.players[0].x
  host.net.input([127, 0, 0, 0, 2, 0])
  host.net.input([127, 0, 0, 0, 0, 0])
  await until(() => peers.every(a => a.state && a.state.frame >= 60 && a.state.frame === host.state.frame))
  assert.ok(host.state.players[0].x - x >= 36 * 256)
  assert.equal(new Set(peers.map(a => checksum(a.state))).size, 1)
  peers[1].home()
  await until(() => host.page === 'error')
  assert.match(host.message, /离线/)
})

test('生命、伤害、治疗按十倍显示，不放大次数或改写战斗状态', () => {
  mockWx()
  const app = impactApp(true)
  const s = app.state
  const labels = []
  app.view.c.fillText = str => labels.push(str)
  s.rooms[0].enemies[0].hp = 40
  app.view.draw(app, 1)
  assert.ok(labels.includes('60/60'))
  assert.ok(labels.includes('40'))
  app.action('testHit')
  const before = checksum(s)
  app.view.draw(app, 2)
  assert.ok(labels.includes('50/60'))
  assert.ok(labels.includes('-10'))
  assert.equal(checksum(s), before)
  assert.equal(levelText(1601, 1), '灼烧 4 跳 ×10 点')
  assert.equal(levelText(1004, 1), '生命与上限 +20')
})

test('音乐随场景切换并响应暂停和后台，开关独立保存，战斗声音按事件节流', () => {
  const callbacks = mockWx()
  const events = []
  let saved
  wx.getStorageSync = () => saved
  wx.setStorageSync = (_, v) => { saved = v }
  wx.createInnerAudioContext = () => ({
    play() { events.push(this.src); this.paused = false },
    pause() { this.paused = true }, stop() { this.paused = true },
    destroy() { this.destroyed = true }
  })
  const app = new Main()
  assert.equal(events[0], 'audio/embers.mp3')
  const menu = app.audio.bgm
  assert.equal(menu.loop, true)
  app.action('solo')
  assert.ok(menu.destroyed)
  const battle = app.audio.bgm
  assert.equal(battle.src, 'audio/battle.mp3')
  app.pressed = FIRE
  app.advance(Date.now())
  assert.ok(events.includes('audio/shot.wav'))
  app.audio.play('shot')
  assert.equal(events.filter(src => src === 'audio/shot.wav').length, 1)
  callbacks.Hide()
  assert.ok(battle.paused)
  callbacks.Show()
  assert.ok(battle.paused)
  app.action('resume')
  assert.equal(battle.paused, false)
  app.action('pause')
  app.action('music')
  app.action('resume')
  assert.ok(battle.paused)
  assert.deepEqual(saved, { music: false, sfx: true })
  app.action('sfx')
  const count = events.length
  app.action('back')
  assert.equal(events.length, count)
  const again = new Main()
  assert.equal(again.audio.sfx, false)
  assert.equal(again.audio.music, false)
  assert.equal(events.length, count)
})
