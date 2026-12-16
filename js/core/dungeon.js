const { px } = require('./fixed')
const { drawCards } = require('./card/catalog')

const WIDTH = 288
const HEIGHT = 160
const FLOORS = 3
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]
const DOORS = [[144, 5], [283, 80], [144, 155], [5, 80]]
const point = (x, y) => ({ x: px(x), y: px(y) })

// 建层和满级补抽各用独立的随机流，探索顺序不改变房间布置。
function randomSource(seed) {
  let state = (seed >>> 0) || 0x79a2156b
  return limit => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) % limit
  }
}

function take(pool, rand) {
  return pool.splice(rand(pool.length), 1)[0]
}

function layout(room, rand, floor, count) {
  // 四条门道、中心出生区和柱间通道始终留空。
  const cells = []
  for (const x of [48, 96, 192, 240]) {
    for (const y of [36, 124]) cells.push(point(x, y))
  }
  const pillars = 2 + rand(4)
  for (let i = 0; i < pillars; i++) room.blocks.push(take(cells, rand))
  if (room.kind === 'start' || room.kind === 'vault') {
    room.clear = true
  } else {
    const boss = room.kind === 'boss'
    const enemies = boss ? 1 : 2 + floor + rand(3) + count - 1
    cells.push(point(24, 18), point(264, 142), point(24, 142), point(264, 18),
      point(116, 18), point(172, 142), point(116, 142), point(172, 18))
    for (let i = 0; i < enemies; i++) {
      const type = boss ? 'warden' : rand(3) ? 'wisp' : 'eye'
      const hp = (boss ? 38 + 18 * floor : (type === 'eye' ? 5 : 3) + floor) *
        (boss ? count : 1)
      room.enemies.push({
        ...take(cells, rand), id: i, type, hp, maxHp: hp, hit: 0, cooldown: 35 + rand(38)
      })
    }
  }
  if (room.kind === 'boss') {
    room.items.push({ ...point(144, 80), type: 'portal' })
  } else if (room.kind !== 'start') {
    const offset = rand(2) ? 22 : -22
    room.items.push({
      ...point(144, 80 + offset), type: 'chest', cards: drawCards(rand)
    })
  }
  if (room.kind === 'vault' || rand(3) === 0) {
    room.items.push({ ...point(rand(2) ? 80 : 208, 80), type: 'spring' })
  }
}

function generate(seed, floor, count) {
  const rand = randomSource(seed ^ Math.imul(floor, 0x9e3779b9))
  const rooms = []
  const frontier = []
  function add(x, y) {
    const id = rooms.length
    const room = { id, x, y, kind: 'fight', visited: false, clear: false,
      links: [-1, -1, -1, -1], enemies: [], items: [], blocks: [] }
    rooms.push(room)
    DIRS.forEach(([dx, dy], dir) => {
      const nx = x + dx
      const ny = y + dy
      if (Math.abs(nx) > 2 || Math.abs(ny) > 2) return
      const other = rooms.find(r => r.x === nx && r.y === ny)
      if (other) {
        room.links[dir] = other.id
        other.links[(dir + 2) % 4] = id
      } else frontier.push([nx, ny])
    })
  }
  add(0, 0)
  const size = 7 + floor + rand(3)
  while (rooms.length < size) {
    const [x, y] = take(frontier, rand)
    if (!rooms.some(r => r.x === x && r.y === y)) add(x, y)
  }

  // 按最短路选最远房间作首领房，避免有环地图的捷径直接通关。
  const queue = [0]
  for (let i = 0; i < queue.length; i++) {
    for (const id of rooms[queue[i]].links) {
      if (id >= 0 && !queue.includes(id)) queue.push(id)
    }
  }
  rooms[0].kind = 'start'
  rooms[queue.pop()].kind = 'boss'
  rooms[queue[1 + rand(queue.length - 1)]].kind = 'vault'
  for (const room of rooms) layout(room, rand, floor, count)
  return rooms
}

module.exports = { generate, randomSource, WIDTH, HEIGHT, FLOORS, DOORS, DIRS, point }
