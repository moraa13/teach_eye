import type { SceneColor } from "../../types";

export type SceneColorDef = {
  name: string;
  value: SceneColor;
  bg: string;
  bgLight: string;
  border: string;
  text: string;
  accent: string;
  dot: string;
};

export const SCENE_COLORS: SceneColorDef[] = [
  { name: "Синий", value: "blue", bg: "bg-blue-500", bgLight: "bg-blue-50", border: "border-blue-300", text: "text-blue-600", accent: "#3b82f6", dot: "bg-blue-400" },
  { name: "Зелёный", value: "green", bg: "bg-emerald-500", bgLight: "bg-emerald-50", border: "border-emerald-300", text: "text-emerald-600", accent: "#10b981", dot: "bg-emerald-400" },
  { name: "Фиолетовый", value: "purple", bg: "bg-purple-500", bgLight: "bg-purple-50", border: "border-purple-300", text: "text-purple-600", accent: "#8b5cf6", dot: "bg-purple-400" },
  { name: "Оранжевый", value: "orange", bg: "bg-orange-500", bgLight: "bg-orange-50", border: "border-orange-300", text: "text-orange-600", accent: "#f97316", dot: "bg-orange-400" },
  { name: "Розовый", value: "pink", bg: "bg-pink-500", bgLight: "bg-pink-50", border: "border-pink-300", text: "text-pink-600", accent: "#ec4899", dot: "bg-pink-400" },
  { name: "Бирюзовый", value: "teal", bg: "bg-teal-500", bgLight: "bg-teal-50", border: "border-teal-300", text: "text-teal-600", accent: "#14b8a6", dot: "bg-teal-400" },
  { name: "Красный", value: "red", bg: "bg-red-500", bgLight: "bg-red-50", border: "border-red-300", text: "text-red-600", accent: "#ef4444", dot: "bg-red-400" },
  { name: "Серый", value: "slate", bg: "bg-slate-500", bgLight: "bg-slate-50", border: "border-slate-300", text: "text-slate-600", accent: "#64748b", dot: "bg-slate-400" },
];

export const DEFAULT_SCENE_COLOR: SceneColor = "blue";

export function getSceneColorDef(color: SceneColor | undefined): SceneColorDef {
  return SCENE_COLORS.find((c) => c.value === color) ?? SCENE_COLORS[0];
}
