const Audio = require('./audio')
const { Render, pads, X, Y } = require('./render')
const { openBook, bookForCard } = require('./cardBook')
const { SLOT_TOP } = require('./cardBar')
const { setupPractice, loadPreset, editDeck, resetPractice, placeDummy, CRIT_MODES } = require('./core/practice')
const { hurt } = require('./core/projectiles')
const { create, createAdventure, presets, step, nearby, FPS, FIRE, DASH, USE, IDLE, PICK,
  REFRESH, EXCHANGE, DRAFT_READY, canRefreshDraft } = require('./core/game')
const rules = require('./config/cardRules')
const { start, consume } = require('./core/sync')
const Network = require('./network')

const interval = 1000 / FPS
function axis(dx, dy) {
  const distance = Math.sqrt(dx * dx + dy * dy)
  if (distance < 3) return [0, 0]
  return [Math.round(dx * 127 / distance), Math.round(dy * 127 / distance)]
}

// 微信 PC 端键盘事件的布尔字段是字符串 'true' / 'false'。
const flag = v => v === true || v === 'true'

// 统一为小写键名：优先物理键位 code；输入法占用时 key 为 Process，改用 keyCode。
function keyName(event) {
  let raw = event.code && event.code !== 'Unidentified' ? event.code : ''
  if (!raw && !/^(process|unidentified)$/i.test(event.key || '')) raw = event.key || ''
  const keyCode = Number(event.keyCode)
  if (!raw && keyCode > 0 && keyCode !== 229) raw = String.fromCharCode(keyCode)
  return raw === ' ' ? 'space' : raw.toLowerCase().replace(/^(key|digit|numpad)/, '')
}

class Main {
  touchPoint(t) {
    const x = t.clientX != null ? t.clientX : t.x
    const y = t.clientY != null ? t.clientY : t.y
    return this.view.position({ clientX: x, clientY: y })
  }

  sameTouch(drag, t) {
    return t.identifier == null || drag.id == null || t.identifier === drag.id
  }

  constructor() {
    this.audio = new Audio()
    this.view = new Render()
    this.keys = new Set()
    this.hidden = false
    this.lastVibration = -Infinity
    this.home()
    // 键盘只在桌面微信中可用，开发者工具模拟器不派发键盘事件。
    if (wx.onKeyDown && wx.onKeyUp) {
      wx.onKeyDown(event => this.keyboard(event, true))
      wx.onKeyUp(event => this.keyboard(event, false))
    }
    wx.onTouchStart(e => {
      for (const t of e.changedTouches) this.touch(t)
    })
    wx.onTouchMove(e => {
      for (const t of e.changedTouches) this.pointerMove(t)
    })
    const release = e => {
      for (const t of e.changedTouches) this.pointerUp(t)
    }
    wx.onTouchEnd(release)
    wx.onTouchCancel(release)
    wx.onHide(() => {
      this.hidden = true
      this.audio.sync(this)
      this.resetInput()
      if (this.page !== 'game') return
      if (this.net) this.net.input(IDLE)
      else this.paused = true
    })
    wx.onShow(() => {
      this.hidden = false
      this.audio.sync(this)
      this.last = Date.now()
    })
    if (wx.onAudioInterruptionBegin && wx.onAudioInterruptionEnd) {
      wx.onAudioInterruptionBegin(() => {
        this.audio.interrupted = true
        this.audio.sync(this)
      })
      wx.onAudioInterruptionEnd(() => {
        this.audio.interrupted = false
        this.audio.sync(this)
      })
    }
    if (wx.onWindowResize) wx.onWindowResize(() => {
      this.resetInput()
      this.view.resize()
    })
    this.last = Date.now()
    this.loop = this.loop.bind(this)
    this.loop()
  }

  clearControls() {
    this.keys.clear()
    this.move = this.aim = null
    this.pressed = 0
    this.upgrade = 0
  }

  resetInput() {
    this.clearControls()
    this.cardTip = null
    this.elapsed = 0
    this.view.motion = null
  }

