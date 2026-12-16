// 前四类各占一个武器技能槽（顺序即技能栏顺序），被动不占槽。命中效果卡归入修饰。
module.exports = {
  base: { label: '基础', color: '#ff786e', slot: true },
  modifier: { label: '修饰', color: '#78e7aa', slot: true },
  quantity: { label: '数量', color: '#ffd35e', slot: true },
  trigger: { label: '触发', color: '#cc9bff', slot: true },
  passive: { label: '被动', color: '#81baff' }
}
