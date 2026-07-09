import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { createPortal } from "react-dom";
import type { Lesson } from "../../types";

type Props = {
  lesson: Lesson;
  onLaunch: (l: Lesson) => void;
  onEdit: (l: Lesson) => void;
  onDelete: (l: Lesson) => void;
  onAssignAuthor: (l: Lesson) => void;
};

export default function LessonCard({
  lesson,
  onLaunch,
  onEdit,
  onDelete,
  onAssignAuthor,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ top: number; left: number } | null>(null);

  const sceneCount = lesson.scenes?.length ?? 0;
  const widgetCount =
    lesson.scenes?.reduce((s, sc) => {
      const directWidgets = sc.widgets?.length ?? 0;
      const textBlockWidgets = sc.text_blocks?.reduce((sum, block) => sum + (block.widget_ids?.length ?? 0), 0) ?? 0;
      return s + directWidgets + textBlockWidgets;
    }, 0) ?? 0;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  useEffect(() => {
    if (menuOpen && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPosition({
        top: rect.bottom + 4,
        left: rect.right - 192,
      });
    } else {
      setMenuPosition(null);
    }
  }, [menuOpen]);

  const menuContent = menuOpen && menuPosition && (
    <div
      ref={menuRef}
      className="fixed w-48 bg-white rounded-xl border border-surface-200 shadow-lg z-50 py-1"
      style={{ top: menuPosition.top, left: menuPosition.left }}
    >
      <button
        onClick={() => { setMenuOpen(false); onAssignAuthor(lesson); }}
        className="w-full text-left px-3 py-2 text-xs text-surface-700 hover:bg-surface-50"
      >
        Назначить учителя
      </button>
      <hr className="my-1 border-surface-100" />
      <button
        onClick={() => { setMenuOpen(false); onDelete(lesson); }}
        className="w-full text-left px-3 py-2 text-xs text-rose-600 hover:bg-rose-50"
      >
        Удалить
      </button>
    </div>
  );

  return (
    <>
      <motion.div
        layout
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-2xl border border-surface-200 shadow-card p-4 flex flex-col gap-3 hover:border-brand-300 transition-colors"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-semibold text-surface-900 text-sm leading-snug line-clamp-2">
              {lesson.title}
            </p>
            {lesson.topic && (
              <p className="text-xs text-surface-600 mt-0.5 truncate">{lesson.topic}</p>
            )}
          </div>
          {lesson.grade_band && (
            <span className="shrink-0 text-[11px] font-bold text-brand-600 bg-brand-500/15 rounded-lg px-2 py-0.5">
              {lesson.grade_band} кл.
            </span>
          )}
        </div>

        {lesson.author_name && (
          <p className="text-[11px] text-surface-500 truncate">
            {lesson.author_name}
          </p>
        )}

        <div className="flex items-center gap-3 text-[11px] text-surface-600">
          <span>{sceneCount} сцен</span>
          <span>·</span>
          <span>{widgetCount} заданий</span>
        </div>

        <div className="flex gap-2 mt-auto">
          <button
            onClick={() => onLaunch(lesson)}
            className="flex-1 py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 transition-colors"
          >
            ▶ Запустить
          </button>
          <button
            onClick={() => onEdit(lesson)}
            className="px-3 py-2 rounded-xl border border-surface-200 text-surface-700 text-xs font-medium hover:border-brand-400 hover:text-brand-600 transition-colors"
          >
            Изменить
          </button>
          <button
            ref={buttonRef}
            onClick={() => setMenuOpen(!menuOpen)}
            className="px-2 py-2 rounded-xl border border-surface-200 text-surface-500 text-xs hover:border-brand-400 hover:text-brand-600 transition-colors"
            aria-label="Действия"
          >
            ⋯
          </button>
        </div>
      </motion.div>

      <AnimatePresence>
        {menuContent && createPortal(menuContent, document.body)}
      </AnimatePresence>
    </>
  );
}
