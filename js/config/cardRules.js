// 战斗配置：速度单位为定点数/帧，射击间隔单位为逻辑帧，倍率使用万分比。
module.exports = {
  base: { moveSpeed: 480, shotSpeed: 1536, damage: 2, interval: 8 },
  minInterval: 3,
  maxSideShots: 20,
  maxPlayerShots: 192,
  maxChildrenPerFrame: 36,
  shotLife: 90,
  splashRadius: 26,
  chainRadius: 76,
  gravityRadius: 45,
  freezeFrames: 15,
  // 冒险模式每 critEvery 次命中暴击一次（双倍伤害），0 表示关闭；练习场可单独切换。
  critEvery: 5,
  choiceSeconds: 15,
  revealFrames: 24,
  // 选卡面板刷新一次的金币花费，以及放弃选卡兑换的金币数。
  draftRefreshCost: 2,
  draftExchangeGold: 2,
  // 武器技能槽每高于 1 级，武器伤害提高的万分比（四槽累加）。
  levelPower: 2000,
  // 用金币把武器技能从第 n 级升到 n + 1 级的价格（单位：金币），下标为 n - 1。
  upgradeCost: [2, 4, 7, 11, 16, 22, 30, 40],
  // 击杀掉落（只有金币）：普通怪以 coinChance 万分比的概率掉 1 枚，点金石每级再加概率；首领固定掉 bossCoins 枚。
  coinChance: 3500,
  bossCoins: 3,
  // 金币吸附半径（像素）与飞行速度（定点数/帧），清场后全屏吸附。
  magnetRadius: 30,
  magnetSpeed: 1280
}
