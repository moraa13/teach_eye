import { motion } from "framer-motion";

type Props = {
  node: { id: string; type?: string; data: Record<string, unknown> } | null;
  onClose: () => void;
  onChange: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
  onDuplicate?: () => void;
};

const NOTE_COLORS = [
  { name: "Жёлтый", value: "yellow", class: "bg-yellow-200" },
  { name: "Зелёный", value: "green", class: "bg-green-200" },
  { name: "Синий", value: "blue", class: "bg-blue-200" },
  { name: "Розовый", value: "pink", class: "bg-pink-200" },
];

const BLOCK_STYLES = [
  { name: "Обычный", value: "plain", class: "bg-surface-50 border-surface-200" },
  { name: "Инфо", value: "info", class: "bg-blue-50 border-blue-200" },
  { name: "Внимание", value: "warning", class: "bg-amber-50 border-amber-200" },
  { name: "Успех", value: "success", class: "bg-emerald-50 border-emerald-200" },
];

export default function ToolPopout({ node, onClose, onChange, onDelete, onDuplicate }: Props) {
  if (!node) return null;

  const { data } = node;
  const kind = data.kind as string;

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", stiffness: 340, damping: 32 }}
      className="w-80 h-full bg-surface-50 border-l border-surface-200 shadow-lg flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100">
        <h3 className="text-sm font-semibold text-surface-900">
          {kind === "note" ? "Заметка" : kind === "comment" ? "Комментарий" : kind === "task" ? "Задача" : kind === "image" ? "Картинка" : "Текст"}
        </h3>
        <div className="flex items-center gap-2">
          {onDuplicate && (
            <button
              onClick={onDuplicate}
              className="text-xs text-surface-600 hover:text-surface-900 transition-colors px-2 py-1 rounded hover:bg-surface-100"
              title="Дублировать"
            >
              ⧉
            </button>
          )}
          <button
            onClick={onDelete}
            className="text-xs text-rose-500 hover:text-rose-700 transition-colors px-2 py-1 rounded hover:bg-rose-50"
            title="Удалить"
          >
            Удалить
          </button>
          <button
            onClick={onClose}
            className="text-surface-500 hover:text-surface-900 text-lg leading-none w-6 h-6 flex items-center justify-center rounded hover:bg-surface-100"
          >
            ×
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {kind === "note" && (
          <>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Текст</label>
              <textarea
                value={(data.text as string) ?? ""}
                onChange={(e) => onChange({ text: e.target.value })}
                placeholder="Введите текст заметки..."
                className="w-full h-32 border border-surface-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:border-brand-400"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-2 block">Цвет</label>
              <div className="flex gap-2">
                {NOTE_COLORS.map((c) => (
                  <button
                    key={c.value}
                    onClick={() => onChange({ color: c.value })}
                    className={`w-8 h-8 rounded-lg ${c.class} transition-transform ${
                      data.color === c.value
                        ? "ring-2 ring-brand-500 scale-110"
                        : "hover:scale-105"
                    }`}
                    title={c.name}
                  />
                ))}
              </div>
            </div>
          </>
        )}

        {kind === "comment" && (
          <>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Комментарий</label>
              <textarea
                value={(data.text as string) ?? ""}
                onChange={(e) => onChange({ text: e.target.value })}
                placeholder="Введите комментарий..."
                className="w-full h-40 border border-surface-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:border-brand-400"
              />
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-surface-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!data.resolved}
                  onChange={(e) => onChange({ resolved: e.target.checked })}
                  className="rounded border-surface-300"
                />
                resolved (скрыт от рендера)
              </label>
            </div>
            {typeof data.author === "string" && data.author && (
              <p className="text-xs text-surface-500 mt-2">
                Автор: {data.author}
              </p>
            )}
          </>
        )}

        {kind === "text" && (
          <>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Тип блока</label>
              <div className="flex gap-2">
                <button
                  onClick={() => onChange({ variant: "heading" })}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    data.variant === "heading"
                      ? "border-brand-500 bg-brand-500/15 text-brand-700"
                      : "border-surface-200 text-surface-600 hover:border-surface-300"
                  }`}
                >
                  Заголовок
                </button>
                <button
                  onClick={() => onChange({ variant: "paragraph", reveal: false })}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    data.variant === "paragraph" && !data.reveal
                      ? "border-brand-500 bg-brand-500/15 text-brand-700"
                      : "border-surface-200 text-surface-600 hover:border-surface-300"
                  }`}
                >
                  Текст
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Режим</label>
              <div className="flex gap-2">
                <button
                  onClick={() => onChange({ reveal: false })}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    !data.reveal
                      ? "border-brand-500 bg-brand-500/15 text-brand-700"
                      : "border-surface-200 text-surface-600 hover:border-surface-300"
                  }`}
                >
                  Обычный
                </button>
                <button
                  onClick={() => onChange({ reveal: true, reveal_delay_ms: data.reveal_delay_ms ?? 2000 })}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    data.reveal
                      ? "border-emerald-500 bg-emerald-50 text-emerald-700"
                      : "border-surface-200 text-surface-600 hover:border-surface-300"
                  }`}
                >
                  Для записи
                </button>
              </div>
            </div>

            {data.reveal && (
              <div>
                <label className="text-xs font-medium text-surface-700 mb-1 block">Задержка (мс)</label>
                <input
                  type="number"
                  value={(data.reveal_delay_ms as number) ?? 2000}
                  onChange={(e) => onChange({ reveal_delay_ms: Number(e.target.value) || 2000 })}
                  className="w-full border border-surface-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-400"
                  min={500}
                  step={500}
                />
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Стиль фона</label>
              <div className="grid grid-cols-2 gap-2">
                {BLOCK_STYLES.map((s) => (
                  <button
                    key={s.value}
                    onClick={() => onChange({ style: s.value })}
                    className={`py-2 rounded-lg border text-xs font-medium transition-colors ${s.class} ${
                      data.style === s.value
                        ? "ring-2 ring-brand-500"
                        : "hover:opacity-80"
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {kind === "task" && (
          <>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Название задачи</label>
              <p className="text-sm text-surface-900 bg-surface-50 rounded-lg p-3 border border-surface-200">
                {(data.task as { title?: string })?.title ?? "Без названия"}
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Номер ОГЭ</label>
              <p className="text-sm text-surface-700">
                №{(data.task as { oge_task_number?: number | null })?.oge_task_number ?? "—"}
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Сложность</label>
              <p className="text-sm text-surface-700">
                {(data.task as { difficulty?: string | null })?.difficulty ?? "Не указана"}
              </p>
            </div>
          </>
        )}

        {kind === "image" && (
          <>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">URL изображения</label>
              <p className="text-xs text-surface-600 bg-surface-50 rounded-lg p-2 border border-surface-200 break-all">
                {(data.url as string) ?? ""}
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Подпись (alt)</label>
              <input
                type="text"
                value={(data.alt as string) ?? ""}
                onChange={(e) => onChange({ alt: e.target.value })}
                placeholder="Описание изображения..."
                className="w-full border border-surface-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-brand-400"
              />
            </div>
          </>
        )}

        <div className="pt-4 border-t border-surface-100">
          <p className="text-[10px] text-surface-400 uppercase tracking-wide mb-2">Позиция</p>
          <div className="grid grid-cols-2 gap-2 text-xs text-surface-600">
            <div className="bg-surface-50 rounded px-2 py-1">
              X: {typeof data.x === "number" ? data.x : "—"}
            </div>
            <div className="bg-surface-50 rounded px-2 py-1">
              Y: {typeof data.y === "number" ? data.y : "—"}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
