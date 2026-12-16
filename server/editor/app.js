'use strict'

const $ = id => document.getElementById(id)
const el = (tag, value, cls) => {
  const node = document.createElement(tag)
  if (value !== undefined) node.textContent = value
  if (cls) node.className = cls
  return node
}
const historyStack = []
let library, cards, config, revision, saved
let index = 0
let selected = -1
let filter = ''
let timer, generation = 0, simulation, started, pausedAt = null
let saving = false
const deck = () => config.decks[index]
const dirty = () => saved !== JSON.stringify(config)

async function api(url, data, method = 'POST') {
  const response = await fetch('/api/' + url, data === undefined ? {} : {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}

function status(message, cls) {
  $('status').textContent = message
  $('status').className = cls || ''
}

function updateStatus() {
  if (dirty()) status('有未保存的修改', 'dirty')
  else status('已与项目同步')
  $('current').textContent = '当前：' + (config.starter || '空牌组')
  $('undo').disabled = !historyStack.length
}

function snapshot() {
  historyStack.push(JSON.stringify({ config, index, selected }))
  if (historyStack.length > 60) historyStack.shift()
}

function undo() {
  if (!historyStack.length) return
  const previous = JSON.parse(historyStack.pop())
  config = previous.config
  index = previous.index
  selected = previous.selected
  render()
}

function sprite(c, pixels, x, y, scale = 1) {
  for (const [dx, dy, w, h, color] of pixels) {
    c.fillStyle = color
    c.fillRect(x + dx * scale, y + dy * scale, w * scale, h * scale)
  }
}

const count = (list, id) => list.filter(n => n === id).length

function cardButton(id, slot = false) {
  const card = cards.get(id)
  const button = el('button', undefined, slot ? 'slot' : 'card')
  button.title = card.detail
  button.type = 'button'
  button.style.setProperty('--accent', library.types[card.type].color)
  const canvas = el('canvas')
  canvas.width = canvas.height = 12
  sprite(canvas.getContext('2d'), card.pixels, 6, 6)
  button.append(canvas, el('span', card.name))
  return button
}

// 预设里同一张卡出现的次数即等级；每类武器卡各占一个技能槽。
function slotEntries() {
  const list = deck() ? deck().slots : []
  return library.slotTypes.map(type => {
    const id = list.find(n => cards.get(n).type === type)
    return id ? { id, level: count(list, id) } : null
  })
}

function writeSlots(entries) {
  deck().slots = entries.flatMap(entry => entry ? Array(entry.level).fill(entry.id) : [])
}

// 与游戏内选卡一致：同卡升一级，同类型的另一张卡替换原卡并回到 1 级。
function add(id) {
  const card = cards.get(id)
  if (!deck() || !card) return
  if (card.type === 'passive') {
    const buffs = deck().buffs
    if (count(buffs, id) >= card.maxLevel) return status(`${card.name} 已达到等级上限`, 'error')
    if (buffs.length >= library.maxBuffs) return status('玩家被动已满', 'error')
    snapshot()
    buffs.push(id)
    return render()
  }
  const entries = slotEntries()
  const slot = library.slotTypes.indexOf(card.type)
  const entry = entries[slot]
  if (entry && entry.id === id && entry.level >= card.maxLevel) {
    return status(`${card.name} 已达到等级上限`, 'error')
  }
  snapshot()
  entries[slot] = entry && entry.id === id ? { id, level: entry.level + 1 } : { id, level: 1 }
  writeSlots(entries)
  selected = slot
  render()
}

function changeLevel(delta) {
  const entries = slotEntries()
  const entry = entries[selected]
  if (!entry) return
  const level = entry.level + delta
  if (level > cards.get(entry.id).maxLevel) return
  snapshot()
  entries[selected] = level > 0 ? { id: entry.id, level } : null
  writeSlots(entries)
  render()
}

function renderSlots() {
  const entries = slotEntries()
  $('capacity').textContent = `${entries.filter(Boolean).length} / ${entries.length}`
  $('slots').replaceChildren()
  entries.forEach((entry, i) => {
    const type = library.types[library.slotTypes[i]]
    let button
    if (entry) {
      button = cardButton(entry.id, true)
      button.append(el('small', `${type.label} · Lv${entry.level}`))
    } else {
      button = el('button', type.label + '槽', 'slot empty')
      button.style.setProperty('--accent', type.color)
    }
    button.type = 'button'
    button.classList.toggle('selected', selected === i)
    button.onclick = () => {
      selected = i
      renderSlots()
    }
    $('slots').append(button)
  })
  const entry = entries[selected]
  const card = entry && cards.get(entry.id)
  $('focus').textContent = '选择技能槽查看说明，或从下方卡库点击装入'
  if (card) {
    const title = el('b', `${card.name} Lv${entry.level}`)
    title.style.color = card.color
    $('focus').replaceChildren(title, card.levels[entry.level - 1])
  }
  $('left').disabled = !card
  $('right').disabled = !card || entry.level >= card.maxLevel
  $('remove').disabled = !card
  $('clear').disabled = !entries.some(Boolean)
}

function renderBuffs() {
  const buffs = deck() ? deck().buffs : []
  $('buffCount').textContent = `${buffs.length} / ${library.maxBuffs} 级`
  $('buffs').replaceChildren()
  if (!buffs.length) $('buffs').append(el('small', '从卡牌库选择被动卡，自动装备到玩家身上'))
  for (const id of new Set(buffs)) {
    const card = cards.get(id)
    const button = el('button')
    const canvas = el('canvas')
    canvas.width = canvas.height = 12
    sprite(canvas.getContext('2d'), card.pixels, 6, 6)
    button.title = card.levels[count(buffs, id) - 1]
    button.append(canvas, `${card.name} Lv${count(buffs, id)}  −`)
    button.onclick = () => {
      snapshot()
      buffs.splice(buffs.lastIndexOf(id), 1)
      render()
    }
    $('buffs').append(button)
  }
}

function renderLibrary() {
  const query = $('search').value.trim()
  const entries = slotEntries()
  $('cards').replaceChildren()
  for (const card of cards.values()) {
    if (filter && card.type !== filter) continue
    if (![card.name, card.description, card.detail].some(value => value.includes(query))) continue
    const button = cardButton(card.id)
    const slot = library.slotTypes.indexOf(card.type)
    const held = deck() ? count(slot < 0 ? deck().buffs : deck().slots, card.id) : 0
    if (held) button.append(el('small', 'Lv' + held))
    else if (slot >= 0 && entries[slot]) {
      button.append(el('small', '替换'))
      button.title = `替换「${cards.get(entries[slot].id).name}」 · ${card.detail}`
    }
    button.disabled = !deck() || held >= card.maxLevel
    button.onclick = () => add(card.id)
    $('cards').append(button)
  }
  $('matches').textContent = $('cards').childElementCount + ' 张'
  if (!$('cards').childElementCount) $('cards').append(el('small', '没有匹配的卡牌'))
}

function render() {
  const active = deck()
  $('presets').replaceChildren(...config.decks.map((d, i) => new Option(d.name || '未命名', String(i))))
  $('presets').selectedIndex = index
  $('name').value = active ? active.name : ''
  $('starter').checked = !!active && config.starter === active.name
  for (const id of ['name', 'starter', 'copy', 'delete', 'presets']) $(id).disabled = !active
  $('new').disabled = config.decks.length >= library.maxDecks
  $('copy').disabled = !active || $('new').disabled
  renderSlots()
  renderBuffs()
  renderLibrary()
  updateStatus()
  requestPreview()
}

function addDeck(source) {
  if (config.decks.length >= library.maxDecks) return
  snapshot()
  let number = 1
  while (config.decks.some(d => d.name === '新牌组 ' + number)) number++
  config.decks.push({ name: '新牌组 ' + number, slots: source ? source.slots.slice() : [],
    buffs: source ? source.buffs.slice() : [] })
  index = config.decks.length - 1
  selected = -1
  render()
  $('name').select()
}

function planView(plan) {
  $('rounds').textContent = `伤害 ${plan.damage} · 间隔 ${plan.interval} 帧` + (plan.copies > 1 ? ` · ${plan.copies} 发` : '')
  $('plan').replaceChildren()
  plan.slots.forEach((entry, i) => {
    const row = el('div', undefined, 'round')
    row.append(el('small', library.types[library.slotTypes[i]].label))
    if (entry) {
      const card = cards.get(entry.id)
      const name = el('span', `${card.name} Lv${entry.level}`)
      name.style.color = card.color
      row.append(name, el('em', entry.text))
    } else row.append(el('span', '空'))
    $('plan').append(row)
  })
  if (!plan.passives.length) return
  const row = el('div', undefined, 'round')
  row.append(el('small', library.types.passive.label))
  for (const entry of plan.passives) row.append(el('span', `${cards.get(entry.id).name} Lv${entry.level}`))
  $('plan').append(row)
}

function replay() {
  started = performance.now()
  pausedAt = null
  $('pause').textContent = '暂停'
}

function requestPreview() {
  const request = ++generation
  clearTimeout(timer)
  simulation = null
  for (const id of ['dps', 'total', 'hits', 'kills']) $(id).textContent = '—'
  $('rounds').textContent = ''
  $('pause').disabled = $('replay').disabled = true
  drawArena()
  if (!deck() || (!deck().slots.length && !deck().buffs.length)) {
    $('plan').textContent = deck() ? '从卡牌库点击装入技能槽，试试「火球 + 击中爆炸 + 环形散射」。' : '请先新建一套牌组。'
    return
  }
  $('plan').textContent = '正在解析…'
  timer = setTimeout(async () => {
    try {
      const result = await api('preview', { slots: deck().slots, buffs: deck().buffs })
      if (request !== generation) return
      planView(result.plan)
      simulation = result
      for (const id of ['total', 'hits', 'kills']) $(id).textContent = result[id]
      $('dps').textContent = (result.total * result.fps / result.frames.length).toFixed(1)
      $('pause').disabled = $('replay').disabled = false
      replay()
    } catch (e) {
      if (request === generation) $('plan').replaceChildren(el('p', e.message, 'error'))
    }
  }, 120)
}

const ctx = $('arena').getContext('2d')
ctx.scale(2, 2)
function drawArena(frame) {
  ctx.fillStyle = '#141420'
  ctx.fillRect(0, 0, 288, 160)
  for (let x = 0; x < 288; x += 16) {
    for (let y = 0; y < 160; y += 16) {
      ctx.fillStyle = (x + y) % 32 ? '#252539' : '#27273b'
      ctx.fillRect(x, y, 15.5, 15.5)
    }
  }
  sprite(ctx, library.hero, 74, 78)
  if (!frame) return
  for (const [x, y, hp, hit, frozen, burn, infect, stunned, maxHp] of frame.targets) {
    if (hp <= 0) continue
    ctx.globalAlpha = hit ? 0.65 : 1
    sprite(ctx, library.dummy, x, y)
    ctx.globalAlpha = 1
    ctx.fillStyle = frozen ? '#93ddff' : '#ff8267'
    ctx.fillRect(x - 9, y - 12, 18 * hp / maxHp, 2)
    ctx.font = 'bold 7px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(hp, x, y - 14)
    if (burn) sprite(ctx, cards.get(1601).pixels, x - 9, y - 5)
    if (infect) sprite(ctx, cards.get(1602).pixels, x + 9, y - 5)
    if (stunned) sprite(ctx, cards.get(1604).pixels, x, y - 4)
  }
  for (const [kind, x, y, endX, endY, radius] of frame.traces) {
    ctx.strokeStyle = { arc: '#ffce57', beam: '#ff7b99', infect: '#a5e760', shock: '#78e5ff' }[kind] || '#ff8659'
    ctx.beginPath()
    if (kind === 'splash') ctx.arc(x, y, library.splashRadius, 0, Math.PI * 2)
    else if (kind === 'blast') {
      ctx.arc(x, y, radius, 0, Math.PI * 2)
      ctx.fillStyle = '#ff843330'
      ctx.fill()
    }
    else { ctx.moveTo(x, y); ctx.lineTo(endX, endY) }
    ctx.stroke()
  }
  for (const [x, y, id, size, child] of frame.shots) {
    const r = size + (child ? 1 : 2)
    ctx.fillStyle = cards.has(id) ? cards.get(id).color : '#fff2ce'
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.fillStyle = '#fff8e5'
    ctx.fillRect(x - 1, y - 1, 2, 2)
  }
  ctx.font = 'bold 12px monospace'
  ctx.fillStyle = '#fff8e5'
  for (const [x, y, amount, age] of frame.floats) {
    ctx.globalAlpha = 1 - age / 26
    ctx.fillText(amount, x, y - 22 - age)
  }
  ctx.globalAlpha = 1
}

let lastFrame
function animate(now) {
  if (simulation) {
    const { frames, fps } = simulation
    const elapsed = Math.max(0, (pausedAt ?? now) - started)
    const frame = frames[Math.floor(elapsed * fps / 1000) % frames.length]
    if (lastFrame !== frame) {
      drawArena(frame)
      lastFrame = frame
    }
  }
  requestAnimationFrame(animate)
}

async function save() {
  if (saving || !config) return
  saving = true
  $('save').disabled = true
  try {
    const pending = JSON.stringify(config)
    const result = await api('decks', { config, revision }, 'PUT')
    revision = result.revision
    saved = JSON.stringify(result.config)
    if (pending === JSON.stringify(config)) {
      config = result.config
      render()
      status('已保存 · 请重新编译小游戏，联机需重启服务')
    } else updateStatus()
  } catch (e) {
    status(e.message, 'error')
  } finally {
    $('save').disabled = false
    saving = false
  }
}

function bind() {
  $('presets').onchange = e => { index = Number(e.target.value); selected = -1; render() }
  $('name').onfocus = () => snapshot()
  $('name').oninput = e => {
    if (config.starter === deck().name) config.starter = e.target.value
    deck().name = e.target.value
    $('presets').options[index].textContent = deck().name || '未命名'
    updateStatus()
  }
  $('starter').onchange = e => {
    snapshot()
    config.starter = e.target.checked ? deck().name : null
    updateStatus()
  }
  $('new').onclick = () => addDeck()
  $('copy').onclick = () => addDeck(deck())
  $('delete').onclick = () => {
    if (!confirm(`删除牌组「${deck().name}」？`)) return
    snapshot()
    if (config.starter === deck().name) config.starter = null
    config.decks.splice(index, 1)
    index = Math.max(0, Math.min(index, config.decks.length - 1))
    selected = -1
    render()
  }
  $('left').onclick = () => changeLevel(-1)
  $('right').onclick = () => changeLevel(1)
  $('remove').onclick = () => {
    const entries = slotEntries()
    if (!entries[selected]) return
    snapshot()
    entries[selected] = null
    writeSlots(entries)
    render()
  }
  $('clear').onclick = () => { snapshot(); deck().slots = []; selected = -1; render() }
  $('undo').onclick = undo
  $('search').oninput = renderLibrary
  for (const [type, info] of Object.entries({ '': { label: '全部', color: '#dfdfeb' }, ...library.types })) {
    const button = el('button', info.label)
    button.style.setProperty('--accent', info.color)
    button.classList.toggle('active', !type)
    button.onclick = () => {
      filter = type
      for (const node of $('filters').children) node.classList.toggle('active', node === button)
      renderLibrary()
    }
    $('filters').append(button)
  }
  $('pause').onclick = () => {
    if (pausedAt === null) pausedAt = performance.now()
    else { started += performance.now() - pausedAt; pausedAt = null }
    $('pause').textContent = pausedAt === null ? '暂停' : '继续'
  }
  $('replay').onclick = replay
  $('save').onclick = save
  $('export').onclick = () => {
    const a = el('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' }))
    a.download = 'holyshoot-decks.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  $('import').onclick = () => $('file').click()
  $('file').onchange = async e => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > 65536) throw new Error('配置文件过大')
      const data = await api('validate', { config: JSON.parse(await file.text()) })
      if (!confirm('用导入文件替换全部草稿？保存到项目后才生效。')) return
      snapshot()
      config = data.config
      index = 0
      selected = -1
      render()
    } catch (err) { status(err.message, 'error') }
  }
  window.onbeforeunload = event => {
    if (dirty()) { event.preventDefault(); event.returnValue = '' }
  }
  window.onkeydown = e => {
    const ctrl = e.ctrlKey || e.metaKey
    if (ctrl && e.code === 'KeyS') { e.preventDefault(); save(); return }
    if (e.target.matches('input,select')) return
    if (ctrl && e.code === 'KeyZ') { e.preventDefault(); undo() }
    if (e.key === 'Delete') $('remove').click()
  }
}

async function init() {
  library = await api('editor')
  cards = new Map(library.cards.map(card => [card.id, card]))
  config = library.config
  saved = JSON.stringify(config)
  revision = library.revision
  sprite($('logo').getContext('2d'), library.hero, 11, 11)
  bind()
  render()
  document.querySelector('main').hidden = false
  requestAnimationFrame(animate)
}
init().catch(error => status(error.message, 'error'))
