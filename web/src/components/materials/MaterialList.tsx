import { useState } from "react";
import { materialsApi, type Material } from "../../api";

type Props = {
  materials: Material[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  selectedId: number | undefined;
  onSelect: (m: Material) => void;
  onRefresh: () => void;
};

export default function MaterialList({ materials, loading, searchQuery, onSearchChange, selectedId, onSelect, onRefresh }: Props) {
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [showForm, setShowForm] = useState(false);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const m = await materialsApi.create({ title: newTitle.trim() });
      setNewTitle("");
      setShowForm(false);
      onRefresh();
      onSelect(m);
    } catch { /* ignore */ }
    finally { setCreating(false); }
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-surface-200 shrink-0">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-surface-900">Книги</h2>
          <button
            onClick={() => setShowForm(!showForm)}
            className="text-xs text-brand-600 hover:text-brand-700 font-medium"
          >
            {showForm ? "Отмена" : "+ Книга"}
          </button>
        </div>
        {showForm && (
          <div className="flex gap-1 mb-2">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Название..."
              className="flex-1 text-xs px-2 py-1.5 rounded-lg border border-surface-200 focus:outline-none focus:border-brand-400"
              onKeyDown={(e) => e.key === "Enter" && handleCreate()}
            />
            <button
              onClick={handleCreate}
              disabled={creating || !newTitle.trim()}
              className="text-xs px-2 py-1.5 rounded-lg bg-brand-500 text-white font-medium disabled:opacity-40"
            >
              OK
            </button>
          </div>
        )}
        <input
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Поиск..."
          className="w-full text-xs px-2 py-1.5 rounded-lg border border-surface-200 focus:outline-none focus:border-brand-400"
        />
      </div>
      <div className="flex-1 overflow-auto">
        {loading ? (
          <div className="p-4 text-center text-xs text-surface-500">Загрузка...</div>
        ) : materials.length === 0 ? (
          <div className="p-4 text-center text-xs text-surface-500">Нет материалов</div>
        ) : (
          materials.map((m) => (
            <button
              key={m.id}
              onClick={() => onSelect(m)}
              className={`w-full text-left px-3 py-2.5 border-b border-surface-100 transition-colors ${
                selectedId === m.id ? "bg-brand-500/15 border-l-2 border-l-brand-500" : "hover:bg-surface-50"
              }`}
            >
              <p className="text-sm font-medium text-surface-900 truncate">{m.title}</p>
              <div className="flex items-center gap-2 mt-0.5">
                {m.grade && <span className="text-[10px] text-surface-500">{m.grade} кл.</span>}
                {m.source_info && <span className="text-[10px] text-surface-400 truncate">{m.source_info}</span>}
                {m.is_shared && <span className="text-[10px] text-emerald-600">shared</span>}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
