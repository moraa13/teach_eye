import { useCallback, useRef, useState } from "react";
import TeacherLayout from "../../components/TeacherLayout";
import FreeformTab from "../../components/task-editor/FreeformTab";
import MyTasksTab from "../../components/task-editor/MyTasksTab";
import TextbookTab from "../../components/task-editor/TextbookTab";

// «Учебник» теперь главный вход — внутри живёт выбор класса (track), а раньше
// ОГЭ-таб был статическим. ОГЭ-инструмент не пропадает: к нему вернёмся через
// ExamTrack-список в Учебнике, когда добавим экзаменационные треки в эту же
// вкладку (is_exam=true покажет 1..task_count grid, классы — список тем).
type Tab = "textbook" | "freeform" | "my";

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "textbook", label: "Учебник", icon: "📖" },
  { id: "freeform", label: "Своё задание", icon: "✏️" },
  { id: "my", label: "Мои задания", icon: "📁" },
];

type SaveHandler = () => Promise<void> | void;

export default function TaskConstructor() {
  const [tab, setTab] = useState<Tab>("textbook");
  const [saving, setSaving] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null);
  const saveHandler = useRef<SaveHandler | null>(null);

  function openEditor(taskId: number) {
    setEditingTaskId(taskId);
    setTab("freeform");
  }

  function switchTab(next: Tab) {
    if (next !== "freeform") setEditingTaskId(null);
    setTab(next);
  }

  const registerSave = useCallback((handler: SaveHandler | null) => {
    saveHandler.current = handler;
  }, []);

  async function handleSave() {
    if (!saveHandler.current) return;
    setSaving(true);
    try {
      await saveHandler.current();
    } finally {
      setSaving(false);
    }
  }

  const actions = (
    <button
      onClick={handleSave}
      disabled={saving || tab === "my"}
      className={`text-sm font-medium px-3 py-1.5 rounded-lg border transition-colors ${
        tab === "my"
          ? "border-surface-200 text-surface-400 cursor-not-allowed"
          : saving
            ? "bg-brand-500/15 border-brand-400 text-brand-600"
            : "border-brand-500 bg-brand-500 text-white hover:bg-brand-600"
      }`}
    >
      {saving ? "Сохранение…" : "📋 Сохранить в банк"}
    </button>
  );

  return (
    <TeacherLayout title="Конструктор заданий" actions={actions}>
      <div className="h-full flex flex-col">
        {/* Tabs */}
        <div className="border-b border-surface-200 bg-white px-5 shrink-0">
          <div className="flex">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => switchTab(t.id)}
                className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors flex items-center gap-2 ${
                  tab === t.id
                    ? "border-brand-500 text-brand-600"
                    : "border-transparent text-surface-600 hover:text-surface-900"
                }`}
              >
                <span>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tab content */}
        <div className="flex-1 overflow-hidden">
          {tab === "textbook" && <TextbookTab registerSave={registerSave} />}
          {tab === "freeform" && (
            <FreeformTab
              key={editingTaskId ?? "new"}
              registerSave={registerSave}
              editingTaskId={editingTaskId}
              onExitEdit={() => setEditingTaskId(null)}
            />
          )}
          {tab === "my" && <MyTasksTab onEdit={openEditor} />}
        </div>
      </div>
    </TeacherLayout>
  );
}
