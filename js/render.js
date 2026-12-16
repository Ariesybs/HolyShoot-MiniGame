const { impacts, Trails } = require('./combatFx')
const { UNIT } = require('./core/fixed')
const { WIDTH, HEIGHT, FLOORS, DOORS, DIRS } = require('./core/dungeon')
const { nearby, FPS, presets, starter } = require('./core/game')
const { shotStats } = require('./core/projectiles')
const { kindOf, drawScale } = require('./core/enemy/kinds')
const { INK, GOLD, ICE, PAPER, TEAM, sprite, box, text, panel, glow, titleScene, floorScene } = require('./art')
const { cardText, drawDraft } = require('./cards')
const { drawBook, drawPresets } = require('./cardBook')
const { drawCardBar, drawPassives } = require('./cardBar')
const { points } = require('./core/hits')
const { coinText } = require('./core/coins')
const { catalog } = require('./core/card/catalog')
const { damageNumbers, shakeOnCrit, practiceHud, placementGrid } = require('./practiceView')
const rules = require('./config/cardRules')

const muted = '#b8acc9'
const loot = { spring: `泉水 · 全队恢复 ${points(2)}`, portal: '进入下一层', exchange: `兑换金币 +${rules.draftExchangeGold}金` }
const kinds = { start: '营地', vault: '秘藏', fight: '回廊', boss: '守门人' }
const toPixel = n => Math.round(n / UNIT)
const X = 56
const Y = 36
const pads = { move: [28, 176], aim: [372, 176], dash: [372, 118], use: [372, 63] }

function shadow(c, x, y, size = 7) {
  box(c, x - size, y - 1, size * 2, 3, '#100f2077')
  box(c, x - size + 2, y - 2, size * 2 - 4, 5, '#100f2077')
}

function ring(c, x, y, r, color, width = 1) {
  c.beginPath()
  c.strokeStyle = color
  c.lineWidth = width
  c.arc(x, y, r, 0, 2 * Math.PI)
  c.stroke()
}

// 迫击与爆虫残骸：外圈标出范围，内圈随倒计时扩大，临爆前闪烁。
function hazards(c, s, t) {
  for (const h of s.hazards || []) {
    const x = toPixel(h.x)
    const y = toPixel(h.y)
    const progress = Math.min(1, (s.frame - h.start) / Math.max(1, h.at - h.start))
    c.save()
    c.globalAlpha = 0.28
    c.fillStyle = '#ff3d52'
    c.beginPath()
    c.arc(x, y, Math.max(1, h.radius * progress), 0, 2 * Math.PI)
    c.fill()
    c.globalAlpha = h.at - s.frame < 8 && t % 4 < 2 ? 1 : 0.75
    ring(c, x, y, h.radius, '#ff5a5f')
    box(c, x - 3, y, 7, 1, '#ffce8c')
    box(c, x, y - 3, 1, 7, '#ffce8c')
    c.restore()
  }
}

// 攻击预警：冲锋方向线、引信爆炸范围、召唤出场光圈、首领二阶段光晕。
function telegraph(c, e, x, y, scale, t) {
  if (e.phase === 2) glow(c, x, y, 18 * scale, t % 20 < 10 ? '#ff3d5266' : '#ff3d5240')
  if (e.charge && e.charge.wind > 0) {
    const ex = x + toPixel(e.charge.x * e.charge.left)
    const ey = y + toPixel(e.charge.y * e.charge.left)
    c.save()
    c.globalAlpha = t % 6 < 3 ? 0.95 : 0.5
    c.strokeStyle = '#ff5a5f'
    c.lineWidth = 3 * scale
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(ex, ey)
    c.stroke()
    c.restore()
  }
  if (e.fuse) {
    c.save()
    c.globalAlpha = t % 4 < 2 ? 0.9 : 0.4
    ring(c, x, y, e.fuse.radius, '#ff7249')
    c.restore()
  }
  if (e.wake) ring(c, x, y + 4, 4 + e.wake / 2, '#c08cff')
}

