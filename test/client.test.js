const test = require('node:test')
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { setTimeout: delay } = require('node:timers/promises')
const { serve } = require('../server/index')
const { checksum, VERSION, CARD_HASH } = require('../js/core/sync')
const { create, step, presets, starter, FPS, DASH, FIRE } = require('../js/core/game')
const { catalog } = require('../js/core/card/catalog')
const { acquireCard } = require('../js/core/card/deck')
const { px } = require('../js/core/fixed')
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
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0])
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
  for (let i = 0; i < 6; i++) {
    tap(`tab:${i}`)
    ids.push(...app.book.ids)
    for (const id of app.book.ids) {
      tap(`inspect:${id}`)
      assert.equal(app.book.selected, id)
    }
  }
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
  assert.deepEqual(s.deck.slots, [1102, 1504])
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
  assert.equal(s.practice.total, 4)
  const before = checksum(s)
  tap('held:1504')
  assert.equal(app.cardTip.id, 1504)
  assert.equal(checksum(s), before)
  tap('editHeld')
  assert.equal(app.page, 'loadout')
  assert.equal(app.book.tab, 4)
  assert.equal(app.book.selected, 1504)
  tap('subtract')
  assert.deepEqual(s.deck.slots, [1102])
  assert.equal(s.players[0].shield, 0)
  tap('add')
  tap('done')
  assert.equal(app.cardTip, null)
  assert.equal(s.players[0].shield, 1)
  tap('resetLab')
  assert.equal(s.practice.total, 0)
  assert.equal(s.deck.slots.length, 2)
  tap('back')
  tap('solo')
  assert.equal(app.state.practice, undefined)
  assert.deepEqual(app.state.deck.slots, starter ? starter.slots.concat(starter.buffs) : [])
})

test('练习场通过 P 打开顺序牌组，加载、重置、退出到自由配卡', () => {
  mockWx()
  const app = new Main()
  app.action('practice')
  app.keyboard({ code: 'KeyP' }, true)
  assert.equal(app.page, 'presets')
  app.view.draw(app, 1)
  if (presets.decks.length) {
    const button = app.view.buttons.find(b => b.id === 'preset:0')
    app.touch({ clientX: button.x * 2 + button.w, clientY: button.y * 2 + button.h })
    assert.equal(app.page, 'game')
    assert.deepEqual(app.state.deck.slots, presets.decks[0].slots.concat(presets.decks[0].buffs))
    app.action('resetLab')
    assert.ok(app.state.deck.sequence.rounds.length)
    app.action('presets')
  }
  app.action('freeDeck')
  assert.deepEqual(app.state.deck.slots, [])
  assert.equal(app.state.deck.sequence, undefined)
})


test('练习场拖拽牌序会重编排组并改变命中效果', () => {
  mockWx()
  const app = new Main()
  app.action('practice')
  assert.ok(presets.decks.length)
  app.action('presets')
  app.action('preset:0')
  assert.deepEqual(app.state.deck.slots.slice(0, 3), [1101, 1601, 1603])
  app.view.draw(app, 1)
  const seq = app.view.buttons.filter(b => b.id.startsWith('seq:'))
  assert.equal(seq.length, 3)
  const from = seq[0]
  const to = seq[2]
  app.touch({ identifier: 9, clientX: from.x * 2 + from.w, clientY: from.y * 2 + from.h })
  assert.equal(app.drag.active, false)
  app.dragCard({ identifier: 9, clientX: (from.x + 40) * 2, clientY: from.y * 2 }, false)
  assert.equal(app.drag.active, true)
  app.dragCard({ identifier: 9, clientX: to.x * 2 + to.w, clientY: to.y * 2 + to.h }, true)
  assert.equal(app.drag, null)
  assert.deepEqual(app.state.deck.slots.slice(0, 3), [1601, 1603, 1101])
  assert.equal(app.state.deck.sequence.count, 3)
  app.view.draw(app, 2)
  const first = app.view.buttons.find(b => b.id === 'seq:0')
  app.touch({ identifier: 3, clientX: first.x * 2 + first.w, clientY: first.y * 2 + first.h })
  app.dragCard({ identifier: 3, clientX: first.x * 2 + first.w, clientY: first.y * 2 + first.h }, true)
  assert.equal(app.cardTip.id, 1601)
  assert.equal(app.cardTip.index, 0)
})

