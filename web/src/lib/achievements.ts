import type { StudentStats } from "../types";

export type Achievement = {
  id: string;
  title: string;
  description: string;
  icon: string;
  unlocked: boolean;
};

export type LevelInfo = {
  level: number;
  xp: number;
  xpToNext: number;
  progress: number;
};

const LEVEL_THRESHOLDS = [0, 10, 30, 60, 100, 150, 220, 300, 400, 520, 660];

export function computeLevel(starsTenths: number): LevelInfo {
  const xp = starsTenths;
  let level = 0;
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_THRESHOLDS[i]) {
      level = i;
      break;
    }
  }
  const currentThreshold = LEVEL_THRESHOLDS[level] ?? 0;
  const nextThreshold = LEVEL_THRESHOLDS[level + 1] ?? currentThreshold + 100;
  const xpInLevel = xp - currentThreshold;
  const xpToNext = nextThreshold - currentThreshold;
  const progress = xpToNext > 0 ? xpInLevel / xpToNext : 1;

  return { level, xp, xpToNext, progress };
}

export function computeAchievements(stats: StudentStats, streak: number = 0): Achievement[] {
  const { totals } = stats;

  return [
    {
      id: "first_steps",
      title: "Первые шаги",
      description: "Выполни хотя бы одно задание",
      icon: "👣",
      unlocked: totals.attempts >= 1,
    },
    {
      id: "ten_down",
      title: "Десятка",
      description: "Реши 10 заданий",
      icon: "🔟",
      unlocked: totals.attempts >= 10,
    },
    {
      id: "sniper",
      title: "Снайпер",
      description: "Точность ≥80% (минимум 10 попыток)",
      icon: "🎯",
      unlocked: totals.attempts >= 10 && totals.accuracy >= 0.8,
    },
    {
      id: "topic_master",
      title: "Мастер темы",
      description: "Освой хотя бы одну тему",
      icon: "🏆",
      unlocked: totals.mastered_topics >= 1,
    },
    {
      id: "marathoner",
      title: "Марафонец",
      description: "Участие в 3+ уроках",
      icon: "🏃",
      unlocked: totals.lessons >= 3,
    },
    {
      id: "on_fire",
      title: "В ударе",
      description: "5 правильных ответов подряд",
      icon: "🔥",
      unlocked: streak >= 5,
    },
  ];
}

export function getUnlockedAchievements(stats: StudentStats, streak: number = 0): Achievement[] {
  return computeAchievements(stats, streak).filter((a) => a.unlocked);
}