function doors(c, s, room) {
  room.links.forEach((id, dir) => {
    if (id < 0) return
    const target = s.rooms[id]
    const color = !room.clear ? '#ff6759' : target.kind === 'boss' ? '#ff914c' :
      target.kind === 'vault' ? GOLD : target.visited ? muted : ICE
    const [dx, dy] = DIRS[dir]
    const [x, y] = DOORS[dir]
    c.save()
    c.translate(x + dx * 6, y + dy * 6)
    c.rotate(dir * Math.PI / 2)
    box(c, -13, -9, 26, 14, INK)
    box(c, -13, -10, 26, 2, color)
    for (const i of [-13, 10]) box(c, i, -8, 3, 13, '#8e7182')
    if (room.clear) {
      for (let i = 0; i < 5; i++) {
        box(c, -i - 1, i - 6, 2, 2, color)
        box(c, i - 1, i - 6, 2, 2, color)
      }
    } else {
      for (let i = -8; i < 10; i += 4) box(c, i, -8, 2, 12, '#875269')
      box(c, -10, -2, 20, 2, color)
    }
    c.restore()
  })
}

function map(c, s) {
  for (const room of s.rooms) {
    const x = 28 + room.x * 9
    const y = 65 + room.y * 9
    for (const dir of [1, 2]) {
      if (room.links[dir] !== -1) box(c, x, y, dir === 1 ? 9 : 1, dir === 2 ? 9 : 1, '#5c526f')
    }
    const color = room.kind === 'boss' ? '#ff735f' : room.kind === 'vault' ? GOLD :
      room.visited ? '#9695bc' : '#47405b'
    box(c, x - 3, y - 2, 6, 5, color)
    if (room.id === s.room) {
      box(c, x - 3, y - 3, 7, 7, PAPER)
      box(c, x - 2, y - 2, 5, 5, '#20baa9')
    }
  }
  text(c, '首领', 28, 94, 8, '#ff735f')
  text(c, '秘藏', 28, 106, 8, GOLD)
}

