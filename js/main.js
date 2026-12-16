const { Render, pads, X, Y } = require('./render')
const { openBook, bookForCard } = require('./cardBook')
const { setupPractice, loadPreset, editDeck, reorderSequence, resetPractice, placeDummy, CRIT_MODES } = require('./core/practice')
const { barInsertAt, barIndexAt } = require('./cardBar')
const { hurt } = require('./core/projectiles')
const { create, createAdventure, presets, step, nearby, FPS, FIRE, DASH, USE, IDLE, PICK } = require('./core/game')
const { start, consume } = require('./core/sync')
const Network = require('./network')

const interval = 1000 / FPS
function axis(dx, dy) {
  const distance = Math.sqrt(dx * dx + dy * dy)
  if (distance < 3) return [0, 0]
  return [Math.round(dx * 127 / distance), Math.round(dy * 127 / distance)]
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
    this.view = new Render()
    this.keys = new Set()
    this.home()
    const down = event => this.keyboard(event, true)
    const up = event => this.keyboard(event, false)
    if (wx.onKeyDown && wx.onKeyUp) {
      wx.onKeyDown(down)
      wx.onKeyUp(up)
    }
    // 部分开发者工具只向模拟器窗口派发标准键盘事件。
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('keydown', down)
      window.addEventListener('keyup', up)
      window.addEventListener('blur', () => this.clearControls())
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
    if (typeof window !== 'undefined' && window.addEventListener) {
      // 开发者工具里鼠标拖拽有时不派发 touchmove，补一套鼠标跟踪
      window.addEventListener('mousemove', e => {
        if (!this.drag) return
        this.pointerMove({ identifier: this.drag.id, clientX: e.clientX, clientY: e.clientY })
      })
      window.addEventListener('mouseup', e => {
        if (!this.drag) return
        this.pointerUp({ identifier: this.drag.id, clientX: e.clientX, clientY: e.clientY })
      })
    }
    wx.onHide(() => {
      this.resetInput()
      if (this.page !== 'game') return
      if (this.net) this.net.input(IDLE)
      else this.paused = true
    })
    wx.onShow(() => { this.last = Date.now() })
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
  }

  resetInput() {
    this.clearControls()
    this.drag = null
    this.cardTip = null
    this.elapsed = 0
    this.view.motion = null
  }

  keyboard(event, down) {
    const code = event.code || event.key || event.keyCode
    const raw = typeof code === 'number' ? String.fromCharCode(code) : code || ''
    const key = raw === ' ' ? 'space' : raw.toLowerCase().replace(/^(key|digit|numpad)/, '')
    if (!down) return this.keys.delete(key)
    const shortcut = [event.ctrlKey, event.metaKey, event.altKey].some(v => v === true || v === 'true')
    if (shortcut || event.repeat || this.keys.has(key)) return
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
    if (draft && draft.owner === this.slot && draft.selected < 0 && !this.pressed) {
      this.pressed = PICK[index]
    }
  }

  home(message = '') {
    if (this.net) this.net.close()
    this.net = null
    this.state = null
    this.placing = false
    this.cardPage = null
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
    if (id.startsWith('seq:')) {
      const index = Number(id.slice(4))
      const card = this.state.deck.slots[index]
      const { frame } = this.state
      this.cardTip = this.cardTip && this.cardTip.index === index && this.cardTip.until > frame
        ? null : { id: card, index, until: frame + 3 * FPS }
    } else if (id.startsWith('held:')) {
      const card = Number(id.slice(5))
      const { frame } = this.state
      this.cardTip = this.cardTip && this.cardTip.id === card && this.cardTip.until > frame
        ? null : { id: card, until: frame + 3 * FPS }
    } else if (id.startsWith('barPage:')) {
      this.cardPage = Number(id.slice(8))
      this.cardTip = null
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
          this.cardPage = null
        }
        this.resetInput()
        this.page = 'game'
      }
    } else if (id === 'book' || id === 'loadout' || id === 'editHeld') {
      this.book = id === 'editHeld' && this.cardTip ? bookForCard(this.cardTip.id) : openBook()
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
          this.cardPage = null
        }
      }
      if (id.startsWith('tab:')) this.book = openBook(Number(id.slice(4)))
      if (id.startsWith('inspect:')) this.book.selected = Number(id.slice(8))
      if (id === 'prev' || id === 'next') {
        this.book = openBook(this.book.tab, this.book.page + (id === 'prev' ? -1 : 1))
      }
    } else if (this.state && this.state.practice && !this.paused) this.labAction(id)
    else if (id === 'card0' || id === 'card1') this.pick(Number(id[4]))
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
    if (this.dragCard(t, false)) return
    const [x, y] = this.touchPoint(t)
    for (const pad of [this.move, this.aim]) {
      if (pad && this.sameTouch(pad, t)) pad.axis = axis(x - pad.x, y - pad.y)
    }
  }

  pointerUp(t) {
    if (this.dragCard(t, true)) return
    if (this.move && this.sameTouch(this.move, t)) this.move = null
    if (this.aim && this.sameTouch(this.aim, t)) this.aim = null
  }

  dragCard(t, end) {
    const drag = this.drag
    if (!drag || !this.sameTouch(drag, t)) return false
    const [x, y] = this.touchPoint(t)
    drag.x = x
    drag.y = y
    if (!drag.active && (x - drag.startX) ** 2 + (y - drag.startY) ** 2 > 16) {
      drag.active = true
      this.cardTip = null
    }
    if (drag.active) {
      const insert = barInsertAt(this.view, x)
      if (insert >= 0) drag.insert = insert
    }
    if (!end) return true
    if (drag.active) {
      reorderSequence(this.state, drag.from, drag.insert)
      this.cardPage = null
    } else this.action('seq:' + drag.from)
    this.drag = null
    return true
  }

  hitButton(x, y) {
    // 后注册的控件优先，避免摇杆区逻辑盖住底栏牌序
    const list = this.view.buttons
    for (let i = list.length - 1; i >= 0; i--) {
      const b = list[i]
      if (x >= b.x && y >= b.y && x <= b.x + b.w && y <= b.y + b.h) return b
    }
  }

  touch(t) {
    const [x, y] = this.touchPoint(t)
    if (this.state && this.state.practice && this.state.deck && this.state.deck.sequence && !this.placing) {
      const from = barIndexAt(this.view, x, y)
      if (from >= 0) {
        this.drag = { id: t.identifier, from, insert: from, x, y, startX: x, startY: y, active: false }
        return
      }
    }
    const btn = this.hitButton(x, y)
    if (btn) {
      if (btn.id === 'barStrip') return
      return this.action(btn.id)
    }
    if (this.page !== 'game' || this.paused || this.state.status !== 'playing' || this.state.draft) return
    this.cardTip = null
    if (this.placing) return placeDummy(this.state, x - X, y - Y)
    // 底栏区域不启动移动/射击，避免拖牌被当成摇杆
    if (y >= 190) return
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
      const flags = this.pressed
      this.pressed = 0
      return [0, 0, 0, 0, flags]
    }
    const keys = this.keys
    const dx = Number(keys.has('d')) - Number(keys.has('a'))
    const dy = Number(keys.has('s')) - Number(keys.has('w'))
    const [mx, my] = dx || dy ? axis(dx * 127, dy * 127) : this.move ? this.move.axis : [0, 0]
    const [ax, ay] = this.aim ? this.aim.axis : [0, 0]
    const input = [mx, my, ax, ay, this.pressed | (this.aim || keys.has('j') ? FIRE : 0)]
    this.pressed = 0
    return input
  }

  advance(time, packet) {
    const state = this.state
    this.view.captureMotion(state, time)
    if (packet) consume(state, packet)
    else step(state, [this.sample()])
    if (state.draft && state.draft.opened === state.frame) {
      this.clearControls()
      this.cardTip = null
      this.cardPage = null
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
    this.view.draw(this, Math.floor(now / 16), now)
    requestAnimationFrame(this.loop)
  }
}

module.exports = Main
