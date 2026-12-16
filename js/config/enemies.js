// 怪物配置。数值可写整数，或按层写 [第 1 层, 第 2 层, 第 3 层]。
// 速度单位 1/256 像素/逻辑帧；半径单位像素；时间单位逻辑帧（30 帧 = 1 秒）。
// spawn 为普通战斗房的按层生成权重，0 表示该层不出现；省略则不随机生成（首领、召唤物）。
// behaviors 按顺序每帧执行，行为实现见 js/core/enemy/behaviors.js；
// phase: 1 只在生命高于一半时生效，phase: 2 只在生命不高于一半时生效。
// size 为受击半径，scale 为绘制倍数，heavy 表示不受黑洞牵引，boss 另外减弱冻结和麻痹。
module.exports = {
  wisp: {
    name: '幽灵', sprite: 'wisp', size: 7, hp: [4, 5, 6], spawn: [6, 5, 4],
    behaviors: [
      { id: 'chase', params: { speed: [165, 185, 205] } },
      { id: 'contact', params: { radius: 10, damage: 1 } }
    ]
  },
  eye: {
    name: '眼魔', sprite: 'eye', size: 7, hp: [6, 7, 8], spawn: [4, 4, 3],
    behaviors: [
      { id: 'kite', params: { speed: [165, 185, 205], range: 70, approach: 60, period: 150 } },
      { id: 'aimed', params: { every: [62, 58, 54], speed: [630, 680, 730], count: [1, 1, 3], spread: 3, lead: [0, 60, 100], damage: 1 } },
      { id: 'contact', params: { radius: 10, damage: 1 } }
    ]
  },
  charger: {
    name: '冲锋兽', sprite: 'charger', size: 8, hp: [8, 10, 12], spawn: [2, 3, 3],
    behaviors: [
      { id: 'chase', params: { speed: [110, 120, 130] } },
      { id: 'charge', params: { every: [100, 90, 80], range: 120, windup: [26, 22, 18], frames: 14, speed: [960, 1080, 1200], daze: 30 } },
      { id: 'contact', params: { radius: 11, damage: 1 } }
    ]
  },
  bomber: {
    name: '爆虫', sprite: 'bomber', size: 6, hp: [3, 3, 4], spawn: [0, 3, 3],
    behaviors: [
      { id: 'chase', params: { speed: [230, 250, 270] } },
      { id: 'fuse', params: { trigger: 20, frames: [24, 20, 18], radius: 30, damage: 1, delay: 20 } }
    ]
  },
  turret: {
    name: '晶塔', sprite: 'turret', size: 8, hp: [12, 14, 16], spawn: [0, 2, 3], heavy: true,
    behaviors: [
      // 缓慢挪到玩家 90 像素内再停下，避免躲在角落石柱后面打不到也打不着人。
      { id: 'kite', params: { speed: [70, 80, 90], range: 90, approach: 0, period: 1 } },
      { id: 'ring', params: { every: [80, 70, 60], count: [6, 8, 10], speed: [480, 520, 560], spin: 1, damage: 1 } }
    ]
  },
  summoner: {
    name: '唤灵师', sprite: 'summoner', size: 7, hp: [12, 12, 14], spawn: [0, 1, 1],
    behaviors: [
      { id: 'kite', params: { speed: 140, range: 95, approach: 30, period: 180 } },
      { id: 'summon', params: { every: 170, type: 'wisp', count: 2, max: 6 } },
      { id: 'mortar', params: { every: [0, 0, 150], count: 1, radius: 22, delay: 36, damage: 1 } },
      { id: 'contact', params: { radius: 10, damage: 1 } }
    ]
  },
  warden: {
    name: '守门人', sprite: 'warden', size: 13, scale: 2, hp: [56, 74, 92], boss: true, heavy: true,
    behaviors: [
      { id: 'chase', params: { speed: [132, 152, 172] } },
      { id: 'aimed', phase: 1, params: { every: [35, 32, 29], speed: [630, 680, 730], count: 3, spread: 4, lead: 0, damage: 1 } },
      { id: 'ring', phase: 1, params: { every: 60, count: [8, 10, 12], speed: 475, spin: 0, damage: 1 } },
      { id: 'ring', phase: 2, params: { every: [22, 20, 18], count: [5, 6, 7], speed: 520, spin: 3, damage: 1 } },
      { id: 'charge', phase: 2, params: { every: [120, 105, 90], range: 160, windup: 24, frames: 16, speed: 1100, daze: 40 } },
      { id: 'mortar', phase: 2, params: { every: [90, 80, 70], count: 4, radius: 26, delay: 40, damage: 1 } },
      { id: 'summon', phase: 2, params: { every: [0, 220, 200], type: 'wisp', count: 2, max: 4 } },
      { id: 'contact', params: { radius: 15, damage: 1 } }
    ]
  }
}
