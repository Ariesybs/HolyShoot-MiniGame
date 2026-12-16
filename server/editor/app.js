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

let pointerDrag = null
let suppressClick = false

function cardButton(id, slot) {
  const card = cards.get(id)
  const button = el('button', undefined, slot === undefined ? 'card' : 'slot')
  button.title = card.detail
  button.type = 'button'
  button.style.setProperty('--accent', library.types[card.type].color)
  const canvas = el('canvas')
  canvas.width = canvas.height = 12
  sprite(canvas.getContext('2d'), card.pixels, 6, 6)
  button.append(canvas, el('span', card.name))
  button.onpointerdown = event => startPointerDrag(event, button, id, slot)
  return button
}

function startPointerDrag(event, button, id, slot) {
  if (event.button !== 0 || button.disabled || pointerDrag) return
  // 内嵌浏览器里 HTML5 DnD 经常不可用，改用指针拖拽
  pointerDrag = {
    id, slot, button,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    active: false,
    ghost: null,
    over: null
  }
  button.setPointerCapture?.(event.pointerId)
  window.addEventListener('pointermove', onPointerDragMove)
  window.addEventListener('pointerup', onPointerDragEnd)
  window.addEventListener('pointercancel', onPointerDragEnd)
}

function onPointerDragMove(event) {
  const drag = pointerDrag
  if (!drag || event.pointerId !== drag.pointerId) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY
  if (!drag.active && dx * dx + dy * dy > 25) {
    drag.active = true
    suppressClick = true
    drag.button.classList.add('dragging')
    const ghost = drag.button.cloneNode(true)
    ghost.classList.add('ghost')
    ghost.style.width = drag.button.offsetWidth + 'px'
    const canvas = ghost.querySelector('canvas')
    if (canvas) sprite(canvas.getContext('2d'), cards.get(drag.id).pixels, 6, 6)
    document.body.append(ghost)
    drag.ghost = ghost
  }
  if (!drag.active) return
  event.preventDefault()
  drag.ghost.style.transform = `translate(${event.clientX + 8}px, ${event.clientY + 8}px)`
  const under = document.elementFromPoint(event.clientX, event.clientY)
  const slotNode = under && under.closest('#slots .slot')
  if (drag.over && drag.over !== slotNode) drag.over.classList.remove('over')
  if (slotNode) slotNode.classList.add('over')
  drag.over = slotNode
}

function onPointerDragEnd(event) {
  const drag = pointerDrag
  if (!drag || (event.pointerId != null && event.pointerId !== drag.pointerId)) return
  window.removeEventListener('pointermove', onPointerDragMove)
  window.removeEventListener('pointerup', onPointerDragEnd)
  window.removeEventListener('pointercancel', onPointerDragEnd)
  drag.button.classList.remove('dragging')
  drag.button.releasePointerCapture?.(drag.pointerId)
  if (drag.over) drag.over.classList.remove('over')
  const under = drag.active ? document.elementFromPoint(event.clientX, event.clientY) : null
  if (drag.ghost) drag.ghost.remove()
  pointerDrag = null
  if (!drag.active) return
  const slotNode = under && under.closest('#slots .slot')
  const buffs = under && under.closest('#buffs')
  if (slotNode && deck()) {
    const to = [...slotNode.parentNode.children].indexOf(slotNode)
    if (drag.slot === undefined) add(drag.id, to)
    else move(drag.slot, to)
    return
  }
  if (buffs && drag.slot === undefined && cards.get(drag.id)?.type === 'passive') {
    add(drag.id)
    return
  }
  if (buffs && drag.slot === undefined) status('这里只能装备玩家被动', 'error')
}

function add(id, at) {
  const card = cards.get(id)
  if (!deck() || !card) return
  const passive = card.type === 'passive'
  const slots = passive ? deck().buffs : deck().slots
  if (slots.length >= (passive ? library.maxBuffs : library.maxSlots)) return status('槽位已满', 'error')
  if (card.maxLevel && slots.filter(n => n === id).length >= card.maxLevel) {
    return status(`${card.name} 已达到等级上限`, 'error')
  }
  snapshot()
  if (passive) slots.push(id)
  else {
    selected = Math.min(at, slots.length)
    slots.splice(selected, 0, id)
  }
  render()
}

function move(from, to) {
  const slots = deck().slots
  to = Math.min(to, slots.length - 1)
  if (!Number.isInteger(from) || from < 0 || from >= slots.length || from === to || to < 0) return
  snapshot()
  slots.splice(to, 0, slots.splice(from, 1)[0])
  selected = to
  render()
}

