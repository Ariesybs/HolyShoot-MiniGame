const { points } = require('../core/hits')

// ID 发布后不要变更或复用。weight 为 0 时不在强化卡中出现。
// maxLevel 为等级上限（1～9），满级后不再出现在强化卡中。
// 武器卡的 type 决定所占技能槽：基础、修饰、数量、触发各一槽。获得同一张卡升一级，
// 获得同槽的另一张卡则替换并回到 1 级。
// 武器参数为当前等级的总值；被动参数为每级增量。数组长度必须等于 maxLevel。
// 被动（passive）不占技能槽，可同时持有多张，各自叠级。
// 触发卡在触发槽中执行自身的事件效果。描述中的 {0.amount} 引用第一个效果的参数。
// 效果实现见 js/core/card/effects.js。
module.exports = [
  {
    id: 1001, name: '烈焰', type: 'modifier', tags: ['fire', 'dot'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'flame', color: '#ff8955', animation: 'flames',
    description: '烈焰每跳 {0.damage:points} 点 ×2',
    effects: [{ id: 'burn', params: { damage: [1, 2, 3, 4, 5], interval: 15, ticks: 2 } }]
  },
  {
    id: 1002, name: '雷鸣', type: 'modifier', tags: ['speed'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'tempo', color: '#ffc75c', animation: 'lightning',
    description: '射击间隔 −{0.frames} 帧',
    effects: [{ id: 'fasterFire', params: { frames: [1, 2, 3, 4, 5] } }]
  },
  {
    id: 1003, name: '分光', type: 'quantity', tags: ['projectile', 'spread'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'split', color: '#c998ff', animation: 'shards',
    description: '额外弹道 +{0.count}',
    effects: [{ id: 'sideShots', params: { count: [2, 4, 6, 8, 10], damageRate: 5000 } }]
  },
  {
    id: 1004, name: '心火', type: 'passive', tags: ['health', 'healing'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'heart', color: '#ff7796', animation: 'hearts',
    description: '生命与上限 +{0.amount:points}',
    effects: [
      { id: 'maxHealth', params: { amount: 2 } },
      { id: 'heal', params: { amount: 2 } }
    ]
  },
  {
    id: 1005, name: '疾风', type: 'passive', tags: ['movement'],
    rarity: 'common', weight: 4, maxLevel: 6,
    icon: 'haste', color: '#62f0da', animation: 'wind',
    description: '移动速度提升',
    effects: [{ id: 'moveSpeed', params: { amount: 40 } }]
  },

  // 基础
  {
    id: 1101, name: '普通弹', type: 'base', tags: ['projectile'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'orb', color: '#ffb296', animation: 'shards',
    description: '每三轮追加 {0.count} 发', detail: '每三次施法追加同伤害直线弹。',
    effects: [{ id: 'extraRound', params: { every: 3, count: [1, 2, 3, 4, 5] } }]
  },
  {
    id: 1102, name: '火球', type: 'base', tags: ['fire', 'area'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'fireball', color: '#ff824e', animation: 'flames',
    description: '溅射 {0.amount:points} · 燃烧 {1.ticks} 跳', detail: `命中点燃目标，每半秒造成 ${points(1)} 点伤害，并对周围敌人溅射。可搭配击中爆炸。`,
    effects: [
      { id: 'splash', params: { amount: [1, 2, 3, 4, 5] } },
      { id: 'burn', params: { damage: 1, interval: 15, ticks: [2, 3, 4, 5, 6] } }
    ]
  },
  {
    id: 1103, name: '冰晶', type: 'base', tags: ['ice', 'control'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'crystal', color: '#84e6ff', animation: 'shards',
    description: '三击冻结 {0.frames} 帧', detail: '每命中同一敌人三次将其冻结，首领冻结时间为三分之一。',
    effects: [{ id: 'freeze', params: { hits: 3, frames: [15, 18, 21, 24, 27] } }]
  },
  {
    id: 1104, name: '雷电', type: 'base', tags: ['lightning'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'bolt', color: '#ffe780', animation: 'lightning',
    description: '电弧伤害 +{0.amount:points}', detail: '命中后电弧跳向附近另一名敌人，优先选择最近的目标。',
    effects: [{ id: 'chain', params: { amount: [2, 3, 4, 5, 6] } }]
  },
  {
    id: 1105, name: '黑洞', type: 'base', tags: ['gravity', 'control'],
    rarity: 'legendary', weight: 1, maxLevel: 5,
    icon: 'vortex', color: '#b591ff', animation: 'shards',
    description: '引力强度 {0.amount}', detail: '弹丸飞行时吸引附近的普通敌人。搭配击中爆炸可集中打击敌群。',
    effects: [{ id: 'gravity', params: { amount: [115, 140, 165, 190, 215] } }]
  },
  {
    id: 1106, name: '激光', type: 'base', tags: ['beam'],
    rarity: 'legendary', weight: 1, maxLevel: 5,
    icon: 'beam', color: '#ff6e91', animation: 'lightning',
    description: '贯穿光束宽度 {0.width}', detail: '基础弹。瞬间射出贯穿光束，伤害路径上的敌人，遇石柱停止。',
    effects: [{ id: 'laser', params: { width: [1, 3, 5, 7, 9] } }]
  },

  // 修饰
  {
    id: 1201, name: '追踪', type: 'modifier', tags: ['aim'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'target', color: '#83edb0', animation: 'wind',
    description: '追踪强度 {0.amount}', detail: '弹丸持续向最近的未命中目标转向。升级增强转向能力。',
    effects: [{ id: 'homing', params: { amount: [35, 55, 75, 95, 115] } }]
  },
  {
    id: 1202, name: '穿透', type: 'modifier', tags: ['projectile'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'pierce', color: '#62e6ab', animation: 'wind',
    description: '穿透次数 +{0.amount}', detail: '每级可再穿过一个敌人。同一颗弹丸不会反复伤害同一目标。',
    effects: [{ id: 'pierce', params: { amount: [1, 2, 3, 4, 5] } }]
  },
  {
    id: 1203, name: '反弹', type: 'modifier', tags: ['wall'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'bounce', color: '#a7eb89', animation: 'shards',
    description: '反弹次数 +{0.amount}', detail: '弹丸撞到房间边缘或石柱会反弹，适合搭配反弹触发。',
    effects: [{ id: 'bounce', params: { amount: [1, 2, 3, 4, 5] } }]
  },
  {
    id: 1204, name: '加速', type: 'modifier', tags: ['speed'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'fast', color: '#7effca', animation: 'wind',
    description: '弹速 +{0.percent}%', detail: '每级提升基础弹速的四分之一，缩短远距离飞行时间。',
    effects: [{ id: 'shotBoost', params: { percent: [25, 50, 75, 100, 125] } }]
  },
  {
    id: 1205, name: '减速', type: 'modifier', tags: ['control'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'chill', color: '#79e6d8', animation: 'shards',
    description: '减速 {0.frames} 帧', detail: '命中的敌人移速减半，再次命中刷新持续时间。',
    effects: [{ id: 'slow', params: { frames: [30, 45, 60, 75, 90] } }]
  },
  {
    id: 1206, name: '巨大化', type: 'modifier', tags: ['size'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'grow', color: '#adf08e', animation: 'shards',
    description: '弹丸半径 +{0.amount}', detail: '放大弹丸与实际碰撞范围，更容易命中敌人，也更容易撞到石柱。',
    effects: [{ id: 'radius', params: { amount: [2, 3, 4, 5, 6] } }]
  },
  {
    id: 1207, name: '吸血', type: 'modifier', tags: ['healing'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'drop', color: '#ff7988', animation: 'hearts',
    description: `每 {0.hits} 击恢复 ${points(1)} 点`, detail: `每人独立统计直接命中次数，达到所需次数恢复 ${points(1)} 点生命。`,
    effects: [{ id: 'drain', params: { hits: [12, 10, 8, 6, 4] } }]
  },

  // 数量
  {
    id: 1301, name: '双重施法', type: 'quantity', tags: ['multicast'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'double', color: '#ffcc63', animation: 'shards',
    description: '并排齐射 {0.count} 发', detail: '初始两发，每级增加一发，均继承修饰与触发效果。',
    effects: [{ id: 'multiCast', params: { count: [2, 3, 4, 5, 6], damageRate: 10000 } }]
  },
  {
    id: 1302, name: '三重施法', type: 'quantity', tags: ['multicast'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'triple', color: '#ffde72', animation: 'shards',
    description: '扇形齐射 {0.count} 发', detail: '初始三发，每级增加一发，均继承修饰与触发效果。',
    effects: [{ id: 'multiCast', params: { count: [3, 4, 5, 6, 7], damageRate: 10000 } }]
  },
  {
    id: 1303, name: '环形散射', type: 'quantity', tags: ['ring'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'ring', color: '#ffd36a', animation: 'lightning',
    description: '每四轮散射 {0.count} 发', detail: '每第四次施法时向四周发射半伤害弹丸。',
    effects: [{ id: 'ringCast', params: { every: 4, count: [8, 10, 12, 14, 16], damageRate: 5000 } }]
  },
  {
    id: 1304, name: '镜像', type: 'quantity', tags: ['reverse'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'mirror', color: '#ffca77', animation: 'wind',
    description: '后方射击 {0.count} 发', detail: '每次施法向后方额外射击，升级增加后方弹道。',
    effects: [{ id: 'mirrorCast', params: { count: [1, 2, 3, 4, 5], damageRate: 10000 } }]
  },
  {
    id: 1305, name: '分裂', type: 'quantity', tags: ['split'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'fork', color: '#ffe299', animation: 'shards',
    description: '首次命中分裂 {0.count} 道', detail: '首次命中向前扇形分裂，每级多一道。衍生弹不会再次分裂。',
    effects: [{ id: 'fragment', params: { count: [2, 3, 4, 5, 6], damageRate: 5000 } }]
  },

  // 触发
  {
    id: 1401, name: '命中触发', type: 'trigger', tags: ['hit'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'impact', color: '#cf99ff', animation: 'shards',
    description: '命中追击 {0.count} 个敌人', detail: '命中时向附近不同的未命中敌人各发射一颗追击弹。',
    effects: [{ id: 'onHit', params: { count: [1, 2, 3, 4, 5], damageRate: 7500 } }]
  },
  {
    id: 1402, name: '死亡触发', type: 'trigger', tags: ['kill'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'skull', color: '#cd9fff', animation: 'flames',
    description: '击杀爆发 {0.count} 发', detail: '击杀时从目标处向四周发射弹丸。',
    effects: [{ id: 'onKill', params: { count: [4, 5, 6, 7, 8], damageRate: 7500 } }]
  },
  {
    id: 1403, name: '定时触发', type: 'trigger', tags: ['timer'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'clock', color: '#bc96ff', animation: 'lightning',
    description: '每侧分射 {0.count} 发', detail: '飞行满十帧时向两侧分射半伤害弹丸。',
    effects: [{ id: 'onTimer', params: { frames: 10, count: [1, 2, 3, 4, 5], damageRate: 5000 } }]
  },
  {
    id: 1404, name: '反弹触发', type: 'trigger', tags: ['wall'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'rebound', color: '#c59bee', animation: 'wind',
    description: '反弹 +{0.amount} 并追击', detail: '每次反弹时向最近的敌人射出一颗追击弹。',
    effects: [{ id: 'bounce', params: { amount: [1, 2, 3, 4, 5] } }, { id: 'onBounce', params: { damageRate: 7500 } }]
  },
  {
    id: 1405, name: '消失触发', type: 'trigger', tags: ['expire'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'nova', color: '#de9afc', animation: 'shards',
    description: '消失爆发 {0.count} 发', detail: '弹丸消失时向四周发射半伤害弹丸。',
    effects: [{ id: 'onExpire', params: { count: [4, 5, 6, 7, 8], damageRate: 5000 } }]
  },

  // 命中效果：原「效果」类，现与修饰共用修饰槽。
  {
    id: 1601, name: '灼烧', type: 'modifier', tags: ['fire', 'dot'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'burn', color: '#ff8048', animation: 'flames',
    description: '灼烧 {0.ticks} 跳 ×{0.damage:points} 点', detail: `每半秒灼烧 ${points(1)} 点，初始两秒，每级延长半秒。重复命中刷新时长。`,
    effects: [{ id: 'burn', params: { damage: 1, interval: 15, ticks: [4, 5, 6, 7, 8] } }]
  },
  {
    id: 1602, name: '感染', type: 'modifier', tags: ['spore', 'dot'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'spore', color: '#a5e760', animation: 'wind',
    description: '感染扩散 {0.count} 人', detail: `每二十帧造成 ${points(1)} 点伤害，共三次。首次发作传给最近的未感染敌人，不连锁。`,
    effects: [{ id: 'infect', params: { damage: 1, interval: 20, ticks: 3, radius: 48, count: [1, 2, 3, 4, 5] } }]
  },
  {
    id: 1603, name: '击中爆炸', type: 'modifier', tags: ['fire', 'area'],
    rarity: 'epic', weight: 2, maxLevel: 5,
    icon: 'blast', color: '#ffac4b', animation: 'flames',
    description: '半径 {0.radius} · 燃烧 +{0.burningBonus:points}', detail: `范围内每个敌人受到 ${points(2)} 点爆炸伤害，燃烧中的敌人额外受伤。`,
    effects: [{ id: 'blast', params: { damage: 2, burningBonus: [2, 3, 4, 5, 6], radius: [32, 38, 44, 50, 56] } }]
  },
  {
    id: 1604, name: '电击', type: 'modifier', tags: ['lightning', 'control'],
    rarity: 'rare', weight: 3, maxLevel: 5,
    icon: 'shock', color: '#78e5ff', animation: 'lightning',
    description: '麻痹 {0.stun} 帧 · 感染导电', detail: `追加 ${points(1)} 点伤害并短暂麻痹。若目标已感染，电击传至附近其他敌人。`,
    effects: [{ id: 'shock', params: { damage: 1, stun: [6, 8, 10, 12, 14], cooldown: 24, radius: 44 } }]
  },

  // 被动
  {
    id: 1501, name: '生命', type: 'passive', tags: ['healing'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'cross', color: '#7eb6ff', animation: 'hearts',
    description: '清场恢复 +{0.amount:points}', detail: '首次清空战斗房间时，全队恢复生命，倒下的队友先复活再恢复。',
    effects: [{ id: 'clearHeal', params: { amount: 1 } }]
  },
  {
    id: 1502, name: '移动速度', type: 'passive', tags: ['movement'],
    rarity: 'common', weight: 4, maxLevel: 2,
    icon: 'boot', color: '#79bfff', animation: 'wind',
    description: '满血移速 +20%', detail: '满血时移动速度额外提升，能与疾风叠加。恢复满血后重新生效。',
    effects: [{ id: 'fullSpeed', params: { amount: 2000 } }]
  },
  {
    id: 1503, name: '闪避', type: 'passive', tags: ['dash'],
    rarity: 'common', weight: 4, maxLevel: 3,
    icon: 'dodge', color: '#77b1ff', animation: 'wind',
    description: '闪避冷却 −6 帧', detail: '每级缩短 0.2 秒闪避冷却，不改变闪避距离和无敌时间。',
    effects: [{ id: 'dashCut', params: { frames: 6 } }]
  },
  {
    id: 1504, name: '护盾', type: 'passive', tags: ['shield'],
    rarity: 'epic', weight: 2, maxLevel: 2,
    icon: 'shield', color: '#89caff', animation: 'shards',
    description: '进战斗房护盾 +1', detail: '进入未清场的房间时补满护盾。每层护盾可抵消一次伤害。',
    effects: [{ id: 'shield', params: { amount: 1 } }]
  },
  {
    id: 1505, name: '幸运', type: 'passive', tags: ['loot'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'clover', color: '#88c7ff', animation: 'lightning',
    description: '高阶卡权重提升', detail: '之后选卡时，较稀有增益的出现概率每级提高 50%。',
    effects: [{ id: 'luck', params: { amount: 5000 } }]
  },
  {
    id: 1506, name: '点金石', type: 'passive', tags: ['loot', 'coin'],
    rarity: 'epic', weight: 3, maxLevel: 3,
    icon: 'stone', color: '#ffd36a', animation: 'shards',
    description: '金币掉率 +10%', detail: '击杀普通敌人掉落金币的概率每级提高 10%。金币可在技能栏升级武器增益。',
    effects: [{ id: 'alchemy', params: { amount: 1000 } }]
  }
]
