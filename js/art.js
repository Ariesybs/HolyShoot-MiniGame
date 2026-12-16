const { WIDTH, HEIGHT } = require('./core/dungeon')
const INK = '#100f20'
const GOLD = '#ffc75c'
const ICE = '#62f0da'
const PAPER = '#fff2ce'
const TEAM = ['#59ead8', '#ff825e', '#b295ff', '#ffe278']
const sprites = {
  burn: ['...b...', '..bo.b.', '.bbg.bo', 'bobgbbo', 'bogwgoo', '.ogwgo.', '..rrr..'],
  spore: ['b..b..b', '.bbbbb.', '.bwcwb.', 'bbccwbb', '.bwccb.', '.bbbbb.', 'b..b..b'],
  blast: ['b..o..b', '.b.g.b.', '..gwg..', 'ogwwwgo', '..gwg..', '.b.g.b.', 'b..o..b'],
  shock: ['...bw.b', '.b.bw..', '..bw...', 'bbwwwbb', '...wb..', '..wb.b.', 'b.wb...'],
  dummy: [
    '....kkkkkkk....', '...kggooooog...', '...kgbbbbobk...', '...kgbkbkbok...',
    '...koobbbbok...', '....kkkorkk....', 'kkkkkkgggkkkkkk', 'kgggkrrrrrkgggk',
    'koookrwwwrkoook', 'kkkkkrwrwrkkkkk', '....krwwwrk....', '....krrrrrk....',
    '.....kkokk.....', '......kgk......', '....kkkokkk....', '...kgggggggk...',
    '...kkkkkkkkk...'
  ],
  orb: ['..bbb..', '.bwwwb.', 'bwwbbbb', 'bwbbbbb', 'bbbbbbc', '.bbbbc.', '..ccc..'],
  fireball: ['b..b...', '.b..b..', '..b.bb.', '.bbwwbb', '..bwggb', '..bbggb', '...bbb.'],
  crystal: ['...w...', '.b.w.b.', '..bwb..', 'wwwbwww', '..bwb..', '.b.w.b.', '...w...'],
  bolt: ['....bbw', '...bbw.', '..bbw..', '.bbwww.', '...wb..', '..wb...', '.w.....'],
  vortex: ['..bbbb.', '.b....b', 'b..ww.b', 'b.b.b.b', 'b.ww..b', 'b....b.', '.bbbb..'],
  beam: ['.....bw', '....bwb', '...bwb.', '..bwb..', '.bwb...', 'bwb....', 'wb.....'],
  target: ['...b...', '.bbbbb.', '.b...b.', 'bb.w.bb', '.b...b.', '.bbbbb.', '...b...'],
  pierce: ['...c...', '...c.b.', '...c.bb', 'wwwwwww', '...c.bb', '...c.b.', '...c...'],
  bounce: ['b.....w', '.b...w.', '..b.w..', '...w...', '.......', 'bbbbbbb', 'ccccccc'],
  fast: ['.b..b..', '..b..b.', '...b..b', 'wwwwwww', '...b..b', '..b..b.', '.b..b..'],
  chill: ['bbb.bbb', '.w...w.', '..w.w..', '...w...', '...b...', '.b.b.b.', '..bbb..'],
  grow: ['bbb.bbb', 'bb...bb', 'b.wbw.b', '..bbb..', 'b.wbw.b', 'bb...bb', 'bbb.bbb'],
  drop: ['...b...', '..bbb..', '..bwb..', '.bwbbb.', 'bwbbbbb', 'bbbbbbb', '.bbbbb.'],
  double: ['.w...w.', 'bbb.bbb', '.b...b.', '.b...b.', '.b...b.', '.c...c.', '.c...c.'],
  triple: ['...w...', 'w.bbb.w', 'b..b..b', '.b.b.b.', '.b.b.b.', '..bbb..', '...c...'],
  ring: ['..bwb..', '.b...b.', 'b.....b', 'w..b..w', 'b.....b', '.b...b.', '..bwb..'],
  mirror: ['...w...', '.b.w.b.', 'bb.w.bb', 'bbbwbbb', 'bb.w.bb', '.b.w.b.', '...w...'],
  fork: ['ww...ww', 'wb...bw', '..b.b..', '...b...', '...b...', '...b...', '...w...'],
  impact: ['.b..b..', '..b.b.b', '...b.b.', 'www.wbb', '...b.b.', '..b.b.b', '.b..b..'],
  skull: ['.bbbbb.', 'bwwbbbb', 'bbbbbbb', 'b..b..b', 'bbbbbbb', '.b.b.b.', '.b.b.b.'],
  clock: ['..www..', '.bbbbb.', 'b..w..b', 'b..ww.b', 'b.....b', '.b...b.', '..bbb..'],
  rebound: ['b..wwww', '.b...ww', '..b.w.w', '...w..w', '...b...', '..bbb..', 'bbbbbbb'],
  nova: ['b..b..b', '.b...b.', '..www..', 'b.w.w.b', '..www..', '.b...b.', 'b..b..b'],
  cross: ['..bbb..', '..bwb..', 'bbbwbbb', 'bwwwwwb', 'bbbwbbb', '..bwb..', '..bbb..'],
  boot: ['.bbbb..', '.bwwb..', '.bbbb..', '.bbbb..', '.bbbbb.', '.bbbbbb', '.wwwwww'],
  dodge: ['....bbb', '...bbbw', '..b..w.', '.bb.w..', 'bb.w...', '..w....', '.w.....'],
  shield: ['...w...', '.wwbww.', 'wbbbbbw', 'wbbbcbw', '.wbbcw.', '..wbw..', '...w...'],
  clover: ['.bb.bb.', 'bwbbbwb', '.bbbbb.', '..bwb..', '.bbbbb.', 'bwbbbwb', '.bb.bb.'],
  stone: ['...w...', '..wbb..', '.wbbbb.', 'wbbgbbb', '.bbbbc.', '..bbc..', '...c...'],
  coin: ['.kkkk.', 'kbwwbk', 'kwbbck', 'kwbbck', 'kbccbk', '.kkkk.'],
  hero: [
    '......kkkkkkk...',
    '....kkaaaaaabk..',
    '...kabbbbbbbbak.',
    '..kabbbccbbbbbk.',
    '..kbbcckkkkkkkk.',
    '.kabbckdddddddk.',
    '.kbbcckdwwddwwk.',
    '.kccckkdwwddwwk.',
    '..kkrrkkkkkkkk..',
    '.krrrrroooorkk..',
    'krrokccbbcckok..',
    'krkkabccggcbkk..',
    'kk.kkcccbbckk...',
    '...kddkkkddk....',
    '...kkkk.kkkk....'
  ],
  wisp: [
    '...k.....k...', '..krk...krk..', '..korkkkrok..', '.kroooooorrk.',
    'krroorrrrorrk', 'krrkkkkkkkrrk', 'krrkwwkwwkrrk', '.krkggkggkrk.',
    '..krrrrrrrk..', '.krkkrrrkkrk.', '.kk..krk..kk.', '......k......'
  ],
  eye: [
    '.....kkk.....', '...kkvvvkk...', '.kkvuuvuuvkk.', 'kvvvkkkkkvvvk',
    'kkvkwwwwwkvkk', '.kvkwrrrwkvk.', 'kkvkwrkrwkvkk', 'kcvkwrrrwkvck',
    '.kckwwwwwkck.', '..kvkkkkkvk..', '...kkvvvkk...', '.....kkk.....'
  ],
  charger: [
    'k...........k', 'gk.........kg', '.gkkkkkkkkkg.', '.krrrrrrrrrk.',
    'krrkwkrkwkrrk', 'krrkkkrkkkrrk', 'krorrrrrrrork', '.krrdwdwdrrk.',
    '..krrrrrrrk..', '.kok.kkk.kok.', '.kk.......kk.'
  ],
  turret: [
    '.....k.....', '....kuk....', '...kuwuk...', '..kuvwvuk..', '..kvvuvvk..',
    '...kvuvk...', '....kvk....', '..kkkkkkk..', '.kcccdccck.', '.kcdgggdck.',
    'kccccdcccck', 'kdddddddddk', 'kkkkkkkkkkk'
  ],
  bomber: [
    '......gw...', '.....g.....', '...kkkkk...', '..koooook..', '.kooworook.',
    '.koorrrrok.', '.korrrrrok.', '..krrrrrk..', '.k.kkkkk.k.', 'k.k.....k.k'
  ],
  summoner: [
    '.....kkk.....', '....kvvvk....', '...kvvvvvk...', '..kvvkkkvvk..', '..kvkuwukvk..',
    '..kvkkkkkvk..', '.kvvvvvvvvvk.', 'kgkvvuvuvvkgk', 'kwkvvvvvvvkwk', '.k.kvvvvvk.k.',
    '...kvvdvvk...', '..kvvd.dvvk..', '..kkk...kkk..'
  ],
  warden: [
    'k......k......k', 'kgk...kgk...kgk', 'kogkkkgwgkkkgok', 'kogggooooogggok',
    '.krrrrrrrrrrrk.', '.krorkkkkkrork.', 'krorkddkddkrork',
    'krrkdwwdwwdkrrk', 'kcckdggdggdkcck', '.kckkodddokkck.',
    'kccrrkkkkkrrcck', 'kcccrrgwgrrccck', 'kckccrrgrrcckck', 'kk..kccrcck..kk',
    '....kkkckkk....'
  ],
  chest: [
    '..kkkkkkkkkkk..', '.kgggggggggggk.', 'kgowooooooowogk', 'kgorrrrrrrrrogk',
    'kkkkkkgggkkkkkk', 'kgogokgwgkogogk', 'kgorokkgkkorogk', 'kgorrrrrrrrrogk',
    '.kgggggggggggk.', '..kkkkkkkkkkk..'
  ],
  spring: [
    '.....a.....', '....awa....', '...awwaa...', '...abbaa...', '....aaa....',
    '...........', 'kgggggggggk', '.kbbbbbbbk.', '..kccccck..', '...kgggk...',
    '..kccccck..', '.kkkkkkkkk.'
  ],
  heart: ['.rr.rr.', 'rworoor', 'rooooor', '.rooor.', '..ror..', '...r...'],
  tempo: ['.....kkk.', '....kgwk.', '...kgwk..', '..kgwk...', '.kgwwggk.', '.kkkgwk..', '...kgk...', '..kgk....', '..kk.....'],
  split: ['....b....', '...bab...', '....b....', 'b...b...b', 'ab..b..ba', '..b.b.b..', '...bbb...', '....a....', '....b....'],
  haste: ['..........', 'bb..bb....', '.ab..ab...', '..ab..ab..', '...ab..ab.', '..ab..ab..', '.ab..ab...', 'bb..bb....', '..........'],
  flame: ['....g..', '...go..', '...go.r', '.rogoro', '.rgwogo', 'rogwwgo', '.ogwgo.', '..ogo..'],
  gem: ['....g....', '...gwg...', '..gwgwg..', '.gwgogwg.', 'gwgokogwg', '.gwgogwg.', '..gwgwg..', '...gwg...', '....g....']
}

