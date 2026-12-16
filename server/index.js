const { randomInt } = require('node:crypto')
const { WebSocketServer, WebSocket } = require('ws')
const { createAdventure, FPS, validInput, FIRE, IDLE, UPGRADE } = require('../js/core/game')
const { VERSION, CARD_HASH, packFrame } = require('../js/core/sync')

function send(ws, packet) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(packet))
}

function reject(ws, message) {
  send(ws, { type: 'error', message })
  ws.close()
}

function lobby(room) {
  room.members.forEach((ws, slot) => send(ws, {
    type: 'lobby', code: room.code, count: room.members.length, slot
  }))
}

// 在组帧边界采样最新方向，锁存两个采样点之间的短按；升级指令排队，每帧执行一次。
function sample(ws) {
  const v = ws.age++ < 8 ? ws.input.slice() : IDLE.slice()
  v[4] = (v[4] & FIRE) | ws.pressed
  v[UPGRADE] = ws.upgrades.shift() || 0
  ws.pressed = 0
  return v
}

function serve(port = 8787) {
  const wss = new WebSocketServer({ port, maxPayload: 1024 })
  const rooms = new Map()
  function finish(room, reason) {
    rooms.delete(room.code)
    for (const ws of room.members) {
      ws.room = null
      if (reason) reject(ws, reason)
      else ws.close()
    }
  }

  function receive(ws, msg) {
    if (!msg || typeof msg !== 'object') return reject(ws, '消息格式错误')
    if (!ws.room) {
      if (msg.version !== VERSION) return reject(ws, '请使用相同版本的游戏')
      if (msg.cardHash !== CARD_HASH) return reject(ws, '卡牌配置不一致，请同步客户端和服务端')
      let room
      if (msg.type === 'create') {
        if (rooms.size >= 1000) return reject(ws, '房间已满')
        let code
        do { code = String(randomInt(1000, 10000)) } while (rooms.has(code))
        room = { code, members: [], state: null }
        rooms.set(code, room)
      } else if (msg.type === 'join') room = rooms.get(msg.code)
      if (!room || room.state || room.members.length >= 4) return reject(ws, '房间不存在、已满或已开始')
      ws.room = room
      room.members.push(ws)
      lobby(room)
      return
    }

    const room = ws.room
    if (msg.type === 'start' && !room.state && room.members[0] === ws && room.members.length >= 2) {
      const count = room.members.length
      const seed = randomInt(0x100000000)
      room.state = createAdventure(seed, count)
      room.members.forEach((member, slot) => send(member, {
        type: 'start', version: VERSION, cardHash: CARD_HASH, slot, seed, count
      }))
    } else if (room.state && msg.type === 'input' && validInput(msg.input) &&
               Number.isSafeInteger(msg.seq) && msg.seq > ws.seq) {
      ws.seq = msg.seq
      ws.age = 0
      ws.input = msg.input
      ws.pressed |= msg.input[4]
      if (msg.input[UPGRADE] && ws.upgrades.length < 8) ws.upgrades.push(msg.input[UPGRADE])
    }
  }

  wss.on('connection', ws => {
    Object.assign(ws, { alive: true, connected: Date.now(), seq: -1, input: IDLE, age: 0, pressed: 0, upgrades: [] })
    ws.on('pong', () => { ws.alive = true })
    ws.on('error', () => ws.terminate())
    ws.on('message', raw => {
      if (ws.readyState !== WebSocket.OPEN) return
      let msg
      try { msg = JSON.parse(raw.toString()) } catch (_) { return reject(ws, '无效消息') }
      receive(ws, msg)
    })
    ws.on('close', () => {
      const room = ws.room
      if (!room) return
      room.members.splice(room.members.indexOf(ws), 1)
      if (room.state || !room.members.length) finish(room, '队友已离线，本局结束')
      else lobby(room)
    })
  })

  const ping = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive || (!ws.room && Date.now() - ws.connected > 10000)) ws.terminate()
      else {
        ws.alive = false
        ws.ping()
      }
    }
  }, 15000)
  let next = performance.now() + 1000 / FPS
  let timer
  function tick() {
    for (const room of rooms.values()) {
      if (!room.state) continue
      const packet = packFrame(room.state, room.members.map(sample))
      for (const ws of room.members) send(ws, packet)
      if (room.state.status !== 'playing') finish(room)
    }
    next = Math.max(next + 1000 / FPS, performance.now())
    timer = setTimeout(tick, Math.max(0, next - performance.now()))
  }
  timer = setTimeout(tick, 1000 / FPS)
  wss.on('close', () => {
    clearTimeout(timer)
    clearInterval(ping)
  })
  return wss
}

if (require.main === module) {
  const server = serve(Number(process.env.PORT || 8787))
  server.on('listening', () => console.log(`HolyShoot 帧同步服务 · 端口 ${server.address().port}`))
}
module.exports = { serve }