test('联机共享持卡栏：按首次获得排序、叠级、翻页、提示超时且不影响输入和同步状态', () => {
  mockWx()
  const app = new Main()
  app.page = 'game'
  const s = app.state = create(915, 2)
  app.slot = 1
  for (const id of [1102, 1001, 1102, ...catalog.pool.filter(id => id !== 1102 && id !== 1001)]) {
    acquireCard(s, id)
  }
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
  const visited = []
  for (let page = 3; page >= 0; page--) {
    const held = app.view.buttons.filter(b => b.id.startsWith('held:'))
    visited.unshift(...held.map(b => Number(b.id.slice(5))))
    if (page) tap(`barPage:${page - 1}`)
  }
  assert.deepEqual(visited, [...new Set(s.deck.slots)])
  tap('held:1102')
  assert.ok(labels.includes('火球  Lv.2'))
  assert.ok(labels.includes('每级：命中溅射 +1'))
  assert.ok(!app.view.buttons.some(b => b.id === 'editHeld'))
  tap('held:1102')
  assert.equal(app.cardTip, null)
  tap('barPage:1')
  tap('held:' + visited[10])
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0])
  assert.equal(checksum(s), before)
  for (let i = 0; i < FPS * 3; i++) step(s, [])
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
  assert.deepEqual(app.sample(), [90, -90, 0, 0, FIRE])
  hooks.down({ keyCode: 65 })
  assert.deepEqual(app.sample(), [0, -127, 0, 0, FIRE])
  hooks.up({ code: 'KeyD' })
  hooks.up({ key: 'J' })
  hooks.down({ key: 's' })
  assert.deepEqual(app.sample(), [-127, 0, 0, 0, 0])
  hooks.Hide()
  assert.deepEqual(app.sample(), [0, 0, 0, 0, 0])
})

test('开箱后支持数字键和点击选卡，卡池内的动效不写入逻辑状态', () => {
  mockWx()
  const app = new Main()
  const pool = catalog.ids.filter(id => catalog.cards[id].weight > 0)
  for (const [index, card] of pool.entries()) {
    app.action('solo')
    const s = app.state = create(10)
    const vault = s.rooms.find(r => r.kind === 'vault')
    s.room = vault.id
    const chest = vault.items.find(i => i.type === 'chest')
    const slot = index % 2
    const other = pool.find(id => id !== card)
    chest.cards = slot ? [other, card] : [card, other]
    Object.assign(s.players[0], { x: chest.x, y: chest.y })
    app.keyboard({ code: 'KeyE' }, true)
    app.advance(0)
    assert.equal(s.draft.owner, 0)
    assert.equal(app.keys.size, 0)
    for (let n = 0; n < 12; n++) step(s, [])
    app.view.draw(app, 1)
    assert.equal(app.view.buttons.length, 2)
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

test('渲染插值：移动与闪避平滑、提前到帧连续、切房不滑行，不修改同步状态', () => {
  mockWx()
  const { view } = new Main()
  const s = create(73, 2)
  const dt = 1000 / FPS
  const [p, teammate] = s.players
  const x = p.x
  const y = teammate.y
  const inputs = [[127, 0, 0, 0, 0], [0, 127, 0, 0, DASH]]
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
  step(s, [[0, 0, 127, 0, FIRE]])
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
  host.net.input([127, 0, 0, 0, 2])
  host.net.input([127, 0, 0, 0, 0])
  await until(() => peers.every(a => a.state && a.state.frame >= 60 && a.state.frame === host.state.frame))
  assert.ok(host.state.players[0].x - x >= 36 * 256)
  assert.equal(new Set(peers.map(a => checksum(a.state))).size, 1)
  peers[1].home()
  await until(() => host.page === 'error')
  assert.match(host.message, /离线/)
})
