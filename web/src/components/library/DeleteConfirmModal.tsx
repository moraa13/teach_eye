import { motion, AnimatePresence } from "framer-motion";

type Props = {
  open: boolean;
  title: string;
  description: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  loading?: boolean;
};

export default function DeleteConfirmModal({
  open,
  title,
  description,
  onConfirm,
  onCancel,
  confirmLabel = "Удалить",
  loading = false,
}: Props) {
  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 16 }}
            className="w-full max-w-sm mx-4 bg-white rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="p-6 space-y-4">
              <div>
                <p className="font-semibold text-surface-900 text-base">{title}</p>
                <p className="text-sm text-surface-600 mt-1">{description}</p>
              </div>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={onCancel}
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl border border-surface-200 text-surface-700 text-sm font-medium hover:bg-surface-50 disabled:opacity-40"
                >
                  Отмена
                </button>
                <button
                  onClick={onConfirm}
                  disabled={loading}
                  className="flex-1 py-2.5 rounded-xl bg-rose-500 text-white text-sm font-semibold hover:bg-rose-600 disabled:opacity-40"
                >
                  {loading ? "Удаление…" : confirmLabel}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
