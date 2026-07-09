import { useState } from "react";
import { materialsApi, type Material, type MaterialSection } from "../../api";

type Props = {
  material: Material | null;
  selectedSectionId: number | undefined;
  onSelectSection: (s: MaterialSection) => void;
  onRefresh: () => void;
};

export default function SectionTree({ material, selectedSectionId, onSelectSection, onRefresh }: Props) {
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTitle, setEditTitle] = useState("");

  if (!material) {
    return (
      <div className="flex-1 flex items-center justify-center text-center text-surface-500 px-4">
        <p className="text-xs">Выберите книгу</p>
      </div>
    );
  }

  const sections = material.sections || [];

  const handleAdd = async () => {
    if (!newTitle.trim()) return;
    try {
      await materialsApi.createSection(material.id, {
        title: newTitle.trim(),
        number: newNumber.trim() || undefined,
      });
      setNewTitle("");
      setNewNumber("");
      setAdding(false);
      onRefresh();
    } catch { /* ignore */ }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Удалить параграф со всеми чанками?")) return;
    try {
      await materialsApi.deleteSection(id);
      onRefresh();
    } catch { /* ignore */ }
  };

  const handleRename = async (id: number) => {
    if (!editTitle.trim()) return;
    try {
      await materialsApi.updateSection(id, { title: editTitle.trim() });
      setEditingId(null);
      onRefresh();
    } catch { /* ignore */ }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-surface-200 shrink-0">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-sm font-semibold text-surface-900 truncate">{material.title}</h2>
          <button
            onClick={() => setAdding(!adding)}
            className="text-xs text-brand-600 hover:text-brand-700 font-medium shrink-0"
          >
            +
          </button>
        </div>
        {adding && (
          <div className="space-y-1 mt-2">
            <input
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
              placeholder="§ 1"
              className="w-full text-xs px-2 py-1 rounded border border-surface-200 focus:outline-none focus:border-brand-400"
            />
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Название параграфа..."
              className="w-full text-xs px-2 py-1 rounded border border-surface-200 focus:outline-none focus:border-brand-400"
              onKeyDown={(e) => e.key === "Enter" && handleAdd()}
            />
            <button
              onClick={handleAdd}
              className="w-full text-xs px-2 py-1 rounded bg-brand-500 text-white font-medium"
            >
              Добавить
            </button>
          </div>
        )}
      </div>
      <div className="flex-1 overflow-auto">
        {sections.length === 0 ? (
          <div className="p-4 text-center text-xs text-surface-500">Нет параграфов</div>
        ) : (
          sections.map((s) => (
            <div
              key={s.id}
              className={`group border-b border-surface-100 ${
                selectedSectionId === s.id ? "bg-brand-500/15" : "hover:bg-surface-50"
              }`}
            >
              {editingId === s.id ? (
                <div className="px-3 py-2">
                  <input
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full text-xs px-1 py-0.5 rounded border border-brand-300 focus:outline-none"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRename(s.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    autoFocus
                  />
                </div>
              ) : (
                <button
                  onClick={() => onSelectSection(s)}
                  className="w-full text-left px-3 py-2 flex items-start gap-1.5"
                >
                  <span className="text-[10px] text-surface-400 shrink-0 mt-0.5 w-8">
                    {s.number || `${s.order_index + 1}`}
                  </span>
                  <span className="text-xs text-surface-800 flex-1 truncate">{s.title}</span>
                  <span className="text-[10px] text-surface-400 shrink-0">{s.chunk_count ?? 0}</span>
                </button>
              )}
              <div className="hidden group-hover:flex items-center gap-1 px-3 pb-1.5">
                <button
                  onClick={() => { setEditingId(s.id); setEditTitle(s.title); }}
                  className="text-[10px] text-surface-500 hover:text-brand-600"
                >
                  rename
                </button>
                <button
                  onClick={() => handleDelete(s.id)}
                  className="text-[10px] text-surface-500 hover:text-rose-600"
                >
                  del
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
