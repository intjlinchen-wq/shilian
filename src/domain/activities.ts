import type { ActivityDef, Intensity, TrainingSession } from './types';

export const ACTIVITIES: ActivityDef[] = [
  { id: 'strength', name: '力量训练', emoji: '🏋️', hint: '器械、自由重量或自重增肌训练', mets: { easy: 3.5, moderate: 5.0, hard: 6.5 } },
  { id: 'functional', name: '功能性训练 / 循环训练', emoji: '⚡', hint: '壶铃、战绳、体能循环等', mets: { easy: 4.0, moderate: 6.0, hard: 8.0 } },
  { id: 'cardio', name: '有氧 / 燃脂操课', emoji: '🔥', hint: '慢跑、有氧操、动感单车课等持续训练', mets: { easy: 4.0, moderate: 6.0, hard: 8.0 } },
  { id: 'running', name: '跑步', emoji: '🏃', hint: '户外跑或跑步机', mets: { easy: 6.0, moderate: 8.0, hard: 10.0 } },
  { id: 'basketball_half', name: '篮球 · 半场', emoji: '🏀', hint: '半场对抗或投篮练习', mets: { easy: 4.5, moderate: 6.5, hard: 8.0 } },
  { id: 'basketball_full', name: '篮球 · 全场', emoji: '🏀', hint: '全场对抗比赛', mets: { easy: 6.0, moderate: 8.0, hard: 9.5 } },
  { id: 'yoga', name: '瑜伽 / 普拉提', emoji: '🧘', hint: '流瑜伽、力量瑜伽、垫上普拉提', mets: { easy: 2.3, moderate: 3.0, hard: 4.0 } },
  { id: 'combat', name: '格斗训练课', emoji: '🥊', hint: '拳击、泰拳、散打等训练课', mets: { easy: 5.0, moderate: 7.5, hard: 9.5 } },
  { id: 'swimming', name: '游泳', emoji: '🏊', hint: '连续游泳或泳姿练习', mets: { easy: 4.8, moderate: 7.0, hard: 9.0 } },
  { id: 'cycling', name: '骑行', emoji: '🚴', hint: '公路骑行或户外单车', mets: { easy: 4.0, moderate: 6.8, hard: 9.0 } },
  { id: 'rowing', name: '划船机 / 椭圆机', emoji: '🚣', hint: '健身房的低冲击有氧器械', mets: { easy: 4.0, moderate: 6.0, hard: 8.0 } },
  { id: 'badminton', name: '羽毛球 / 网球', emoji: '🏸', hint: '单打或双打', mets: { easy: 4.5, moderate: 6.0, hard: 7.5 } },
  { id: 'dance', name: '舞蹈 / 团课', emoji: '💃', hint: '街舞、Zumba、搏击操等', mets: { easy: 3.5, moderate: 5.5, hard: 7.5 } },
  { id: 'hiking', name: '徒步 / 爬山', emoji: '🥾', hint: '城市徒步或山地徒步', mets: { easy: 4.0, moderate: 5.5, hard: 7.0 } },
  { id: 'walking', name: '快走', emoji: '🚶', hint: '健走或坡度走', mets: { easy: 3.2, moderate: 4.3, hard: 5.5 } },
  { id: 'jumprope', name: '跳绳', emoji: '🪢', hint: '连续跳绳或间歇跳绳', mets: { easy: 7.0, moderate: 9.0, hard: 11.0 } },
  { id: 'other', name: '其他运动', emoji: '✨', hint: '没列出的球类、户外活动等，按自觉强度选', mets: { easy: 3.5, moderate: 5.0, hard: 7.0 } },
];

export const ACTIVITY_MAP: Record<string, ActivityDef> = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a]));
export const INTENSITIES: Intensity[] = ['easy', 'moderate', 'hard'];

export function getActivity(id: string): ActivityDef | undefined {
  return ACTIVITY_MAP[id];
}

/** Net training energy expenditure using the MET formula: (MET − 1) × 3.5 × kg / 200 × minutes. */
export function exerciseCalories(session: Pick<TrainingSession, 'activityId' | 'minutes' | 'intensity'>, weightKg: number): number {
  const activity = ACTIVITY_MAP[session.activityId] ?? ACTIVITY_MAP.other;
  const met = activity.mets[session.intensity] ?? 5;
  const minutes = Math.max(0, Math.min(600, Number(session.minutes) || 0));
  const net = ((met - 1) * 3.5 * weightKg) / 200 * minutes;
  return Math.max(0, Math.round(net));
}

export function describeSession(session: TrainingSession): string {
  const a = ACTIVITY_MAP[session.activityId] ?? ACTIVITY_MAP.other;
  const label = session.intensity === 'easy' ? '轻松' : session.intensity === 'moderate' ? '中等' : '很累';
  return `${a.emoji} ${a.name} · ${session.minutes} 分钟 · ${label}`;
}

export function newSession(activityId = 'strength', minutes = 45, intensity: Intensity = 'moderate'): TrainingSession {
  return { id: makeLocalId('session'), activityId, minutes, intensity };
}

export function makeLocalId(prefix: string): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${random}`;
}
