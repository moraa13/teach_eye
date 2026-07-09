import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { lessonTemplateApi, type LessonTemplate } from "../../api";
import type { Lesson } from "../../types";

interface Props {
  open: boolean;
  onClose: () => void;
  onCreateEmpty: () => void;
  onCloned: (lesson: Lesson) => void;
}

export default function TemplateGalleryModal({ open, onClose, onCreateEmpty, onCloned }: Props) {
  const [templates, setTemplates] = useState<LessonTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [cloningId, setCloningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    lessonTemplateApi.list()
      .then(setTemplates)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Ошибка загрузки"))
      .finally(() => setLoading(false));
  }, [open]);

  async function handleClone(tpl: LessonTemplate) {
    setCloningId(tpl.id);
    setError(null);
    try {
      const lesson = await lessonTemplateApi.clone(tpl.id);
      onCloned(lesson);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Ошибка клонирования");
    } finally {
      setCloningId(null);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            className="w-full max-w-3xl mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-surface-100">
              <h2 className="text-lg font-bold text-surface-900">Создать урок</h2>
              <button
                onClick={onClose}
                className="w-8 h-8 flex items-center justify-center rounded-lg text-surface-400 hover:text-surface-600 hover:bg-surface-100 transition-colors"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-auto p-6">
              {error && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 text-rose-700 text-sm">
                  {error}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6">
                <div className="flex flex-col gap-3">
                  <button
                    onClick={() => { onCreateEmpty(); onClose(); }}
                    className="rounded-2xl border-2 border-dashed border-surface-200 p-4 flex flex-col items-center justify-center gap-2 min-h-[120px] hover:border-brand-300 hover:bg-brand-500/15/30 transition-colors text-surface-500 hover:text-brand-500"
                  >
                    <span className="text-2xl">+</span>
                    <span className="text-xs font-medium">Пустой урок</span>
                  </button>
                </div>

                <div>
                  {loading ? (
                    <div className="flex items-center justify-center py-12 text-surface-400 text-sm">
                      Загрузка шаблонов…
                    </div>
                  ) : templates.length === 0 ? (
                    <div className="flex items-center justify-center py-12 text-surface-400 text-sm">
                      Шаблоны пока не добавлены
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {templates.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="bg-white rounded-2xl border border-surface-200 shadow-card p-4 flex flex-col gap-2 hover:border-brand-300 transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-surface-900 text-sm leading-snug line-clamp-2">
                              {tpl.title}
                            </p>
                            {tpl.grade_band && (
                              <span className="shrink-0 text-[11px] font-bold text-brand-600 bg-brand-500/15 rounded-lg px-2 py-0.5">
                                {tpl.grade_band} кл.
                              </span>
                            )}
                          </div>

                          {tpl.summary && (
                            <p className="text-xs text-surface-500 line-clamp-2">{tpl.summary}</p>
                          )}

                          <div className="flex flex-wrap gap-1 mt-1">
                            {tpl.scene_titles.map((st, i) => (
                              <span key={i} className="inline-flex items-center gap-1 text-[11px] text-surface-600">
                                {i > 0 && <span className="text-surface-300">→</span>}
                                <span className="bg-surface-50 rounded px-1.5 py-0.5">{st}</span>
                              </span>
                            ))}
                          </div>

                          <button
                            onClick={() => handleClone(tpl)}
                            disabled={cloningId === tpl.id}
                            className="mt-auto py-2 rounded-xl bg-brand-500 text-white text-xs font-semibold hover:bg-brand-600 disabled:opacity-50 transition-colors"
                          >
                            {cloningId === tpl.id ? "Создаём…" : "Создать из шаблона"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