function actors(c, s, room, local, t, view, now) {
  for (const b of room.blocks) {
    const x = toPixel(b.x) - 9
    const y = toPixel(b.y) - 11
    box(c, x - 1, y + 1, 20, 23, '#100f2099')
    panel(c, x, y, 18, 20, '#493e5c', INK)
    panel(c, x, y - 2, 18, 16, '#5a516e', '#897592')
    box(c, x + 3, y + 1, 12, 9, '#403b57')
    box(c, x + 4, y + 3, 10, 7, '#504864')
    box(c, x + 2, y + 15, 14, 1, '#765e81')
  }
  if (room.clear) {
    for (const item of room.items) {
      const x = toPixel(item.x)
      const y = toPixel(item.y)
      shadow(c, x, y + 6)
      glow(c, x, y, 19, item.type === 'spring' ? '#46edd776' : '#ffbd5c80')
      if (item.type === 'portal') sprite(c, 'gem', x, y + (t % 40 < 20 ? 0 : -2), 2)
      else sprite(c, item.type, x, y)
    }
  }
  hazards(c, s, t)
  for (const coin of s.coins) {
    const x = toPixel(coin.x)
    const y = toPixel(coin.y) - ((t + coin.age) % 24 < 12 ? 0 : 1)
    sprite(c, 'coin', x, y, 1, GOLD)
  }
  for (const e of room.enemies) {
    const x = toPixel(e.x)
    const y = toPixel(e.y)
    const scale = drawScale(e)
    shadow(c, x, y + 6 * scale, 6 * scale)
    if (e.hp <= 0) {
      text(c, '···', x, y, 10, muted)
      continue
    }
    telegraph(c, e, x, y, scale, t)
    const kind = kindOf(e)
    c.save()
    if (e.wake) c.globalAlpha = 0.35 + 0.65 * (1 - e.wake / 20)
    if (e.type === 'dummy' || !kind) sprite(c, 'dummy', x, y - 2, 1, '#cd8650', false, !!e.hit)
    else {
      const bob = kind.heavy && !kind.boss ? 0 : (t % 30 < 15 ? 1 : 3)
      const flash = !!e.hit || (e.fuse && t % 4 < 2)
      sprite(c, kind.sprite, x, y - bob, scale, null, false, flash)
    }
    c.restore()
    if (e.slow || e.frozen) {
      box(c, x - 6 * scale, y + 4 * scale, 12 * scale, 2, '#8ad9ff')
      if (e.frozen) sprite(c, 'crystal', x, y, scale, '#83ddff')
    }
    if (e.burn) sprite(c, 'burn', x - 8 * scale, y - 6 * scale - (t % 16 < 8 ? 1 : 0), 1, '#ff8446')
    if (e.infect) sprite(c, 'spore', x + 8 * scale, y - 6 * scale, 1, '#a5e760')
    if (e.stunUntil > s.frame) sprite(c, 'shock', x, y - 4, 1, '#78e5ff')
    const boss = kind && kind.boss
    const width = boss ? 48 : 18
    const left = Math.max(1, Math.min(WIDTH - width - 1, x - width / 2))
    const top = Math.max(8, y - 12 * scale)
    const ratio = Math.min(1, e.hp / (e.maxHp || e.hp))
    box(c, left - 1, top - 1, width + 2, 4, INK)
    box(c, left, top, width, 2, '#552638')
    box(c, left, top, Math.ceil(width * ratio), 2, e.hit ? PAPER : '#ff5967')
    const hp = boss ? e.hp + '/' + e.maxHp : String(e.hp)
    text(c, hp, left + width / 2, top - 4, boss ? 8 : 7, INK, 'center', true)
    text(c, hp, left + width / 2, top - 5, boss ? 8 : 7, boss ? GOLD : PAPER, 'center', true)
  }
  s.players.forEach((p, i) => {
    const { x, y } = view.playerPosition(s, i, now)
    // 整组按屏幕像素对齐，避免精灵内部取整丢掉帧间位移。
    const scale = view.pixelScale
    // 受击反馈只记录在客户端，护盾抵消伤害时不显示扣血。
    let health = view.health.get(p)
    if (!health || health.room !== room) {
      health = { room, hp: p.hp }
      view.health.set(p, health)
    }
    if (p.hp < health.hp && p.hit) {
      health.loss = points(health.hp - p.hp)
      health.frame = s.frame
    }
    health.hp = p.hp
    const age = s.frame - health.frame
    if (age < 18) {
      const label = '-' + health.loss
      const yy = Math.max(5, toPixel(y) - 23 - age)
      text(c, label, toPixel(x), yy + 1, 12, INK, 'center', true)
      text(c, label, toPixel(x), yy, 12, '#ff5967', 'center', true)
    }
    c.save()
    c.translate(Math.round(x * scale / UNIT) / scale, Math.round(y * scale / UNIT) / scale)
    shadow(c, 0, 6)
    if (!p.hp) {
      text(c, '+', 0, 0, 15, TEAM[i])
      c.restore()
      return
    }
    if (p.safe && t % 6 < 3) c.globalAlpha = 0.68
    if (p.dash) {
      for (let n = 1; n <= 3; n++) {
        box(c, -toPixel(p.roll.x * n), -toPixel(p.roll.y * n), 4 - n, 4 - n, TEAM[i])
      }
    }
    sprite(c, 'hero', 0, -2, 1, TEAM[i], p.aim.x < 0, !!p.hit)
    if (p.shield) {
      c.beginPath()
      c.strokeStyle = '#82ceff'
      c.arc(0, -2, 11, 0, 2 * Math.PI)
      c.stroke()
    }
    const ax = toPixel(p.aim.x * 9)
    const ay = toPixel(p.aim.y * 9)
    box(c, ax - 3, ay - 3, 6, 6, INK)
    box(c, ax - 2, ay - 2, 4, 4, GOLD)
    box(c, ax - 1, ay - 1, 2, 2, PAPER)
    c.globalAlpha = 1
    if (local === i) {
      box(c, -3, -16, 6, 2, ICE)
      box(c, -1, -14, 2, 2, ICE)
      drawPassives(c, s.deck)
    } else text(c, `P${i + 1}  ${points(p.hp)}`, 0, -15, 7, TEAM[i])
    c.restore()
  })
  for (const fx of s.traces) {
    c.save()
    c.globalAlpha = (fx.until - s.frame) / 4
    c.beginPath()
    if (fx.kind === 'splash' || fx.kind === 'blast' || fx.kind === 'boom' || fx.kind === 'roar') {
      const burst = fx.kind !== 'splash'
      const hostile = fx.kind === 'boom' || fx.kind === 'roar'
      const r = burst ? fx.radius * (1.15 - 0.7 * c.globalAlpha) : rules.splashRadius
      c.strokeStyle = hostile ? '#ff4a5a' : burst ? GOLD : '#ff874e'
      c.arc(toPixel(fx.x), toPixel(fx.y), r, 0, 2 * Math.PI)
      if (burst) {
        c.fillStyle = hostile ? '#ff2a4466' : '#ff672a55'
        if (fx.kind !== 'roar') c.fill()
        c.lineWidth = 2
      }
    } else {
      c.strokeStyle = fx.kind === 'arc' ? GOLD : fx.kind === 'shock' ? '#78e5ff' :
        fx.kind === 'infect' ? '#a5e760' : '#ff85be'
      c.lineWidth = fx.kind === 'beam' ? 1 + 2 * fx.radius : 2
      c.moveTo(toPixel(fx.x), toPixel(fx.y))
      if (fx.kind === 'shock') {
        c.lineTo(toPixel((2 * fx.x + fx.endX) / 3) - 3, toPixel((2 * fx.y + fx.endY) / 3))
        c.lineTo(toPixel((fx.x + 2 * fx.endX) / 3) + 3, toPixel((fx.y + 2 * fx.endY) / 3))
      }
      c.lineTo(toPixel(fx.endX), toPixel(fx.endY))
    }
    c.stroke()
    c.restore()
  }
  for (const b of s.shots) {
    if (b.ray) continue
    const stats = shotStats(s.deck, b)
    const color = stats.gravity ? '#a684ff' : stats.splash ? '#ff874e' :
      stats.freeze ? '#82c6ff' : stats.chain ? GOLD : ICE
    const pos = view.shotPosition(s, b, now)
    const scale = view.pixelScale
    const x = Math.round(pos.x * scale / UNIT) / scale
    const y = Math.round(pos.y * scale / UNIT) / scale
    // 只按物理像素取整，避免 box 再取整到逻辑像素。
    const tint = b.hostile ? '#ff435e' : b.child ? '#cc94ff' : color
    view.trails.draw(c, b, x, y, tint)
    const r = 2 + (b.radius || 0)
    c.fillStyle = INK
    c.fillRect(x - r, y - r - 1, r * 2 + 1, r * 2 + 3)
    c.fillRect(x - r - 1, y - r, r * 2 + 3, r * 2 + 1)
    c.fillStyle = tint
    c.fillRect(x - r, y - r, r * 2 + 1, r * 2 + 1)
    c.fillStyle = b.hostile ? '#ffce8c' : stats.gravity ? INK : PAPER
    c.fillRect(x - 1, y - 1, 3, 3)
  }
}

