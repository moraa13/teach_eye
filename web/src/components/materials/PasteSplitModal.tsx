import { useState, useMemo } from "react";

type Props = {
  onClose: () => void;
  onSubmit: (text: string) => void;
};

export default function PasteSplitModal({ onClose, onSubmit }: Props) {
  const [text, setText] = useState("");

  const paragraphs = useMemo(
    () => text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
    [text],
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl shadow-xl w-[600px] max-h-[80vh] flex flex-col">
        <div className="p-4 border-b border-surface-200 shrink-0">
          <h3 className="text-sm font-semibold text-surface-900">Вставить текст</h3>
          <p className="text-[11px] text-surface-500 mt-0.5">
            Вставьте текст параграфа. Пустые строки разделяют абзацы.
          </p>
        </div>
        <div className="flex-1 overflow-auto p-4">
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Вставьте текст сюда..."
            className="w-full text-sm px-3 py-2 rounded-xl border border-surface-200 focus:outline-none focus:border-brand-400 min-h-[200px]"
            rows={10}
          />
          {paragraphs.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-medium text-surface-700 mb-1">
                Предпросмотр: {paragraphs.length} абзацев
              </p>
              <div className="space-y-1.5 max-h-[200px] overflow-auto">
                {paragraphs.map((p, i) => (
                  <div key={i} className={`text-xs px-2 py-1.5 rounded-lg border ${
                    p.length > 1500 ? "border-amber-300 bg-amber-50" : "border-surface-200 bg-surface-50"
                  }`}>
                    <span className="text-surface-400 mr-1">{i + 1}.</span>
                    <span className="text-surface-700">{p.slice(0, 120)}{p.length > 120 ? "..." : ""}</span>
                    {p.length > 1500 && (
                      <span className="ml-1 text-[10px] text-amber-600">
                        ({p.length} симв. — рекомендуем разрезать)
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="p-4 border-t border-surface-200 shrink-0 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="text-xs px-3 py-1.5 rounded-lg border border-surface-200 text-surface-700 hover:bg-surface-50"
          >
            Отмена
          </button>
          <button
            onClick={() => onSubmit(text)}
            disabled={paragraphs.length === 0}
            className="text-xs px-3 py-1.5 rounded-lg bg-brand-500 text-white font-medium disabled:opacity-40"
          >
            Добавить {paragraphs.length} абзацев
          </button>
        </div>
      </div>
    </div>
  );
}
