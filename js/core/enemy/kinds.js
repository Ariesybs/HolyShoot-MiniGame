const { points } = require('../hits')
const definitions = require('../../config/enemies')
const { behaviors } = require('./behaviors')

const FLOORS = 3
const MAX_ID = 30
const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key)
const int = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max

function check(type, condition, field) {
  if (!condition) throw new Error(`怪物 ${type} 配置错误：${field}`)
}

// 整数或按层数组，取第 floor 层的值。
function perFloor(type, raw, floor, field) {
  if (Array.isArray(raw)) check(type, raw.length === FLOORS, `${field} 应为 ${FLOORS} 层数组`)
  return Array.isArray(raw) ? raw[floor - 1] : raw
}

function compileBehavior(type, entry, slot, floor) {
  const { id, params = {}, phase } = entry
  check(type, typeof id === 'string' && owns(behaviors, id), `未知行为 ${id}`)
  check(type, phase === undefined || phase === 1 || phase === 2, `${id}.phase`)
  const schema = behaviors[id].params
  const names = Object.keys(schema)
  check(type, Object.keys(params).length === names.length && names.every(n => owns(params, n)), `${id} 参数`)
  const resolved = {}
  for (const name of names) {
    const value = perFloor(type, params[name], floor, `${id}.${name}`)
    if (schema[name] === 'enemy') check(type, owns(definitions, value), `${id}.${name} 引用了未知怪物`)
    else check(type, int(value, 0, schema[name]), `${id}.${name} 第 ${floor} 层`)
    resolved[name] = value
  }
  return { id, slot, phase, params: resolved }
}

// 启动时校验整张怪物表，并按层预先解析参数，运行时不再分配。
function compileKinds(rows) {
  const kinds = {}
  for (const [type, row] of Object.entries(rows)) {
    check(type, typeof row.name === 'string' && row.name && typeof row.sprite === 'string', '名称或精灵')
    check(type, int(row.size, 1, 20) && (row.scale === undefined || int(row.scale, 1, 3)), '体型')
    check(type, Array.isArray(row.behaviors) && row.behaviors.length, '行为列表')
    if (row.spawn !== undefined) {
      check(type, Array.isArray(row.spawn) && row.spawn.length === FLOORS && row.spawn.every(w => int(w, 0, 1000)), '生成权重')
    }
    const floors = []
    const hp = []
    for (let floor = 1; floor <= FLOORS; floor++) {
      hp.push(perFloor(type, row.hp, floor, 'hp'))
      check(type, int(hp[floor - 1], 1, 100000), `hp 第 ${floor} 层`)
      floors.push(row.behaviors.map((entry, slot) => compileBehavior(type, entry, slot, floor)))
    }
    kinds[type] = {
      ...row, type, hp, floors, scale: row.scale || 1, boss: !!row.boss, heavy: !!(row.heavy || row.boss),
      phased: row.behaviors.some(entry => entry.phase), spawn: row.spawn || [0, 0, 0]
    }
  }
  check('warden', owns(kinds, 'warden') && kinds.warden.boss, '缺少首领')
  for (let floor = 1; floor <= FLOORS; floor++) {
    check('*', Object.values(kinds).some(k => k.spawn[floor - 1] > 0), `第 ${floor} 层没有可生成的怪物`)
  }
  return kinds
}

const kinds = compileKinds(definitions)
const types = Object.keys(kinds).sort()

// 敌人状态只含整数和类型名，行为与参数按类型查表。
function createEnemy(type, pos, id, floor, delay, hpScale = 1) {
  const kind = kinds[type]
  const hp = points(kind.hp[floor - 1]) * hpScale
  return {
    x: pos.x, y: pos.y, id, type, hp, maxHp: hp, hit: 0,
    cd: kind.floors[floor - 1].map(() => delay), busy: 0, phase: 1
  }
}

// 按 ID 无关的固定顺序加权抽取怪物类型。
function pickType(rand, floor) {
  const total = types.reduce((sum, type) => sum + kinds[type].spawn[floor - 1], 0)
  let roll = rand(total)
  return types.find(type => {
    roll -= kinds[type].spawn[floor - 1]
    return roll < 0
  })
}

// 可在命中掩码中使用的最小空闲编号；超过 30 只时返回 -1。
function freeId(enemies) {
  for (let id = 0; id <= MAX_ID; id++) {
    if (!enemies.some(e => e.id === id)) return id
  }
  return -1
}

const kindOf = e => owns(kinds, e.type) ? kinds[e.type] : null
const isBoss = e => !!(kindOf(e) && kindOf(e).boss)
const isHeavy = e => !!(kindOf(e) && kindOf(e).heavy)
const bodyRadius = t => kindOf(t) ? kindOf(t).size : 7
const drawScale = e => kindOf(e) ? kindOf(e).scale : 1

module.exports = {
  kinds, compileKinds, createEnemy, pickType, freeId, kindOf, isBoss, isHeavy, bodyRadius, drawScale, FLOORS
}
