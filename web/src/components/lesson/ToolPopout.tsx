import { motion } from "framer-motion";

type Props = {
  node: { id: string; data: Record<string, unknown> } | null;
  onClose: () => void;
  onChange: (patch: Record<string, unknown>) => void;
  onDelete: () => void;
};

const NOTE_COLORS = [
  { name: "Жёлтый", value: "yellow", class: "bg-yellow-200" },
  { name: "Зелёный", value: "green", class: "bg-green-200" },
  { name: "Синий", value: "blue", class: "bg-blue-200" },
  { name: "Розовый", value: "pink", class: "bg-pink-200" },
];

export default function ToolPopout({ node, onClose, onChange, onDelete }: Props) {
  if (!node) return null;

  const { data } = node;
  const kind = data.kind as string;

  return (
    <motion.div
      initial={{ x: "100%" }}
      animate={{ x: 0 }}
      exit={{ x: "100%" }}
      transition={{ type: "spring", stiffness: 340, damping: 32 }}
      className="w-72 h-full bg-white border-l border-surface-200 shadow-lg flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-surface-100">
        <h3 className="text-sm font-semibold text-surface-900">
          {kind === "note" ? "Заметка" : kind === "comment" ? "Комментарий" : "Текст"}
        </h3>
        <div className="flex items-center gap-2">
          <button
            onClick={onDelete}
            className="text-xs text-rose-500 hover:text-rose-700 transition-colors"
            title="Удалить"
          >
            🗑
          </button>
          <button
            onClick={onClose}
            className="text-surface-500 hover:text-surface-900 text-lg leading-none"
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
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Комментарий</label>
            <textarea
              value={(data.text as string) ?? ""}
              onChange={(e) => onChange({ text: e.target.value })}
              placeholder="Введите комментарий..."
              className="w-full h-40 border border-surface-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:border-brand-400"
            />
            {typeof data.author === "string" && data.author && (
              <p className="text-xs text-surface-500 mt-2">
                Автор: {data.author}
              </p>
            )}
          </div>
        )}

        {kind === "text" && (
          <>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Тип</label>
              <div className="flex gap-2">
                <button
                  onClick={() => onChange({ variant: "heading" })}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    data.variant === "heading"
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-surface-200 text-surface-600 hover:border-surface-300"
                  }`}
                >
                  Заголовок
                </button>
                <button
                  onClick={() => onChange({ variant: "paragraph" })}
                  className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                    data.variant === "paragraph"
                      ? "border-brand-500 bg-brand-50 text-brand-700"
                      : "border-surface-200 text-surface-600 hover:border-surface-300"
                  }`}
                >
                  Параграф
                </button>
              </div>
            </div>
            <div>
              <label className="text-xs font-medium text-surface-700 mb-1 block">Текст</label>
              <textarea
                value={(data.text as string) ?? ""}
                onChange={(e) => onChange({ text: e.target.value })}
                placeholder="Введите текст..."
                className="w-full h-32 border border-surface-200 rounded-lg px-3 py-2 text-sm resize-none focus:outline-none focus:border-brand-400"
              />
            </div>
          </>
        )}
      </div>
    </motion.div>
  );
}
