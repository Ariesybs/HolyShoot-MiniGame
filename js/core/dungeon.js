const { px, distance2 } = require('./fixed')
const { drawCards } = require('./card/catalog')
const { createEnemy, pickType, freeId } = require('./enemy/kinds')

const WIDTH = 288
const HEIGHT = 160
// 按层设置普通房总量（含开场敌人）、补怪间隔（逻辑帧）及单人同屏上限。
const SPAWNS = [
  { min: 20, max: 26, interval: 24, cap: 8 },
  { min: 27, max: 33, interval: 18, cap: 10 },
  { min: 34, max: 40, interval: 12, cap: 12 }
]
const FLOORS = SPAWNS.length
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

function pillarCells() {
  const cells = []
  for (const x of [48, 96, 192, 240]) {
    for (const y of [36, 124]) cells.push(point(x, y))
  }
  return cells
}

function spawnCells(cells) {
  return cells.concat([point(24, 18), point(264, 142), point(24, 142), point(264, 18),
    point(116, 18), point(172, 142), point(116, 142), point(172, 18)])
}

// 计时只在当前战斗房推进。满场时保留到期的名额，空场时立即补怪。
function reinforce(s, room) {
  if (!room.pending) return
  const rule = SPAWNS[s.floor - 1]
  if (room.spawnIn > 0) room.spawnIn--
  if (room.enemies.length && room.spawnIn) return
  if (room.enemies.length >= rule.cap + s.players.length - 1) return
  const id = freeId(room.enemies)
  if (id < 0) return
  const open = pillarCells().filter(p => !room.blocks.some(b => b.x === p.x && b.y === p.y))
  const cells = spawnCells(open).filter(p =>
    !room.enemies.some(e => distance2(e, p) < px(18) ** 2) &&
    !s.players.some(player => player.hp && distance2(player, p) < px(36) ** 2))
  if (!cells.length) return
  const rand = randomSource(s.seed ^ Math.imul(s.floor, 0x9e3779b9) ^ (room.id << 8) ^ room.pending)
  const enemy = createEnemy(pickType(rand, s.floor), cells[rand(cells.length)], id, s.floor, 20 + rand(25))
  enemy.wake = 12
  room.enemies.push(enemy)
  room.pending--
  room.spawnIn = rule.interval
}

function layout(room, rand, floor, count, seed) {
  // 四条门道、中心出生区和柱间通道始终留空。
  const cells = pillarCells()
  const pillars = 2 + rand(4)
  for (let i = 0; i < pillars; i++) room.blocks.push(take(cells, rand))
  if (room.kind === 'start' || room.kind === 'vault') {
    room.clear = true
  } else {
    const boss = room.kind === 'boss'
    const enemies = boss ? 1 : 2 + floor + rand(3) + count - 1
    const positions = spawnCells(cells)
    if (!boss) {
      const rule = SPAWNS[floor - 1]
      // 独立随机流，调整刷怪数量不会改变宝箱和地图。
      const roll = randomSource(seed ^ Math.imul(room.id + 1, 0x85ebca6b) ^ Math.imul(floor, 0x9e3779b9))
      room.pending = rule.min + roll(rule.max - rule.min + 1) - enemies
      room.spawnIn = rule.interval
    }
    // 怪物种类按 js/config/enemies.js 的分层权重抽取，首领生命随人数缩放。
    for (let i = 0; i < enemies; i++) {
      const type = boss ? 'warden' : pickType(rand, floor)
      room.enemies.push(createEnemy(type, take(positions, rand), i, floor, 35 + rand(38), boss ? count : 1))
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
  for (const room of rooms) layout(room, rand, floor, count, seed)
  return rooms
}

module.exports = { generate, reinforce, SPAWNS, randomSource, WIDTH, HEIGHT, FLOORS, DOORS, DIRS, point }
