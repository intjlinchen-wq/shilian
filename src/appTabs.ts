export type AppTab = 'today' | 'adjust' | 'profile' | 'foods' | 'records' | 'settings';

export const TAB_LABEL: Record<AppTab, string> = {
  today: '今日方案',
  adjust: '调整今天',
  profile: '我的档案',
  foods: '食物与菜谱',
  records: '记录与复盘',
  settings: '设置',
};
