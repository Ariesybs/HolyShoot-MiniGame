// ID 发布后不要变更或复用。maxLevel 为 0 时不限级；weight 为 0 时不在宝箱出现。
// params 为每次获得时的增量，可写整数或逐级数组。描述中的 {0.amount} 引用第一个效果的参数。
module.exports = [
  {
    id: 1001, name: '烈焰', type: 'modifier', tags: ['damage'],
    rarity: 'common', weight: 4, maxLevel: 0,
    icon: 'flame', color: '#ff8955', animation: 'flames',
    description: '主弹伤害 +{0.amount}',
    effects: [{ id: 'damage', params: { amount: 1 } }]
  },
  {
    id: 1002, name: '雷鸣', type: 'modifier', tags: ['speed'],
    rarity: 'common', weight: 4, maxLevel: 5,
    icon: 'tempo', color: '#ffc75c', animation: 'lightning',
    description: '射击间隔 −{0.frames} 帧',
    effects: [{ id: 'fasterFire', params: { frames: 1 } }]
  },
  {
    id: 1003, name: '分光', type: 'quantity', tags: ['projectile', 'spread'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'split', color: '#c998ff', animation: 'shards',
    description: '额外弹道 +{0.count}',
    effects: [{ id: 'sideShots', params: { count: 2, damageRate: 5000 } }]
  },
  {
    id: 1004, name: '心火', type: 'passive', tags: ['health', 'healing'],
    rarity: 'common', weight: 4, maxLevel: 0,
    icon: 'heart', color: '#ff7796', animation: 'hearts',
    description: '生命与上限 +{0.amount}',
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

  // 基础：元素附着在当前弹幕上，可同时获得多种。
  {
    id: 1101, name: '普通弹', type: 'base', tags: ['projectile'],
    rarity: 'common', weight: 4, maxLevel: 1,
    icon: 'orb', color: '#ffb296', animation: 'shards',
    description: '每三次追加一发', detail: '每第三次射击，追加一颗全额伤害的直线弹，可叠加修饰效果。',
    effects: [{ id: 'extraRound', params: { every: 3 } }]
  },
  {
    id: 1102, name: '火球', type: 'base', tags: ['fire', 'area'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'fireball', color: '#ff824e', animation: 'flames',
    description: '命中溅射 +{0.amount}', detail: '命中时对周围敌人造成溅射。穿透后可在新目标处再次爆发。',
    effects: [{ id: 'splash', params: { amount: 1 } }]
  },
  {
    id: 1103, name: '冰晶', type: 'base', tags: ['ice', 'control'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'crystal', color: '#84e6ff', animation: 'shards',
    description: '连续三击冻结', detail: '每命中同一敌人三次，将其冻结半秒。首领冻结时间更短。',
    effects: [{ id: 'freeze', params: { hits: 3 } }]
  },
  {
    id: 1104, name: '雷电', type: 'base', tags: ['lightning'],
    rarity: 'epic', weight: 2, maxLevel: 2,
    icon: 'bolt', color: '#ffe780', animation: 'lightning',
    description: '电弧伤害 +{0.amount}', detail: '命中后电弧跳向附近另一名敌人，优先选择最近的目标。',
    effects: [{ id: 'chain', params: { amount: 2 } }]
  },
  {
    id: 1105, name: '黑洞', type: 'base', tags: ['gravity', 'control'],
    rarity: 'legendary', weight: 1, maxLevel: 1,
    icon: 'vortex', color: '#b591ff', animation: 'shards',
    description: '沿途吸引敌人', detail: '弹丸飞行时吸引附近的普通敌人。搭配火球可集中打击敌群。',
    effects: [{ id: 'gravity', params: { amount: 115 } }]
  },
  {
    id: 1106, name: '激光', type: 'base', tags: ['beam'],
    rarity: 'legendary', weight: 1, maxLevel: 1,
    icon: 'beam', color: '#ff6e91', animation: 'lightning',
    sequenceTip: '发射瞬时贯穿光束',
    description: '每四次发射光束', detail: '每第四次射击附带一束瞬发激光，贯穿路径上的敌人，遇石柱停止。',
    effects: [{ id: 'laser', params: { every: 4 } }]
  },

  // 修饰
  {
    id: 1201, name: '追踪', type: 'modifier', tags: ['aim'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'target', color: '#83edb0', animation: 'wind',
    description: '自动转向敌人', detail: '弹丸持续向最近的未命中目标转向。升级增强转向能力。',
    effects: [{ id: 'homing', params: { amount: 35 } }]
  },
  {
    id: 1202, name: '穿透', type: 'modifier', tags: ['projectile'],
    rarity: 'common', weight: 4, maxLevel: 3,
    icon: 'pierce', color: '#62e6ab', animation: 'wind',
    description: '穿透次数 +{0.amount}', detail: '每级可再穿过一个敌人。同一颗弹丸不会反复伤害同一目标。',
    effects: [{ id: 'pierce', params: { amount: 1 } }]
  },
  {
    id: 1203, name: '反弹', type: 'modifier', tags: ['wall'],
    rarity: 'common', weight: 4, maxLevel: 3,
    icon: 'bounce', color: '#a7eb89', animation: 'shards',
    description: '反弹次数 +{0.amount}', detail: '弹丸撞到房间边缘或石柱会反弹，适合搭配反弹触发。',
    effects: [{ id: 'bounce', params: { amount: 1 } }]
  },
  {
    id: 1204, name: '加速', type: 'modifier', tags: ['speed'],
    rarity: 'common', weight: 4, maxLevel: 2,
    icon: 'fast', color: '#7effca', animation: 'wind',
    description: '弹速提升 25%', detail: '每级提升基础弹速的四分之一，缩短远距离飞行时间。',
    effects: [{ id: 'shotBoost', params: { amount: 2500 } }]
  },
  {
    id: 1205, name: '减速', type: 'modifier', tags: ['control'],
    rarity: 'common', weight: 4, maxLevel: 1,
    icon: 'chill', color: '#79e6d8', animation: 'shards',
    description: '命中减速 1 秒', detail: '命中的敌人移速减半，持续一秒。再次命中刷新持续时间。',
    effects: [{ id: 'slow', params: { frames: 30 } }]
  },
  {
    id: 1206, name: '巨大化', type: 'modifier', tags: ['size'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'grow', color: '#adf08e', animation: 'shards',
    description: '弹丸半径 +{0.amount}', detail: '放大弹丸与实际碰撞范围，更容易命中敌人，也更容易撞到石柱。',
    effects: [{ id: 'radius', params: { amount: 2 } }]
  },
  {
    id: 1207, name: '吸血', type: 'modifier', tags: ['healing'],
    rarity: 'epic', weight: 2, maxLevel: 1,
    icon: 'drop', color: '#ff7988', animation: 'hearts',
    description: '每 12 击恢复 1 点', detail: '每人独立统计弹丸直接命中次数，满十二次恢复自身一点生命。',
    effects: [{ id: 'drain', params: { hits: 12 } }]
  },

  // 数量
  {
    id: 1301, name: '双重施法', type: 'quantity', tags: ['multicast'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'double', color: '#ffcc63', animation: 'shards',
    sequenceTip: '本弹与下一弹齐射',
    description: '追加一颗侧弹', detail: '每次射击额外发射一颗近轴弹，继承主弹伤害与修饰效果。',
    effects: [{ id: 'doubleCast', params: { damageRate: 10000 } }]
  },
  {
    id: 1302, name: '三重施法', type: 'quantity', tags: ['multicast'],
    rarity: 'epic', weight: 2, maxLevel: 1,
    icon: 'triple', color: '#ffde72', animation: 'shards',
    sequenceTip: '本弹与后两弹齐射',
    description: '追加两颗侧弹', detail: '每次向两侧各发射一颗全伤害弹丸，散布角比普通分光更大。',
    effects: [{ id: 'tripleCast', params: { damageRate: 10000 } }]
  },
  {
    id: 1303, name: '环形散射', type: 'quantity', tags: ['ring'],
    rarity: 'epic', weight: 2, maxLevel: 1,
    icon: 'ring', color: '#ffd36a', animation: 'lightning',
    description: '每四次八向散射', detail: '每第四次射击，从角色向八个方向发射半伤害弹丸。',
    effects: [{ id: 'ringCast', params: { every: 4, damageRate: 5000 } }]
  },
  {
    id: 1304, name: '镜像', type: 'quantity', tags: ['reverse'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'mirror', color: '#ffca77', animation: 'wind',
    description: '向后同步射击', detail: '每次施法在身后额外发射一颗与主弹方向相反的弹丸。',
    effects: [{ id: 'mirrorCast', params: { damageRate: 10000 } }]
  },
  {
    id: 1305, name: '分裂', type: 'quantity', tags: ['split'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'fork', color: '#ffe299', animation: 'shards',
    description: '首次命中分裂', detail: '弹丸首次命中时向前分裂出两颗小弹，衍生弹不会再次分裂。',
    effects: [{ id: 'fragment', params: { damageRate: 5000 } }]
  },

  // 触发
  {
    id: 1401, name: '命中触发', type: 'trigger', tags: ['hit'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'impact', color: '#cf99ff', animation: 'shards',
    sequenceTip: '首次命中释放下一组',
    description: '命中向邻敌追击', detail: '命中时从目标处向最近的另一名敌人发射一颗追击弹。',
    effects: [{ id: 'onHit', params: { damageRate: 7500 } }]
  },
  {
    id: 1402, name: '死亡触发', type: 'trigger', tags: ['kill'],
    rarity: 'epic', weight: 2, maxLevel: 1,
    icon: 'skull', color: '#cd9fff', animation: 'flames',
    sequenceTip: '首次击杀释放下一组',
    description: '击杀四向爆发', detail: '基础弹幕击败敌人后，从敌人位置向上下左右释放四颗弹丸。',
    effects: [{ id: 'onKill', params: { damageRate: 7500 } }]
  },
  {
    id: 1403, name: '定时触发', type: 'trigger', tags: ['timer'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'clock', color: '#bc96ff', animation: 'lightning',
    sequenceTip: '飞行十帧释放下一组',
    description: '飞行中横向分射', detail: '弹丸飞行满十帧时，向弹道两侧垂直各发射一颗弹丸。',
    effects: [{ id: 'onTimer', params: { frames: 10, damageRate: 5000 } }]
  },
  {
    id: 1404, name: '反弹触发', type: 'trigger', tags: ['wall'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'rebound', color: '#c59bee', animation: 'wind',
    sequenceTip: '反弹 +1，首次释放下一组',
    description: '反弹后追加追击', detail: '获得一次反弹。每次弹丸反弹时，向最近敌人发射追击弹。',
    effects: [{ id: 'bounce', params: { amount: 1 } }, { id: 'onBounce', params: { damageRate: 7500 } }]
  },
  {
    id: 1405, name: '消失触发', type: 'trigger', tags: ['expire'],
    rarity: 'epic', weight: 2, maxLevel: 1,
    icon: 'nova', color: '#de9afc', animation: 'shards',
    sequenceTip: '弹丸消失释放下一组',
    description: '消散时斜向爆发', detail: '弹丸命中消失、撞墙消失或飞行时间耗尽时，向四个斜角发射弹丸。',
    effects: [{ id: 'onExpire', params: { damageRate: 5000 } }]
  },

  // 命中效果按武器牌序执行，后面的效果可以读取前面刚施加的状态。
  {
    id: 1601, name: '灼烧', type: 'effect', tags: ['fire', 'dot'],
    rarity: 'common', weight: 4, maxLevel: 1,
    icon: 'burn', color: '#ff8048', animation: 'flames',
    description: '灼烧 2 秒', detail: '每半秒灼烧造成一点伤害，持续两秒。重复命中刷新时长。',
    effects: [{ id: 'burn', params: { damage: 1, interval: 15, ticks: 4 } }]
  },
  {
    id: 1602, name: '感染', type: 'effect', tags: ['spore', 'dot'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'spore', color: '#a5e760', animation: 'wind',
    description: '持续伤害并传染', detail: '每二十帧造成一点伤害，共三次。首次发作传给附近一名敌人，不再扩散。',
    effects: [{ id: 'infect', params: { damage: 1, interval: 20, ticks: 3, radius: 48 } }]
  },
  {
    id: 1603, name: '击中爆炸', type: 'effect', tags: ['fire', 'area'],
    rarity: 'epic', weight: 2, maxLevel: 1,
    icon: 'blast', color: '#ffac4b', animation: 'flames',
    description: '命中爆炸，遇火增伤', detail: '命中点周围造成两点伤害，包含主目标。命中燃烧目标时爆炸伤害翻倍。',
    effects: [{ id: 'blast', params: { damage: 2, burningBonus: 2, radius: 32 } }]
  },
  {
    id: 1604, name: '电击', type: 'effect', tags: ['lightning', 'control'],
    rarity: 'rare', weight: 3, maxLevel: 1,
    icon: 'shock', color: '#78e5ff', animation: 'lightning',
    description: '短暂麻痹，感染导电', detail: '追加一点伤害并短暂麻痹。若目标已感染，电击传至附近其他敌人。',
    effects: [{ id: 'shock', params: { damage: 1, stun: 6, cooldown: 24, radius: 44 } }]
  },

  // 被动
  {
    id: 1501, name: '生命', type: 'passive', tags: ['healing'],
    rarity: 'rare', weight: 3, maxLevel: 2,
    icon: 'cross', color: '#7eb6ff', animation: 'hearts',
    description: '清场恢复 +{0.amount}', detail: '首次清空战斗房间时，全队恢复生命，倒下的队友先复活再恢复。',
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
    description: '高阶卡权重提升', detail: '之后开箱时，稀有、史诗和传说卡的基础抽取权重每级提高 50%。',
    effects: [{ id: 'luck', params: { amount: 5000 } }]
  }
]
