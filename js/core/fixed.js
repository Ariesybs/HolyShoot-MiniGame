// 1 像素 = 256 个整数单位。乘除向零截断，乘积与平方和须小于 2^53。
const UNIT = 256
const px = n => n * UNIT
const mul = (a, b) => Math.trunc(a * b / UNIT)
function div(a, b) {
  if (!b) throw new RangeError('fixed: division by zero')
  return Math.trunc(a * UNIT / b)
}

function isqrt(n) {
  if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('fixed: invalid square')
  if (n < 2) return n
  let x = n
  let y = Math.floor((x + 1) / 2)
  while (y < x) {
    x = y
    y = Math.floor((x + Math.floor(n / x)) / 2)
  }
  return x
}

function vector(x, y, length) {
  if (!x && !y) return { x: 0, y: 0 }
  // 触控轴可能只有 1 个单位，先放大再求根，避免短向量斜向加速。
  if (Math.abs(x) < UNIT && Math.abs(y) < UNIT) {
    x *= UNIT
    y *= UNIT
  }
  const d = isqrt(x * x + y * y)
  return { x: Math.trunc(x * length / d), y: Math.trunc(y * length / d) }
}

function distance2(a, b) {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return dx * dx + dy * dy
}

module.exports = { UNIT, px, mul, div, isqrt, vector, distance2 }
