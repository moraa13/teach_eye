import { useState, useRef } from "react";
import { materialsApi, uploadApi, type Material, type MaterialSection, type MaterialChunk } from "../../api";
import BookImageBlock from "../lesson/BookImageBlock";
import TableBlock from "../lesson/TableBlock";
import CodeBlock from "../lesson/CodeBlock";
import PasteSplitModal from "./PasteSplitModal";
import TaskPickerDrawer from "./TaskPickerDrawer";

type Props = {
  section: MaterialSection | null;
  chunks: MaterialChunk[];
  material: Material | null;
  onRefresh: () => void;
};

const CHUNK_TYPE_LABELS: Record<string, string> = {
  text: "Текст",
  definition: "Определение",
  example: "Пример",
  image: "Картинка",
  task_ref: "Задача",
  table: "Таблица",
  code: "Код",
};

export default function SectionEditor({ section, chunks, material, onRefresh }: Props) {
  const [pasteOpen, setPasteOpen] = useState(false);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [editingChunkId, setEditingChunkId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  if (!section || !material) {
    return (
      <div className="flex-1 flex items-center justify-center text-center text-surface-500">
        <div>
          <p className="text-3xl mb-2">📖</p>
          <p className="text-sm">Выберите параграф для редактирования</p>
        </div>
      </div>
    );
  }

  const isOwner = material.teacher_id;

  const handleAddImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await uploadApi.image(file);
      await materialsApi.createChunk(section.id, {
        chunk_type: "image",
        image_id: uploaded.id,
        caption: file.name,
      });
      onRefresh();
    } catch { /* ignore */ }
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleAddTask = async (taskId: number) => {
    try {
      await materialsApi.createChunk(section.id, {
        chunk_type: "task_ref",
        task_id: taskId,
      });
      onRefresh();
    } catch { /* ignore */ }
    setTaskPickerOpen(false);
  };

  const handleDeleteChunk = async (id: number) => {
    try {
      await materialsApi.deleteChunk(id);
      onRefresh();
    } catch { /* ignore */ }
  };

  const handleChangeType = async (c: MaterialChunk, newType: string) => {
    try {
      await materialsApi.updateChunk(c.id, { chunk_type: newType });
      onRefresh();
    } catch { /* ignore */ }
  };

  const handleStartEdit = (c: MaterialChunk) => {
    setEditingChunkId(c.id);
    setEditText(c.text_content || "");
  };

  const handleSaveEdit = async () => {
    if (editingChunkId === null) return;
    try {
      await materialsApi.updateChunk(editingChunkId, { text_content: editText });
      setEditingChunkId(null);
      onRefresh();
    } catch { /* ignore */ }
  };

  const handleSplit = async (text: string) => {
    const paragraphs = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
    const chunkList = paragraphs.map((p) => ({ chunk_type: "text", text_content: p }));
    try {
      await materialsApi.bulkCreateChunks(section.id, chunkList);
      onRefresh();
    } catch { /* ignore */ }
    setPasteOpen(false);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="p-3 border-b border-surface-200 shrink-0 flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-surface-900">
            {section.number && <span className="text-surface-500 mr-1">{section.number}</span>}
            {section.title}
          </p>
          <p className="text-[11px] text-surface-500">{chunks.length} чанков</p>
        </div>
        {isOwner && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPasteOpen(true)}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-surface-200 hover:bg-surface-50 text-surface-700"
            >
              Вставить текст
            </button>
            <button
              onClick={() => fileRef.current?.click()}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-surface-200 hover:bg-surface-50 text-surface-700"
            >
              + Картинка
            </button>
            <button
              onClick={() => setTaskPickerOpen(true)}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-surface-200 hover:bg-surface-50 text-surface-700"
            >
              + Задача
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAddImage} />
          </div>
        )}
      </div>

      <div className="flex-1 overflow-auto p-4">
        <div className="max-w-3xl mx-auto space-y-3">
          {chunks.map((c) => (
            <div
              key={c.id}
              className={`rounded-xl border-2 p-3 bg-surface-100 ${
                c.chunk_type === "definition" ? "border-sky-500/60 ring-1 ring-sky-500/20" :
                c.chunk_type === "example" ? "border-brand-500/60 ring-1 ring-brand-500/20" :
                c.chunk_type === "task_ref" ? "border-emerald-400/60 ring-1 ring-emerald-400/20" :
                c.chunk_type === "image" ? "border-purple-400/60 ring-1 ring-purple-400/20" :
                "border-surface-200"
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <select
                    value={c.chunk_type}
                    onChange={(e) => handleChangeType(c, e.target.value)}
                    disabled={!isOwner}
                    className="text-[10px] px-1.5 py-0.5 rounded border border-surface-200 bg-surface-50 text-surface-900"
                  >
                    {Object.entries(CHUNK_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  {c.chunk_type === "task_ref" && c.task && !c.task.has_answer && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200"
                      title="Эталонный ответ ещё не задан — учитель проверяет вручную"
                    >
                      Ответ не задан
                    </span>
                  )}
                  {c.chunk_type === "task_ref" && !c.task && (
                    <span className="text-[10px] text-rose-500">Задача удалена</span>
                  )}
                </div>
                {isOwner && (
                  <button
                    onClick={() => handleDeleteChunk(c.id)}
                    className="text-[10px] text-surface-400 hover:text-rose-600"
                  >
                    ✕
                  </button>
                )}
              </div>

              {c.chunk_type === "image" ? (
                c.image_id ? (
                  <BookImageBlock
                    url={`/uploads/image/${c.image_id}`}
                    caption={c.caption || undefined}
                  />
                ) : (
                  <p className="text-[11px] text-surface-400 italic">картинка не загружена</p>
                )
              ) : c.chunk_type === "table" && c.table ? (
                <TableBlock
                  headers={c.table.headers}
                  rows={c.table.rows}
                  caption={c.caption || undefined}
                  variant={c.table.variant}
                />
              ) : c.chunk_type === "code" && c.code ? (
                <CodeBlock code={c.code.code} lang={c.code.lang} caption={c.caption || undefined} />
              ) : c.chunk_type === "task_ref" ? (
                c.task ? (
                  <div>
                    <p className="text-sm text-surface-900 font-medium">{c.task.title}</p>
                    <p className="text-[11px] text-surface-500 mt-1">
                      Формат ответа: {c.task.answer_format || "—"}
                      {c.task.difficulty ? ` · ${c.task.difficulty}` : ""}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-rose-500 italic">Задача из банка удалена</p>
                )
              ) : editingChunkId === c.id ? (
                <div>
                  <textarea
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    className="w-full text-sm px-2 py-1.5 rounded border border-brand-300 focus:outline-none min-h-[80px]"
                    rows={4}
                  />
                  <div className="flex gap-1 mt-1">
                    <button onClick={handleSaveEdit} className="text-[10px] px-2 py-0.5 rounded bg-brand-500 text-white">
                      Сохранить
                    </button>
                    <button onClick={() => setEditingChunkId(null)} className="text-[10px] px-2 py-0.5 rounded bg-surface-200">
                      Отмена
                    </button>
                  </div>
                </div>
              ) : (
                <p
                  className="text-sm text-surface-800 whitespace-pre-wrap cursor-pointer hover:bg-surface-50 rounded p-1 -m-1"
                  onClick={() => isOwner && handleStartEdit(c)}
                >
                  {c.text_content || "(пусто)"}
                </p>
              )}
            </div>
          ))}
          {chunks.length === 0 && (
            <div className="text-center text-surface-500 py-12">
              <p className="text-sm">Параграф пуст</p>
              <p className="text-xs mt-1">Вставьте текст, добавьте картинку или задачу</p>
            </div>
          )}
        </div>
      </div>

      {pasteOpen && (
        <PasteSplitModal
          onClose={() => setPasteOpen(false)}
          onSubmit={handleSplit}
        />
      )}
      {taskPickerOpen && (
        <TaskPickerDrawer
          onClose={() => setTaskPickerOpen(false)}
          onSelect={handleAddTask}
        />
      )}
    </div>
  );
}