function pad(c, pos, r, label, color, stick) {
  const [x, y] = pos
  c.fillStyle = '#18182dd9'
  c.strokeStyle = color
  c.lineWidth = 1
  c.beginPath()
  c.arc(x, y, r, 0, 2 * Math.PI)
  c.fill()
  c.stroke()
  if (stick) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x + stick[0] / 10, y + stick[1] / 10, 9, 0, 2 * Math.PI)
    c.fill()
  } else text(c, label, x, y, 10, color, 'center', true)
}

class Render {
  constructor() {
    this.trails = new Trails()
    this.health = new WeakMap()
    this.screen = wx.createCanvas()
    this.cache = wx.createCanvas()
    this.resize()
  }

  resize() {
    const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync()
    const w = info.windowWidth
    const h = info.windowHeight
    const safe = info.safeArea
    const inset = safe ? Math.max(safe.left, w - safe.right) : 0
    this.scale = Math.min((w - 2 * inset) / 400, h / 224)
    this.left = (w - this.scale * 400) / 2
    this.top = (h - this.scale * 224) / 2
    const ratio = Math.min(info.pixelRatio || 1, 3)
    this.screen.width = Math.round(w * ratio)
    this.screen.height = Math.round(h * ratio)
    this.c = this.screen.getContext('2d')
    this.pixelScale = this.scale * ratio
    this.c.scale(this.pixelScale, this.pixelScale)
    this.c.translate(this.left / this.scale, this.top / this.scale)
    this.c.imageSmoothingEnabled = false
    this.margin = Math.ceil(this.left / this.scale)
    this.key = null
  }

  position(touch) {
    return [(touch.clientX - this.left) / this.scale, (touch.clientY - this.top) / this.scale]
  }

