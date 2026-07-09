import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

type Props = {
  open: boolean;
  currentAuthor: string;
  authors: string[];
  onSave: (author_name: string) => void;
  onClose: () => void;
};

export default function AuthorPickerModal({
  open,
  currentAuthor,
  authors,
  onSave,
  onClose,
}: Props) {
  const [name, setName] = useState(currentAuthor);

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
            className="w-full max-w-sm mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-6 space-y-4">
              <div>
                <p className="font-semibold text-surface-900 text-base">
                  Назначить учителя
                </p>
                <p className="text-sm text-surface-600 mt-1">
                  Введите имя или выберите из списка
                </p>
              </div>

              <div>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Имя учителя"
                  className="w-full border border-surface-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-brand-400 text-surface-900"
                  autoFocus
                />
              </div>

              {authors.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-surface-600 mb-2">
                   Existing авторы:
                  </p>
                  <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                    {authors.map((a) => (
                      <button
                        key={a}
                        onClick={() => setName(a)}
                        className={`text-xs px-2.5 py-1 rounded-full border transition-colors ${
                          name === a
                            ? "bg-brand-500 text-white border-brand-500"
                            : "border-surface-200 text-surface-700 hover:border-brand-400"
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  onClick={onClose}
                  className="flex-1 py-2.5 rounded-xl border border-surface-200 text-surface-700 text-sm font-medium hover:bg-surface-50"
                >
                  Отмена
                </button>
                <button
                  onClick={() => { onSave(name); onClose(); }}
                  className="flex-1 py-2.5 rounded-xl bg-brand-500 text-white text-sm font-semibold hover:bg-brand-600"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