  keyboard(event, down) {
    const key = keyName(event)
    if (!down) return this.keys.delete(key)
    const shortcut = [event.ctrlKey, event.metaKey, event.altKey].some(flag)
    if (shortcut || flag(event.repeat) || this.keys.has(key)) return
    this.audio.sync(this, true)
    if (this.page === 'loadout' && (key === 'escape' || key === 'b')) return this.action('done')
    if (this.page === 'presets' && (key === 'escape' || key === 'p')) return this.action('done')
    if (this.page !== 'game' || this.paused || this.state.status !== 'playing') return
    if (this.state.practice) {
      const shortcuts = { b: 'loadout', p: 'presets', t: 'place', r: 'resetLab', c: 'crit' }
      if (shortcuts[key]) return this.action(shortcuts[key])
      if (this.placing) return
    }
    if (this.state.draft) {
      if (key === '1' || key === '2') this.pick(Number(key) - 1)
      else if (key === '3') this.draftAction(EXCHANGE)
      else if (key === 'r') this.draftAction(REFRESH)
      return
    }
    // 数字键 1～4 直接升级对应技能槽（选牌期间 1、2 用于选牌）。
    if (/^[1-4]$/.test(key)) {
      this.upgrade = Number(key)
      return
    }
    if (!['w', 'a', 's', 'd', 'j', 'space', 'e'].includes(key)) return
    this.keys.add(key)
    if (key === 'space') this.pressed |= DASH
    if (key === 'j') this.pressed |= FIRE
    if (key === 'e') this.pressed |= USE
  }

  pick(index) {
    const draft = this.state && this.state.draft
    if (draft && draft.cards[index]) this.draftAction(PICK[index])
  }

  draftAction(flag) {
    const s = this.state
    const draft = s && s.draft
    if (!draft || draft.owner !== this.slot || draft.selected >= 0 || this.pressed ||
        s.frame - draft.presentedAt < DRAFT_READY) return
    if (flag === REFRESH && (s.players[this.slot].coins < rules.draftRefreshCost || !canRefreshDraft(s))) return
    this.pressed = flag
  }

  home(message = '') {
    if (this.net) this.net.close()
    this.net = null
    this.state = null
    this.placing = false
    this.paused = false
    this.message = message
    this.code = ''
    this.slot = 0
    this.page = message ? 'error' : 'title'
    this.resetInput()
  }

  connect(code) {
    this.home()
    this.page = 'connecting'
    this.net = new Network(code, packet => {
      if (packet.type === 'lobby') {
        this.page = 'lobby'
        this.code = packet.code
        this.slot = packet.slot
        this.count = packet.count
      } else if (packet.type === 'start') {
        this.state = start(packet)
        this.slot = packet.slot
        this.page = 'game'
        this.resetInput()
      } else if (packet.type === 'frame') {
        this.advance(Date.now(), packet)
        if (this.state.status !== 'playing') {
          this.net.close()
          this.net = null
          this.paused = false
        }
      }
    }, reason => this.home(reason))
  }

  action(id) {
    this.view.buttons = []
    if (id === 'music' || id === 'sfx') this.audio.toggle(id)
    else this.handleAction(id)
    this.audio.sync(this, true)
    this.audio.play(id === 'testHit' ? 'hurt' : 'tap')
  }