function renderSlots() {
  const slots = deck() ? deck().slots : []
  $('capacity').textContent = `${slots.length} / ${library.maxSlots}`
  $('slots').replaceChildren()
  for (let i = 0; i < library.maxSlots; i++) {
    const number = String(i + 1).padStart(2, '0')
    const button = slots[i] ? cardButton(slots[i], i) : el('button', number, 'slot empty')
    button.type = 'button'
    if (slots[i]) {
      button.append(el('small', number))
      button.classList.toggle('selected', selected === i)
      button.onclick = () => {
        if (suppressClick) { suppressClick = false; return }
        selected = i
        renderSlots()
      }
    }
    button.dataset.slot = String(i)
    $('slots').append(button)
  }
  const card = cards.get(slots[selected])
  $('focus').textContent = '选择槽位查看说明，或从下方卡库开始构筑'
  if (card) {
    const title = el('b', card.name)
    title.style.color = card.color
    $('focus').replaceChildren(title, card.detail)
  }
  $('left').disabled = !card || selected === 0
  $('right').disabled = !card || selected === slots.length - 1
  $('remove').disabled = !card
  $('clear').disabled = !slots.length
}

function renderBuffs() {
  const buffs = deck() ? deck().buffs : []
  $('buffCount').textContent = `${buffs.length} / ${library.maxBuffs}`
  $('buffs').replaceChildren()
  if (!buffs.length) $('buffs').append(el('small', '从卡牌库选择被动卡，自动装备到玩家身上'))
  for (const id of new Set(buffs)) {
    const card = cards.get(id)
    const button = el('button')
    const canvas = el('canvas')
    canvas.width = canvas.height = 12
    sprite(canvas.getContext('2d'), card.pixels, 6, 6)
    button.title = card.detail
    button.append(canvas, `${card.name} ×${buffs.filter(n => n === id).length}  −`)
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
  $('cards').replaceChildren()
  for (const card of cards.values()) {
    if (filter && card.type !== filter) continue
    if (![card.name, card.description, card.detail].some(value => value.includes(query))) continue
    const button = cardButton(card.id)
    const list = deck() && (card.type === 'passive' ? deck().buffs : deck().slots)
    const count = list ? list.filter(id => id === card.id).length : 0
    if (count) button.append(el('small', '×' + count))
    button.disabled = !deck() || (card.maxLevel > 0 && count >= card.maxLevel)
    button.onclick = () => {
      if (suppressClick) { suppressClick = false; return }
      add(card.id, deck().slots.length)
    }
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
  $('rounds').textContent = `${plan.length} 轮循环`
  $('plan').replaceChildren()
  for (const [i, groups] of plan.entries()) {
    const round = el('div', undefined, 'round')
    round.append(el('small', `ROUND  ${String(i + 1).padStart(2, '0')}`))
    for (const group of groups) {
      for (const [branch, positions] of group.spells.entries()) {
        if (branch) round.append(el('span', '＋'))
        const spell = el('span')
        spell.textContent = positions.map(n => cards.get(deck().slots[n]).name).join(' → ')
        spell.style.color = cards.get(deck().slots[positions[0]]).color
        round.append(spell)
      }
      if (group.trigger) round.append(el('em', '↳ ' + cards.get(group.trigger).name + ' ↓'))
    }
    $('plan').append(round)
  }
  const combos = new Set()
  for (const groups of plan) {
    for (const group of groups) {
      for (const positions of group.spells) {
        const ids = positions.map(n => deck().slots[n])
        if (ids.includes(1601) && ids.includes(1603)) combos.add(ids.indexOf(1601) < ids.indexOf(1603)
          ? '引燃爆破 · 首击爆炸伤害翻倍' : '先爆后燃 · 首击需目标已有灼烧才增伤')
        if (ids.includes(1602) && ids.includes(1604)) combos.add(ids.indexOf(1602) < ids.indexOf(1604)
          ? '孢子电网 · 首击可向周围传导' : '先电后染 · 目标已有感染才会传导')
      }
    }
  }
  for (const label of combos) $('plan').append(el('p', label, 'combo'))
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
  if (!deck() || !deck().slots.length) {
    $('plan').textContent = deck() ? '先放一张基础弹，试试「普通弹 → 灼烧 → 击中爆炸」。' : '请先新建一套牌组。'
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
  for (const [x, y, hp, hit, frozen, burn, infect, stunned] of frame.targets) {
    if (hp <= 0) continue
    ctx.globalAlpha = hit ? 0.65 : 1
    sprite(ctx, library.dummy, x, y)
    ctx.globalAlpha = 1
    ctx.fillStyle = frozen ? '#93ddff' : '#ff8267'
    ctx.fillRect(x - 7, y - 11, 14 * hp / 30, 1)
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
    ctx.fillStyle = cards.get(id).color
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.fillStyle = '#fff8e5'
    ctx.fillRect(x - 1, y - 1, 2, 2)
  }
  ctx.font = 'bold 10px monospace'
  ctx.fillStyle = '#fff8e5'
  for (const [x, y, amount, age] of frame.floats) {
    ctx.globalAlpha = 1 - age / 26
    ctx.fillText(amount, x, y - 15 - age)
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
      document.querySelectorAll('.round').forEach((row, i) => row.classList.toggle('active', i === frame.round))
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
  $('left').onclick = () => move(selected, selected - 1)
  $('right').onclick = () => move(selected, selected + 1)
  $('remove').onclick = () => {
    snapshot()
    deck().slots.splice(selected, 1)
    selected = Math.min(selected, deck().slots.length - 1)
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
