const { UNIT } = require('./core/fixed')
const { WIDTH, HEIGHT } = require('./core/dungeon')
const { MAX_DUMMIES } = require('./core/practice')
const { FLOAT_FRAMES, points } = require('./core/hits')
const { GOLD, ICE, PAPER, INK, text, box, sprite } = require('./art')
const { drawCardBar } = require('./cardBar')
const ScreenShake = require('./screenShake')

const critShake = new ScreenShake()

function shakeOnCrit(view, s, alpha) {
  const floats = s.floats
  // 只采样最近一次暴击，避免密集弹幕将位移叠加到不可控的幅度。
  for (let i = floats.length - 1; i >= 0; i--) {
    const elapsed = s.frame + alpha - floats[i].frame
    if (elapsed >= critShake.duration) break
    if (floats[i].crit) {
      critShake.apply(view.c, elapsed, view.pixelScale)
      break
    }
  }
}

function damagePose(f, age) {
  // 二次贝塞尔：先快速向上弹出，在最高点减速后轻落。
  const lift = f.crit ? 38 : 26
  const arc = 2 * (1 - age) * age * 1.55 + age * age * 0.76
  const side = f.lane * (11 + (f.crit ? 18 : 12) * age)
  const x = f.x / UNIT + side
  const y = f.y / UNIT - (f.crit ? 32 : 27) - lift * arc
  // 入场冲到峰值后缓动回弹，最后收缩淡出。
  const peak = f.crit ? 1.58 : 1.24
  const pop = age < 0.1
    ? peak - (peak - 0.8) * (1 - age / 0.1) ** 3
    : 1 + (peak - 1) * Math.max(0, 1 - (age - 0.1) / 0.32) ** 3
  const fade = Math.max(0, (age - 0.64) / 0.36)
  return {
    x: Math.max(6, Math.min(WIDTH - 6, x)), y: Math.max(-2, y),
    scale: pop * (1 - 0.3 * fade ** 2), opacity: 1 - fade ** 2
  }
}

function damageNumbers(c, s, alpha) {
  for (const f of s.floats) {
    const age = (s.frame + alpha - f.frame) / FLOAT_FRAMES
    const pose = damagePose(f, age)
    const size = f.crit ? 18 : 12
    const label = String(f.amount)
    c.save()
    const margin = Math.ceil(label.length * size * 0.32 * pose.scale)
    c.translate(Math.max(margin, Math.min(WIDTH - margin, pose.x)), Math.max(4, pose.y))
    c.scale(pose.scale, pose.scale)
    c.globalAlpha = pose.opacity
    // 深色描边让浅色数字在爆炸和光束上仍然清晰。
    c.font = 'bold ' + size + 'px sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.strokeStyle = INK
    c.lineWidth = f.crit ? 3 : 2
    c.strokeText(label, 0, 0)
    if (f.crit) text(c, label, 0, 1, size, '#a93c28', 'center', true)
    text(c, label, 0, 0, size, f.crit ? GOLD : PAPER, 'center', true)
    c.restore()
  }
}

function practiceHud(view, app) {
  const c = view.c
  const s = app.state
  const lab = s.practice
  const p = s.players[0]
  const count = s.rooms[0].enemies.length
  view.button('back', '退出', 5, 3, 39, false, 19)
  text(c, '练习场', 68, 11, 10, ICE, 'center', true)
  text(c, `秒伤 ${lab.dps}`, 134, 11, 10, GOLD, 'center', true)
  text(c, `总伤 ${lab.total}`, 227, 11, 10, PAPER)
  text(c, `${lab.hits} 次命中`, 320, 11, 9, '#c9bfd8')

  view.button('place', app.placing ? '完成' : '木偶', 4, 40, 44, app.placing, 23)
  view.button(app.placing ? 'emptyDummies' : 'resetLab', app.placing ? '清场' : '重置', 4, 72, 44, false, 22)
  const crit = lab.critEvery === 1 ? '必暴' : lab.critEvery ? '五击暴' : '无暴'
  view.button('crit', crit, 352, 40, 44, lab.critEvery === 1, 23)
  view.button('testHit', '受击', 352, 72, 44, false, 22)

  if (app.placing) {
    text(c, `点空地放置，点木偶移除  ·  ${count}/${MAX_DUMMIES}`, 200, 215, 10, GOLD)
  } else {
    view.button('presets', '牌组', 4, 103, 44, false, 22)
    sprite(c, 'heart', 14, 137)
    text(c, `${points(p.hp)}/${points(p.maxHp)}`, 36, 137, 8, PAPER)
    if (p.shield) {
      sprite(c, 'shield', 15, 148, 1, '#89caff')
      text(c, String(p.shield), 32, 148, 8, ICE)
    }
    view.button('loadout', '配卡', 352, 201, 44, true, 18)
    const empty = !s.deck.slots.some(Boolean) && !s.deck.passives.length
    const hint = !count ? '点击「木偶」摆放目标' : empty ? '「牌组」载入预设  ·  「配卡」装入技能槽' : ''
    drawCardBar(view, app, hint)
  }
}

function placementGrid(c, s) {
  for (let x = 16; x < WIDTH; x += 16) {
    for (let y = 16; y < HEIGHT; y += 16) box(c, x, y, 1, 1, '#acffdf88')
  }
  for (const e of s.rooms[0].enemies) {
    const x = e.x / UNIT
    const y = e.y / UNIT
    box(c, x + 5, y - 12, 9, 9, '#c94357')
    text(c, '×', x + 9, y - 7, 10, PAPER)
  }
}

module.exports = { damageNumbers, damagePose, shakeOnCrit, practiceHud, placementGrid }
