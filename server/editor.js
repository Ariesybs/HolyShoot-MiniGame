const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { validatePresets } = require('../js/core/card/presets')
const { library, preview } = require('./editor/preview')

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']]
])
const file = path.join(__dirname, '../js/config/decks.js')
const prefix = 'module.exports = '
const revision = text => createHash('sha256').update(text).digest('hex')

function readConfig(target) {
  const text = fs.readFileSync(target, 'utf8')
  if (!text.startsWith(prefix)) throw new Error('牌组文件格式错误，需使用 module.exports = JSON 对象')
  return { config: validatePresets(JSON.parse(text.slice(prefix.length))), revision: revision(text) }
}

function saveConfig(target, request) {
  const config = validatePresets(request.config)
  const text = prefix + JSON.stringify(config, null, 2) + '\n'
  if (readConfig(target).revision !== request.revision) {
    throw Object.assign(new Error('牌组文件已在别处更新，请先导出草稿再刷新页面'), { status: 409 })
  }
  const temp = `${target}.${randomUUID()}.tmp`
  try {
    fs.writeFileSync(temp, text, { flag: 'wx' })
    fs.renameSync(temp, target)
  } finally {
    fs.rmSync(temp, { force: true })
  }
  return { config, revision: revision(text) }
}

async function body(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 65536) throw new Error('提交内容过大')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function serveEditor(port = 8790, target = file) {
  const data = library()
  const server = http.createServer(async (req, res) => {
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(value))
    }
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
    try {
      const host = req.headers.host
      const local = server.address().port
      if (![`127.0.0.1:${local}`, `localhost:${local}`].includes(host)) return send(403, { error: '仅允许本机使用' })
      if (req.method === 'GET' && assets.has(req.url)) {
        const [name, mime] = assets.get(req.url)
        const content = fs.readFileSync(path.join(__dirname, 'editor', name))
        res.writeHead(200, { 'Content-Type': `${mime}; charset=utf-8` })
        return res.end(content)
      }
      if (req.method === 'GET' && req.url === '/api/editor') {
        return send(200, { ...data, ...readConfig(target) })
      }
      if (req.method === 'POST' || req.method === 'PUT') {
        if (req.headers.origin !== `http://${host}` || !/^application\/json\b/.test(req.headers['content-type'] || '')) {
          return send(403, { error: '仅允许本机编辑器提交 JSON' })
        }
        const request = await body(req)
        if (req.method === 'POST' && req.url === '/api/preview') return send(200, preview(request.slots, request.buffs))
        if (req.method === 'POST' && req.url === '/api/validate') return send(200, { config: validatePresets(request.config) })
        if (req.method === 'PUT' && req.url === '/api/decks') return send(200, saveConfig(target, request))
      }
      send(404, { error: '未找到该资源' })
    } catch (e) {
      send(e.status || 400, { error: e.message })
    }
  })
  return server.listen(port, '127.0.0.1')
}

if (require.main === module) {
  const editor = serveEditor(Number(process.env.EDITOR_PORT || 8790))
  editor.on('listening', () => console.log(`烬火 · 牌组工坊 http://127.0.0.1:${editor.address().port}/`))
}

module.exports = { serveEditor }
