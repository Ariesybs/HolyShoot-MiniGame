const { execute } = require('./effects')

const MAX_SEQUENCE = 16
const MAX_LINKS = 4
const counts = { doubleCast: 2, tripleCast: 3 }
const events = ['onHit', 'onKill', 'onTimer', 'onBounce', 'onExpire']

// 一轮从基础弹开始；后缀效果只修改左侧最近的基础弹。多重施法可并入后续分支。
// 只保留向前的索引；弹丸引用轮次和分支，不复制整棵法术树到同步状态。
function compileSequence(tokens, stats, strict) {
  const volleys = []
  const rounds = []
  // 局内允许任意中间排列：缺少弹种时使用不占背包的默认弹，孤立的触发卡按自身效果执行。
  // 工坊预设仍严格检查，以便作者发现未接好的分支。
  if (!strict) {
    const live = []
    let depth = 0
    for (let i = 0; i < tokens.length; i++) {
      let token = tokens[i]
      const previous = live[live.length - 1]
      if (token.type === 'base' && previous && previous.type !== 'trigger') depth = 0
      if (token.type === 'trigger') {
        const next = tokens[i + 1]
        if (!next || next.type === 'trigger' || depth >= MAX_LINKS) token = { ...token, type: 'modifier' }
        else depth++
      }
      if ((!previous || previous.type === 'trigger') && token.type !== 'base') {
        live.push({ type: 'base', id: 0, slot: -1, commands: { build: [], fire: [] } })
      }
      live.push(token)
    }
    tokens = live
  }
  let cursor = 0
  const peek = () => tokens[cursor]
  function fail(reason) {
    const where = peek() ? `第 ${peek().slot + 1} 格「${peek().name}」` : '牌组末尾'
    throw new Error(`${where}：${reason}`)
  }
  function readVolley(depth) {
    if (depth > MAX_LINKS) fail(`最多连续触发 ${MAX_LINKS} 层`)
    const index = volleys.length
    const volley = { spells: [] }
    volleys.push(volley)
    if (!peek() || peek().type !== 'base') fail('请先放普通弹等基础卡，再添加效果')
    let branches = 1
    let rate = 10000
    for (let branch = 0; branch < branches; branch++) {
      if (!peek() || peek().type !== 'base') {
        // 仅有一张基础弹时也能多重施法。副本独立保存属性，反弹等加成只计算一次。
        const first = volley.spells[0]
        volley.spells.push({ ...first, stats: { ...first.stats }, rate })
        continue
      }
      const spell = { base: peek().id, stats: { ...stats }, fire: [], slots: [] }
      if (branch) spell.rate = rate
      do {
        const token = tokens[cursor++]
        spell.slots.push(token.slot)
        execute(token.commands.build, spell.stats)
        if (token.commands.build.some(cmd => cmd.id === 'laser')) spell.ray = true
        for (const cmd of token.commands.fire) {
          if (!counts[cmd.id] || (!strict && branches > 1)) spell.fire.push(cmd)
          else {
            if (branches > 1) throw new Error(`第 ${token.slot + 1} 格：同一轮只能使用一张多重施法卡`)
            branches = counts[cmd.id]
            rate = cmd.params.damageRate
          }
        }
      } while (peek() && peek().type !== 'base' && peek().type !== 'trigger')
      volley.spells.push(spell)
    }
    if (peek() && peek().type === 'trigger') {
      const token = peek()
      const proc = token.commands.build.find(cmd => events.includes(cmd.id))
      if (!proc) fail('未定义触发事件')
      cursor++
      const modifiers = token.commands.build.filter(cmd => cmd !== proc)
      for (const spell of volley.spells) execute(modifiers, spell.stats)
      volley.link = { id: token.id, slot: token.slot, event: proc.id, ...proc.params, next: readVolley(depth + 1) }
    }
    return index
  }
  if (!tokens.length) fail('顺序施法至少需要一张基础卡')
  while (peek()) rounds.push(readVolley(0))
  return { rounds, volleys }
}

module.exports = { MAX_SEQUENCE, MAX_LINKS, compileSequence }