function sprite(c, name, x, y, scale = 1, color = TEAM[0], flip = false, flash = false) {
  const rows = sprites[name]
  const colors = { k: INK, d: '#211932', a: '#c8ffed', b: color, c: '#395073',
    r: '#bf3756', o: '#ff7249', g: GOLD, w: PAPER, v: '#9352db', u: '#ebaaff' }
  const left = Math.round(x - rows[0].length * scale / 2)
  const top = Math.round(y - rows.length * scale / 2)
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const ch = row[i]
      let end = i + 1
      while (row[end] === ch) end++
      if (ch !== '.') {
        c.fillStyle = flash && ch !== 'k' ? PAPER : colors[ch]
        c.fillRect(left + (flip ? row.length - end : i) * scale, top + j * scale, (end - i) * scale, scale)
      }
      i = end
    }
  })
}

function box(c, x, y, w, h, color) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), w, h)
}

function text(c, str, x, y, size = 9, color = PAPER, align = 'center', bold = false) {
  c.font = `${bold ? 'bold ' : ''}${size}px sans-serif`
  c.textBaseline = 'middle'
  c.textAlign = align
  c.fillStyle = color
  c.fillText(str, x, y)
}

function panel(c, x, y, w, h, fill, edge) {
  box(c, x + 2, y, w - 4, h, edge)
  box(c, x, y + 2, w, h - 4, edge)
  box(c, x + 1, y + 2, w - 2, h - 4, fill)
  box(c, x + 2, y + 1, w - 4, h - 2, fill)
}

