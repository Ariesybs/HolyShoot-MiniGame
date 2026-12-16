// 可选离屏预览，需在 server 下额外安装 @napi-rs/canvas。
const { createCanvas } = require('../server/node_modules/@napi-rs/canvas')
const { writeFileSync } = require('node:fs')
const { join } = require('node:path')
const { create, step, FIRE, USE, PICK, FPS } = require('../js/core/game')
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
for (const card of [1102, 1104, 1302, 1504, 1504]) editDeck(training, card, 1)
placeDummy(training, 189, 50)
placeDummy(training, 189, 110)
render('loadout', { page: 'loadout', book: { ...openBook(), selected: 1102 }, state: training })
for (let i = 0; i < 53; i++) step(training, [[0, 0, 127, 0, FIRE]])
render('practice', { page: 'game', state: training, slot: 0 })
render('card-tip', { page: 'game', state: training, slot: 0, cardTip: { id: 1504, until: 120 } })
const state = create(812, 2)
const room = state.rooms.find(r => r.kind === 'fight')
state.room = room.id
room.visited = true
for (let i = 0; i < 22; i++) step(state, [[-30, 70, 0, 0, FIRE], [50, -80, 0, 0, FIRE]])
render('game', { page: 'game', state, slot: 0 })

const solo = create(812)
const vault = solo.rooms.find(r => r.kind === 'vault')
const chest = vault.items.find(i => i.type === 'chest')
solo.room = vault.id
Object.assign(solo.players[0], { x: chest.x, y: chest.y })
step(solo, [[0, 0, 0, 0, USE]])
for (let n = 0; n < 12; n++) step(solo, [])
render('cards', { page: 'game', state: solo, slot: 0 })
step(solo, [[0, 0, 0, 0, PICK[1]]])
for (let n = 0; n < 10; n++) step(solo, [])
render('card-effect', { page: 'game', state: solo, slot: 0 })
