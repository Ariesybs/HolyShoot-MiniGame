const KEY = 'holyshoot.audio'
// 音量、同类声音最小间隔（毫秒）。限制高速连射及联机追帧时的叠音。
const sounds = {
  tap: [0.24, 55], shot: [0.17, 90], hit: [0.22, 85], crit: [0.36, 135],
  kill: [0.33, 135], hurt: [0.45, 180], dash: [0.34, 135], coin: [0.3, 115],
  door: [0.4, 180], upgrade: [0.45, 230], clear: [0.45, 350], won: [0.56, 900], lost: [0.55, 900]
}

// 微信音频可能被系统中断或在开发工具中不可用，不阻塞游戏循环。
function invoke(ctx, method) {
  try {
    const result = ctx[method]()
    if (result && result.catch) result.catch(() => {})
  } catch (e) {}
}

class Audio {
  constructor() {
    this.music = this.sfx = true
    this.effects = new Map()
    this.last = {}
    this.active = false
    this.interrupted = false
    try {
      const saved = wx.getStorageSync(KEY)
      if (saved) {
        this.music = saved.music !== false
        this.sfx = saved.sfx !== false
      }
    } catch (e) {}
  }

  create(name, volume, loop) {
    let ctx
    try {
      ctx = wx.createInnerAudioContext()
      ctx.loop = loop
      ctx.volume = volume
      if (ctx.onError) ctx.onError(() => {
        if (this.bgm === ctx) this.playing = false
      })
      ctx.src = 'audio/' + name + (loop ? '.mp3' : '.wav')
      return ctx
    } catch (e) {
      if (ctx) invoke(ctx, 'destroy')
    }
  }

  toggle(key) {
    this[key] = !this[key]
    try { wx.setStorageSync(KEY, { music: this.music, sfx: this.sfx }) } catch (e) {}
    if (!this.sfx) this.stopEffects()
  }

  stopEffects() {
    for (const ctx of this.effects.values()) invoke(ctx, 'stop')
    this.last = {}
  }

  sync(app, gesture = false) {
    const active = !app.hidden && !this.interrupted
    const state = app.state
    const game = app.page === 'game' && state
    const track = game ? 'battle' : 'embers'
    const enabled = active && this.music && !app.paused && !(game && state.status !== 'playing')
    if (active && this.active && this.track === track && this.enabled === enabled && !gesture) return
    if (this.active && !active) this.stopEffects()
    this.active = active
    this.enabled = enabled
    if (track !== this.track) {
      if (this.bgm) invoke(this.bgm, 'destroy')
      this.bgm = null
      this.track = track
      this.playing = false
    }
    if (!enabled) {
      if (this.playing) invoke(this.bgm, 'pause')
      this.playing = false
      return
    }
    if (!this.bgm && wx.createInnerAudioContext) {
      this.bgm = this.create(track, game ? 0.28 : 0.36, true)
    }
    // 部分设备在第一次触摸前禁止播放，用户交互时允许重试。
    if (this.bgm && (!this.playing || (gesture && this.bgm.paused))) {
      this.playing = true
      invoke(this.bgm, 'play')
    }
  }

  play(name) {
    if (!this.active || !this.sfx || !wx.createInnerAudioContext) return
    const [volume, gap] = sounds[name]
    const now = Date.now()
    if (now - this.last[name] < gap) return
    this.last[name] = now
    let ctx = this.effects.get(name)
    if (ctx) {
      this.effects.delete(name)
      if (!ctx.paused) invoke(ctx, 'stop')
    } else {
      // 最多七个音效通道，保留一个独立音乐通道。
      if (this.effects.size >= 7) {
        const oldest = this.effects.keys().next().value
        invoke(this.effects.get(oldest), 'destroy')
        this.effects.delete(oldest)
      }
      ctx = this.create(name, volume, false)
      if (!ctx) return
    }
    this.effects.set(name, ctx)
    invoke(ctx, 'play')
  }

  // 只比较模拟前后的状态，避免重绘、按住按钮或联机预测重复播音。
  snapshot(app) {
    if (!this.active || !this.sfx || app.paused || app.placing || !wx.createInnerAudioContext) return
    const s = app.state
    const p = s.players[app.slot]
    if (!p) return
    return { room: s.rooms[s.room], kills: s.kills, casts: p.casts, dash: p.dash,
      hp: p.hp, shield: p.shield, coins: p.coins, clear: s.rooms[s.room].clear, status: s.status }
  }

  frame(app, prev) {
    if (!prev) return
    const s = app.state
    const p = s.players[app.slot]
    const room = s.rooms[s.room]
    if (prev.status !== s.status) return this.play(s.status)
    if (room !== prev.room) return this.play('door')
    if (!prev.clear && room.clear) return this.play('clear')
    if ((s.upgraded && s.upgraded.frame === s.frame) || (s.draft && s.draft.chosenAt === s.frame)) {
      return this.play(s.lastLoot === 'exchange' && s.draft && s.draft.chosenAt === s.frame ? 'coin' : 'upgrade')
    }
    if (p.casts > prev.casts) this.play('shot')
    if (p.dash > prev.dash) this.play('dash')
    if (p.hp < prev.hp || p.shield < prev.shield) this.play('hurt')
    if (p.coins > prev.coins) this.play('coin')
    if (s.kills > prev.kills) this.play('kill')
    else if (s.floats.some(f => f.frame === s.frame && f.crit)) this.play('crit')
    else if (s.floats.some(f => f.frame === s.frame)) this.play('hit')
  }
}

module.exports = Audio