  handleAction(id) {
    if (id.startsWith('slot:')) {
      const slot = Number(id.slice(5))
      const { frame } = this.state
      this.cardTip = this.cardTip && this.cardTip.slot === slot && this.cardTip.until > frame
        ? null : { slot, until: frame + 4 * FPS }
    } else if (id.startsWith('upgrade:')) {
      // 升级指令随下一帧输入发出，联机时由服务端统一结算。
      const slot = Number(id.slice(8))
      this.upgrade = slot + 1
      this.cardTip = { slot, until: this.state.frame + 4 * FPS }
    } else if (id === 'dismissCard') this.cardTip = null
    else if (id === 'back') this.home()
    else if (id === 'practice') {
      this.home()
      this.state = setupPractice(create(1), FPS)
      this.page = 'game'
    } else if (id === 'presets') {
      this.resetInput()
      this.placing = false
      this.presetPage = 0
      this.page = 'presets'
    } else if (this.page === 'presets') {
      if (id === 'prev' || id === 'next') this.presetPage += id === 'next' ? 1 : -1
      else {
        if (id === 'freeDeck' || id.startsWith('preset:')) {
          loadPreset(this.state, id === 'freeDeck' ? null : presets.decks[Number(id.slice(7))])
        }
        this.resetInput()
        this.page = 'game'
      }
    } else if (id === 'book' || id === 'loadout' || id === 'editHeld') {
      const held = id === 'editHeld' && this.cardTip && this.state.deck.slots[this.cardTip.slot]
      this.book = held ? bookForCard(held.id) : openBook()
      this.resetInput()
      this.placing = false
      this.page = id === 'book' ? 'book' : 'loadout'
    } else if (this.page === 'book' || this.page === 'loadout') {
      if (this.page === 'loadout') {
        if (id === 'done') {
          this.resetInput()
          this.page = 'game'
        } else if (['add', 'subtract', 'emptyDeck'].includes(id)) {
          editDeck(this.state, this.book.selected, id === 'add' ? 1 : id === 'subtract' ? -1 : 0)
        }
      }
      if (id.startsWith('tab:')) this.book = openBook(Number(id.slice(4)))
      if (id.startsWith('inspect:')) this.book.selected = Number(id.slice(8))
      if (id === 'prev' || id === 'next') {
        this.book = openBook(this.book.tab, this.book.page + (id === 'prev' ? -1 : 1))
      }
    } else if (this.state && this.state.practice && !this.paused) this.labAction(id)
    else if (id === 'card0' || id === 'card1') this.pick(Number(id[4]))
    else if (id === 'refreshCards') this.draftAction(REFRESH)
    else if (id === 'exchangeCards') this.draftAction(EXCHANGE)
    else if (id === 'guide' || id === 'join') this.page = id
    else if (id === 'erase') this.code = this.code.slice(0, -1)
    else if (/^\d$/.test(id) && this.code.length < 4) this.code += id
    else if (id === 'create') this.connect('')
    else if (id === 'connect' && this.code.length === 4) this.connect(this.code)
    else if (id === 'start' && this.net) this.net.send({ type: 'start' })
    else if (id === 'solo') {
      this.home()
      this.state = createAdventure(Date.now())
      this.page = 'game'
    } else if (id === 'pause' || id === 'resume') {
      this.resetInput()
      this.paused = id === 'pause'
      if (this.paused && this.net) this.net.input(IDLE)
    }
  }

  labAction(id) {
    const s = this.state
    if (id === 'testHit') {
      const p = s.players[0]
      if (p.hp > 1 || p.shield) {
        p.safe = 0
        hurt(p, 1)
      }
      return
    }
    this.resetInput()
    if (id === 'place') this.placing = !this.placing
    if (id === 'emptyDummies') s.rooms[0].enemies = []
    if (id === 'crit') {
      const next = CRIT_MODES.indexOf(s.practice.critEvery) + 1
      s.practice.critEvery = CRIT_MODES[next % CRIT_MODES.length]
    }
    resetPractice(s)
  }

  pointerMove(t) {
    const [x, y] = this.touchPoint(t)
    for (const pad of [this.move, this.aim]) {
      if (pad && this.sameTouch(pad, t)) pad.axis = axis(x - pad.x, y - pad.y)
    }
  }

  pointerUp(t) {
    if (this.move && this.sameTouch(this.move, t)) this.move = null
    if (this.aim && this.sameTouch(this.aim, t)) this.aim = null
  }

