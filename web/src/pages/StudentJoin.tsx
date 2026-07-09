import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { runApi } from "../api";
import { useSessionStore } from "../stores/session";
import { t } from "../i18n/labels";

export default function StudentJoin() {
  const nav = useNavigate();
  const { setStudent } = useSessionStore();

  const [code, setCode] = useState("");
  const [name, setName] = useState("Гость");
  const [className, setClassName] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleJoin() {
    const c = code.trim().toUpperCase();
    const n = name.trim();
    if (!c || !n) { setError(t("lesson.entry.error.empty")); return; }
    setError("");
    setLoading(true);
    try {
      // 1. Resolve code → run id
      const env = await runApi.byCode(c);
      const runId = env.run.id;
      // 2. Join (creates session inline)
      const res = await runApi.join(runId, n, className.trim());
      setStudent({ runId, sessionId: res.session_id, studentName: n });
      nav("/student/session");
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : t("lesson.entry.error.generic");
      setError(
        msg.includes("404") || msg.includes("не найден")
          ? t("lesson.entry.error.not_found")
          : msg,
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-brand-50 to-surface-100 flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-sm bg-white rounded-2xl shadow-card-hover p-6 space-y-4"
      >
        <div className="text-center mb-2">
          <p className="text-3xl mb-1">📚</p>
          <h1 className="text-xl font-bold text-surface-900">{t("lesson.entry.heading")}</h1>
          <p className="text-sm text-surface-700 mt-1">{t("lesson.entry.subtitle")}</p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Код урока</label>
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => e.key === "Enter" && handleJoin()}
              placeholder={t("lesson.entry.code_placeholder")}
              maxLength={8}
              className="w-full border border-surface-200 rounded-xl px-3 py-2.5 text-sm font-mono tracking-widest focus:outline-none focus:border-brand-400 transition-colors text-center uppercase"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Твоё имя</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleJoin()}
              placeholder={t("lesson.entry.name_placeholder")}
              className="w-full border border-surface-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand-400 transition-colors"
            />
          </div>
          <div>
            <label className="text-xs font-medium text-surface-700 mb-1 block">Класс <span className="text-surface-400">(необязательно)</span></label>
            <input
              type="text"
              value={className}
              onChange={(e) => setClassName(e.target.value)}
              placeholder="9А"
              className="w-full border border-surface-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-brand-400 transition-colors"
            />
          </div>
        </div>

        {error && (
          <motion.p
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-xs text-rose-600 bg-rose-50 rounded-lg px-3 py-2"
          >
            {error}
          </motion.p>
        )}

        <button
          onClick={handleJoin}
          disabled={loading}
          className="w-full py-3 rounded-xl bg-brand-500 text-white font-semibold text-sm hover:bg-brand-600 disabled:opacity-40 active:scale-[0.98] transition-all"
        >
          {loading ? "Подключение…" : t("lesson.entry.submit")}
        </button>
      </motion.div>
    </div>
  );
}