  captureMotion(s, now) {
    this.trails.capture(s.shots)
    // 按对象跟踪，命中后数组下标会变。提前到帧时从当前显示位置继续。
    const shots = this.motion ? this.motion.shots : new WeakMap()
    for (const b of s.shots) shots.set(b, this.shotPosition(s, b, now))
    this.motion = {
      room: s.rooms[s.room], time: now, shots, before: s.shots,
      from: s.players.map((_, i) => this.playerPosition(s, i, now))
    }
  }

  motionProgress(s, now) {
    const m = this.motion
    if (!m || m.room !== s.rooms[s.room] || s.status !== 'playing') return 1
    return Math.min(1, Math.max(0, (now - m.time) * FPS / 1000))
  }

  playerPosition(s, i, now) {
    const { x, y, hp } = s.players[i]
    const a = this.motionProgress(s, now)
    if (!hp || a === 1) return { x, y }
    const start = this.motion.from[i]
    return { x: start.x + (x - start.x) * a, y: start.y + (y - start.y) * a }
  }

  shotPosition(s, b, now) {
    const { x, y } = b
    const a = this.motionProgress(s, now)
    if (a === 1) return { x, y }
    const start = this.motion.shots.get(b)
    if (start) return { x: start.x + (x - start.x) * a, y: start.y + (y - start.y) * a }
    // 玩家弹生成后本帧就会前进；敌弹在推进后才生成，交互帧也可能跳过推进。
    if (b.hostile || b.child || b.age === 0 || s.shots === this.motion.before) return { x, y }
    return { x: x - b.vx * (1 - a), y: y - b.vy * (1 - a) }
  }

  button(id, label, x, y, w, hot = false, h = 25) {
    const c = this.c
    this.buttons.push({ id, x, y, w, h })
    panel(c, x, y + 3, w, h, hot ? '#9b4d34' : '#0b0b17', INK)
    panel(c, x, y, w, h, hot ? GOLD : '#27243d', hot ? '#ffe79c' : '#68577a')
    if (hot) box(c, x + 3, y + 1, w - 6, 1, PAPER)
    text(c, label, x + w / 2, y + h / 2, hot ? 11 : 10, hot ? '#342033' : PAPER, 'center', true)
  }

  background(room, s) {
    const c = this.c
    const key = room || 'title'
    const m = this.margin
    if (this.key !== key) {
      this.cache.width = 400 + 2 * m
      this.cache.height = 224
      const layer = this.cache.getContext('2d')
      layer.save()
      if (room) {
        box(layer, 0, 0, this.cache.width, 224, INK)
        layer.translate(X + m, Y)
        floorScene(layer, room, s.floor, s.seed)
      } else titleScene(layer, this.cache.width, m)
      layer.restore()
      this.key = key
    }
    c.drawImage(this.cache, -m, 0)
  }

  audioButtons(app, x, y) {
    if (!app.audio) return
    this.button('music', app.audio.music ? '音乐 开' : '音乐 关', x, y, 59, false, 19)
    this.button('sfx', app.audio.sfx ? '音效 开' : '音效 关', x + 65, y, 59, false, 19)
  }