  hitButton(x, y) {
    // 后注册的控件优先，避免摇杆区逻辑盖住底栏技能槽
    const list = this.view.buttons
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]
      if (x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h) return b
    }
  }

  touch(t) {
    const [x, y] = this.touchPoint(t)
    const btn = this.hitButton(x, y)
    if (btn) return this.action(btn.id)
    this.audio.sync(this, true)
    if (this.page !== 'game' || this.paused || this.state.status !== 'playing' || this.state.draft) return
    this.cardTip = null
    if (this.placing) return placeDummy(this.state, x - X, y - Y)
    // 底栏技能槽区域不启动移动/射击
    if (y >= SLOT_TOP - 6) return
    const within = ([a, b], radius) => (a - x) ** 2 + (b - y) ** 2 <= radius ** 2
    if (within(pads.dash, 23)) this.pressed |= DASH
    else if (within(pads.use, 24) && nearby(this.state, this.state.players[this.slot])) this.pressed |= USE
    else if (x < 200 && !this.move) {
      const [a, b] = within(pads.move, 27) ? pads.move : [x, y]
      this.move = { id: t.identifier, x: a, y: b, axis: axis(x - a, y - b) }
    } else if (x >= 200 && !this.aim) {
      this.aim = { id: t.identifier, x, y, axis: [0, 0] }
      this.pressed |= FIRE
    }
  }

  sample() {
    if (this.state && this.state.draft) {
      const input = [0, 0, 0, 0, this.pressed, this.upgrade]
      this.pressed = this.upgrade = 0
      return input
    }
    const keys = this.keys
    const dx = Number(keys.has('d')) - Number(keys.has('a'))
    const dy = Number(keys.has('s')) - Number(keys.has('w'))
    const [mx, my] = dx || dy ? axis(dx * 127, dy * 127) : this.move ? this.move.axis : [0, 0]
    const [ax, ay] = this.aim ? this.aim.axis : [0, 0]
    const input = [mx, my, ax, ay, this.pressed | (this.aim || keys.has('j') ? FIRE : 0), this.upgrade]
    this.pressed = this.upgrade = 0
    return input
  }

  // 只响应本次模拟新产生的暴击，不随重绘、暂停恢复或历史飘字重复震动。
  vibrateOnCrit(state, previousFrame) {
    if (this.hidden || this.page !== 'game' || this.paused || this.placing ||
        typeof wx.vibrateShort !== 'function' ||
        !state.floats.some(f => f.crit && f.frame > previousFrame)) return
    const now = Date.now()
    if (now - this.lastVibration < 150) return
    this.lastVibration = now
    try {
      wx.vibrateShort({ type: 'light', fail: () => {} })
    } catch (e) {}
  }

  advance(time, packet) {
    const state = this.state
    const previousFrame = state.frame
    const sound = this.audio.snapshot(this)
    this.view.captureMotion(state, time)
    if (packet) consume(state, packet)
    else step(state, [this.sample()])
    this.audio.frame(this, sound)
    this.vibrateOnCrit(state, previousFrame)
    if (state.draft && state.draft.presentedAt === state.frame) {
      this.clearControls()
      this.cardTip = null
      this.view.buttons = []
    }
  }

  loop() {
    const now = Date.now()
    this.elapsed += Math.max(0, Math.min(200, now - this.last))
    this.last = now
    if (this.net && this.page !== 'lobby' && now - this.net.last > 8000) {
      this.home('等待服务器超时')
    }
    if (this.page === 'game' && this.state.status === 'playing' && !this.paused && !this.placing) {
      if (this.net) {
        // 联机只发输入，收到服务端完整帧才执行模拟。
        if (this.elapsed >= interval) {
          this.net.input(this.sample())
          this.elapsed %= interval
        }
      } else {
        while (this.elapsed >= interval) {
          this.elapsed -= interval
          // 使用实际逻辑帧边界，保留渲染周期内不足一帧的余量。
          this.advance(now - this.elapsed)
        }
      }
    } else this.elapsed = 0
    this.audio.sync(this)
    this.view.draw(this, Math.floor(now / 16), now)
    requestAnimationFrame(this.loop)
  }
}

module.exports = Main
