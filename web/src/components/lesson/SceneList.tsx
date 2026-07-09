import { useState, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { Scene, SceneColor } from "../../types";
import { readSceneBlob } from "../canvas/boardPersist";
import { SCENE_COLORS, getSceneColorDef } from "./sceneColors";

type Props = {
  scenes: Scene[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onAdd: () => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
  onColorChange: (index: number, color: SceneColor) => void;
  onSceneTypeChange?: (index: number, sceneType: string) => void;
};

export default function SceneList({ scenes, activeIndex, onSelect, onAdd, onReorder, onColorChange, onSceneTypeChange }: Props) {
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [colorPickerIndex, setColorPickerIndex] = useState<number | null>(null);

  const handleDragStart = useCallback((e: React.DragEvent, index: number) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(index));
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(index);
  }, []);

  const handleDragLeave = useCallback(() => {
    setDragOverIndex(null);
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent, toIndex: number) => {
      e.preventDefault();
      if (dragIndex !== null && dragIndex !== toIndex) {
        onReorder(dragIndex, toIndex);
      }
      setDragIndex(null);
      setDragOverIndex(null);
    },
    [dragIndex, onReorder],
  );

  const handleDragEnd = useCallback(() => {
    setDragIndex(null);
    setDragOverIndex(null);
  }, []);

  return (
    <div className="w-60 h-full bg-surface-50 border-r border-surface-200 flex flex-col">
      <div className="px-4 py-3 border-b border-surface-100">
        <h2 className="text-sm font-semibold text-surface-900">Сцены</h2>
        <p className="text-xs text-surface-500 mt-0.5">{scenes.length} шт.</p>
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <AnimatePresence>
          {scenes.map((scene, index) => {
            const blob = readSceneBlob(scene);
            const taskCount = blob?.nodes.filter((n) => n.type === "task").length ?? 0;
            const isActive = index === activeIndex;
            const isDragOver = index === dragOverIndex;
            const colorDef = getSceneColorDef(scene.color);

            return (
              <motion.div
                key={scene.id}
                layout
                draggable
                onDragStart={(e) => handleDragStart(e as unknown as React.DragEvent, index)}
                onDragOver={(e) => handleDragOver(e as unknown as React.DragEvent, index)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e as unknown as React.DragEvent, index)}
                onDragEnd={handleDragEnd}
                onClick={() => { onSelect(index); setColorPickerIndex(null); }}
                className={`
                  relative rounded-lg border-2 px-3 py-2.5 cursor-pointer transition-all
                  ${isActive
                    ? `border-[${colorDef.accent}] ${colorDef.bgLight} shadow-sm`
                    : "border-surface-200 bg-surface-50 hover:border-surface-300 hover:bg-surface-50"
                  }
                  ${isDragOver ? "ring-2 ring-brand-300" : ""}
                `}
                style={isActive ? { borderColor: colorDef.accent, backgroundColor: colorDef.bgLight.replace("bg-", "") === "bg-blue-50" ? "#eff6ff" : colorDef.bgLight === "bg-emerald-50" ? "#ecfdf5" : colorDef.bgLight === "bg-purple-50" ? "#f5f3ff" : colorDef.bgLight === "bg-orange-50" ? "#fff7ed" : colorDef.bgLight === "bg-pink-50" ? "#fdf2f8" : colorDef.bgLight === "bg-teal-50" ? "#f0fdfa" : colorDef.bgLight === "bg-red-50" ? "#fef2f2" : "#f8fafc" } : {}}
              >
                <div className="flex items-center gap-2">
                  <span className="text-surface-400 cursor-grab active:cursor-grabbing text-xs">
                    ⋮⋮
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide" style={{ color: colorDef.accent }}>
                        Сцена {index + 1}
                      </span>
                      {taskCount > 0 && (
                        <span className="text-[10px] text-surface-500 bg-surface-100 rounded-full px-1.5 py-0.5">
                          {taskCount}
                        </span>
                      )}
                      {scene.scene_type === "homework" && (
                        <span className="text-[10px] font-bold text-amber-600 bg-amber-100 rounded px-1.5 py-0.5">
                          🏠
                        </span>
                      )}
                      <button
                        onClick={(e) => { e.stopPropagation(); setColorPickerIndex(colorPickerIndex === index ? null : index); }}
                        className="ml-auto w-4 h-4 rounded-full border border-white shadow-sm hover:scale-110 transition-transform"
                        style={{ backgroundColor: colorDef.accent }}
                        title="Сменить цвет"
                      />
                      {onSceneTypeChange && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSceneTypeChange(index, scene.scene_type === "homework" ? "board" : "homework");
                          }}
                          className={`text-[10px] px-1.5 py-0.5 rounded transition-colors ${
                            scene.scene_type === "homework"
                              ? "bg-amber-100 text-amber-700 hover:bg-amber-200"
                              : "bg-surface-100 text-surface-500 hover:bg-surface-200"
                          }`}
                          title={scene.scene_type === "homework" ? "Обычная сцена" : "Домашнее задание"}
                        >
                          {scene.scene_type === "homework" ? "🏠" : "📋"}
                        </button>
                      )}
                    </div>
                    <p className="text-xs font-medium text-surface-900 truncate">
                      {scene.title || "Без названия"}
                    </p>
                  </div>
                </div>

                <AnimatePresence>
                  {colorPickerIndex === index && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="mt-2 pt-2 border-t border-surface-100"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {SCENE_COLORS.map((c) => (
                          <button
                            key={c.value}
                            onClick={() => { onColorChange(index, c.value); setColorPickerIndex(null); }}
                            className={`w-5 h-5 rounded-full border-2 transition-transform hover:scale-110 ${
                              scene.color === c.value ? "border-surface-900 scale-110" : "border-white"
                            }`}
                            style={{ backgroundColor: c.accent }}
                            title={c.name}
                          />
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <div className="p-2 border-t border-surface-100">
        <button
          onClick={onAdd}
          className="w-full py-2 rounded-lg border-2 border-dashed border-surface-300 text-xs font-medium text-surface-600 hover:border-brand-400 hover:text-brand-600 hover:bg-brand-500/15 transition-colors"
        >
          + Сцена
        </button>
      </div>
    </div>
  );
}