  menu(app, t) {
    const c = this.c
    this.background()
    if (app.page === 'presets') return drawPresets(this, presets.decks, app.presetPage)
    if (app.page === 'book' || app.page === 'loadout') {
      return drawBook(this, app.book, t, app.page === 'loadout' ? app.state.deck : null)
    }
    for (let i = 0; i < 26; i++) {
      box(c, 215 + (i * 97 + Math.floor(t / 7)) % 187, 187 - (i * 31 + Math.floor(t / 3)) % 152,
        1 + i % 2, 2, i % 3 ? GOLD : '#ff6754')
    }
    shadow(c, 302, 162, 35)
    sprite(c, 'hero', 302, 125 + (t % 60 < 30 ? 0 : 1), 5, ICE, true)
    glow(c, 253, 126, 36, '#ff7232aa')
    sprite(c, 'gem', 253, 126 + (t % 40 < 20 ? 0 : 2), 2)
    if (app.page === 'title') {
      this.audioButtons(app, 234, 46)
      sprite(c, 'gem', 44, 38)
      text(c, 'H O L Y   S H O O T', 55, 38, 9, GOLD, 'left', true)
      text(c, '烬火地牢', 39, 70, 37, '#a83e47', 'left', true)
      text(c, '烬火地牢', 38, 66, 37, PAPER, 'left', true)
      box(c, 40, 94, 145, 1, '#7b4754')
      box(c, 40, 94, 38, 1, GOLD)
      this.button('solo', '单人冒险', 40, 108, 86, true, 28)
      this.button('practice', '练习场', 132, 108, 54, false, 28)
      this.button('create', '创建房间', 40, 146, 70)
      this.button('join', '加入房间', 116, 146, 70)
      this.button('book', '卡牌图鉴', 40, 180, 70, false, 22)
      this.button('guide', '操作指南', 116, 180, 70, false, 22)
      if (starter) text(c, '冒险牌组 · ' + starter.name, 302, 188, 9, ICE)
      text(c, '1 – 4 人', 185, 38, 8, muted, 'right')
      return
    }
    box(c, -this.margin, 0, 400 + 2 * this.margin, 224, '#0d0d20ad')
    panel(c, 72, 16, 256, 192, '#1e1c32', '#80607b')
    if (app.page === 'join') {
      text(c, '输入房间号', 200, 35, 12, GOLD)
      text(c, app.code.padEnd(4, '–').split('').join('  '), 200, 61, 18, PAPER)
      for (let i = 0; i <= 9; i++) this.button(String(i), String(i), 94 + i % 5 * 44,
        i < 5 ? 81 : 114, 36)
      this.button('back', '返回', 94, 163, 58)
      this.button('erase', '退格', 160, 163, 58)
      this.button('connect', '加入', 226, 163, 80, app.code.length === 4)
    } else if (app.page === 'guide') {
      text(c, '操作指南', 200, 36, 14, GOLD)
      const lines = ['左侧移动，右侧按住自动射击，拖动瞄准。', '右侧「闪避」短暂无敌，靠近门点交互按钮。',
        '清场选卡：可花金币刷新，或放弃兑换金币。', '击杀掉落金币，点底部技能槽花钱升级。',
        '金色是秘藏，红色是首领。闯过三层获胜。']
      lines.forEach((line, i) => text(c, line, 200, 60 + i * 19, 10, PAPER))
      this.button('back', '知道了', 140, 164, 120, true)
    } else {
      const lobby = app.page === 'lobby'
      text(c, lobby ? '组队大厅' : app.page === 'error' ? '联机提示' : '正在连接…', 200, 44, 15, GOLD)
      if (lobby) {
        text(c, '房间号   ' + app.code, 200, 81, 20, PAPER, 'center', true)
        text(c, `P${app.slot + 1}   ·   已加入 ${app.count} / 4 人`, 200, 112, 11, ICE)
        text(c, app.slot ? '等待房主开始' : '分享房间号，至少两人即可出发', 200, 135, 9, muted)
      } else text(c, app.message || '请稍候', 200, 102, 10, PAPER)
      if (lobby && !app.slot && app.count >= 2) {
        this.button('back', '退出', 103, 160, 85)
        this.button('start', '全队出发', 200, 160, 97, true)
      } else this.button('back', '返回', 148, 160, 104)
    }
  }

