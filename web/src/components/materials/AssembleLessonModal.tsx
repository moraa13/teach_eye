import { useState, useMemo } from "react";
import { materialsApi, lessonApi, type Material, type MaterialSection, type MaterialChunk } from "../../api";
import { assembleLesson } from "../../lib/lessonAssembly";
import { useNavigate } from "react-router-dom";

type Props = {
  material: Material;
  onClose: () => void;
};

export default function AssembleLessonModal({ material, onClose }: Props) {
  const navigate = useNavigate();
  const sections = material.sections || [];
  const [selectedSectionIds, setSelectedSectionIds] = useState<Set<number>>(new Set());
  const [sectionChunks, setSectionChunks] = useState<Record<number, MaterialChunk[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lessonTitle, setLessonTitle] = useState(material.title);
  const [maxWeight, setMaxWeight] = useState(4);

  const toggleSection = async (s: MaterialSection) => {
    const next = new Set(selectedSectionIds);
    if (next.has(s.id)) {
      next.delete(s.id);
    } else {
      next.add(s.id);
      if (!sectionChunks[s.id]) {
        try {
          const chunks = await materialsApi.listChunks(s.id);
          setSectionChunks((prev) => ({ ...prev, [s.id]: chunks }));
        } catch { /* ignore */ }
      }
    }
    setSelectedSectionIds(next);
  };

  const allChunks = useMemo(() => {
    const result: { section: MaterialSection; chunks: MaterialChunk[] }[] = [];
    for (const s of sections) {
      if (selectedSectionIds.has(s.id) && sectionChunks[s.id]) {
        result.push({ section: s, chunks: sectionChunks[s.id] });
      }
    }
    return result;
  }, [sections, selectedSectionIds, sectionChunks]);

  const previewChunks = useMemo(
    () => allChunks.flatMap((g) => g.chunks),
    [allChunks],
  );

  const handleAssemble = async () => {
    if (previewChunks.length === 0) {
      setError("Выберите хотя бы один параграф с чанками");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const firstSection = allChunks[0]?.section;
      if (!firstSection) throw new Error("Нет выбранных параграфов");

      const allSelectedChunks = previewChunks;
      const assembled = assembleLesson(
        { ...material, title: lessonTitle },
        firstSection,
        allSelectedChunks,
        { maxSceneWeight: maxWeight },
      );

      const lesson = await lessonApi.create(assembled);
      navigate(`/teacher/board?lesson=${lesson.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка сборки");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-surface-50 rounded-2xl shadow-xl w-[800px] max-h-[85vh] flex flex-col">
        <div className="p-4 border-b border-surface-200 shrink-0 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-surface-900">Собрать урок из материалов</h3>
          <button onClick={onClose} className="text-xs text-surface-500 hover:text-surface-700">✕</button>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="w-1/2 border-r border-surface-200 overflow-auto">
            <div className="p-3 border-b border-surface-100">
              <label className="text-xs text-surface-600 block mb-1">Название урока</label>
              <input
                value={lessonTitle}
                onChange={(e) => setLessonTitle(e.target.value)}
                className="w-full text-sm px-2 py-1.5 rounded-lg border border-surface-200 focus:outline-none focus:border-brand-400"
              />
              <div className="flex items-center gap-2 mt-2">
                <label className="text-[11px] text-surface-500">Заданий на сцену:</label>
                <input
                  type="number"
                  min={1}
                  max={8}
                  value={maxWeight}
                  onChange={(e) => setMaxWeight(Number(e.target.value) || 4)}
                  className="w-14 text-xs px-1.5 py-1 rounded border border-surface-200"
                />
              </div>
            </div>
            {sections.map((s) => (
              <label
                key={s.id}
                className={`flex items-start gap-2 px-3 py-2 border-b border-surface-100 cursor-pointer ${
                  selectedSectionIds.has(s.id) ? "bg-brand-500/15" : "hover:bg-surface-50"
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedSectionIds.has(s.id)}
                  onChange={() => toggleSection(s)}
                  className="mt-0.5 w-4 h-4 rounded border-surface-300 text-brand-500"
                />
                <div className="min-w-0">
                  <p className="text-sm text-surface-800">
                    {s.number && <span className="text-surface-500 mr-1">{s.number}</span>}
                    {s.title}
                  </p>
                  <p className="text-[10px] text-surface-400">{s.chunk_count ?? 0} чанков</p>
                </div>
              </label>
            ))}
          </div>

          <div className="w-1/2 overflow-auto bg-surface-50">
            {previewChunks.length === 0 ? (
              <div className="flex-1 flex items-center justify-center h-full text-center text-surface-500 p-6">
                <p className="text-xs">Отметьте параграфы слева для предпросмотра</p>
              </div>
            ) : (
              <div className="p-3 space-y-2">
                <p className="text-xs font-medium text-surface-700">
                  {previewChunks.length} чанков в уроке
                </p>
                {previewChunks.map((c) => (
                  <div key={c.id} className="text-xs px-2 py-1.5 rounded-lg bg-surface-50 border border-surface-200">
                    <span className="text-[10px] font-bold text-surface-500 uppercase mr-1">{c.chunk_type}</span>
                    <span className="text-surface-700 truncate">
                      {c.chunk_type === "task_ref" ? (c.task?.title || "Задача") : (c.text_content || "").slice(0, 80)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="mx-4 mt-2 p-2 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="p-4 border-t border-surface-200 shrink-0 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="text-xs px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:bg-surface-50"
          >
            Отмена
          </button>
          <button
            onClick={handleAssemble}
            disabled={loading || previewChunks.length === 0}
            className="text-xs px-4 py-1.5 rounded-lg bg-brand-500 text-white font-medium disabled:opacity-40"
          >
            {loading ? "Сборка..." : "Собрать урок"}
          </button>
        </div>
      </div>
    </div>
  );
}