function glow(c, x, y, size, color) {
  const g = c.createRadialGradient(x, y, 0, x, y, size)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0,0,0,0)')
  box(c, x - size, y - size, size * 2, size * 2, g)
}

function disc(c, x, y, r, color) {
  for (let i = -r; i <= r; i++) {
    const w = Math.round(Math.sqrt(r * r - i * i))
    box(c, x - w, y + i, 2 * w + 1, 1, color)
  }
}

// 装饰性随机纹理只用于画布缓存，不读取或修改游戏随机流。
function noise(i) {
  return (Math.imul(i ^ (i >>> 7), 0x45d9f3b) >>> 8) % 997
}

function skyline(c, w, horizon, color, shift) {
  for (let x = 0; x < w; x += 9) {
    const n = noise(x + shift)
    const y = horizon - n % 30
    box(c, x, y, 10, 225 - y, color)
    if (n % 5 === 0) {
      for (let j = 0; j < 6; j++) box(c, x - 1 + j, y - j * 5, 12 - j * 2, 5, color)
      box(c, x + 4, y - 33, 1, 12, color)
      box(c, x + 3, y + 4, 2, 4, '#e78367')
    }
  }
}

function titleScene(c, w, left) {
  const sky = c.createLinearGradient(0, 0, 0, 175)
  sky.addColorStop(0, '#121329')
  sky.addColorStop(0.46, '#483668')
  sky.addColorStop(0.8, '#ca5570')
  sky.addColorStop(1, '#ffac65')
  box(c, 0, 0, w, 224, sky)
  for (let i = 1; i < 140; i++) {
    box(c, noise(i) % w, noise(i * 7) % 126, i % 6 ? 1 : 2, 1, i % 4 ? '#95679a' : PAPER)
  }
  const x = left + 302
  glow(c, x, 81, 103, '#fc7363')
  disc(c, x, 81, 49, '#ff9263')
  disc(c, x, 80, 46, '#ffd278')
  disc(c, x, 79, 43, '#ffe69a')
  for (let i = 0; i < 28; i++) {
    const dx = (i % 2 ? -1 : 1) * (24 + noise(i) % 81)
    box(c, x + dx - 22, 48 + noise(i * 3) % 82, 20 + i, 1 + i % 4, '#fa946e')
  }
  skyline(c, w, 150, '#793d67', 70)
  skyline(c, w, 169, '#362749', 91)
  skyline(c, w, 197, '#1c1a33', 13)
  // 断桥前景
  for (let i = -5; i < 12; i++) {
    const y = 163 + Math.max(0, Math.abs(i) - 2) * 3
    const bx = x + i * 17
    box(c, bx, y, 18, 224 - y, INK)
    box(c, bx, y, 16, 6, '#49344e')
    box(c, bx, y, 16, 2, '#e6795d')
    box(c, bx + 2, y + 10, 13, 4 + noise(i) % 11, '#262039')
    for (let j = 0; j < 4; j++) box(c, bx + j * 2, y - noise(i * 6 + j) % 5, 1, 5, '#a64a60')
  }
  const shade = c.createLinearGradient(left + 56, 0, left + 265, 0)
  shade.addColorStop(0, '#110f24')
  shade.addColorStop(0.6, 'rgba(17,15,36,0.88)')
  shade.addColorStop(1, 'rgba(17,15,36,0)')
  box(c, 0, 0, w, 224, shade)
}