  game(app, t, now) {
    const c = this.c
    const s = app.state
    const room = s.rooms[s.room]
    const p = s.players[app.slot]
    c.save()
    const alpha = this.motionProgress(s, now)
    if (!app.placing && !app.paused && s.floats.length) {
      box(c, -this.margin, -3, 400 + 2 * this.margin, 230, INK)
      shakeOnCrit(this, s, alpha)
    }
    this.background(room, s)
    c.translate(X, Y)
    for (const x of [26, WIDTH - 26]) {
      for (const y of [-5, HEIGHT + 3]) sprite(c, 'flame', x, y - 4, 1, ICE, t % 16 < 8)
    }
    doors(c, s, room)
    actors(c, s, room, app.slot, t, this, now)
    if (app.placing) placementGrid(c, s)
    else {
      impacts(c, s, alpha)
      damageNumbers(c, s, alpha)
    }
    c.restore()
    if (s.draft && !app.paused) return drawDraft(this, app, now)
    if (s.practice && !app.paused) {
      practiceHud(this, app)
      if (!app.placing) {
        pad(c, pads.move, 22, '移动', muted, app.move && app.move.axis)
        pad(c, pads.aim, 22, '射击', GOLD, app.aim && app.aim.axis)
        pad(c, pads.dash, 18, p.cool ? (p.cool / FPS).toFixed(1) : '闪避', p.cool ? muted : ICE)
      }
      return
    }
    map(c, s)
    this.buttons.push({ id: 'pause', x: 0, y: 0, w: 38, h: 32 })
    box(c, 15, 10, 3, 10, muted)
    box(c, 21, 10, 3, 10, muted)
    text(c, 'P' + (app.slot + 1), 48, 11, 9, TEAM[app.slot])
    sprite(c, 'heart', 64, 11)
    text(c, `${points(p.hp)}/${points(p.maxHp)}`, 72, 11, p.maxHp >= 10 ? 8 : 10, PAPER, 'left', true)
    if (p.shield) {
      sprite(c, 'shield', 111, 11, 1, '#82ceff')
      text(c, String(p.shield), 120, 11, 9, '#82ceff')
    }
    const area = room.pending ? `待出 ${room.pending}` : kinds[room.kind]
    text(c, `第 ${s.floor} / ${FLOORS} 层   ·   ${area}`, 200, 11, 10, GOLD, 'center', true)
    text(c, room.clear ? '已清场' : `场上 ${room.enemies.length}`, 292, 11, 9, room.clear ? ICE : '#ff876b')
    sprite(c, 'coin', 330, 11, 1, GOLD)
    text(c, coinText(p.coins), 337, 11, 9, GOLD, 'left', true)
    pad(c, pads.move, 23, '移动', muted, app.move && app.move.axis)
    pad(c, pads.aim, 23, '射击', GOLD, app.aim && app.aim.axis)
    pad(c, pads.dash, 18, p.cool ? (p.cool / 30).toFixed(1) : '闪避', p.cool ? muted : ICE)
    const item = nearby(s, p)
    let hint = ''
    if (item) {
      const label = { door: '进门', spring: '恢复', portal: s.floor === FLOORS ? '离开' : '下层' }
      pad(c, pads.use, 19, label[item.type], GOLD)
      if (item.type === 'door') hint = '全队前往 · ' + kinds[s.rooms[room.links[item.dir]].kind]
      else if (item.type === 'portal' && s.floor === FLOORS) hint = '离开地牢'
      else if (item.type === 'spring' && s.players.every(a => a.hp === a.maxHp)) hint = '全队生命已满'
      else hint = loot[item.type]
    } else if (!p.hp) hint = '已倒下 · 等待队友清场复活'
    else if (s.upgraded && s.frame - s.upgraded.frame < 60) {
      const { player, id, level } = s.upgraded
      hint = `P${player + 1} 升级 ${catalog.cards[id].name} → Lv.${level}`
    } else if (s.frame < s.lootUntil) {
      hint = loot[s.lastLoot] || (s.deck.levels[s.lastLoot] ? cardText(s.lastLoot, s.deck.levels[s.lastLoot]) : '')
    } else if (s.deck.slots.some(Boolean)) hint = ''
    else if (room.clear) hint = room.kind === 'boss' ? '靠近中央晶石离开' : '靠近发光的门，点击「进门」'
    else hint = '清场后选择强化卡 · 按住射击自动瞄准'
    drawCardBar(this, app, hint, item ? GOLD : muted)
    if (!app.paused && s.status === 'playing') return
    box(c, 0, 0, 400, 224, '#100f20b8')
    panel(c, 86, 40, 228, 150, '#1f1d33', '#856386')
    const ongoing = s.status === 'playing'
    text(c, ongoing ? (app.net ? '联机对局仍在继续' : '已暂停') :
      s.status === 'won' ? '突破地牢' : '余烬熄灭', 200, 78, 15, GOLD, 'center', true)
    text(c, app.net ? '返回大厅会结束全队本局' :
      `第 ${s.floor} 层   ·   击败 ${s.kills}   ·   种子 ${s.seed}`, 200, 105, 9, muted)
    this.buttons = []
    this.audioButtons(app, 138, 161)
    this.button('back', '返回大厅', 106, 127, 87)
    this.button(ongoing ? 'resume' : s.players.length > 1 ? 'create' : 'solo',
      ongoing ? '继续' : s.players.length > 1 ? '重新建房' : '再来一局', 207, 127, 87, true)
  }

  draw(app, t, now = Date.now()) {
    this.buttons = []
    if (app.page === 'game') this.game(app, t, now)
    else this.menu(app, t)
  }
}

module.exports = { Render, pads, X, Y }
