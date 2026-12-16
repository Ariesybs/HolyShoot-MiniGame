// 可选离屏预览，需在 server 下额外安装 @napi-rs/canvas。
const { createCanvas } = require('../server/node_modules/@napi-rs/canvas')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { create, step, FIRE, PICK, EXCHANGE, FPS } = require('../js/core/game')
const { setupPractice, editDeck, placeDummy } = require('../js/core/practice')
const { Render } = require('../js/render')
const { openBook } = require('../js/cardBook')

global.wx = {
  createCanvas: () => createCanvas(1, 1),
  getWindowInfo: () => ({ windowWidth: 800, windowHeight: 448, pixelRatio: 1 })
}
const view = new Render()
function render(name, app) {
  view.draw(app, 45)
  writeFileSync(join(__dirname, name + '.png'), view.screen.toBuffer('image/png'))
}
render('title', { page: 'title' })
render('book', { page: 'book', book: openBook() })
render('triggers', { page: 'book', book: openBook(3) })
const training = setupPractice(create(1), FPS)
for (const card of [1102, 1102, 1603, 1302, 1401, 1504, 1504, 1506, 1502]) editDeck(training, card, 1)
placeDummy(training, 189, 50)
placeDummy(training, 189, 110)
render('loadout', { page: 'loadout', book: { ...openBook(), selected: 1102 }, state: training })
for (let i = 0; i < 53; i++) step(training, [[0, 0, 127, 0, FIRE, 0]])
render('practice', { page: 'game', state: training, slot: 0 })
render('card-tip', { page: 'game', state: training, slot: 0, cardTip: { slot: 0, until: 120 } })
const state = create(812, 2)
const room = state.rooms.find(r => r.kind === 'fight')
state.room = room.id
room.visited = true
for (let i = 0; i < 22; i++) step(state, [[-30, 70, 0, 0, FIRE, 0], [50, -80, 0, 0, FIRE, 0]])
state.players[0].coins = 23
for (const [x, y] of [[60, 40], [70, 44], [80, 38], [230, 120]]) {
  state.coins.push({ x: x * 256, y: y * 256, age: 0 })
}
render('game', { page: 'game', state, slot: 0 })
render('game-tip', { page: 'game', state, slot: 0, cardTip: { slot: 0, until: state.frame + 99 } })

// 全部怪物与攻击预警：冲锋预警线、引信范围、迫击危险区、召唤出场和首领二阶段。
const zoo = create(5)
zoo.floor = 3
const arena = zoo.rooms.find(r => r.kind === 'fight')
zoo.room = arena.id
arena.visited = true
arena.blocks = []
arena.items = []
Object.assign(zoo.players[0], { x: 144 * 256, y: 80 * 256, hp: 99, maxHp: 99 })
const { createEnemy } = require('../js/core/enemy/kinds')
const lineup = [['wisp', 40, 30], ['eye', 100, 24], ['charger', 190, 80], ['bomber', 150, 98],
  ['turret', 60, 130], ['summoner', 250, 30], ['warden', 230, 125]]
arena.enemies = lineup.map(([type, x, y], id) => createEnemy(type, { x: x * 256, y: y * 256 }, id, 3, 0))
arena.enemies[6].hp = 40
for (let i = 0; i < 8; i++) step(zoo, [[0, 0, 0, 0, 0, 0]])
render('enemies', { page: 'game', state: zoo, slot: 0 })

// 清场后自动弹出选牌面板：打开动画的中间帧与完成帧。
const solo = create(812)
solo.players[0].coins = 6
const cleared = solo.rooms.find(r => r.kind === 'fight')
solo.room = cleared.id
cleared.visited = true
cleared.pending = 0
cleared.enemies = []
step(solo, [])
for (let n = 0; n < 2; n++) step(solo, [])
render('cards-open-1', { page: 'game', state: solo, slot: 0 })
for (let n = 0; n < 6; n++) step(solo, [])
render('cards-open-2', { page: 'game', state: solo, slot: 0 })
for (let n = 0; n < 12; n++) step(solo, [])
render('cards', { page: 'game', state: solo, slot: 0 })
const exchanged = JSON.parse(JSON.stringify(solo))
step(exchanged, [[0, 0, 0, 0, EXCHANGE, 0]])
for (let n = 0; n < 10; n++) step(exchanged, [])
render('cards-exchange', { page: 'game', state: exchanged, slot: 0 })
step(solo, [[0, 0, 0, 0, PICK[1], 0]])
for (let n = 0; n < 10; n++) step(solo, [])
render('card-effect', { page: 'game', state: solo, slot: 0 })
