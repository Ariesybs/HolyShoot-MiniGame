const { createAdventure, starter, step, validInput } = require('./game')
const { catalog } = require('./card/catalog')
const enemies = require('../config/enemies')
const { SPAWNS } = require('./dungeon')
const VERSION = 15

function checksum(state) {
  const text = JSON.stringify(state)
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  }
  return hash >>> 0
}

// 练习用的其他预设和名称不影响联机，开局武器牌序、玩家被动和怪物表均参与校验。
function combatHash(source = catalog, initial = starter, roster = enemies) {
  return checksum({
    ...source.combat, enemies: roster, spawns: SPAWNS,
    starter: initial ? { slots: initial.slots, buffs: initial.buffs || [] } : null
  })
}

const CARD_HASH = combatHash()

function packFrame(state, inputs) {
  step(state, inputs)
  const packet = { type: 'frame', frame: state.frame, inputs }
  if (state.frame % 60 === 0 || state.status !== 'playing') packet.hash = checksum(state)
  return packet
}

function start(packet) {
  if (packet.cardHash !== CARD_HASH) throw new Error('卡牌配置不一致，请同步客户端和服务端')
  if (packet.version !== VERSION || !Number.isInteger(packet.seed) ||
      !Number.isInteger(packet.slot) || packet.slot < 0 || packet.slot >= packet.count ||
      packet.count < 2) throw new Error('联机版本或开局数据不匹配')
  return createAdventure(packet.seed, packet.count)
}

function consume(state, packet) {
  if (packet.frame !== state.frame + 1 || !Array.isArray(packet.inputs) ||
      packet.inputs.length !== state.players.length || !packet.inputs.every(validInput)) {
    throw new Error('帧序列异常，请重新组队')
  }
  step(state, packet.inputs)
  if (packet.hash !== undefined && packet.hash !== checksum(state)) {
    throw new Error('状态校验失败 · 帧 ' + state.frame)
  }
}

module.exports = { VERSION, CARD_HASH, combatHash, checksum, packFrame, start, consume }
