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
  choiceSeconds: 15,
  revealFrames: 24
}