function floorScene(c, room, floor, seed) {
  const stone = ['#27273e', '#253044', '#39253c'][floor - 1]
  box(c, -14, -18, WIDTH + 28, HEIGHT + 32, '#100f1e')
  for (let y = -16; y <= HEIGHT; y += 8) {
    for (let x = -12; x <= WIDTH; x += 15) {
      const bx = x + (y % 16 ? 5 : 0)
      box(c, bx, y, 14, 7, '#403850')
      box(c, bx, y, 14, 1, '#66516a')
      box(c, bx, y + 5, 14, 2, '#2a223b')
    }
  }
  box(c, -2, -2, WIDTH + 4, HEIGHT + 4, INK)
  for (let y = 0; y < HEIGHT; y += 16) {
    for (let x = 0; x < WIDTH; x += 16) {
      const n = noise(x * 33 + y + seed + room.id * 45)
      box(c, x, y, 16, 16, stone)
      box(c, x, y, 15, 15, n % 3 ? '#ffffff08' : '#ffffff0f')
      box(c, x + 1, y, 13, 1, '#ffffff08')
      box(c, x + n % 10, y + n % 12, 2 + n % 3, 1, '#17162b60')
      if (n % 12 === 0) box(c, x + 6, y + 8, 3, 2, '#16172866')
    }
  }
  for (let i = 0; i < 4; i++) {
    box(c, i, i, WIDTH - i * 2, 2, '#100e2033')
    box(c, i, i, 2, HEIGHT - i * 2, '#100e2033')
  }
  for (const x of [26, WIDTH - 26]) {
    for (const y of [-5, HEIGHT + 3]) {
      glow(c, x, y, 46, '#ff874e99')
      box(c, x - 3, y - 1, 6, 5, INK)
      box(c, x - 3, y - 1, 6, 1, GOLD)
    }
  }
}

const hasSprite = name => Object.prototype.hasOwnProperty.call(sprites, name)
module.exports = { INK, GOLD, ICE, PAPER, TEAM, sprite, hasSprite, box, text, panel, glow, titleScene, floorScene }
